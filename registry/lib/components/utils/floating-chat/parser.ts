import { ChatMessage, EmoteItem, MessageCard, TextSegment } from './types'

const MAX_KNOWN_EMOTES = 300
const knownEmotes = new Map<string, EmoteItem>()

export const toHttps = (url?: string): string => {
  if (!url) {
    return ''
  }
  if (url.startsWith('//')) {
    return `https:${url}`
  }
  return url.replace(/^http:\/\//i, 'https://')
}

export const toThumbUrl = (url: string, suffix: string): string => {
  const safe = toHttps(url)
  if (!safe || /\.gif([?#]|$)/i.test(safe)) {
    return safe
  }
  if (!/^https:\/\/[^/]+\.(?:hdslb|biliimg)\.com\/[^?@]+$/.test(safe)) {
    return safe
  }
  return `${safe}${suffix}`
}

export const registerEmotes = (items?: EmoteItem[]) => {
  if (!items?.length) {
    return
  }
  for (const item of items) {
    if (!item.text || !item.url) {
      continue
    }
    if (knownEmotes.has(item.text)) {
      knownEmotes.delete(item.text)
    }
    knownEmotes.set(item.text, item)
    if (knownEmotes.size > MAX_KNOWN_EMOTES) {
      const oldestKey = knownEmotes.keys().next().value
      if (oldestKey) {
        knownEmotes.delete(oldestKey)
      }
    }
  }
}

export const clearKnownEmotes = () => {
  knownEmotes.clear()
}

const TOKEN_RE = /(\[[^\]\n]{1,40}\]|https?:\/\/[^\s<>"{}|\\^`[\]]+)/g

export const parseTextSegments = (text: string): TextSegment[] => {
  if (!text) {
    return []
  }
  const segments: TextSegment[] = []
  let lastIndex = 0
  TOKEN_RE.lastIndex = 0
  let match: RegExpExecArray | null = TOKEN_RE.exec(text)
  while (match !== null) {
    const start = match.index
    if (start > lastIndex) {
      segments.push({ type: 'text', content: text.slice(lastIndex, start) })
    }
    const token = match[0]
    if (token.startsWith('[')) {
      const emote = knownEmotes.get(token)
      if (emote) {
        segments.push({
          type: 'emote',
          content: token,
          url: emote.url,
          size: emote.size,
        })
      } else {
        segments.push({ type: 'text', content: token })
      }
    } else {
      segments.push({
        type: 'link',
        content: token,
        href: token,
      })
    }
    lastIndex = start + token.length
    match = TOKEN_RE.exec(text)
  }
  if (lastIndex < text.length) {
    segments.push({ type: 'text', content: text.slice(lastIndex) })
  }
  return segments
}

const extractStyledTextArray = (raw: unknown): string | null => {
  let target: unknown = raw
  if (typeof target === 'string') {
    const trimmed = target.trim()
    if (!trimmed.startsWith('[')) {
      return null
    }
    try {
      target = JSON.parse(trimmed)
    } catch {
      return null
    }
  }
  if (!Array.isArray(target) || !target.length) {
    return null
  }
  const hasTextNode = target.some(
    item => item && typeof item === 'object' && typeof item.text === 'string',
  )
  if (!hasTextNode) {
    return null
  }
  return target.map(item => (item && typeof item.text === 'string' ? item.text : '')).join('')
}

const safeJsonParse = (raw: unknown): Record<string, any> | null => {
  if (typeof raw !== 'string') {
    return raw && typeof raw === 'object' ? (raw as Record<string, any>) : null
  }
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

const resolveShareUrl = (data: Record<string, any>): string => {
  if (typeof data.url === 'string' && data.url) {
    return toHttps(data.url)
  }
  if (typeof data.jump_uri === 'string' && data.jump_uri) {
    return toHttps(data.jump_uri)
  }
  if (typeof data.bvid === 'string' && data.bvid) {
    return `https://www.bilibili.com/video/${data.bvid}`
  }
  if (data.id && (data.source === 5 || data.type === 1)) {
    return `https://www.bilibili.com/video/av${data.id}`
  }
  return ''
}

export const parseRawMessageContent = (
  msgType: number,
  rawContent: unknown,
  msgStatus?: number,
  isSelf?: boolean,
): Pick<
  ChatMessage,
  | 'isRecalled'
  | 'isSystem'
  | 'text'
  | 'segments'
  | 'imageUrl'
  | 'imageWidth'
  | 'imageHeight'
  | 'card'
> => {
  if (msgType === 5 || msgStatus === 1) {
    return {
      isRecalled: true,
      isSystem: true,
      text: isSelf ? '你撤回了一条消息' : '对方撤回了一条消息',
      segments: [],
    }
  }

  const data = safeJsonParse(rawContent)

  if (msgType === 1) {
    const text = typeof data?.content === 'string' ? data.content : String(rawContent ?? '')
    return {
      isRecalled: false,
      isSystem: false,
      text,
      segments: parseTextSegments(text),
    }
  }

  if (msgType === 2 && data?.url) {
    const imageUrl = toHttps(String(data.url))
    return {
      isRecalled: false,
      isSystem: false,
      text: '[图片]',
      segments: [],
      imageUrl,
      imageWidth: Number(data.width) || undefined,
      imageHeight: Number(data.height) || undefined,
    }
  }

  if (msgType === 6 && data?.url) {
    const imageUrl = toHttps(String(data.url))
    return {
      isRecalled: false,
      isSystem: false,
      text: '[表情]',
      segments: [],
      imageUrl,
    }
  }

  if (msgType === 18) {
    const directArrayText = extractStyledTextArray(rawContent)
    const nestedArrayText =
      typeof data?.content === 'string' ? extractStyledTextArray(data.content) : null
    let text = '[系统提示]'
    if (directArrayText) {
      text = directArrayText
    } else if (nestedArrayText) {
      text = nestedArrayText
    } else if (typeof data?.content === 'string') {
      text = data.content
    } else if (typeof rawContent === 'string') {
      text = rawContent
    }
    return {
      isRecalled: false,
      isSystem: true,
      text: text || '[系统提示]',
      segments: [],
    }
  }

  if (data && (data.title || data.headline || data.thumb || data.cover)) {
    let desc: string | undefined
    if (typeof data.desc === 'string') {
      desc = data.desc
    } else if (typeof data.text === 'string') {
      desc = data.text
    }
    let tag = '分享'
    if (data.bvid || data.source === 5) {
      tag = '视频'
    } else if (msgType === 12) {
      tag = '专栏'
    }
    const card: MessageCard = {
      title: String(data.title || data.headline || data.text || '分享内容'),
      desc,
      cover: toHttps(data.thumb || data.cover || data.pic || ''),
      url: resolveShareUrl(data),
      tag,
    }
    return {
      isRecalled: false,
      isSystem: false,
      text: `[${card.tag}] ${card.title}`,
      segments: [],
      card,
    }
  }

  const fallbackArrayText =
    extractStyledTextArray(rawContent) ||
    (typeof data?.content === 'string' ? extractStyledTextArray(data.content) : null)
  let fallbackText = '[暂不支持的消息类型]'
  if (fallbackArrayText) {
    fallbackText = fallbackArrayText
  } else if (typeof data?.content === 'string') {
    fallbackText = data.content
  } else if (typeof data?.text === 'string') {
    fallbackText = data.text
  }
  return {
    isRecalled: false,
    isSystem: msgType === 10 || msgType === 13 || msgType === 16 || Boolean(fallbackArrayText),
    text: fallbackText,
    segments: fallbackArrayText ? [] : parseTextSegments(fallbackText),
  }
}

export const formatPreviewText = (lastMsg: any, myUid: string): string => {
  if (!lastMsg) {
    return ''
  }
  const isSelf = String(lastMsg.sender_uid ?? '') === myUid
  const parsed = parseRawMessageContent(
    Number(lastMsg.msg_type ?? 0),
    lastMsg.content,
    Number(lastMsg.msg_status ?? 0),
    isSelf,
  )
  return parsed.text.replace(/\s+/g, ' ').trim()
}

export const formatSessionTime = (timestampSeconds: number): string => {
  if (!timestampSeconds) {
    return ''
  }
  const date = new Date(timestampSeconds * 1000)
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  if (sameDay) {
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`
  }
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  if (isYesterday) {
    return '昨天'
  }
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}/${date.getDate()}`
  }
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`
}

export const formatMessageTime = (timestampSeconds: number): string => {
  if (!timestampSeconds) {
    return ''
  }
  const date = new Date(timestampSeconds * 1000)
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const hm = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  if (sameDay) {
    return hm
  }
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日 ${hm}`
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${hm}`
}

export const compareSeqno = (a: string, b: string): number => {
  if (a === b) {
    return 0
  }
  if (a.length !== b.length) {
    return a.length - b.length
  }
  return a < b ? -1 : 1
}

export const mergeAndSortMessages = (
  existing: ChatMessage[],
  incoming: ChatMessage[],
  maxCount: number,
): ChatMessage[] => {
  const byKey = new Map<string, ChatMessage>()
  for (const msg of existing) {
    byKey.set(msg.key, msg)
  }
  for (const msg of incoming) {
    byKey.set(msg.key, msg)
  }
  const merged = Array.from(byKey.values()).sort((a, b) => {
    const seqCmp = compareSeqno(a.seqno, b.seqno)
    if (seqCmp !== 0) {
      return seqCmp
    }
    return a.timestamp - b.timestamp
  })
  if (merged.length > maxCount) {
    return merged.slice(merged.length - maxCount)
  }
  return merged
}
