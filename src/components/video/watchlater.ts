// 移除已观看: https://api.bilibili.com/x/v2/history/toview/del  viewed=true&csrf=csrf
// 清空: https://api.bilibili.com/x/v2/history/toview/clear  csrf=csrf

import { deleteValue, getUID } from '@/core/utils'
import { logError } from '@/core/utils/log'

export interface Rights {
  bp: number
  elec: number
  download: number
  movie: number
  pay: number
  hd5: number
  no_reprint: number
  autoplay: number
  ugc_pay: number
  is_cooperation: number
  ugc_pay_preview: number
}

export interface Owner {
  mid: number
  name: string
  face: string
}

export interface Stat {
  aid: number
  view: number
  danmaku: number
  reply: number
  favorite: number
  coin: number
  share: number
  now_rank: number
  his_rank: number
  like: number
  dislike: number
}

export interface Dimension {
  width: number
  height: number
  rotate: number
}
export interface Page {
  cid: number
  page: number
  from: string
  part: string
  duration: number
  vid: string
  weblink: string
  dimension: Dimension
}

export interface RawWatchlaterItem {
  aid: number
  videos: number
  tid: number
  tname: string
  copyright: number
  pic: string
  title: string
  pubdate: number
  ctime: number
  desc: string
  state: number
  attribute: number
  duration: number
  rights: Rights
  owner: Owner
  stat: Stat
  dynamic: string
  dimension: Dimension
  pages: Page[]
  cid: number
  progress: number
  add_at: number
  bvid: string
  bangumi?: {
    cover?: string
    season?: { title?: string }
  }
}
/** 稍后再看列表 */
export const watchlaterList: number[] = []
const cacheDuration = 10_000
let cachedList: { uid: string; items: RawWatchlaterItem[]; loadedAt: number } | undefined
let pendingList: { uid: string; request: Promise<RawWatchlaterItem[] | null> } | undefined

const fetchWatchlaterItems = async (): Promise<RawWatchlaterItem[] | null> => {
  const { getJsonWithCredentials } = await import('@/core/ajax')
  const response = await getJsonWithCredentials('https://api.bilibili.com/x/v2/history/toview/web')
  if (response.code !== 0) {
    logError(new Error(`获取稍后再看列表失败: ${response.message}`))
    return null
  }

  return response.data.list ?? []
}

const syncWatchlaterIds = (items: RawWatchlaterItem[]) => {
  const ids = new Set(items.map(item => item.aid))
  const existing = new Set(watchlaterList)
  const retained = watchlaterList.filter(id => ids.has(id))
  const added = [...ids].filter(id => !existing.has(id))
  if (retained.length !== watchlaterList.length || added.length > 0) {
    watchlaterList.splice(0, watchlaterList.length, ...retained, ...added)
  }
}

const requestWatchlaterItems = async (allowCached = false): Promise<RawWatchlaterItem[] | null> => {
  const uid = getUID()
  if (!uid) {
    console.warn('[稍后再看列表] 账号未登录')
    cachedList = undefined
    pendingList = undefined
    syncWatchlaterIds([])
    return []
  }
  if (pendingList?.uid === uid) {
    return pendingList.request
  }
  if (
    allowCached &&
    cachedList?.uid === uid &&
    performance.now() - cachedList.loadedAt < cacheDuration
  ) {
    return cachedList.items
  }
  const request = fetchWatchlaterItems()
    .then(items => {
      if (uid !== getUID() || pendingList?.request !== request) {
        return requestWatchlaterItems(allowCached)
      }
      if (items) {
        syncWatchlaterIds(items)
        cachedList = { uid, items, loadedAt: performance.now() }
      }
      return items
    })
    .finally(() => {
      if (pendingList?.request === request) {
        pendingList = undefined
      }
    })
  pendingList = { uid, request }
  return request
}

/**
 * 获取稍后再看列表
 * @param raw 是否获取未转换过的数据列表
 * @param throwOnError 接口报错时抛出异常，以区分失败和空列表
 * @param allowCached 是否允许复用近期成功获取的列表
 */
export async function getWatchlaterList(): Promise<number[]>
export async function getWatchlaterList(
  raw: true,
  throwOnError?: boolean,
  allowCached?: boolean,
): Promise<RawWatchlaterItem[]>
export async function getWatchlaterList(raw: false, throwOnError?: boolean): Promise<number[]>
export async function getWatchlaterList(raw = false, throwOnError = false, allowCached = false) {
  const items = await requestWatchlaterItems(allowCached)
  if (items === null) {
    if (throwOnError) {
      throw new Error('获取稍后再看列表失败')
    }
    return []
  }
  return raw ? items : items.map(item => item.aid)
}

/**
 * 切换稍后再看
 * @param aid av号
 * @param add 添加/删除
 */
export const toggleWatchlater = async (aid: string | number, add?: boolean | undefined) => {
  const id = parseInt(aid.toString())
  if (Number.isNaN(id)) {
    return
  }
  if (add === undefined) {
    add = !watchlaterList.includes(id)
  }
  const api = add
    ? 'https://api.bilibili.com/x/v2/history/toview/add'
    : 'https://api.bilibili.com/x/v2/history/toview/del'
  const { getCsrf } = await import('@/core/utils')
  const csrf = getCsrf()
  const { postTextWithCredentials } = await import('@/core/ajax')
  const responseText = await postTextWithCredentials(api, `aid=${aid}&csrf=${csrf}`)
  const response = JSON.parse(responseText) as {
    code: number
    message: string
  }
  if (response.code !== 0) {
    logError(new Error(`稍后再看操作失败: ${response.message}`))
    return
  }
  cachedList = undefined
  pendingList = undefined
  if (add) {
    if (!watchlaterList.includes(id)) {
      watchlaterList.push(id)
    }
  } else {
    deleteValue(watchlaterList, it => it === id)
  }
}

requestIdleCallback(() => {
  if (getUID()) {
    requestWatchlaterItems(true).catch(logError)
  }
})
