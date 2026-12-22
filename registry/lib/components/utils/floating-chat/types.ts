export interface UserCard {
  mid: string
  name: string
  face: string
}

export interface EmoteItem {
  text: string
  url: string
  size?: number
}

export interface EmotePack {
  id: number
  name: string
  url: string
  emotes: EmoteItem[]
}

export interface TextSegment {
  type: 'text' | 'link' | 'emote'
  content: string
  href?: string
  url?: string
  size?: number
}

export interface MessageCard {
  title: string
  desc?: string
  cover?: string
  url?: string
  tag?: string
}

export interface ChatMessage {
  key: string
  seqno: string
  senderUid: string
  msgType: number
  timestamp: number
  isRecalled: boolean
  isSystem: boolean
  text: string
  segments: TextSegment[]
  imageUrl?: string
  imageWidth?: number
  imageHeight?: number
  card?: MessageCard
}

export interface ChatSession {
  talkerId: string
  sessionType: number
  unreadCount: number
  sessionTs: number
  maxSeqno: string
  previewText: string
  user?: UserCard
}

export interface SessionListResult {
  sessions: ChatSession[]
  hasMore: boolean
  lastTs: number
}

export interface SessionMessagesResult {
  messages: ChatMessage[]
  hasMore: boolean
  minSeqno: string
  maxSeqno: string
}

export interface FloatingChatOptions {
  panelWidth: number
  panelHeight: number
  enterToSend: boolean
  pollIntervalSeconds: number
}
