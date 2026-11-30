<template>
  <div class="watchlater-list">
    <div class="header">
      <div class="watchlater-list-summary">共 {{ filteredItems.length }} 个</div>
      <div class="search">
        <TextBox v-model="search" linear placeholder="搜索"></TextBox>
      </div>
      <a
        class="operation"
        target="_blank"
        href="https://www.bilibili.com/medialist/play/watchlater"
      >
        <VButton class="round-button" title="播放全部" round>
          <VIcon icon="mdi-play" :size="18"></VIcon>
        </VButton>
      </a>
      <a class="operation" target="_blank" href="https://www.bilibili.com/watchlater/#/list">
        <VButton class="round-button" title="查看更多" round>
          <VIcon icon="mdi-dots-horizontal" :size="18"></VIcon>
        </VButton>
      </a>
    </div>
    <VLoading v-if="loading"></VLoading>
    <VButton v-else-if="loadFailed && !items.length" @click="updateList">加载失败，重试</VButton>
    <VEmpty v-else-if="!filteredItems.length"></VEmpty>
    <div
      v-show="!loading && filteredItems.length"
      ref="list"
      class="watchlater-list-content"
      tabindex="0"
      aria-label="稍后再看列表"
      @scroll.passive="onScroll"
    >
      <div class="watchlater-list-window" :style="listPadding">
        <div v-for="card of visibleCards" :key="card.aid" class="watchlater-card">
          <a class="watchlater-cover-container" target="_blank" :href="card.href">
            <DpiImage class="cover" :src="card.coverUrl" :size="coverSize"></DpiImage>
            <div class="floating remove" title="移除" @click.prevent="remove(card.aid)">
              <VIcon icon="mdi-close" :size="16"></VIcon>
            </div>
            <div class="floating duration">{{ card.durationText }}</div>
            <div v-if="card.totalPages > 1" class="floating pages">
              {{ card.currentPage }}P / {{ card.totalPages }}P
            </div>
            <div
              v-if="card.percent"
              class="progress"
              :style="{ width: card.percent * 100 + '%' }"
            />
          </a>
          <a class="title" target="_blank" :href="card.href" :title="card.title">{{
            card.title
          }}</a>
          <div class="info-row">
            <div v-if="card.epTitle" class="description">{{ card.epTitle }}</div>
            <a
              v-else-if="card.upID"
              class="up"
              target="_blank"
              :href="'https://space.bilibili.com/' + card.upID"
              :title="card.upName"
            >
              <DpiImage class="face" :src="card.upFaceUrl" :size="20"></DpiImage>
              <div class="name">{{ card.upName }}</div>
            </a>
            <div v-if="card.complete" class="viewed">已观看</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
<script lang="ts">
import { getComponentSettings } from '@/core/settings'
import { formatDuration } from '@/core/utils/formatters'
import { logError } from '@/core/utils/log'
import {
  watchlaterList,
  getWatchlaterList,
  RawWatchlaterItem,
  toggleWatchlater,
} from '@/components/video/watchlater'
import { VLoading, VEmpty, TextBox, VButton, VIcon, DpiImage } from '@/ui'
import {
  beginPerformanceSample,
  finishPerformanceSample,
} from '../../../../performance-diagnostics'
import { popperMixin } from '../mixins'
import { getWatchlaterWindow } from './virtual-list'

const refreshInterval = 30_000
const coverSize = { width: 130, height: 85 }

interface WatchlaterCard {
  aid: number
  href: string
  coverUrl: string
  durationText: string
  complete: boolean
  title: string
  upName: string
  upFaceUrl: string
  upID: number
  currentPage?: number
  totalPages: number
  percent: number
  epTitle?: string
}

const getTitle = (item: RawWatchlaterItem) => item.bangumi?.season?.title ?? item.title

const toCard = (item: RawWatchlaterItem, redirect: boolean): WatchlaterCard => {
  const currentPage = item.pages?.find(page => page.cid === item.cid)
  const duration = currentPage?.duration ?? item.duration
  const page = currentPage?.page ?? 1
  const href = redirect
    ? `https://www.bilibili.com/video/${item.bvid}/${page > 1 ? `?p=${page}` : ''}`
    : `https://www.bilibili.com/list/watchlater?bvid=${item.bvid}`
  const percent = Math.round((1000 * item.progress) / duration) / 1000
  const title = getTitle(item)

  return {
    aid: item.aid,
    href,
    coverUrl: (item.bangumi?.cover ?? item.pic).replace('http:', 'https:'),
    durationText: formatDuration(duration),
    complete: item.progress < 0 || percent > 0.95, // 进度过95%算看完, -1值表示100%
    title,
    epTitle: item.title === title ? undefined : item.title.slice(title.length).trim(),
    upName: item.owner.name,
    upFaceUrl: item.owner.face.replace('http:', 'https:'),
    upID: item.owner.mid,
    currentPage: currentPage?.page,
    totalPages: item.videos,
    percent,
  }
}

