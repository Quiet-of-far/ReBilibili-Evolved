const storageKey = (uid: string) => `be.videoFriendShare.recent.${uid}`

export const readRecentFriends = (uid: string): number[] => {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey(uid)) ?? '[]')
    return Array.isArray(value) ? value.filter(Number.isSafeInteger) : []
  } catch {
    return []
  }
}

export const recordRecentFriend = (uid: string, mid: number) => {
  const recent = [mid, ...readRecentFriends(uid).filter(id => id !== mid)]
  try {
    localStorage.setItem(storageKey(uid), JSON.stringify(recent))
  } catch {
    // Storage can be disabled; sending has already succeeded.
  }
  return recent
}
