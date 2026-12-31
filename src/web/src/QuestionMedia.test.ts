import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { audioEnabled } from './questionAudio'
import QuestionMedia from './QuestionMedia.vue'

afterEach(() => {
  audioEnabled.value = false
  vi.restoreAllMocks()
})

it('plays video questions as a muted, controls-free loop', () => {
  const wrapper = mount(QuestionMedia, {
    props: { audience: true, question: { id: 'q', type: 'video', prompt: 'Name this', mediaUrl: '/clip.mp4' } as never },
  })
  const video = wrapper.get('video')
  expect(video.attributes('src')).toBe('/clip.mp4')
  expect(video.element.loop).toBe(true)
  expect(video.element.muted).toBe(true)
  expect(video.attributes('controls')).toBeUndefined()
  expect(wrapper.find('img, audio').exists()).toBe(false)
})

it('asks for the audio click once and then plays after a pass or in a new duel', async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  const show = (id: string) => mount(QuestionMedia, {
    props: { audience: true, question: { id, type: 'audio', prompt: 'Listen', mediaUrl: `/${id}.mp3` } as never },
  })
  const first = show('one')
  await flushPromises()
  expect(play).not.toHaveBeenCalled()
  await first.get('button').trigger('click')
  await flushPromises()
  expect(play).toHaveBeenCalledTimes(1)
  first.unmount()

  const second = show('two')
  await flushPromises()
  expect(play).toHaveBeenCalledTimes(2)
  expect(second.find('button').exists()).toBe(false)
})

it('offers a manual play button when the browser blocks the sound', async () => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('NotAllowedError'))
  audioEnabled.value = true
  const wrapper = mount(QuestionMedia, {
    props: { audience: true, question: { id: 'q', type: 'audio', prompt: 'Listen', mediaUrl: '/q.mp3' } as never },
  })
  await flushPromises()
  expect(wrapper.get('button').text()).toBe('Play question audio')
})
