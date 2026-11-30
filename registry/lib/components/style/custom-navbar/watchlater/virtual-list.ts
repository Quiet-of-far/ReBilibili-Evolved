// 跟卡片的 85px 高度和 12px 下边距保持一致。
const rowHeight = 97
const overscan = 3
// 弹层最高 600px，多留一行覆盖滚动时部分可见的卡片。
const windowRows = 8 + overscan * 2

export const getWatchlaterWindow = (count: number, scrollTop: number) => {
  const firstVisible = Math.floor(scrollTop / rowHeight)
  const start = Math.max(0, Math.min(firstVisible - overscan, count - windowRows))
  const end = Math.min(count, start + windowRows)
  return { start, end, before: start * rowHeight, after: (count - end) * rowHeight }
}
