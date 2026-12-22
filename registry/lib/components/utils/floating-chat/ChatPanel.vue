<template>
  <div class="be-floating-chat-panel" :class="{ peek }">
    <div class="chat-panel-header">
      <VIcon icon="mdi-chat-outline" :size="22" class="header-icon" />
      <div class="header-title">
        <template v-if="activeSession">
          <a
            class="peer-link"
            :href="`https://space.bilibili.com/${activeSession.talkerId}`"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ activeSessionName }}
          </a>
        </template>
        <template v-else>私信</template>
      </div>
      <div class="header-actions">
        <div class="action-btn" title="刷新" @click="refreshAll">
          <VIcon icon="mdi-refresh" :size="18" />
        </div>
        <a
          class="action-btn"
          :href="nativeMessageUrl"
          target="_blank"
          rel="noopener noreferrer"
          title="在原版消息中心打开"
        >
          <VIcon icon="mdi-open-in-new" :size="18" />
        </a>
        <div
          class="action-btn"
          :class="{ active: settingsOpen }"
          title="窗口设置"
          @click="settingsOpen = !settingsOpen"
        >
          <VIcon icon="mdi-cog-outline" :size="18" />
        </div>
        <div
          class="action-btn"
          title="透明窥视"
          @mouseenter="peek = true"
          @mouseleave="peek = false"
        >
          <VIcon icon="mdi-eye-outline" :size="18" />
        </div>
        <div class="action-btn" title="关闭" @click="$emit('close')">
          <VIcon icon="mdi-close" :size="20" />
        </div>
      </div>
    </div>

    <!-- 顶栏内联窗口设置浮层 -->
    <div v-if="settingsOpen" class="chat-settings-popover">
      <div class="settings-row">
        <div class="settings-label">
          <span>窗口宽度</span>
          <span class="settings-value">{{ panelWidth }}px</span>
        </div>
        <input
          class="settings-range"
          type="range"
          min="420"
          max="960"
          step="20"
          :value="panelWidth"
          @input="onWidthInput"
        />
      </div>
      <div class="settings-row">
        <div class="settings-label">
          <span>窗口高度</span>
          <span class="settings-value">{{ panelHeight }}px</span>
        </div>
        <input
          class="settings-range"
          type="range"
          min="400"
          max="960"
          step="20"
          :value="panelHeight"
          @input="onHeightInput"
        />
      </div>
      <div class="settings-row inline">
        <span>按 Enter 直接发送</span>
        <input type="checkbox" :checked="enterToSend" @change="onEnterToSendChange" />
      </div>
      <div class="settings-actions">
        <button type="button" class="settings-reset-btn" @click="resetSize">恢复默认尺寸</button>
      </div>
    </div>

    <div v-if="!myUid" class="chat-not-login">
      <VIcon icon="mdi-account-alert-outline" :size="40" />
      <div class="not-login-text">请先登录哔哩哔哩账号以查看私信</div>
    </div>

    <div v-else class="chat-panel-body">
      <ChatSidebar
        :sessions="sessions"
        :active-talker-id="activeTalkerId"
        :loading="sessionsLoading"
        :has-more="sessionsHasMore"
        @select="handleSelectSession"
        @load-more="loadMoreSessions"
      />
      <ChatView
        ref="chatView"
        :session="activeSession"
        :messages="activeMessages"
        :my-uid="myUid"
        :loading="activeLoading"
        :loading-history="activeLoadingHistory"
        :has-more="activeHasMore"
        :sending="sending"
        :error="activeError"
        :enter-to-send="enterToSend"
        @load-older="loadOlderMessages"
        @retry="reloadActiveSession"
        @send="handleSendMessage"
      />
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import { VIcon } from '@/ui'
import { getComponentSettings } from '@/core/settings'
import { Toast } from '@/core/toast'
import { getUID } from '@/core/utils'
import { floatingChatState } from './state'
import {
  ackSessionRead,
  clearApiCaches,
  fetchSessionMessages,
  fetchSessions,
  fetchUserCards,
  sendTextMessage,
} from './api'
import { clearKnownEmotes, compareSeqno, mergeAndSortMessages, parseTextSegments } from './parser'
import { ChatMessage, ChatSession } from './types'
import ChatSidebar from './ChatSidebar.vue'
import ChatView from './ChatView.vue'

