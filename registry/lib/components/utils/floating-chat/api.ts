import { getJsonWithCredentials, postTextWithCredentials } from '@/core/ajax'
import { getCsrf, getUID } from '@/core/utils'
import { formatPreviewText, parseRawMessageContent, registerEmotes, toHttps } from './parser'
import {
  ChatMessage,
  ChatSession,
  EmoteItem,
  EmotePack,
  SessionListResult,
  SessionMessagesResult,
  UserCard,
} from './types'

interface NativeRequestChain {
  with(name: string, options: { active: boolean }): NativeRequestChain
}

interface NativeRequestLibrary {
  request<T = any>(options: {
    baseURL: string
    url: string
    method?: string
    params?: Record<string, string | number>
    data?: Record<string, string | number>
    headers?: Record<string, string>
    chainProxy?: (chain: NativeRequestChain) => NativeRequestChain
  }): Promise<{ code: number; message?: string; data?: T }>
}

const VC_BASE_URL = 'https://api.vc.bilibili.com'
const MAX_USER_CACHE = 200

let libraryPromise: Promise<NativeRequestLibrary> | undefined
let deviceId: string | undefined
let emotePacksCache: EmotePack[] | undefined
const userCardCache = new Map<string, UserCard>()

const getNativeRequest = () => {
  if (unsafeWindow.Unios?.request) {
    return Promise.resolve(unsafeWindow.Unios as NativeRequestLibrary)
  }
  libraryPromise ??= new Promise<NativeRequestLibrary>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://s1.hdslb.com/bfs/seed/jinkela/short/unios/web.min.js'
    script.onload = () => {
      script.remove()
      if (unsafeWindow.Unios?.request) {
        resolve(unsafeWindow.Unios as NativeRequestLibrary)
      } else {
        reject(new Error('B站网页请求库不可用'))
      }
    }
    script.onerror = () => {
      script.remove()
      reject(new Error('B站网页请求库加载失败'))
    }
    document.head.appendChild(script)
  }).catch(error => {
    libraryPromise = undefined
    throw error
  })
  return libraryPromise
}

