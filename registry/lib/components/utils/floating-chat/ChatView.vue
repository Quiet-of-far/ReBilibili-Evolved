<template>
  <div class="be-floating-chat-view">
    <div v-if="!session" class="chat-placeholder">
      <VIcon icon="mdi-chat-processing-outline" :size="44" class="placeholder-icon" />
      <div class="placeholder-title">选择一个会话开始聊天</div>
      <div class="placeholder-sub">将鼠标移至左侧头像栏即可展开完整消息列表</div>
    </div>

    <template v-else>
      <div ref="messageList" class="chat-messages" @scroll.passive="handleScroll">
        <div v-if="loadingHistory" class="history-status">
          <VLoading />
        </div>
        <div v-else-if="hasMore" class="history-status clickable" @click="$emit('load-older')">
          加载更早消息
        </div>
        <div v-else-if="messages.length" class="history-status muted">已加载全部历史消息</div>

        <div v-if="loading && !messages.length" class="chat-loading">
          <VLoading />
        </div>
        <div v-else-if="error && !messages.length" class="chat-error">
          <div>{{ error }}</div>
          <button type="button" class="retry-btn" @click="$emit('retry')">重试</button>
        </div>

        <template v-for="(msg, index) in messages">
          <div v-if="shouldShowTime(index)" :key="`t_${msg.key}`" class="msg-time-divider">
            <span>{{ formatTime(msg.timestamp) }}</span>
          </div>

          <div v-if="msg.isSystem" :key="msg.key" class="msg-system">
            <span>{{ msg.text }}</span>
          </div>

          <div
            v-else
            :key="msg.key"
            class="msg-row"
            :class="{
              self: msg.senderUid === myUid,
              compact: isCompactGroup(index),
            }"
          >
            <div v-if="msg.senderUid !== myUid" class="msg-avatar-slot">
              <a
                v-if="!isCompactGroup(index)"
                class="msg-avatar-link"
                :href="`https://space.bilibili.com/${msg.senderUid}`"
                target="_blank"
                rel="noopener noreferrer"
              >
                <img
                  v-if="peerFace"
                  class="msg-avatar"
                  :src="peerFace"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerpolicy="no-referrer"
                />
                <div v-else class="msg-avatar avatar-fallback">{{ peerInitial }}</div>
              </a>
            </div>

            <div class="msg-bubble-wrap">
              <!-- 图片消息 -->
              <div
                v-if="msg.imageUrl"
                class="msg-image-bubble"
                @click="previewImage = msg.imageUrl"
              >
                <img
                  :src="getImageThumb(msg.imageUrl)"
                  alt="图片消息"
                  loading="lazy"
                  decoding="async"
                  referrerpolicy="no-referrer"
                />
              </div>

              <!-- 分享卡片 -->
              <a
                v-else-if="msg.card"
                class="msg-card-bubble"
                :href="msg.card.url || undefined"
                target="_blank"
                rel="noopener noreferrer"
              >
                <img
                  v-if="msg.card.cover"
                  class="card-cover"
                  :src="getImageThumb(msg.card.cover)"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerpolicy="no-referrer"
                />
                <div class="card-info">
                  <div class="card-title">{{ msg.card.title }}</div>
                  <div v-if="msg.card.desc" class="card-desc">{{ msg.card.desc }}</div>
                  <div v-if="msg.card.tag" class="card-tag">{{ msg.card.tag }}</div>
                </div>
              </a>

              <!-- 普通文本 / 表情 / 链接 -->
              <div v-else class="msg-bubble">
                <template v-for="(seg, sIdx) in msg.segments">
                  <img
                    v-if="seg.type === 'emote' && seg.url"
                    :key="sIdx"
                    class="inline-emote"
                    :class="{ large: seg.size === 2 }"
                    :src="seg.url"
                    :alt="seg.content"
                    :title="seg.content"
                    loading="lazy"
                    decoding="async"
                    referrerpolicy="no-referrer"
                  />
                  <a
                    v-else-if="seg.type === 'link' && seg.href"
                    :key="sIdx"
                    class="inline-link"
                    :href="seg.href"
                    :title="seg.href"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <VIcon icon="mdi-link" :size="14" class="inline-link-icon" />
                    <span>网页链接</span>
                  </a>
                  <span v-else :key="sIdx">{{ seg.content }}</span>
                </template>
              </div>
            </div>
          </div>
        </template>
      </div>

      <!-- 表情选择浮层（按需加载） -->
      <div v-if="emoteOpen" class="emote-popover">
        <div v-if="emoteLoading" class="emote-loading">
          <VLoading />
        </div>
        <template v-else-if="emotePacks.length">
          <div class="emote-grid">
            <button
              v-for="item in currentEmotes"
              :key="item.text"
              type="button"
              class="emote-btn"
              :title="item.text"
              @click="insertEmote(item.text)"
            >
              <img
                :src="item.url"
                :alt="item.text"
                loading="lazy"
                decoding="async"
                referrerpolicy="no-referrer"
              />
            </button>
          </div>
          <div class="emote-tabs">
            <button
              v-for="(pack, idx) in emotePacks"
              :key="pack.id"
              type="button"
              class="emote-tab"
              :class="{ active: idx === activePackIndex }"
              :title="pack.name"
              @click="activePackIndex = idx"
            >
              <img
                v-if="pack.url"
                :src="pack.url"
                :alt="pack.name"
                loading="lazy"
                decoding="async"
                referrerpolicy="no-referrer"
              />
              <span v-else>{{ pack.name.slice(0, 2) }}</span>
            </button>
          </div>
        </template>
        <div v-else class="emote-loading">暂无可用表情</div>
      </div>

      <!-- 底部输入区 -->
      <div class="chat-composer">
        <div class="composer-tools">
          <button
            type="button"
            class="tool-btn"
            :class="{ active: emoteOpen }"
            title="表情"
            @click="toggleEmotes"
          >
            <VIcon icon="mdi-emoticon-outline" :size="18" />
          </button>
          <span class="composer-hint">
            {{ enterToSend ? 'Enter 发送 · Shift+Enter 换行' : 'Ctrl+Enter 发送' }}
          </span>
        </div>
        <div class="composer-row">
          <textarea
            ref="inputBox"
            v-model="draft"
            class="composer-input"
            rows="2"
            :placeholder="`发消息给 ${peerName}...`"
            :disabled="sending"
            @keydown="handleKeydown"
          ></textarea>
          <button
            type="button"
            class="send-btn"
            :disabled="sending || !draft.trim()"
            title="发送"
            @click="submit"
          >
            <VIcon icon="mdi-send" :size="18" />
          </button>
        </div>
      </div>

      <!-- 轻量图片预览灯箱 -->
      <div v-if="previewImage" class="image-lightbox" @click="previewImage = ''">
        <img :src="previewImage" alt="预览图片" referrerpolicy="no-referrer" @click.stop />
      </div>
    </template>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType } from 'vue'
