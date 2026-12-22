<template>
  <div
    class="be-floating-chat-sidebar"
    :class="{ expanded: isExpanded }"
    @mouseenter="handleMouseEnter"
    @mouseleave="handleMouseLeave"
  >
    <!-- 收起态：顶部预留与展开态搜索框等高的占位栏，列表项高度与间距严格一致 -->
    <div class="sidebar-rail">
      <div class="rail-search" title="搜索联系人或消息">
        <VIcon icon="mdi-magnify" :size="16" class="search-icon" />
      </div>
      <div ref="railList" class="rail-list" @scroll.passive="handleRailScroll">
        <div
          v-for="session in filteredSessions"
          :key="session.talkerId"
          class="rail-item"
          :class="{ active: session.talkerId === activeTalkerId }"
          :title="getDisplayName(session)"
          @click="selectSession(session)"
        >
          <div class="avatar-wrap">
            <img
              v-if="session.user && session.user.face"
              class="avatar"
              :src="getAvatarThumb(session.user.face)"
              alt=""
              loading="lazy"
              decoding="async"
              referrerpolicy="no-referrer"
            />
            <div v-else class="avatar avatar-fallback">
              {{ getInitial(session) }}
            </div>
            <span v-if="session.unreadCount > 0" class="unread-dot">
              {{ session.unreadCount > 99 ? '99+' : session.unreadCount }}
            </span>
          </div>
        </div>
        <div v-if="loading && !sessions.length" class="rail-status">
          <VLoading />
        </div>
      </div>
    </div>

    <!-- 展开态：鼠标靠近后平滑覆盖展开，不挤压聊天区且条目纵坐标与收起态完全对齐 -->
    <div class="sidebar-drawer">
      <div class="drawer-search">
        <VIcon icon="mdi-magnify" :size="16" class="search-icon" />
        <input
          v-model.trim="keyword"
          class="search-input"
          type="text"
          placeholder="搜索联系人或消息..."
        />
        <VIcon
          v-if="keyword"
          icon="mdi-close"
          :size="14"
          class="clear-icon"
          @click="keyword = ''"
        />
      </div>
      <div ref="drawerList" class="drawer-list" @scroll.passive="handleDrawerScroll">
        <div
          v-for="session in filteredSessions"
          :key="session.talkerId"
          class="drawer-item"
          :class="{ active: session.talkerId === activeTalkerId }"
          @click="selectSession(session)"
        >
          <div class="avatar-wrap">
            <img
              v-if="session.user && session.user.face"
              class="avatar"
              :src="getAvatarThumb(session.user.face)"
              alt=""
              loading="lazy"
              decoding="async"
              referrerpolicy="no-referrer"
            />
            <div v-else class="avatar avatar-fallback">
              {{ getInitial(session) }}
            </div>
            <span v-if="session.unreadCount > 0" class="unread-badge">
              {{ session.unreadCount > 99 ? '99+' : session.unreadCount }}
            </span>
          </div>
          <div class="item-body">
            <div class="item-top">
              <span class="item-name">{{ getDisplayName(session) }}</span>
              <span class="item-time">{{ formatTime(session.sessionTs) }}</span>
            </div>
            <div class="item-preview">
              {{ session.previewText || '暂无消息' }}
            </div>
          </div>
        </div>
        <div v-if="loading" class="drawer-footer">
          <VLoading />
        </div>
        <div v-else-if="!filteredSessions.length" class="drawer-footer empty">
          {{ keyword ? '未找到匹配会话' : '暂无私信会话' }}
        </div>
        <div
          v-else-if="hasMore && !keyword"
          class="drawer-footer load-more"
          @click="$emit('load-more')"
        >
          加载更多会话
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType } from 'vue'
import { VIcon, VLoading } from '@/ui'
import { formatSessionTime, toThumbUrl } from './parser'
import { ChatSession } from './types'

export default defineComponent({
  name: 'ChatSidebar',
  components: {
    VIcon,
    VLoading,
  },
  props: {
    sessions: {
      type: Array as PropType<ChatSession[]>,
      required: true,
    },
    activeTalkerId: {
      type: String,
      default: '',
    },
    loading: {
      type: Boolean,
      default: false,
    },
    hasMore: {
      type: Boolean,
      default: false,
    },
  },
  data() {
    return {
      isExpanded: false,
      keyword: '',
      closeTimer: 0 as number,
    }
  },
  computed: {
    filteredSessions(): ChatSession[] {
      const q = this.keyword.toLowerCase()
      if (!q) {
        return this.sessions
      }
      return this.sessions.filter(session => {
        const name = (session.user?.name || '').toLowerCase()
        const preview = (session.previewText || '').toLowerCase()
        return name.includes(q) || session.talkerId.includes(q) || preview.includes(q)
      })
    },
  },
  beforeDestroy() {
    if (this.closeTimer) {
      window.clearTimeout(this.closeTimer)
      this.closeTimer = 0
    }
  },
  methods: {
    handleMouseEnter() {
      if (this.closeTimer) {
        window.clearTimeout(this.closeTimer)
        this.closeTimer = 0
      }
      const rail = this.$refs.railList as HTMLElement | undefined
      const drawer = this.$refs.drawerList as HTMLElement | undefined
      if (rail && drawer) {
        drawer.scrollTop = rail.scrollTop
      }
      this.isExpanded = true
    },
    handleMouseLeave() {
      if (this.closeTimer) {
        window.clearTimeout(this.closeTimer)
      }
      this.closeTimer = window.setTimeout(() => {
        this.isExpanded = false
        this.closeTimer = 0
      }, 120)
    },
    selectSession(session: ChatSession) {
      this.$emit('select', session)
      this.isExpanded = false
    },
    handleRailScroll(e: Event) {
      const rail = e.target as HTMLElement
      const drawer = this.$refs.drawerList as HTMLElement | undefined
      if (drawer && Math.abs(drawer.scrollTop - rail.scrollTop) > 1) {
        drawer.scrollTop = rail.scrollTop
      }
      this.checkLoadMore(rail)
    },
    handleDrawerScroll(e: Event) {
      const drawer = e.target as HTMLElement
      const rail = this.$refs.railList as HTMLElement | undefined
      if (rail && Math.abs(rail.scrollTop - drawer.scrollTop) > 1) {
        rail.scrollTop = drawer.scrollTop
      }
      this.checkLoadMore(drawer)
    },
    checkLoadMore(el: HTMLElement) {
      if (this.loading || !this.hasMore || this.keyword) {
        return
      }
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 60) {
        this.$emit('load-more')
      }
    },
    getDisplayName(session: ChatSession): string {
      return session.user?.name || `UID ${session.talkerId}`
    },
    getInitial(session: ChatSession): string {
      const name = this.getDisplayName(session)
      return name.slice(0, 1).toUpperCase()
    },
    getAvatarThumb(face: string): string {
      return toThumbUrl(face, '@80w_80h_1c.webp')
    },
    formatTime(ts: number): string {
      return formatSessionTime(ts)
    },
  },
})
</script>