export default Vue.extend({
  components: {
    VLoading,
    VEmpty,
    TextBox,
    VButton,
    VIcon,
    DpiImage,
  },
  mixins: [popperMixin],
  data() {
    const redirect = getComponentSettings('watchlaterRedirect')
    return {
      loading: true,
      refreshing: false,
      loadFailed: false,
      lastRefresh: 0,
      items: Object.freeze([] as RawWatchlaterItem[]),
      cardsByItem: new WeakMap<RawWatchlaterItem, WatchlaterCard>(),
      search: '',
      scrollTop: 0,
      coverSize,
      redirect: redirect.enabled && redirect.options.navbar,
    }
  },
  computed: {
    filteredItems(): readonly RawWatchlaterItem[] {
      const search = this.search.trim().toLowerCase()
      return search
        ? this.items.filter(
            item =>
              getTitle(item).toLowerCase().includes(search) ||
              item.owner.name.toLowerCase().includes(search),
          )
        : this.items
    },
    listWindow() {
      return getWatchlaterWindow(this.filteredItems.length, this.scrollTop)
    },
    visibleCards(): WatchlaterCard[] {
      return this.filteredItems.slice(this.listWindow.start, this.listWindow.end).map(item => {
        const existing = this.cardsByItem.get(item)
        if (existing) {
          return existing
        }
        const card = toCard(item, this.redirect)
        this.cardsByItem.set(item, card)
        return card
      })
    },
    listPadding() {
      return {
        paddingTop: `${this.listWindow.before}px`,
        paddingBottom: `${this.listWindow.after}px`,
      }
    },
  },
  watch: {
    search() {
      this.scrollTop = 0
      const list = this.$refs.list as HTMLElement
      if (list) {
        list.scrollTop = 0
      }
    },
  },
  created() {
    this.updateList()
  },
  methods: {
    popupRefresh() {
      if (performance.now() - this.lastRefresh >= refreshInterval || this.loadFailed) {
        this.updateList()
      }
    },
    onScroll(event: Event) {
      const { scrollTop } = event.currentTarget as HTMLElement
      const nextWindow = getWatchlaterWindow(this.filteredItems.length, scrollTop)
      if (nextWindow.start !== this.listWindow.start) {
        this.scrollTop = scrollTop
      }
    },
    async updateList() {
      if (this.refreshing) {
        return
      }
      this.refreshing = true
      const requestStart = beginPerformanceSample()
      let rawList: RawWatchlaterItem[]
      try {
        rawList = await getWatchlaterList(true, true, this.loading)
      } catch {
        this.loadFailed = true
        return
      } finally {
        finishPerformanceSample('navbar.watchlater.request', requestStart, rawList?.length)
        this.refreshing = false
        this.loading = false
      }
      this.loadFailed = false
      this.lastRefresh = performance.now()
      const renderStart = beginPerformanceSample()
      const list = this.$refs.list as HTMLElement | undefined
      this.scrollTop = list?.scrollTop ?? 0
      // API 快照只会整体替换，避免 Vue 深度观察列表和每条视频的分 P。
      this.items = Object.freeze([...rawList])
      if (renderStart !== undefined) {
        await this.$nextTick()
        finishPerformanceSample('navbar.watchlater.list_update', renderStart, rawList.length)
      }
    },
    async remove(aid: number) {
      try {
        await toggleWatchlater(aid, false)
        if (!watchlaterList.includes(aid)) {
          this.items = Object.freeze(this.items.filter(item => item.aid !== aid))
        }
      } catch (error) {
        logError(error)
      }
    },
  },
})
</script>
<style lang="scss">
@import 'common';
@import '../popup';