import { VIcon, VLoading } from '@/ui'
import { fetchEmotePacks } from './api'
import { formatMessageTime, toThumbUrl } from './parser'
import { ChatMessage, ChatSession, EmoteItem, EmotePack } from './types'

export default defineComponent({
  name: 'ChatView',
  components: {
    VIcon,
    VLoading,
  },
  props: {
    session: {
      type: Object as PropType<ChatSession | null>,
      default: null,
    },
    messages: {
      type: Array as PropType<ChatMessage[]>,
      required: true,
    },
    myUid: {
      type: String,
      required: true,
    },
    loading: {
      type: Boolean,
      default: false,
    },
    loadingHistory: {
      type: Boolean,
      default: false,
    },
    hasMore: {
      type: Boolean,
      default: false,
    },
    sending: {
      type: Boolean,
      default: false,
    },
    error: {
      type: String,
      default: '',
    },
    enterToSend: {
      type: Boolean,
      default: true,
    },
  },
  data() {
    return {
      draft: '',
      emoteOpen: false,
      emoteLoading: false,
      emotePacks: [] as EmotePack[],
      activePackIndex: 0,
      previewImage: '',
    }
  },
  computed: {
    peerName(): string {
      if (!this.session) {
        return ''
      }
      return this.session.user?.name || `UID ${this.session.talkerId}`
    },
    peerFace(): string {
      const face = this.session?.user?.face
      return face ? toThumbUrl(face, '@80w_80h_1c.webp') : ''
    },
    peerInitial(): string {
      return this.peerName.slice(0, 1).toUpperCase()
    },
    currentEmotes(): EmoteItem[] {
      return this.emotePacks[this.activePackIndex]?.emotes ?? []
    },
  },
  watch: {
    session(next: ChatSession | null, prev: ChatSession | null) {
      if (next?.talkerId !== prev?.talkerId) {
        this.emoteOpen = false
        this.previewImage = ''
      }
    },
  },
  methods: {
    shouldShowTime(index: number): boolean {
      const current = this.messages[index]
      if (!current?.timestamp) {
        return false
      }
      if (index === 0) {
        return true
      }
      const prev = this.messages[index - 1]
      return current.timestamp - prev.timestamp >= 300
    },
    isCompactGroup(index: number): boolean {
      if (index === 0) {
        return false
      }
      const current = this.messages[index]
      const prev = this.messages[index - 1]
      if (prev.isSystem || current.isSystem) {
        return false
      }
      return prev.senderUid === current.senderUid && current.timestamp - prev.timestamp < 300
    },
    formatTime(ts: number): string {
      return formatMessageTime(ts)
    },
    getImageThumb(url: string): string {
      return toThumbUrl(url, '@360w.webp')
    },
    handleScroll(e: Event) {
      if (this.loading || this.loadingHistory || !this.hasMore) {
        return
      }
      const el = e.target as HTMLElement
      if (el.scrollTop < 48) {
        this.$emit('load-older')
      }
    },
    scrollToBottom() {
      this.$nextTick(() => {
        const el = this.$refs.messageList as HTMLElement | undefined
        if (el) {
          el.scrollTop = el.scrollHeight
        }
      })
    },
    preserveScrollOnPrepend(beforeHeight: number, beforeTop: number) {
      this.$nextTick(() => {
        const el = this.$refs.messageList as HTMLElement | undefined
        if (el) {
          const delta = el.scrollHeight - beforeHeight
          el.scrollTop = beforeTop + delta
        }
      })
    },
    getScrollMetrics(): { height: number; top: number; atBottom: boolean } {
      const el = this.$refs.messageList as HTMLElement | undefined
      if (!el) {
        return { height: 0, top: 0, atBottom: true }
      }
      const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60
      return { height: el.scrollHeight, top: el.scrollTop, atBottom }
    },
    async toggleEmotes() {
      this.emoteOpen = !this.emoteOpen
      if (this.emoteOpen && !this.emotePacks.length && !this.emoteLoading) {
        this.emoteLoading = true
        try {
          this.emotePacks = await fetchEmotePacks()
        } catch {
          this.emotePacks = []
        } finally {
          this.emoteLoading = false
        }
      }
    },
    insertEmote(token: string) {
      const textarea = this.$refs.inputBox as HTMLTextAreaElement | undefined
      if (!textarea) {
        this.draft += token
        return
      }
      const start = textarea.selectionStart ?? this.draft.length
      const end = textarea.selectionEnd ?? this.draft.length
      this.draft = `${this.draft.slice(0, start)}${token}${this.draft.slice(end)}`
      this.$nextTick(() => {
        textarea.focus()
        const cursor = start + token.length
        textarea.setSelectionRange(cursor, cursor)
      })
    },
    handleKeydown(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229) {
        return
      }
      if (this.enterToSend) {
        if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
          e.preventDefault()
          this.submit()
        }
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        this.submit()
      }
    },
    submit() {
      const text = this.draft.trim()
      if (!text || this.sending) {
        return
      }
      this.emoteOpen = false
      this.$emit('send', text)
    },
    clearDraft() {
      this.draft = ''
      this.$nextTick(() => {
        const textarea = this.$refs.inputBox as HTMLTextAreaElement | undefined
        textarea?.focus()
      })
    },
  },
})
</script>
