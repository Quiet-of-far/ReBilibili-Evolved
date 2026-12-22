import { bilibiliApi, getJsonWithCredentials } from '@/core/ajax'
import { getCsrf, getUID } from '@/core/utils'

export interface Friend {
  mid: number
  uname: string
  attribute: number
}

export const getFriends = async (uid: string) => {
  const friends: Friend[] = []
  const size = 50
  for (let page = 1; ; page++) {
    const params = new URLSearchParams({ vmid: uid, pn: String(page), ps: String(size) })
    const { list, total } = await bilibiliApi<{ list: Friend[] | null; total: number }>(
      getJsonWithCredentials(`https://api.bilibili.com/x/relation/followings?${params}`),
      '获取好友失败',
      false,
    )
    friends.push(...(list ?? []).filter(friend => friend.attribute === 6))
    if (!list?.length || page * size >= total) {
      return lodash.uniqBy(friends, friend => friend.mid)
    }
  }
}

interface MessageResponse {
  code: number
  message?: string
  data?: unknown
}

interface NativeRequestChain {
  with(name: string, options: { active: boolean }): NativeRequestChain
}

interface NativeRequestLibrary {
  request(options: {
    baseURL: string
    url: string
    method: string
    params: Record<string, string>
    data: Record<string, string>
    headers: Record<string, string>
    chainProxy: (chain: NativeRequestChain) => NativeRequestChain
  }): Promise<MessageResponse>
}

let libraryPromise: Promise<NativeRequestLibrary> | undefined
let deviceId: string | undefined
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
        resolve(unsafeWindow.Unios)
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

export const sendVideoMessage = async (uid: string, receiver: number, content: string) => {
  const csrf = getCsrf()
  if (!csrf || !uid || getUID() !== uid) {
    throw new Error('登录状态已变化，请重新打开分享面板')
  }
  const request = await getNativeRequest()
  if (getUID() !== uid || getCsrf() !== csrf) {
    throw new Error('登录状态已变化，请重新打开分享面板')
  }
  deviceId ??= crypto.randomUUID().toUpperCase()
  const response = await request.request({
    baseURL: 'https://api.vc.bilibili.com',
    url: '/web_im/v1/web_im/send_msg',
    method: 'POST',
    params: {
      w_sender_uid: uid,
      w_receiver_id: String(receiver),
      w_dev_id: deviceId,
    },
    data: {
      'msg[sender_uid]': uid,
      'msg[receiver_id]': String(receiver),
      'msg[receiver_type]': '1',
      'msg[msg_type]': '1',
      'msg[msg_status]': '0',
      'msg[content]': JSON.stringify({ content }),
      'msg[dev_id]': deviceId,
      'msg[timestamp]': String(Math.floor(Date.now() / 1000)),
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
    throw new Error(response.message || `发送私信失败 (${response.code})`)
  }
}
