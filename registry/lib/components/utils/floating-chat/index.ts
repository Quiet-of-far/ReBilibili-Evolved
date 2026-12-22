import { defineComponentMetadata, defineOptionsMetadata } from '@/components/define'
import { addComponentListener } from '@/core/settings'
import { select } from '@/core/spin-query'
import { getNumberValidator, mountVueComponent } from '@/core/utils'
import { floatingChatState } from './state'

const options = defineOptionsMetadata({
  panelWidth: {
    defaultValue: 520,
    displayName: '聊天浮窗宽度 (px)',
    slider: {
      min: 420,
      max: 960,
      step: 20,
    },
    validator: getNumberValidator(420, 960),
  },
  panelHeight: {
    defaultValue: 640,
    displayName: '聊天浮窗高度 (px)',
    slider: {
      min: 400,
      max: 960,
      step: 20,
    },
    validator: getNumberValidator(400, 960),
  },
  enterToSend: {
    defaultValue: true,
    displayName: '按 Enter 直接发送消息',
  },
  pollIntervalSeconds: {
    defaultValue: 15,
    displayName: '打开时新消息轮询间隔 (秒)',
    slider: {
      min: 5,
      max: 60,
      step: 5,
    },
    validator: getNumberValidator(5, 60),
  },
})

let mounted = false
let triggerVm: Vue | null = null
let popupVm: Vue | null = null
let menuCommandId: string | undefined
let lastOptions = {
  panelWidth: 520,
  panelHeight: 640,
  enterToSend: true,
  pollIntervalSeconds: 15,
}

const cleanup = () => {
  mounted = false
  floatingChatState.open = false
  if (menuCommandId && typeof GM_unregisterMenuCommand === 'function') {
    GM_unregisterMenuCommand(menuCommandId)
    menuCommandId = undefined
  }
  if (popupVm) {
    popupVm.$destroy()
    popupVm.$el.remove()
    popupVm = null
  }
  if (triggerVm) {
    triggerVm.$destroy()
    triggerVm.$el.remove()
    triggerVm = null
  }
}

const mountDock = async (initialOptions: {
  panelWidth: number
  panelHeight: number
  enterToSend: boolean
  pollIntervalSeconds: number
}) => {
  if (mounted) {
    return
  }
  mounted = true

  const settingsRoot = await select<HTMLElement>('.be-settings', {
    maxRetry: 30,
    queryInterval: 200,
  })
  const sidebar = settingsRoot?.querySelector<HTMLElement>(':scope > .sidebar')
  if (!mounted || !settingsRoot || !sidebar) {
    mounted = false
    return
  }

  const [{ default: ChatTrigger }, { default: ChatPopup }] = await Promise.all([
    import('./ChatTrigger.vue'),
    import('./ChatPopup.vue'),
  ])
  if (!mounted) {
    return
  }

  floatingChatState.panelWidth = initialOptions.panelWidth
  floatingChatState.panelHeight = initialOptions.panelHeight
  floatingChatState.enterToSend = initialOptions.enterToSend
  floatingChatState.pollIntervalSeconds = initialOptions.pollIntervalSeconds

  triggerVm = mountVueComponent(ChatTrigger)
  sidebar.appendChild(triggerVm.$el)

  popupVm = mountVueComponent({
    ...ChatPopup,
    propsData: {
      triggerElement: triggerVm.$el as HTMLElement,
    },
  })
  settingsRoot.appendChild(popupVm.$el)

  if (typeof GM_registerMenuCommand === 'function') {
    const id = GM_registerMenuCommand('浮窗私信', () => {
      floatingChatState.open = true
    })
    if (typeof id === 'string') {
      menuCommandId = id
    }
  }
}

let listenersRegistered = false

const entry = async ({
  settings,
  metadata,
}: {
  settings: {
    options: {
      panelWidth: number
      panelHeight: number
      enterToSend: boolean
      pollIntervalSeconds: number
    }
  }
  metadata: { name: string }
}) => {
  lastOptions = { ...settings.options }
  if (!listenersRegistered) {
    listenersRegistered = true
    addComponentListener(`${metadata.name}.panelWidth`, (value: number) => {
      lastOptions.panelWidth = value
      floatingChatState.panelWidth = value
    })
    addComponentListener(`${metadata.name}.panelHeight`, (value: number) => {
      lastOptions.panelHeight = value
      floatingChatState.panelHeight = value
    })
    addComponentListener(`${metadata.name}.enterToSend`, (value: boolean) => {
      lastOptions.enterToSend = value
      floatingChatState.enterToSend = value
    })
    addComponentListener(`${metadata.name}.pollIntervalSeconds`, (value: number) => {
      lastOptions.pollIntervalSeconds = value
      floatingChatState.pollIntervalSeconds = value
    })
  }
  await mountDock(lastOptions)
}

export const component = defineComponentMetadata({
  name: 'floatingChat',
  displayName: '浮窗私信',
  entry,
  reload: () => mountDock(lastOptions),
  unload: cleanup,
  tags: [componentsTags.utils],
  options,
  author: {
    name: 'Quiet-of-far',
    link: 'https://github.com/Quiet-of-far',
  },
  instantStyles: [
    {
      name: 'floating-chat',
      style: () => import('./style.scss'),
    },
  ],
})
