<template>
  <VPopup
    v-model="open"
    class="be-floating-chat-popup"
    :trigger-element="triggerElement"
    :fixed="true"
    :lazy="true"
    :esc-close="true"
    :style="popupStyle"
  >
    <ChatPanel
      :open="open"
      :enter-to-send="state.enterToSend"
      :poll-interval-seconds="state.pollIntervalSeconds"
      @close="close"
      @unread-change="updateUnread"
    />
  </VPopup>
</template>

<script lang="ts">
import { defineAsyncComponent, defineComponent, PropType } from 'vue'
import { VPopup } from '@/ui'
import { floatingChatState } from './state'

const ChatPanel = defineAsyncComponent(() => import('./ChatPanel.vue'))

export default defineComponent({
  name: 'ChatPopup',
  components: {
    VPopup,
    ChatPanel,
  },
  props: {
    triggerElement: {
      type: Object as PropType<HTMLElement | null>,
      default: null,
    },
  },
  computed: {
    state() {
      return floatingChatState
    },
    open: {
      get(): boolean {
        return floatingChatState.open
      },
      set(value: boolean) {
        floatingChatState.open = value
      },
    },
    popupStyle(): Record<string, string> {
      return {
        '--floating-chat-width': `${floatingChatState.panelWidth}px`,
        '--floating-chat-height': `${floatingChatState.panelHeight}px`,
      }
    },
  },
  mounted() {
    window.addEventListener('blur', this.handleWindowBlur)
  },
  beforeDestroy() {
    window.removeEventListener('blur', this.handleWindowBlur)
  },
  methods: {
    close() {
      floatingChatState.open = false
    },
    updateUnread(count: number) {
      floatingChatState.unread = count
    },
    handleWindowBlur() {
      window.setTimeout(() => {
        if (document.activeElement instanceof HTMLIFrameElement) {
          floatingChatState.open = false
        }
      }, 0)
    },
  },
})
</script>
