import { expect, test } from '@playwright/test'
import { newDataRoot, startServer } from './isolated-server'

/** One second of a quiet 440 Hz tone. */
function tone() {
  const rate = 8000
  const wav = Buffer.alloc(44 + rate * 2)
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + rate * 2, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34)
  wav.write('data', 36); wav.writeUInt32LE(rate * 2, 40)
  for (let i = 0; i < rate; i++) wav.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / rate) * 300), 44 + i * 2)
  return wav
}

test('one click enables question audio across a pass and a new duel', async ({ browser }) => {
  test.setTimeout(120_000)
  const root = await newDataRoot()
  let server: Awaited<ReturnType<typeof startServer>> | undefined
  const host = await browser.newContext()
  const audience = await browser.newContext()
  try {
    server = await startServer(root.path)
    const origin = server.origin
    const request = host.request
    expect((await request.post(origin + '/api/local-host')).status()).toBe(204)
    const categoryId = crypto.randomUUID()
    const setId = crypto.randomUUID()
    const url = origin + '/api/library/categories/' + categoryId
    const category = { schemaVersion: 1, id: categoryId, name: 'Audio duel', questions: [] as object[] }
    const created = await request.put(url, { data: { definition: category } })
    expect(created.ok()).toBeTruthy()
    const upload = await request.post(url + '/media', {
      multipart: { file: { name: 'tone.wav', mimeType: 'audio/wav', buffer: tone() } },
    })
    expect(upload.ok()).toBeTruthy()
    const { path: media } = await upload.json()
    const questions = [1, 2, 3].map(number => ({
      id: crypto.randomUUID(), type: 'audio', prompt: 'Audio question ' + number,
      media, answer: 'Tone', alternatives: [], enabled: true,
    }))
    expect((await request.put(url, { data: { definition: { ...category, questions }, revision: (await created.json()).revision } })).ok()).toBeTruthy()
    expect((await request.put(origin + '/api/library/sets/' + setId, { data: { definition: {
      schemaVersion: 1, id: setId, name: 'Audio event', categoryIds: [categoryId],
    } } })).ok()).toBeTruthy()
    expect((await request.post(origin + '/api/library/sets/' + setId + '/activate')).ok()).toBeTruthy()

    const display = await audience.newPage()
    await display.goto(origin + '/display')
    const command = async (action: string) => {
      const duel = (await (await request.get(origin + '/api/host/state')).json()).session.duel
      expect((await request.post(origin + '/api/host/command', {
        data: { sessionId: duel.id, commandId: crypto.randomUUID(), version: duel.version, action },
      })).ok()).toBeTruthy()
    }
    const start = async () => {
      expect((await request.post(origin + '/api/host/duel', { data: {
        playerA: 'Martin', playerB: 'Thomas', categoryId, seconds: 60, passSeconds: 1, starter: 'a', order: 'ordered',
      } })).ok()).toBeTruthy()
      await command('start')
    }
    const button = display.getByRole('button', { name: /question audio/ })
    const plays = async (number: number) => {
      await expect(display.getByText('Audio question ' + number)).toBeVisible()
      // The first sound after the browser opens can wait seconds for the audio device.
      await expect.poll(() => display.getByLabel('Question audio').evaluate((element: HTMLAudioElement) => element.currentTime),
        { timeout: 20_000 }).toBeGreaterThan(0)
      await expect(button).toHaveCount(0)
    }

    // Enable it on the waiting screen, before any clock runs.
    await button.click()
    await expect(button).toHaveCount(0)
    await start()
    await plays(1)
    await command('pass')
    await expect(display.getByText('Pass lockout')).toBeVisible()
    await plays(2)
    await command('correct')
    await plays(3)
    await command('return')
    await expect(display.getByRole('heading', { name: 'Waiting for the host' })).toBeVisible()
    await expect(button).toHaveCount(0)
    await start()
    await plays(1)
  } finally {
    await host.close()
    await audience.close()
    await server?.stop()
    await root.remove()
  }
})
