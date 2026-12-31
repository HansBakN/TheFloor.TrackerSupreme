import { ref } from 'vue'

/** The browser needs one click before sound may play. Kept per page, so passes and new duels do not ask again. */
export const audioEnabled = ref(false)
