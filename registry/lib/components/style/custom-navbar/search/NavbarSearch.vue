<template>
  <div class="custom-navbar-search">
    <LaunchBar ref="launchBar"></LaunchBar>
    <button
      class="clear-search"
      type="button"
      title="清空搜索框"
      aria-label="清空搜索框"
      @mousedown.prevent
      @click="clearInput"
    >
      <VIcon icon="mdi-close" :size="16"></VIcon>
    </button>
  </div>
</template>
<script lang="ts">
import LaunchBar from '@/components/launch-bar/LaunchBar.vue'
import { VIcon } from '@/ui'

export default Vue.extend({
  components: {
    LaunchBar,
    VIcon,
  },
  methods: {
    clearInput() {
      const launchBar = this.$refs.launchBar as InstanceType<typeof LaunchBar>
      const { input } = launchBar
      input.value = ''
      input.focus()
      input.dispatchEvent(new Event('input', { bubbles: true }))
    },
  },
})
</script>
<style lang="scss">
.custom-navbar {
  // transparent mode / no fill
  .custom-navbar-search .launch-bar {
    --color: var(--custom-navbar-foreground);
    background-color: #000a;
    opacity: 0.5;
    transition: opacity 0.2s ease-out;
    padding: 2px var(--search-padding);
    border-radius: 8px;

    &:hover,
    &:focus-within {
      opacity: 1;
    }
    .input-area .launch-bar-form .input {
      padding: 8px 6px;
      padding-inline-end: var(--search-button-width);
      width: var(--navbar-search-width);
      min-width: calc(6px + var(--search-button-width));
    }
    .input-area .launch-bar-form .submit {
      flex: 0 0 var(--search-button-width);
    }
  }

  // normal mode
  &:not(.transparent) {
    .custom-navbar-search .launch-bar {
      background-color: #8883;
    }
  }

  // fill mode
  &.fill:not(.transparent) {
    .custom-navbar-search .launch-bar {
      background-color: #0002;
    }
  }
}
.custom-navbar-search {
  --search-button-width: 28px;
  --search-padding: 6px;
  align-self: center;
  display: flex;
  position: relative;

  .clear-search {
    position: absolute;
    z-index: 1;
    inset-inline-end: calc(var(--search-padding) + var(--search-button-width));
    top: 50%;
    transform: translateY(-50%);
    display: grid;
    place-items: center;
    width: var(--search-button-width);
    height: var(--search-button-width);
    padding: 0;
    color: inherit;
    background: transparent;
    border: none;
    border-radius: 4px;
    cursor: pointer;
    &:hover {
      background-color: #8883;
    }
    &:focus-visible {
      box-shadow: inset 0 0 0 1px currentColor;
    }
  }
  &:has(.launch-bar .input:placeholder-shown) .clear-search {
    visibility: hidden;
  }
}
</style>
