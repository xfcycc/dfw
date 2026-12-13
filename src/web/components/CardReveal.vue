<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { seatName } from '../town/labels';
import { cardEffect } from '../card-summary';
import illustrations from '../card-illustrations.json';
import ContentCard from './ContentCard.vue';
import CardFrame from './CardFrame.vue';
import CharacterPawn from './CharacterPawn.vue';
import Modal from './Modal.vue';
import type { CardReveal } from '../stores/game';
import { useGameStore } from '../stores/game';
const props = defineProps<{ town?: boolean; paused?: boolean; embedded?: boolean; preview?: CardReveal; spectator?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const game = useGameStore();
const reveal = computed(() => props.preview ?? game.cardReveals[0]);
const isItem = computed(() => !!reveal.value?.content.kind || reveal.value?.content.pool === 'card');
const title = computed(() => reveal.value?.mode === 'play' ? '道具发动' : isItem.value ? '获得道具' : reveal.value?.content.pool === 'chance' ? '机会降临' : '财富来敲门');
const dismissLabel = computed(() => props.preview ? '关闭回看' : reveal.value?.mode === 'play' ? '关闭展示' : isItem.value ? '收起卡牌' : '关闭事件');
// 保持原有的揭卡时长。私人补给和历史回看始终等待本人收起。
const duration = computed(() => props.preview ? 0 : props.spectator ? 2000 : isItem.value && reveal.value?.mode === 'draw' ? 0 : 6000);
const actor = computed(() => game.room?.players.find(player => player.name === reveal.value?.actor));
// 只预取当前公开走格事件与队列下一张的插画。图片慢或离线均不推迟出牌和结算。
watch([() => game.room?.motion?.event, () => game.cardReveals[1]?.content, () => props.town], ([event, next, town]) => {
  if (!town) return;
  for (const content of [event, next]) {
    if (!content) continue;
    const url = (illustrations as Record<string, string>)[content.skinId ?? content.id];
    if (url) new Image().src = url;
  }
}, { immediate: true });
const queueLength = computed(() => props.preview ? 1 : game.cardReveals.length);
const viewport = ref<HTMLElement>();
const stage = ref<HTMLElement>();
const cardSize = ref({ width: 0, height: 0, scale: 1 });
const shownKey = ref('');
/** 无入参，仅关闭回看或推进实时展示队列，不执行卡牌效果，无返回值。 */
function dismiss(): void {
  if (props.preview) emit('close');
  else game.dismissCardReveal();
}
/** 输入揭卡标识和暂停状态，观战两秒后收起；玩家事件六秒关闭，新获道具手动收起，无返回值。 */
watch([() => reveal.value?.key, () => props.paused], ([key, paused], _, onCleanup) => {
  if (!key || paused) return;
  shownKey.value = key;
  if (!duration.value) return;
  const timer = setTimeout(() => {
    if (reveal.value?.key === key) game.dismissCardReveal();
  }, duration.value);
  onCleanup(() => clearTimeout(timer));
}, { immediate: true, flush: 'post' });
// 输入展示区与卡面元素，卡面按舞台尺寸等比缩放；右侧提示与收起操作独立排布。
watch([viewport, stage], ([area, card], _, onCleanup) => {
  if (!area || !card) return;
  const panel = area.closest<HTMLElement>('.card-reveal-panel');
  if (!panel) return;
  if (props.town && actor.value) {
    // 抽取和出牌从实际棋子旁飞入。画面外的发动者从相应边缘入场，镜头不必回全图。
    const origin = [...document.querySelectorAll<HTMLElement>('.town .traveler')].find(el => el.dataset.playerId === actor.value?.id);
    if (origin) {
      const at = origin.getBoundingClientRect(), to = area.getBoundingClientRect();
      const stage = panel.getBoundingClientRect();
      const x = Math.max(stage.left, Math.min(stage.right, at.left + at.width / 2));
      const y = Math.max(stage.top, Math.min(stage.bottom, at.top + at.height / 2));
      panel.style.setProperty('--deal-x', (x - to.left - to.width / 2) * panel.clientWidth / (stage.width || 1) + 'px');
      panel.style.setProperty('--deal-y', (y - to.top - to.height / 2) * panel.clientHeight / (stage.height || 1) + 'px');
    }
  }
  const modalVisible = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).some(node => node.getClientRects().length > 0);
  if (!modalVisible) panel.focus({ preventScroll: true });
  /** 无入参，按容器尺寸等比缩放完整卡面并更新占位尺寸，无返回值。 */
  function fitCard(): void {
    if (!area || !card) return;
    if (!area.clientWidth || !area.clientHeight || !card.offsetWidth || !card.offsetHeight) return;
    const scale = Math.min(area.clientWidth / card.offsetWidth, area.clientHeight / card.offsetHeight);
    cardSize.value = { width: card.offsetWidth * scale, height: card.offsetHeight * scale, scale };
  }
  const observer = new ResizeObserver(fitCard);
  observer.observe(area);
  observer.observe(card);
  fitCard();
  onCleanup(() => observer.disconnect());
}, { flush: 'post' });
</script>
<template>
  <component :is="embedded ? 'div' : Modal" v-if="reveal && (shownKey === reveal.key || !paused)" :open="!paused" :title="`${reveal.actor} · ${title}`" hide-heading :mount-to="town ? '#town-stage' : undefined" :panel-class="town ? 'card-reveal-modal town-reveal' : 'card-reveal-modal'" @close="dismiss">
  <section :key="reveal.key" class="card-reveal-panel" @click.self="town && dismiss()" :class="[`reveal-${reveal.content.rarity ?? 'R'}`, { 'card-reveal-split': !embedded, 'card-reveal-embedded': embedded, 'card-draw-reveal': !preview && reveal.mode === 'draw' }]" :style="{ visibility: paused ? 'hidden' : undefined }" :inert="paused" :aria-hidden="paused" :aria-label="`${reveal.actor} · ${title}`" tabindex="-1" @keydown.esc.stop="dismiss">
    <div class="card-reveal-content">
    <div v-if="town" class="reveal-aura" aria-hidden="true"></div>
    <button v-if="!town" class="icon-button card-reveal-close" :aria-label="dismissLabel" @click="dismiss">✕</button>
    <div class="card-reveal-particles" aria-hidden="true"><i v-for="index in 18" :key="index" :style="{ '--x': `${(index * 37) % 100}%`, '--delay': `${(index % 7) * -.4}s` }"></i></div>
    <div ref="viewport" class="card-reveal-viewport" @click="town && dismiss()"><div class="card-reveal-fit" :style="{ width: `${cardSize.width}px`, height: `${cardSize.height}px` }"><div ref="stage" class="card-reveal-stage" :style="{ transform: `scale(${cardSize.scale})` }"><div v-if="!preview && reveal.mode === 'draw'" class="card-draw-back" aria-hidden="true"><CardFrame :rarity="reveal.content.rarity" /><div class="card-surface"><span class="card-back-label">{{ isItem ? '道具卡' : reveal.content.pool === 'chance' ? '机会卡' : '财富卡' }}</span></div></div><ContentCard :content="reveal.content" /></div></div></div>
    <aside class="card-reveal-caption">
    <button v-if="town" class="icon-button card-reveal-close" :aria-label="queueLength > 1 ? '收起并查看下一张' : dismissLabel" @click="dismiss">✕</button>
    <i v-if="town && duration && !paused" class="reveal-progress" aria-hidden="true" :style="{ animationDuration: duration + 'ms' }"></i>
    <div v-if="town" class="card-reveal-heading">
      <p><CharacterPawn v-if="actor" :avatar-id="actor.avatarId" :color="actor.color" />
        <span :title="reveal.actor">{{ actor ? seatName(actor) : reveal.actor }}</span><b>{{ preview ? '卡牌回看' : title }}</b></p>
      <h3>{{ reveal.content.name ?? title }}</h3>
      <div class="town-card-effect">{{ cardEffect(reveal.content) || reveal.content.description }}</div>
    </div>
    <div v-else class="card-reveal-heading"><h3>{{ title }}</h3><p>{{ `${reveal.actor}${reveal.mode === 'play' ? ' 使用了这张道具' : ' 抽到了这张卡'}` }}</p></div>
    <div v-if="!embedded || isItem || preview" class="card-reveal-footer"><button class="button primary" @click="dismiss">{{ queueLength > 1 ? `下一张 · 还有 ${queueLength - 1} 张` : `${dismissLabel} →` }}</button></div>
    </aside>
    </div>
  </section>
  </component>
</template>
