import { mutationObserve } from '@/core/observer'
import { select } from '@/core/spin-query'
import { playerReady } from '@/core/utils'
import { createPlayerModeChangeEvent, PlayerMode } from './events'

/** 播放器模式标记同步 */
const playerModePolyfill = async () => {
  await playerReady()
  const bpxContainer = (await select('.bpx-player-container')) as HTMLElement
  if (!bpxContainer) {
    console.warn('[bpx player polyfill] bpxContainer not found')
    return
  }
  const modes = Object.values(PlayerMode)
  let lastScreen: PlayerMode
  mutationObserve([bpxContainer], { attributeFilter: ['data-screen'] }, () => {
    const screen = bpxContainer.getAttribute('data-screen') as PlayerMode
    if (!modes.includes(screen) || screen === lastScreen) {
      return
    }

    const previous = lastScreen ?? PlayerMode.Normal
    lastScreen = screen
    for (const mode of modes) {
      document.body.classList.toggle(
        `player-mode-${mode}`,
        mode === screen && mode !== PlayerMode.Normal,
      )
    }
    if (screen !== previous) {
      window.dispatchEvent(createPlayerModeChangeEvent(screen))
    }
  })
}

/** 番剧 & 视频播放器 (BPX) 通用 polyfill */
export const bpxPlayerPolyfill = lodash.once(async () => {
  playerModePolyfill()
})
