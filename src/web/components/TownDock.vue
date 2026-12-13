<script setup lang="ts">
import { computed } from 'vue';
import DiceFace from './DiceFace.vue';

const props = defineProps<{
  mobile: boolean; owned: number; cards: number; roll: boolean; end: boolean;
  trade: boolean; pendingTrade: boolean; skip: boolean; bankrupt: boolean; finished: boolean;
  phase: string; decision: boolean; resume?: string; waiting: string; host: boolean; busy: boolean; showHand: boolean;
}>();
const emit = defineEmits<{
  assets: []; trade: []; more: []; cards: []; ranking: []; restart: []; roll: []; end: []; decide: [];
}>();
const manage = computed(() => props.end || props.phase === 'manage' && !props.decision);
const label = computed(() => {
  if (props.decision) return props.resume ?? '继续处理';
  if (props.end) return '结束行动';
  if (props.roll) return props.skip ? '跳过移动' : '掷骰子';
  return props.waiting;
});
/** 无入参，依照原工作台的可操作状态派发唯一动作，不预判掷骰结果，无返回值。 */
function act(): void {
  if (props.decision) emit('decide');
  else if (props.end) emit('end');
  else if (props.roll) emit('roll');
}
</script>
<template>
  <nav class="town-dock" aria-label="回合操作" :class="{ portable: mobile }">
    <button v-if="mobile" type="button" aria-haspopup="dialog" @click="emit('more')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect v-for="i in 4" :key="i" :x="3 + (i % 2) * 10" :y="i < 3 ? 3 : 13" width="7" height="7" rx="2"/></svg>
      更多<i v-if="pendingTrade" />
    </button>
    <button v-else type="button" :aria-label="'我的资产，' + owned + ' 处地产'" @click="emit('assets')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9M16 6V4h3v5"/></svg>
      资产
    </button>
    <button v-if="!showHand && (mobile || !finished || !host)" type="button" @click="emit('ranking')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 20V10h6v10m0 0V4h8v16m0 0v-7h6v7H2"/></svg>
      资产排行
    </button>
    <button v-else-if="mobile" type="button" aria-haspopup="dialog" :aria-label="'手牌 ' + cards" @click="emit('cards')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 5-5 1 3 15 5-1M8 5l12-2 2 15-12 2z"/><path d="m15 8-2 4 3 2 2-3z"/></svg>
      手牌<b>{{ cards }}</b>
    </button>
    <button v-else-if="!bankrupt && !finished" type="button" :disabled="!trade" @click="emit('trade')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h17l-4-4M21 16H4l4 4"/></svg>
      交易<i v-if="pendingTrade" />
    </button>
    <button v-if="finished && host" type="button" class="town-primary" :disabled="busy" @click="emit('restart')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3v6h6M4 9a8.5 8.5 0 1 1 0 6"/></svg>
      再来一局
    </button>
    <button v-else-if="!bankrupt && !finished" type="button" class="town-primary" :class="{ manage }"
      :data-dice-roll="!manage && !decision ? '' : undefined" :disabled="!roll && !end && !decision" @click="act">
      <DiceFace v-if="!manage && !decision" :value="5" aria-hidden="true" />
      <svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21V4c6-5 10 4 16 0v10c-6 4-10-5-16 0"/></svg>
      <span>{{ label }}</span>
    </button>
  </nav>
</template>
<style scoped>
.town-dock {
  flex: none; display: flex; align-items: stretch; gap: 9px; min-width: 0;
  padding: 2px 0 5px; height: 68px;
}
.town-dock button {
  display: flex; align-items: center; justify-content: center; gap: 3px; position: relative;
  flex: 1; min-width: 0; flex-direction: column; border-radius: 17px; font-size: 12px; font-weight: 800;
  background: linear-gradient(#fffef7,#f4e9ce); color: #3a5f64; border: 1px solid #d7c8a4;
  box-shadow: 0 3px #c2ac83, 0 5px 6px #24484216; transition: transform .14s, filter .14s;
  touch-action: manipulation;
}
.town-dock svg { width: 23px; height: 23px; fill: none; stroke: currentColor; stroke-width: 2.1; stroke-linecap: round; stroke-linejoin: round; }
.town-dock button:enabled:hover { transform: translateY(-2px); filter: brightness(1.04); }
.town-dock button:enabled:active { transform: translateY(3px); box-shadow: none; }
.town-dock .town-primary {
  flex: 2.9; flex-direction: row; gap: 12px; border-color: #df971e;
  background: linear-gradient(#ffdc69,#ffb428); box-shadow: inset 0 3px #ffed99, 0 4px #c77818, 0 8px 13px #d9932838;
  color: #633810; font-size: 20px; font-weight: 900; letter-spacing: .05em; text-shadow: 0 1px #fff6;
}
.town-primary .die { margin: 0; width: 32px; height: 32px; padding: 5px; gap: 3px; border-radius: 9px; border: 1px solid #fef5c7; background: #fffef1; box-shadow: 0 3px #c98127, 0 5px 6px #98431b55; transform: none; transition: transform .16s; }
.town-primary :deep(.filled) { background: #db5729; }
.town-primary:enabled:hover .die { transform: translateY(-2px); }
.town-primary.manage { background: linear-gradient(#59cbb0,#159783); color: #fff; border-color: #167d70; box-shadow: inset 0 3px #98ead1, 0 4px #15675c; text-shadow: 0 1px #164c43; }
.town-dock button:disabled { opacity: 1; color: #768789; background: #dae3df; border-color: #c6d3cb; box-shadow: 0 3px #b6c5be; font-size: 13px; }
.town-dock button:disabled .die, .town-dock button:disabled svg { display: none; }
.town-dock b, .town-dock i { position: absolute; right: 3px; top: 1px; font-size: 11px; font-style: normal; color: #fff; background: #d95f40; min-width: 18px; padding: 2px; border-radius: 12px; }
.town-dock i { min-width: 10px; height: 10px; }
@media (max-height: 680px) {
  .town-dock { height: 56px; }
  .town-dock svg { width: 18px; height: 18px; }
  .town-dock .town-primary { font-size: 16px; }
}
</style>
