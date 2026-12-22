export interface FloatingChatState {
  open: boolean
  unread: number
  panelWidth: number
  panelHeight: number
  enterToSend: boolean
  pollIntervalSeconds: number
}

export const floatingChatState = Vue.observable<FloatingChatState>({
  open: false,
  unread: 0,
  panelWidth: 520,
  panelHeight: 640,
  enterToSend: true,
  pollIntervalSeconds: 15,
})