.custom-navbar .watchlater-list {
  @include navbar-popup-height();
  width: 380px;
  font-size: 12px;
  display: flex;
  flex-flow: column nowrap;
  justify-content: space-between;
  align-items: center;

  @mixin floating-button-background {
    background-color: #000c;
  }
  .round-button {
    @include round-bar(26);
    @include h-center();
    justify-content: center;
    cursor: pointer;
    width: 26px;
  }
  .floating {
    @include round-bar(20);
    @include h-center();
    @include floating-button-background();
    color: white;
    justify-content: center;
    cursor: pointer;
  }
  .header {
    @include h-center();
    justify-content: space-between;
    align-self: stretch;
    margin: 16px 12px;
    .watchlater-list-summary {
      margin-right: 6px;
    }
    .search {
      position: relative;
      flex-grow: 1;
      align-self: stretch;
      margin-right: 8px;
      .be-textbox {
        height: 100%;
      }
    }
    .operations {
      @include h-center();
      .round-button {
        &:not(:last-child) {
          margin-right: 4px;
        }
      }
    }
    .operation:not(:last-child) {
      margin-right: 8px;
    }
    .more-info {
      @include h-center();
      @include round-bar(28);
      padding: 4px 6px 4px 10px;
    }
  }
  .be-empty,
  .be-loading {
    flex: 1;
  }
  &-content {
    flex: 1;
    min-height: 0;
    align-self: stretch;
    position: relative;
    overflow-anchor: none;
    @include no-scrollbar();
    padding: 0 12px;
    padding-bottom: 12px;
    > .watchlater-list-window {
      display: flow-root;
      transition: none;
    }
    .watchlater-card {
      cursor: pointer;
      flex-shrink: 0;
      border-radius: 8px;
      color: black;
      background-color: #fff;
      box-shadow: 0 4px 12px 0 rgba(0, 0, 0, 0.05);
      border: 1px solid #8882;
      display: grid;
      // grid-template:
      //   "cover" 120px
      //   "title" auto
      //   "info" auto / 200px;
      grid-template:
        'cover title' 2fr
        'cover info' 1fr / 130px 1fr;
      height: 85px;
      box-sizing: border-box;
      margin-bottom: 12px;
      body.dark & {
        background-color: var(--be-color-card-bg, #282828);
        color: var(--be-color-text-title, #eee);
      }
      &:hover .cover {
        transform: scale(1.05);
      }
      .watchlater-cover-container {
        grid-area: cover;
        overflow: hidden;
        border-radius: 8px 0 0 8px;
        position: relative;
        $padding: 6px;
        .floating {
          position: absolute;
          opacity: 0;
          font-size: 11px;
        }
        .remove {
          top: $padding;
          left: $padding;
          width: 20px;
        }
        .duration {
          left: $padding;
          bottom: $padding;
          padding: 0 6px;
        }
        .pages {
          top: $padding;
          right: $padding;
          padding: 0 6px;
        }
        .cover {
          object-fit: cover;
        }
        .progress {
          position: absolute;
          bottom: 0;
          left: 0;
          height: 2px;
          border-radius: 1px;
          background-color: var(--theme-color);
        }
      }
      &:hover {
        .floating {
          opacity: 1;
        }
      }
      .title {
        grid-area: title;
        font-size: 13px;
        @include semi-bold();
        margin: 0;
        margin-top: 8px;
        padding: 0 10px;
        @include max-line(2);
        &:hover {
          color: var(--theme-color) !important;
        }
      }
      .info-row {
        display: flex;
        justify-content: space-between;
        align-items: flex-end;
        grid-area: info;
        margin: 0;
        min-width: 0;
        .description {
          @include single-line();
          align-self: flex-start;
          margin: 4px 10px;
          min-width: 0;
          padding-right: 2px;
        }
        .viewed {
          opacity: 0.75;
          font-size: 11px;
          align-self: center;
          flex-shrink: 0;
          margin: 2px 8px 2px 0;
        }
      }
      .up {
        flex: 0 1 auto;
        min-width: 0;
        padding: 2px 10px 2px 2px;
        margin: 0 8px 6px;
        justify-self: start;
        align-self: center;
        max-width: calc(100% - 16px);
        @include h-center();
        @include round-bar(24);
        border: 1px solid #8882;
        &:hover {
          background-color: #8882;
        }
        .face {
          border-radius: 50%;
          margin-right: 6px;
          height: 20px;
          width: 20px;
        }
        .name {
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
          font-size: 11px;
        }
        &:hover .name {
          color: var(--theme-color);
        }
      }
    }
  }
}
</style>