interface SessionMessageCache {
  messages: ChatMessage[]
  hasMore: boolean
  minSeqno: string
  maxSeqno: string
}

const MAX_CACHED_CONVERSATIONS = 10
const MAX_MESSAGES_PER_CONVERSATION = 150

export default defineComponent({
  name: 'ChatPanel',
  components: {
    VIcon,
    ChatSidebar,
    ChatView,
  },
  props: {
    open: {
      type: Boolean,
      default: false,
    },
    enterToSend: {
      type: Boolean,
      default: true,
    },
    pollIntervalSeconds: {
      type: Number,
      default: 15,
    },
  },
  data() {
    return {
      myUid: getUID(),
      peek: false,
      settingsOpen: false,
      sessions: [] as ChatSession[],
      sessionsLoading: false,
      sessionsHasMore: false,
      sessionsEndTs: 0,
      sessionsLoadedOnce: false,
      activeTalkerId: '',
      activeMessages: [] as ChatMessage[],
      activeHasMore: false,
      activeLoading: false,
      activeLoadingHistory: false,
      activeError: '',
      sending: false,
      requestToken: 0,
      pollTimer: 0 as number,
      // 有界 LRU 缓存，避免长时间浏览导致内存无限增长
      messageCache: new Map<string, SessionMessageCache>(),
    }
  },
  computed: {
    activeSession(): ChatSession | null {
      if (!this.activeTalkerId) {
        return null
      }
      return this.sessions.find(s => s.talkerId === this.activeTalkerId) ?? null
    },
    activeSessionName(): string {
      if (!this.activeSession) {
        return ''
      }
      return this.activeSession.user?.name || `UID ${this.activeSession.talkerId}`
    },
    nativeMessageUrl(): string {
      if (this.activeTalkerId) {
        return `https://message.bilibili.com/#/whisper/mid${this.activeTalkerId}`
      }
      return 'https://message.bilibili.com/#/whisper'
    },
    panelWidth(): number {
      return floatingChatState.panelWidth
    },
    panelHeight(): number {
      return floatingChatState.panelHeight
    },
  },
  watch: {
    open(isOpen: boolean) {
      if (isOpen) {
        this.myUid = getUID()
        if (!this.sessionsLoadedOnce && this.myUid) {
          this.loadSessions(true)
        } else if (this.activeTalkerId && this.myUid) {
          this.pollLatestForActive()
        }
        this.startPolling()
      } else {
        this.peek = false
        this.settingsOpen = false
        this.stopPolling()
      }
    },
    pollIntervalSeconds() {
      if (this.open) {
        this.startPolling()
      }
    },
  },
  mounted() {
    document.addEventListener('visibilitychange', this.handleVisibilityChange)
    if (this.open && this.myUid) {
      this.loadSessions(true)
      this.startPolling()
    }
  },
  beforeDestroy() {
    this.stopPolling()
    document.removeEventListener('visibilitychange', this.handleVisibilityChange)
    this.messageCache.clear()
    clearApiCaches()
    clearKnownEmotes()
  },
  methods: {
    getChatView() {
      return this.$refs.chatView as
        | (Vue & {
            scrollToBottom: () => void
            preserveScrollOnPrepend: (beforeHeight: number, beforeTop: number) => void
            getScrollMetrics: () => { height: number; top: number; atBottom: boolean }
            clearDraft: () => void
          })
        | undefined
    },
    touchCache(talkerId: string, entry: SessionMessageCache) {
      if (this.messageCache.has(talkerId)) {
        this.messageCache.delete(talkerId)
      }
      this.messageCache.set(talkerId, entry)
      if (this.messageCache.size > MAX_CACHED_CONVERSATIONS) {
        const oldestKey = this.messageCache.keys().next().value
        if (oldestKey && oldestKey !== this.activeTalkerId) {
          this.messageCache.delete(oldestKey)
        }
      }
    },
    emitTotalUnread() {
      const total = this.sessions.reduce((sum, s) => sum + (s.unreadCount || 0), 0)
      this.$emit('unread-change', total)
    },
    async hydrateUsers(list: ChatSession[]) {
      const missingUids = list.filter(s => !s.user && s.talkerId !== '0').map(s => s.talkerId)
      if (!missingUids.length) {
        return
      }
      const cards = await fetchUserCards(missingUids)
      for (const session of list) {
        const card = cards.get(session.talkerId)
        if (card) {
          this.$set(session, 'user', card)
        }
      }
    },
    async loadSessions(reset = false) {
      if (this.sessionsLoading || !this.myUid) {
        return
      }
      this.sessionsLoading = true
      try {
        const res = await fetchSessions(reset ? 0 : this.sessionsEndTs, 20)
        if (reset) {
          this.sessions = res.sessions
        } else {
          const existingIds = new Set(this.sessions.map(s => s.talkerId))
          const appended = res.sessions.filter(s => !existingIds.has(s.talkerId))
          this.sessions = [...this.sessions, ...appended]
        }
        this.sessions.sort((a, b) => b.sessionTs - a.sessionTs)
        this.sessionsHasMore = res.hasMore
        if (res.lastTs > 0) {
          this.sessionsEndTs = res.lastTs
        }
        this.sessionsLoadedOnce = true
        this.emitTotalUnread()
        this.hydrateUsers(res.sessions)
      } catch (error) {
        Toast.error(String(error), '浮窗私信')
      } finally {
        this.sessionsLoading = false
      }
    },
    loadMoreSessions() {
      if (this.sessionsHasMore && !this.sessionsLoading) {
        this.loadSessions(false)
      }
    },
    async handleSelectSession(session: ChatSession) {
      const { talkerId } = session
      this.activeTalkerId = talkerId
      this.activeError = ''
      const cached = this.messageCache.get(talkerId)
      if (cached) {
        this.touchCache(talkerId, cached)
        this.activeMessages = cached.messages
        this.activeHasMore = cached.hasMore
        this.getChatView()?.scrollToBottom()
        // 有新消息时做一次增量同步
        if (session.unreadCount > 0 || compareSeqno(session.maxSeqno, cached.maxSeqno) > 0) {
          await this.pollLatestForActive()
        }
        return
      }
      await this.reloadActiveSession()
    },
    async reloadActiveSession() {
      const session = this.activeSession
      if (!session) {
        return
      }
      const { talkerId } = session
      const token = ++this.requestToken
      this.activeLoading = true
      this.activeError = ''
      this.activeMessages = []
      try {
        const res = await fetchSessionMessages({
          talkerId,
          sessionType: session.sessionType,
          size: 20,
        })
        if (token !== this.requestToken || this.activeTalkerId !== talkerId) {
          return
        }
        const sorted = mergeAndSortMessages([], res.messages, MAX_MESSAGES_PER_CONVERSATION)
        const minSeqno = sorted.length ? sorted[0].seqno : res.minSeqno
        const maxSeqno = sorted.length ? sorted[sorted.length - 1].seqno : res.maxSeqno
        const entry: SessionMessageCache = {
          messages: sorted,
          hasMore: res.hasMore,
          minSeqno,
          maxSeqno,
        }
        this.touchCache(talkerId, entry)
        this.activeMessages = entry.messages
        this.activeHasMore = entry.hasMore
        this.getChatView()?.scrollToBottom()
        await this.markSessionRead(session, maxSeqno)
      } catch (error) {
        if (token === this.requestToken && this.activeTalkerId === talkerId) {
          this.activeError = error instanceof Error ? error.message : String(error)
        }
      } finally {
        if (token === this.requestToken) {
          this.activeLoading = false
        }
      }
    },
    async loadOlderMessages() {
      const session = this.activeSession
      if (!session || this.activeLoading || this.activeLoadingHistory || !this.activeHasMore) {
        return
      }
      const { talkerId } = session
      const cached = this.messageCache.get(talkerId)
      if (!cached || !cached.minSeqno) {
        return
      }
      const view = this.getChatView()
      const metrics = view?.getScrollMetrics() ?? { height: 0, top: 0, atBottom: false }
      const token = ++this.requestToken
      this.activeLoadingHistory = true
      try {
        const res = await fetchSessionMessages({
          talkerId,
          sessionType: session.sessionType,
          size: 20,
          endSeqno: cached.minSeqno,
        })
        if (token !== this.requestToken || this.activeTalkerId !== talkerId) {
          return
        }
        const merged = mergeAndSortMessages(
          cached.messages,
          res.messages,
          MAX_MESSAGES_PER_CONVERSATION,
        )
        const minSeqno = merged.length ? merged[0].seqno : cached.minSeqno
        const maxSeqno = merged.length ? merged[merged.length - 1].seqno : cached.maxSeqno
        const reachedLimit = merged.length >= MAX_MESSAGES_PER_CONVERSATION
        const entry: SessionMessageCache = {
          messages: merged,
          hasMore: res.hasMore && !reachedLimit && res.messages.length > 0,
          minSeqno,
          maxSeqno,
        }
        this.touchCache(talkerId, entry)
        this.activeMessages = entry.messages
        this.activeHasMore = entry.hasMore
        view?.preserveScrollOnPrepend(metrics.height, metrics.top)
      } catch (error) {
        Toast.error(String(error), '浮窗私信')
      } finally {
        if (token === this.requestToken) {
          this.activeLoadingHistory = false
        }
      }
    },
    async pollLatestForActive() {
      const session = this.activeSession
      if (!session || this.activeLoading || !this.open) {
        return
      }
      const { talkerId } = session
      const cached = this.messageCache.get(talkerId)
      if (!cached) {
        return
      }
      const view = this.getChatView()
      const metrics = view?.getScrollMetrics() ?? { height: 0, top: 0, atBottom: true }
      try {
        const res = await fetchSessionMessages({
          talkerId,
          sessionType: session.sessionType,
          size: 20,
          beginSeqno: cached.maxSeqno || undefined,
        })
        if (this.activeTalkerId !== talkerId || !res.messages.length) {
          return
        }
        const merged = mergeAndSortMessages(
          cached.messages,
          res.messages,
          MAX_MESSAGES_PER_CONVERSATION,
        )
        const maxSeqno = merged.length ? merged[merged.length - 1].seqno : cached.maxSeqno
        const entry: SessionMessageCache = {
          messages: merged,
          hasMore: cached.hasMore,
          minSeqno: merged.length ? merged[0].seqno : cached.minSeqno,
          maxSeqno,
        }
        this.touchCache(talkerId, entry)
        this.activeMessages = entry.messages
        const newest = merged[merged.length - 1]
        if (newest) {
          session.previewText = newest.text
          session.sessionTs = Math.max(session.sessionTs, newest.timestamp)
          session.maxSeqno = maxSeqno
          this.sessions.sort((a, b) => b.sessionTs - a.sessionTs)
        }
        if (metrics.atBottom) {
          view?.scrollToBottom()
        }
        await this.markSessionRead(session, maxSeqno)
      } catch {
        // 静默忽略单次轮询失败，避免打扰用户
      }
    },
    async markSessionRead(session: ChatSession, seqno: string) {
      if (!seqno || seqno === '0') {
        return
      }
      if (session.unreadCount > 0) {
        session.unreadCount = 0
        this.emitTotalUnread()
      }
      await ackSessionRead(session.talkerId, seqno, session.sessionType)
    },
    async handleSendMessage(content: string) {
      const session = this.activeSession
      if (!session || this.sending) {
        return
      }
      this.sending = true
      try {
        const { msgKey, timestamp } = await sendTextMessage(
          session.talkerId,
          content,
          session.sessionType,
        )
        const cached = this.messageCache.get(session.talkerId)
        const nextSeqno = cached?.maxSeqno || session.maxSeqno || '0'
        const localMsg: ChatMessage = {
          key: msgKey,
          seqno: nextSeqno,
          senderUid: this.myUid,
          msgType: 1,
          timestamp,
          isRecalled: false,
          isSystem: false,
          text: content,
          segments: parseTextSegments(content),
        }
        const merged = mergeAndSortMessages(
          cached?.messages ?? this.activeMessages,
          [localMsg],
          MAX_MESSAGES_PER_CONVERSATION,
        )
        const entry: SessionMessageCache = {
          messages: merged,
          hasMore: cached?.hasMore ?? this.activeHasMore,
          minSeqno: cached?.minSeqno || localMsg.seqno,
          maxSeqno: cached?.maxSeqno || localMsg.seqno,
        }
        this.touchCache(session.talkerId, entry)
        this.activeMessages = entry.messages
        session.previewText = content
        session.sessionTs = timestamp
        this.sessions.sort((a, b) => b.sessionTs - a.sessionTs)
        this.getChatView()?.clearDraft()
        this.getChatView()?.scrollToBottom()
        // 轻量同步一次以拿到服务端正式 seqno
        window.setTimeout(() => {
          if (this.open && this.activeTalkerId === session.talkerId) {
            this.pollLatestForActive()
          }
        }, 600)
      } catch (error) {
        Toast.error(String(error), '发送私信失败')
      } finally {
        this.sending = false
      }
    },
    updateOption<K extends 'panelWidth' | 'panelHeight' | 'enterToSend'>(
      key: K,
      value: (typeof floatingChatState)[K],
    ) {
      floatingChatState[key] = value
      const settings = getComponentSettings('floatingChat')
      if (settings?.options) {
        settings.options[key] = value
      }
    },
    onWidthInput(e: Event) {
      const value = Number((e.target as HTMLInputElement).value)
      if (Number.isFinite(value)) {
        this.updateOption('panelWidth', value)
      }
    },
    onHeightInput(e: Event) {
      const value = Number((e.target as HTMLInputElement).value)
      if (Number.isFinite(value)) {
        this.updateOption('panelHeight', value)
      }
    },
    onEnterToSendChange(e: Event) {
      this.updateOption('enterToSend', (e.target as HTMLInputElement).checked)
    },
    resetSize() {
      this.updateOption('panelWidth', 520)
      this.updateOption('panelHeight', 640)
    },
    async refreshAll() {
      await this.loadSessions(true)
      if (this.activeSession) {
        await this.reloadActiveSession()
      }
    },
    startPolling() {
      this.stopPolling()
      if (!this.open || document.visibilityState !== 'visible') {
        return
      }
      const intervalMs = Math.max(5, this.pollIntervalSeconds) * 1000
      this.pollTimer = window.setInterval(() => {
        if (this.open && document.visibilityState === 'visible' && this.activeTalkerId) {
          this.pollLatestForActive()
        }
      }, intervalMs)
    },
    stopPolling() {
      if (this.pollTimer) {
        window.clearInterval(this.pollTimer)
        this.pollTimer = 0
      }
    },
    handleVisibilityChange() {
      if (document.visibilityState === 'visible' && this.open) {
        this.startPolling()
        if (this.activeTalkerId) {
          this.pollLatestForActive()
        }
      } else {
        this.stopPolling()
      }
    },
  },
})
</script>
