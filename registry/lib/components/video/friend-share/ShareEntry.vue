<template>
  <button type="button" class="share-btn be-friend-share-entry" @click.stop="$emit('share')">
    <span class="be-friend-share-icon">
      <VIcon icon="mdi-account-multiple" :size="24" />
    </span>
    <span class="share-btn-text">B站好友</span>
  </button>
</template>
<script setup lang="ts">
import { VIcon } from '@/ui'
</script>
