/** 由播放页的当前视频和分 P 生成纯净链接。 */
export const getShareVideoLink = (time?: number) => {
  const currentUrl = new URL(location.href)
  const videoId = currentUrl.pathname.match(/^\/video\/(BV[\da-zA-Z]+|av\d+)(?:\/|$)/)?.[1]
  if (!videoId) {
    throw new Error('无法识别当前视频')
  }

  const url = new URL(`https://www.bilibili.com/video/${videoId}/`)
  const page = Number(unsafeWindow.pageno || currentUrl.searchParams.get('p') || 1)
  if (Number.isSafeInteger(page) && page > 1) {
    url.searchParams.set('p', String(page))
  }
  if (time !== undefined) {
    if (!Number.isFinite(time) || time < 0) {
      throw new Error('无法读取当前播放时间')
    }
    const seconds = Math.floor(time)
    url.searchParams.set('t', String(seconds))
    url.searchParams.set('start_progress', String(seconds * 1000))
  }
  return url.href
}