const getDeviceId = (): string => {
  if (!deviceId) {
    deviceId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().toUpperCase()
        : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`.toUpperCase()
  }
  return deviceId
}

const cacheUserCard = (card: UserCard) => {
  if (userCardCache.has(card.mid)) {
    userCardCache.delete(card.mid)
  }
  userCardCache.set(card.mid, card)
  if (userCardCache.size > MAX_USER_CACHE) {
    const oldest = userCardCache.keys().next().value
    if (oldest) {
      userCardCache.delete(oldest)
    }
  }
}

export const getCachedUserCard = (mid: string): UserCard | undefined => userCardCache.get(mid)

export const clearApiCaches = () => {
  userCardCache.clear()
  emotePacksCache = undefined
}

export const fetchUserCards = async (uids: string[]): Promise<Map<string, UserCard>> => {
  const result = new Map<string, UserCard>()
  const missing: string[] = []
  for (const uid of uids) {
    if (!uid || uid === '0') {
      continue
    }
    const cached = userCardCache.get(uid)
    if (cached) {
      result.set(uid, cached)
    } else if (!missing.includes(uid)) {
      missing.push(uid)
    }
  }
  if (!missing.length) {
    return result
  }
  const chunkSize = 50
  for (let i = 0; i < missing.length; i += chunkSize) {
    const batch = missing.slice(i, i + chunkSize)
    try {
      const json = await getJsonWithCredentials<{
        code: number
        data?: Record<string, { mid: number | string; name?: string; face?: string }>
      }>(
        `https://api.bilibili.com/x/polymer/pc-electron/v1/user/cards?uids=${encodeURIComponent(
          batch.join(','),
        )}&build=0&mobi_app=web`,
      )
      if (json?.code === 0 && json.data) {
        Object.values(json.data).forEach(entry => {
          if (!entry?.mid) {
            return
          }
          const card: UserCard = {
            mid: String(entry.mid),
            name: String(entry.name || `UID ${entry.mid}`),
            face: toHttps(entry.face),
          }
          cacheUserCard(card)
          result.set(card.mid, card)
        })
      }
    } catch {
      // 忽略单批用户信息失败，保留 UID 兜底显示
    }
  }
  return result
}

export const fetchSessions = async (endTs = 0, size = 20): Promise<SessionListResult> => {
  const myUid = getUID()
  if (!myUid) {
    throw new Error('请先登录哔哩哔哩账号')
  }
  const request = await getNativeRequest()
  const params: Record<string, string | number> = {
    session_type: 1,
    group_fold: 1,
    unfollow_fold: 0,
    sort_rule: 2,
    size,
    build: 0,
    mobi_app: 'web',
  }
  if (endTs > 0) {
    params.end_ts = endTs
  }
  const response = await request.request<{
    session_list?: any[]
    has_more?: number
  }>({
    baseURL: VC_BASE_URL,
    url: '/session_svr/v1/session_svr/get_sessions',
    method: 'GET',
    params,
    chainProxy: chain => chain.with('UNIOS_WBI_ENCODE', { active: true }),
  })
  if (response.code !== 0) {
    throw new Error(response.message || `获取会话列表失败 (${response.code})`)
  }
  const rawList = response.data?.session_list ?? []
  const sessions: ChatSession[] = []
  let lastTs = 0

  for (const item of rawList) {
    if (item.session_type !== 1) {
      continue
    }
    const talkerId = String(item.talker_id ?? '')
    if (!talkerId) {
      continue
    }
    const rawSessionTs = Number(item.session_ts ?? 0)
    if (rawSessionTs > 0) {
      lastTs = rawSessionTs
    }
    const sessionTs = rawSessionTs
      ? Math.floor(rawSessionTs / 1e6)
      : Number(item.last_msg?.timestamp ?? 0)
    let user: UserCard | undefined = getCachedUserCard(talkerId)
    if (item.account_info?.name) {
      user = {
        mid: talkerId,
        name: String(item.account_info.name),
        face: toHttps(item.account_info.pic_url),
      }
      cacheUserCard(user)
    } else if (talkerId === '0') {
      user = { mid: '0', name: '系统通知', face: '' }
    }
    sessions.push({
      talkerId,
      sessionType: Number(item.session_type ?? 1),
      unreadCount: Number(item.unread_count ?? 0),
      sessionTs,
      maxSeqno: String(item.max_seqno ?? '0'),
      previewText: formatPreviewText(item.last_msg, myUid),
      user,
    })
  }

  return {
    sessions,
    hasMore: Number(response.data?.has_more ?? 0) === 1 && rawList.length > 0,
    lastTs,
  }
}

export const fetchSessionMessages = async (options: {
  talkerId: string
  sessionType?: number
  size?: number
  beginSeqno?: string
  endSeqno?: string
}): Promise<SessionMessagesResult> => {
  const myUid = getUID()
  if (!myUid) {
    throw new Error('请先登录哔哩哔哩账号')
  }
  const request = await getNativeRequest()
  const params: Record<string, string | number> = {
    talker_id: options.talkerId,
    session_type: options.sessionType ?? 1,
    size: options.size ?? 20,
    sender_device_id: '1',
    build: 0,
    mobi_app: 'web',
  }
  if (options.beginSeqno) {
    params.begin_seqno = options.beginSeqno
  }
  if (options.endSeqno) {
    params.end_seqno = options.endSeqno
  }
  const response = await request.request<{
    messages?: any[]
    has_more?: number
    min_seqno?: string | number
    max_seqno?: string | number
    e_infos?: { text?: string; url?: string; size?: number }[]
  }>({
    baseURL: VC_BASE_URL,
    url: '/svr_sync/v1/svr_sync/fetch_session_msgs',
    method: 'GET',
    params,
    chainProxy: chain => chain.with('UNIOS_WBI_ENCODE', { active: true }),
  })
  if (response.code !== 0) {
    throw new Error(response.message || `获取聊天记录失败 (${response.code})`)
  }
  const data = response.data ?? {}
  if (Array.isArray(data.e_infos) && data.e_infos.length) {
    registerEmotes(
      data.e_infos
        .filter(e => e.text && e.url)
        .map(e => ({
          text: String(e.text),
          url: toHttps(e.url),
          size: Number(e.size) || undefined,
        })),
    )
  }

  const rawMsgs = Array.isArray(data.messages) ? data.messages : []
  const messages: ChatMessage[] = []
  for (const item of rawMsgs) {
    const msgType = Number(item.msg_type ?? 0)
    // 跳过仅用于通知编辑的内部控制消息
    if (msgType === 51) {
      continue
    }
    const senderUid = String(item.sender_uid ?? '')
    const parsed = parseRawMessageContent(
      msgType,
      item.content,
      Number(item.msg_status ?? 0),
      senderUid === myUid,
    )
    messages.push({
      key: String(item.msg_key ?? `${item.msg_seqno}_${item.timestamp}`),
      seqno: String(item.msg_seqno ?? '0'),
      senderUid,
      msgType,
      timestamp: Number(item.timestamp ?? 0),
      ...parsed,
    })
  }

  return {
    messages,
    hasMore: Number(data.has_more ?? 0) === 1,
    minSeqno: String(data.min_seqno ?? ''),
    maxSeqno: String(data.max_seqno ?? ''),
  }
}

export const sendTextMessage = async (
  talkerId: string,
  content: string,
  sessionType = 1,
): Promise<{ msgKey: string; timestamp: number }> => {
  const uid = getUID()
  const csrf = getCsrf()
  if (!uid || !csrf) {
    throw new Error('登录状态无效，请刷新页面重试')
  }
  const request = await getNativeRequest()
  const devId = getDeviceId()
  const timestamp = Math.floor(Date.now() / 1000)
  const response = await request.request<{ msg_key?: string | number }>({
    baseURL: VC_BASE_URL,
    url: '/web_im/v1/web_im/send_msg',
    method: 'POST',
    params: {
      w_sender_uid: uid,
      w_receiver_id: talkerId,
      w_dev_id: devId,
    },
    data: {
      'msg[sender_uid]': uid,
      'msg[receiver_id]': talkerId,
      'msg[receiver_type]': String(sessionType),
      'msg[msg_type]': '1',
      'msg[msg_status]': '0',
      'msg[content]': JSON.stringify({ content }),
      'msg[dev_id]': devId,
      'msg[timestamp]': String(timestamp),
      'msg[new_face_version]': '0',
      csrf,
      csrf_token: csrf,
      from_firework: '0',
      build: '0',
      mobi_app: 'web',
    },
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    chainProxy: chain => chain.with('UNIOS_WBI_ENCODE', { active: true }),
  })
  if (response.code !== 0) {
    throw new Error(response.message || `发送消息失败 (${response.code})`)
  }
  return {
    msgKey: String(
      response.data?.msg_key ?? `local_${timestamp}_${Math.random().toString(16).slice(2, 8)}`,
    ),
    timestamp,
  }
}

export const ackSessionRead = async (
  talkerId: string,
  ackSeqno: string,
  sessionType = 1,
): Promise<void> => {
  const csrf = getCsrf()
  if (!csrf || !ackSeqno || ackSeqno === '0') {
    return
  }
  const body = new URLSearchParams({
    talker_id: talkerId,
    session_type: String(sessionType),
    ack_seqno: ackSeqno,
    build: '0',
    mobi_app: 'web',
    csrf,
    csrf_token: csrf,
  })
  try {
    await postTextWithCredentials(
      `${VC_BASE_URL}/session_svr/v1/session_svr/update_ack`,
      body.toString(),
    )
  } catch {
    // 标记已读失败不影响正常聊天
  }
}

export const fetchEmotePacks = async (): Promise<EmotePack[]> => {
  if (emotePacksCache) {
    return emotePacksCache
  }
  const json = await getJsonWithCredentials<{
    code: number
    data?: {
      packages?: {
        id: number
        text?: string
        url?: string
        emote?: {
          text?: string
          url?: string
          gif_url?: string
          type?: number
          meta?: { size?: number }
        }[]
      }[]
    }
  }>('https://api.bilibili.com/x/emote/user/panel/web?business=reply')
  if (json?.code !== 0 || !json.data?.packages) {
    return []
  }
  const packs: EmotePack[] = []
  for (const pkg of json.data.packages) {
    const emotes: EmoteItem[] = []
    for (const item of pkg.emote ?? []) {
      const text = String(item.text ?? '')
      const url = toHttps(item.gif_url || item.url || '')
      if (!text || !url) {
        continue
      }
      emotes.push({
        text,
        url,
        size: Number(item.meta?.size) || undefined,
      })
    }
    if (emotes.length > 0) {
      registerEmotes(emotes)
      packs.push({
        id: pkg.id,
        name: String(pkg.text || '表情'),
        url: toHttps(pkg.url || emotes[0].url),
        emotes,
      })
    }
  }
  emotePacksCache = packs
  return packs
}
