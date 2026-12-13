<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue';
import type { BuildingSeries, Tile } from '../../shared/types';
import { townView } from '../town/preference';
import { imageUrl } from '../image-assets';
const props = defineProps<{ level: number; series?: BuildingSeries | null; mortgaged?: boolean; tile?: Tile; ownerColor?: string }>();
const town = inject(townView, undefined);
const variant = computed(() => props.level > 0 && props.series && props.series !== 'classic' ? props.series : null);
const original = imageUrl('/images/board/property-levels.png');
const source = computed(() => variant.value
  ? new URL(`../assets/properties/${variant.value}-${props.level}.webp`, import.meta.url).href
  : original);
const target = ref<HTMLCanvasElement>();
const failed = ref(false);
const model = computed(() => town?.value && props.tile && !failed.value);
// 交易与排名里可能有整屏以外的地产，只绘制进入视口的地块。同步其他对局信息时保留原画布。
const appearance = computed(() => {
  const t = props.tile;
  return t && [t.id, t.type, t.district, t.level, t.buildingSeries, t.activityKind, t.ownerId, props.ownerColor,
    t.mortgaged, t.kamuiTurns, t.zeroCasterId, t.portalTileId, t.treasure, t.demolitionShield].join('/');
});
watch(target, (canvas, _, onCleanup) => {
  if (!canvas) return;
  let cancel: (() => void) | undefined;
  const visible = new IntersectionObserver(async entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    visible.disconnect();
    const { picture } = await import('../town/pictures');
    if (canvas === target.value && props.tile) {
      cancel = picture(canvas, props.tile, props.ownerColor, () => { failed.value = true; });
    }
  });
  visible.observe(canvas);
  onCleanup(() => { visible.disconnect(); cancel?.(); });
}, { flush: 'post' });
</script>
<template>
  <span class="property-art" :class="[`level-${level}`, { mortgaged, variant }]" :style="model ? undefined : { backgroundImage: `url(${source})` }" aria-hidden="true">
    <canvas v-if="model" :key="appearance" ref="target" />
  </span>
</template>
<style scoped>
.property-art { display: block; width: 80px; aspect-ratio: 1; flex-shrink: 0; background-position: 0 0; background-size: 200% 200%; background-repeat: no-repeat; }
.property-art.level-1 { background-position: 100% 0; }
.property-art.level-2 { background-position: 0 100%; }
.property-art.level-3 { background-position: 100% 100%; }
.property-art.variant { background-position: center; background-size: contain; }
.property-art.mortgaged { filter: grayscale(.8); opacity: .65; }
.property-art canvas { display: block; width: 100%; height: 100%; pointer-events: none; object-fit: contain; }
</style>
