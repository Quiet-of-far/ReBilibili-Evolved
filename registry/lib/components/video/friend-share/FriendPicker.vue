<template>
  <dialog ref="dialog" class="be-friend-share-dialog" @cancel="handleCancel">
    <header>
      <h3>分享给 B 站好友</h3>
      <VButton icon title="关闭" :disabled="sending" @click="close">
        <VIcon icon="mdi-close" :size="20" />
      </VButton>
    </header>
    <p class="message">{{ message }}</p>
    <label class="timestamp-option">
      <input v-model="useTimestamp" type="checkbox" :disabled="sending || !timestampMessage" />
      分享空降链接（含当前播放时间）
    </label>
    <TextBox v-model="query" placeholder="搜索好友昵称" />
    <div v-if="loading" class="status">正在获取互关好友…</div>
    <div v-else-if="error" class="status" role="alert">{{ error }}</div>
    <div v-else class="friend-list">
      <div v-for="group in friendGroups" :key="group.name" class="friend-group">
        <button
          v-if="group.name === 'others'"
          type="button"
          class="friend-group-toggle"
          :aria-expanded="showOthers"
          @click="showOthers = !showOthers"
        >
          <VIcon :icon="showOthers ? 'mdi-chevron-down' : 'mdi-chevron-right'" :size="18" />
          未分享过的好友（{{ group.friends.length }}）
        </button>
        <div v-if="group.name === 'recent' || showOthers">
          <label v-for="friend in group.friends" :key="friend.mid">
            <input v-model="selected" type="radio" :value="friend.mid" :disabled="sending" />
            <span>{{ friend.uname }}</span>
            <small>UID {{ friend.mid }}</small>
          </label>
        </div>
      </div>
      <div v-if="!filteredFriends.length" class="status">没有匹配的互关好友</div>
    </div>
    <footer>
      <span role="status">{{ feedback || (recipient ? `发送给 ${recipient.uname}` : '') }}</span>
      <VButton :disabled="sending || loading || !selected" type="primary" @click="send">
        {{ sending ? '发送中…' : '发送' }}
      </VButton>
    </footer>
  </dialog>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { TextBox, VButton, VIcon } from '@/ui'
import { getUID } from '@/core/utils'
import { Toast } from '@/core/toast'
import { Friend, getFriends, sendVideoMessage } from './api'
import { readRecentFriends, recordRecentFriend } from './recent'

const dialog = ref<HTMLDialogElement>()
const plainMessage = ref('')
const timestampMessage = ref('')
const useTimestamp = ref(false)
const message = computed(() => (useTimestamp.value ? timestampMessage.value : plainMessage.value))
const recent = ref<number[]>([])
const showOthers = ref(false)
const query = ref('')
const friends = ref<Friend[]>([])
const selected = ref<number>()
const loading = ref(false)
const sending = ref(false)
const error = ref('')
const feedback = ref('')
const recipient = computed(() => friends.value.find(friend => friend.mid === selected.value))
let uid = ''
let generation = 0
const filteredFriends = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  const ranks = new Map(recent.value.map((mid, index) => [mid, index]))
  return friends.value
    .filter(friend => friend.uname.toLowerCase().includes(keyword))
    .sort(
      (a, b) =>
        (ranks.get(a.mid) ?? recent.value.length) - (ranks.get(b.mid) ?? recent.value.length),
    )
})

const friendGroups = computed(() => {
  const recentIds = new Set(recent.value)
  return [
    { name: 'recent', friends: filteredFriends.value.filter(friend => recentIds.has(friend.mid)) },
    { name: 'others', friends: filteredFriends.value.filter(friend => !recentIds.has(friend.mid)) },
  ]
})

const open = async (content: string, timestampContent: string) => {
  if (dialog.value.open) {
    return
  }
  uid = getUID()
  plainMessage.value = content
  timestampMessage.value = timestampContent
  useTimestamp.value = false
  showOthers.value = false
  recent.value = readRecentFriends(uid)
  query.value = ''
  friends.value = []
  selected.value = undefined
  feedback.value = ''
  error.value = ''
  loading.value = Boolean(uid)
  const current = ++generation
  dialog.value.showModal()
  if (!uid) {
    error.value = '请先登录 B 站'
    return
  }
  try {
    const entries = await getFriends(uid)
    if (generation === current) {
      friends.value = entries
    }
  } catch (reason) {
    if (generation === current) {
      error.value = String(reason)
    }
  } finally {
    if (generation === current) {
      loading.value = false
    }
  }
}

const close = () => {
  if (!sending.value) {
    generation++
    dialog.value.close()
  }
}
const handleCancel = (event: Event) => {
  event.preventDefault()
  close()
}

const send = async () => {
  if (sending.value || !recipient.value) {
    return
  }
  sending.value = true
  feedback.value = ''
  try {
    const { mid, uname } = recipient.value
    await sendVideoMessage(uid, mid, message.value)
    recent.value = recordRecentFriend(uid, mid)
    selected.value = undefined
    sending.value = false
    close()
    Toast.success(`已分享给${lodash.escape(uname)}`, '', 3000)
  } catch (reason) {
    feedback.value = String(reason)
  } finally {
    sending.value = false
  }
}

defineExpose({ open })
</script>
