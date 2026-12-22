import { playerAgent } from '@/components/video/player-agent'
import { defineComponentMetadata } from '@/components/define'
import { select } from '@/core/spin-query'
import { Toast } from '@/core/toast'
import { mountVueComponent } from '@/core/utils'
import { getShareVideoLink } from '../share-video-link'

const entry = async () => {
  const { default: ShareEntry } = await import('./ShareEntry.vue')
  const { default: FriendPicker } = await import('./FriendPicker.vue')
  const button = mountVueComponent(ShareEntry)
  let picker: Vue & { open: (content: string, timestampContent: string) => Promise<void> }
  button.$on('share', async () => {
    try {
      const title = document.querySelector('#viewbox_report h1')?.textContent?.trim()
      if (!title) {
        throw new Error('无法读取视频标题')
      }
      const content = `【${title}】\n${getShareVideoLink()}`
      const video = playerAgent.query.video.element.sync() as HTMLVideoElement | null
      const timestampContent =
        video && Number.isFinite(video.currentTime)
          ? `【${title}】\n${getShareVideoLink(video.currentTime)}`
          : ''
      if (!picker) {
        picker = mountVueComponent(FriendPicker)
        document.body.appendChild(picker.$el)
      }
      await picker.open(content, timestampContent)
    } catch (error) {
      Toast.error(String(error), 'B 站好友快捷分享')
    }
  })

  let pending = false
  const insert = async () => {
    if (pending) {
      return
    }
    pending = true
    try {
      const embed = await select<HTMLElement>(
        '.video-share-popover .share-btns #share-btn-iframe',
        {
          maxRetry: 10,
          queryInterval: 100,
        },
      )
      if (embed && embed.nextElementSibling !== button.$el) {
        embed.insertAdjacentElement('afterend', button.$el)
      }
    } finally {
      pending = false
    }
  }

  const onTrigger = (event: Event) => {
    if (event.target instanceof Element && event.target.closest('#share-btn-outer')) {
      insert()
    }
  }
  document.addEventListener('pointerover', onTrigger, true)
  document.addEventListener('focusin', onTrigger, true)
  document.addEventListener('click', onTrigger, true)
  if (document.querySelector('.video-share-popover .share-btns')) {
    insert()
  }
}

export const component = defineComponentMetadata({
  name: 'videoFriendShare',
  displayName: 'B 站好友快捷分享',
  entry,
  urlInclude: ['//www.bilibili.com/video/'],
  tags: [componentsTags.video],
  author: {
    name: 'Quiet-of-far',
    link: 'https://github.com/Quiet-of-far',
  },
  instantStyles: [{ name: 'video-friend-share', style: () => import('./style.scss') }],
})
