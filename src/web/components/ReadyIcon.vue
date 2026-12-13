<script setup lang="ts">
import { imageUrl } from '../image-assets';
import { computed, inject } from 'vue';
import { townView } from '../town/preference';
import BrickIcon from './BrickIcon.vue';
const town = inject(townView, undefined);
const props = defineProps<{ ready: boolean; offline?: boolean }>();
const source = imageUrl('/images/actions/ready-status.png');
const label = computed(() => props.offline ? '暂时离线' : props.ready ? '已准备' : '未准备');
const viewBox = computed(() => props.ready && !props.offline ? '120 130 744 655' : '998 130 664 655');
</script>
<template>
  <span v-if="town && ready && !offline" class="ready-icon" role="img" :aria-label="label"><BrickIcon name="ready" /></span>
  <svg v-else class="ready-icon" :class="{ offline }" :viewBox="viewBox" role="img" :aria-label="label">
    <title>{{ label }}</title>
    <image :href="source" width="1774" height="887" />
  </svg>
</template>
<style scoped>
.ready-icon { display: block; width: 26px; height: 26px; overflow: hidden; pointer-events: none; }
.ready-icon .brick-icon { width: 100%; height: 100%; }
.ready-icon.offline { filter: grayscale(1); opacity: .45; }
</style>
