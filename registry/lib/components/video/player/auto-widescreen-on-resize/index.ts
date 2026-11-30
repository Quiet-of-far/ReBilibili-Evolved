import { defineComponentMetadata, defineOptionsMetadata } from '@/components/define'
import { playerAgent } from '@/components/video/player-agent'
import { videoChange } from '@/core/observer'
import { addComponentListener } from '@/core/settings'
import {
  disableWindowScroll,
  getNumberValidator,
  isEmbeddedPlayer,
  playerReady,
} from '@/core/utils'
import {
  beginPerformanceSample,
  finishPerformanceSample,
} from '../../../../performance-diagnostics'
import { getAspectRatio } from './viewport'

const defaultSwitchDelay = 150
const maxSwitchDelay = 5000

const options = defineOptionsMetadata({
  maxAspectRatio: {
    displayName: '启用宽屏的最大页面宽高比',
    defaultValue: 1.33,
    validator: getNumberValidator(0.1),
  },
  switchDelay: {
    displayName: '自动切换延迟（毫秒）',
    defaultValue: defaultSwitchDelay,
    validator: getNumberValidator(0, maxSwitchDelay),
  },
})

const centerPlayerHorizontally = (player: HTMLElement | null) => {
  const page = document.scrollingElement
  if (!player || !page || page.scrollWidth <= page.clientWidth) {
    return
  }

  const { left, width } = player.getBoundingClientRect()
  page.scrollLeft = lodash.clamp(
    page.scrollLeft + left + (width - page.clientWidth) / 2,
    0,
    page.scrollWidth - page.clientWidth,
  )
}

export const component = defineComponentMetadata({
  name: 'autoWidescreenOnResize',
  displayName: '分屏时自动宽屏',
  tags: [componentsTags.video],
  author: {
    name: 'Quiet-of-far',
    link: 'https://github.com/Quiet-of-far',
  },
  options,
  extraOptions: () => import('./AspectRatioReadout.vue').then(module => module.default),
  urlInclude: ['//www.bilibili.com/video/'],
  entry: async ({ settings, metadata }) => {
    if (isEmbeddedPlayer()) {
      return
    }
    await playerReady()
    const {
      bilibiliPlayer,
      control: {
        buttons: { widescreen },
      },
    } = playerAgent.query
    let lastApplied: { player: Element; wide: boolean } | undefined
    let resizeStartedAt: number | undefined
    let switchTimer: number | undefined

    const applyMode = () => {
      const resizeStart = resizeStartedAt
      resizeStartedAt = undefined
      const player = widescreen.sync()?.closest('.bpx-player-container')
      const mode = player?.getAttribute('data-screen')
      if (document.fullscreenElement || (mode !== 'normal' && mode !== 'wide')) {
        return
      }

      const wide = getAspectRatio() <= settings.options.maxAspectRatio
      if (lastApplied?.player !== player || lastApplied.wide !== wide) {
        lastApplied = { player, wide }
        if (wide !== (mode === 'wide')) {
          disableWindowScroll(() => playerAgent.widescreen())
        }
      }

      if (wide || resizeStart !== undefined) {
        window.requestAnimationFrame(() => {
          if (
            wide &&
            !document.fullscreenElement &&
            player.getAttribute('data-screen') === 'wide'
          ) {
            centerPlayerHorizontally(bilibiliPlayer.sync())
          }
          finishPerformanceSample('video.resize_settled', resizeStart)
        })
      }
    }

    const updateMode = () => {
      window.clearTimeout(switchTimer)
      const configuredDelay = settings.options.switchDelay
      const delay = Number.isFinite(configuredDelay)
        ? lodash.clamp(configuredDelay, 0, maxSwitchDelay)
        : defaultSwitchDelay
      if (delay === 0) {
        applyMode()
      } else {
        switchTimer = window.setTimeout(applyMode, delay)
      }
    }

    window.addEventListener('resize', () => {
      resizeStartedAt ??= beginPerformanceSample()
      updateMode()
    })
    window.addEventListener('playerModeChange', updateMode)
    document.addEventListener('fullscreenchange', updateMode)
    addComponentListener(`${metadata.name}.maxAspectRatio`, updateMode)
    addComponentListener(`${metadata.name}.switchDelay`, updateMode)
    videoChange(updateMode)
    await widescreen()
    updateMode()
  },
})
