<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import type { BoardEffect, BoardEffectTile, ItemKind, PublicRoomState, Tile } from '../../shared/types';
import { ITEMS } from '../../shared/rules';
import Board from '../components/Board.vue';
import EffectSprite from '../components/EffectSprite.vue';
import CardReveal from '../components/CardReveal.vue';
import HandSlots from '../components/HandSlots.vue';
import ThemedSelect from '../components/ThemedSelect.vue';
import { useGameStore } from '../stores/game';
import { effectSpriteKind } from '../effect-sprites';
import { BOARD_EFFECTS, boardEffectDuration, boardEffectLabel } from '../board-effect-presentation';
import UrSpellPreview from '../components/UrSpellPreview.vue';
import FullSpellPreview from '../components/FullSpellPreview.vue';
import { FULL_CARD_SPELLS } from '../full-card-spells';
import { REGULAR_SPELL_SAMPLES } from '../regular-spell-preview';
import { diceRoute, venueNames } from '../town/diceRoutes';

const sample = new URLSearchParams(location.search).get('sample');
const previewMode = ref<'all' | 'ur' | 'regular' | 'generic' | 'town'>(sample === 'town' || sample === 'all' || sample === 'regular' ? sample : 'ur');
const town = computed(() => previewMode.value === 'town');
const kinds = Object.keys(BOARD_EFFECTS) as BoardEffect['kind'][];
const search = ref('');
const visibleKinds = computed(() => kinds.filter(kind => `${BOARD_EFFECTS[kind].label} ${BOARD_EFFECTS[kind].description}`.includes(search.value.trim())));
const selected = ref<BoardEffect['kind']>('blackhole');
// 皮肤只决定演出，预览的目标和结果沿用下方各类固定局面。
const examples: Record<string, BoardEffect['kind']> = {
  card_journey_kite_cloud: 'movement', card_dora_takecopter: 'movement', card_dora_anywhere_door: 'movement',
  card_tactic_retreat_best: 'movement', card_meme_reverse_parking: 'movement', chance_banana_peel: 'movement',
  card_jojo_time_stop: 'spell', card_watermargin_shiqian: 'steal', card_wow_sap: 'rest',
  card_eva_at_field: 'shield', card_naruto_triple_rashomon: 'shield', card_meme_groupon: 'halfPayment',
  card_journey_golden_staff: 'demolish', card_onepunch_serious_punch: 'demolish', card_naruto_kamui: 'kamui',
  card_naruto_wood_houses: 'upgrade', fortune_construction_frenzy: 'upgrade', fortune_three_little_pigs: 'upgrade',
  fortune_parking_tornado: 'tornado', fortune_chest_gold_drop: 'income', chance_onepiece_room_shuffle: 'shuffle', card_crossover_fusion: 'spell',
};
const sampleCards = FULL_CARD_SPELLS.filter(card => examples[card.skinId]);
const sampleOptions = [{ label: '按卡名预览', value: '', disabled: true }, ...sampleCards.map(card => ({ label: card.name, value: card.skinId }))];
const selectedSkin = ref('');
const sampleCard = computed(() => town.value ? sampleCards.find(card => card.skinId === selectedSkin.value) : undefined);
const playing = ref(false);
const completed = ref(false);
const epoch = ref(0);
const demoGame = Math.random().toString(36).slice(2);
const game = useGameStore();
const waitingForNotice = ref(false);
const records = ref<string[]>([]);
/** 输入是否试掷，返回独立演示局面。试掷时清空示例卡的路障和其他地块标记。 */
function initialRoom(roll = false): PublicRoomState {
  const names = ['阿洛', '小桃', '阿岚', '暖暖'];
  const colors = ['#739d81', '#d8978b', '#809fc1', '#c4a15e'];
  const board: Tile[] = Array.from({ length: 24 }, (_, id) => ({ id, type: id === 0 ? 'start' : 'property', name: id === 0 ? '起点' : id === 3 ? '梧桐公馆' : id === 9 ? '云朵商店' : id === 15 ? '晚风小筑' : `花园街 ${id}`, district: Math.floor(id / 6), price: 2000, ownerId: id === 0 ? null : `preview-${id % 4}`, level: id === 0 ? 0 : id === 9 ? 3 : 2, mortgaged: false, barrier: false, demolitionShield: false, treasure: false, concertStacks: 0, meteorCharges: 0, kamuiCasterId: null, kamuiTurns: 0, kamuiAppliedTurn: 0 }));
  const kind = roll ? undefined : selected.value;
  if (kind && sampleCard.value && !selectedSkin.value.startsWith('card_')) {
    const fortune = selectedSkin.value.startsWith('fortune_');
    Object.assign(board[1], { type: fortune ? 'fortune' : 'chance', name: fortune ? '财富' : '机会', level: 0, ownerId: null });
  }
  if (town.value && kind === 'supply') Object.assign(board[1], { type: 'supply', name: '补给站', level: 0, ownerId: null });
  const target = board[3]!;
  if (town.value && (kind === 'shield' || kind === 'upgrade')) target.ownerId = 'preview-0';
  const positions = [1, !roll && town.value && selectedSkin.value === 'card_wow_sap' ? 4 : 7, 13, 19];
  if (town.value && (kind === 'barrierHit' || kind === 'treasureClaim' || kind === 'concertRent')) positions[0] = target.id;
  if (town.value && kind === 'payment') {
    target.ownerId = 'preview-1';
    target.level = 1;
    positions[0] = positions[1] = target.id;
  }
  if (kind === 'blackhole') Object.assign(target, { barrier: true, demolitionShield: true, treasure: true, concertStacks: 2, meteorCharges: 1 });
  if (kind === 'kamuiRelease') Object.assign(target, { kamuiCasterId: 'preview-0', kamuiTurns: 1, treasure: true, concertStacks: 1 });
  if (kind === 'tornado') board[15]!.demolitionShield = true;
  if (kind === 'barrierHit') target.barrier = true;
  if (kind === 'shieldBlock') target.demolitionShield = true;
  if (kind === 'treasureClaim') target.treasure = true;
  if (kind === 'concertRent') target.concertStacks = 2;
  if (kind === 'talent') { target.ownerId = null; target.level = 0; }
  return { roomId: 'animation-preview', code: 'PREVIEW', version: 1, status: 'playing', hostId: 'preview-0', gameId: demoGame,
    players: names.map((name, index) => ({ id: `preview-${index}`, name, color: colors[index]!, avatarId: ['explorer', 'cat', 'wizard', 'bunny'][index], cash: 12000, position: positions[index]!, ready: true, online: true, bankrupt: false, skipTurns: 0, jailed: false, eliminationOrder: null })),
    board, turnOrder: names.map((_, index) => `preview-${index}`), turnIndex: 0, turnNumber: 1, phase: 'pre_roll', pending: null, tradePending: false, pausedReason: null, dice: null, motion: null, winnerId: null, logs: [] };
}
const room = ref(initialRoom());
let sequence = 0, trials = 0, sceneTurn = 0;
const series = ref(0);
const throwing = computed(() => town.value && room.value.motion?.dice != null);
const itinerary = computed(() => {
  const { from, to } = diceRoute(demoGame, room.value.turnNumber);
  return [venueNames[from], to && venueNames[to], '草地'].filter(Boolean).join(' → ');
});
const cashCaptions = {
  income: '阿洛获得 ¥600，金币落到角色手边。',
  payment: '阿洛向小桃支付 ¥600，结算后金币从付款人飞向收款人。',
  fee: '本次费用尚未支付，游戏会先开放付款或防御选择，余额暂时不变。',
};
/** 输入演出类型，返回持续时间或即时结算的提示。 */
function durationText(kind: BoardEffect['kind']): string {
  const duration = boardEffectDuration(kind);
  if (duration) return (duration / 1000).toFixed(1) + ' 秒';
  return town.value ? kind === 'fee' ? '待支付' : '即时结算' : '无特效';
}
/** 输入地产，返回动画协议使用的外观副本，不包含资产归属和余额。 */
function appearance(tile: Tile): BoardEffectTile {
  const { id, ownerId, level, barrier, demolitionShield, treasure, concertStacks, meteorCharges, kamuiCasterId, kamuiTurns, kamuiAppliedTurn } = tile;
  return { id, ownerId, level, barrier, demolitionShield, treasure, concertStacks, meteorCharges, kamuiCasterId, kamuiTurns, kamuiAppliedTurn };
}
/** 无入参，返回选中效果的固定演示事实，实际对局仍由服务端提供事实。 */
function sampleEffect(): BoardEffect {
  const kind = selected.value;
  const effect: BoardEffect = { kind, playerIds: ['preview-0'], moves: [], beforeTiles: [], afterTiles: [] };
  const positions = room.value.players.map(player => player.position);
  const destinations = kind === 'swap' ? [7, 1, 13, 19] : kind === 'swapAny' ? [1, 13, 7, 19] : kind === 'shuffle' ? [13, 19, 7, 1] : [1, 1, 1, 1];
  if (['swap', 'swapAny', 'shuffle', 'gravity'].includes(kind)) {
    effect.moves = room.value.players.flatMap((player, index) => positions[index] === destinations[index] ? [] : [{ playerId: player.id, from: player.position, to: destinations[index]! }]);
  } else if (['kamui', 'kamuiRelease', 'blackhole', 'meteor', 'tornado', 'barrier', 'barrierHit', 'demolish', 'shield', 'shieldBlock', 'stoneGuard', 'upgrade', 'exchange', 'talent', 'treasure', 'treasureClaim', 'concert', 'concertRent'].includes(kind)) {
    const ids = ['meteor', 'tornado', 'concert', 'stoneGuard'].includes(kind) ? [3, 9, 15] : [3];
    effect.beforeTiles = ids.map(id => appearance(room.value.board[id]!));
    effect.afterTiles = effect.beforeTiles.map(tile => {
      switch (kind) {
        case 'kamui': return { ...tile, kamuiCasterId: 'preview-0', kamuiTurns: 3, kamuiAppliedTurn: 1 };
        case 'kamuiRelease': return { ...tile, kamuiCasterId: null, kamuiTurns: 0 };
        case 'blackhole': return { ...tile, barrier: false, demolitionShield: false, treasure: false, concertStacks: 0, meteorCharges: 0 };
        case 'meteor': return { ...tile, meteorCharges: (tile.meteorCharges ?? 0) + 1 };
        case 'tornado': return { ...tile, level: tile.demolitionShield ? tile.level : tile.level - 1, demolitionShield: false };
        case 'barrier': return { ...tile, barrier: true };
        case 'barrierHit': return { ...tile, barrier: false };
        case 'demolish': return { ...tile, level: 0 };
        case 'shield': return { ...tile, demolitionShield: true };
        case 'stoneGuard': return { ...tile, demolitionShield: true, demolitionShieldCharges: (tile.demolitionShieldCharges ?? Number(tile.demolitionShield)) + 1 };
        case 'shieldBlock': return { ...tile, demolitionShield: false };
        case 'upgrade': return { ...tile, level: 3 };
        case 'exchange': case 'talent': return { ...tile, ownerId: 'preview-0' };
        case 'treasure': return { ...tile, treasure: true };
        case 'treasureClaim': return { ...tile, treasure: false };
        case 'concert': return { ...tile, concertStacks: (tile.concertStacks ?? 0) + 1 };
        case 'concertRent': return { ...tile, concertStacks: 0 };
        default: return tile;
      }
    });
  } else if (['steal', 'seal', 'handDestruction', 'supply', 'morale'].includes(kind)) effect.playerIds = ['preview-0', 'preview-1'];
  return effect;
}
/** 输入演出、是否试掷和可选皮肤，返回异步播放任务。演示点数轮换，不接入房间。 */
async function replay(kind = selected.value, roll = false, skin = selectedSkin.value): Promise<void> {
  if (playing.value) return;
  // 连掷沿用上一段的真实落点，避免回镜时先跳回 1 号格。
  const from = series.value > 1 ? room.value.players[0].position : 1;
  playing.value = true;
  selectedSkin.value = skin;
  selected.value = kind; completed.value = false; epoch.value++; room.value = initialRoom(roll);
  room.value.players[0].position = from;
  await nextTick();
  if (town.value && roll) {
    const dice = trials++ % 6 + 1;
    room.value = { ...room.value, version: 2, turnNumber: ++sceneTurn, dice, motion: { id: demoGame + '-dice-' + ++sequence, playerId: 'preview-0',
      from, dice, path: Array.from({ length: dice }, (_, i) => (from + i + 1) % room.value.board.length) } };
    return;
  }
  if (town.value) {
    const effect = sampleEffect(), walking = kind === 'movement';
    const card = sampleCard.value;
    const steps = skin === 'card_tactic_retreat_best' ? -3 : skin === 'card_meme_reverse_parking' || skin === 'chance_banana_peel' ? -2
      : REGULAR_SPELL_SAMPLES.find(item => item.skinId === (card?.skinId ?? 'card_dora_takecopter'))?.steps ?? 3;
    const n = room.value.board.length;
    const path = walking ? Array.from({ length: Math.abs(steps) }, (_, i) => (n + 1 + Math.sign(steps) * (i + 1)) % n) : [];
    if (walking || kind === 'teleport') effect.moves.push({ playerId: 'preview-0', from: 1, to: path.at(-1) ?? 5 });
    if (kind === 'swap') effect.playerIds = ['preview-0', 'preview-1'];
    if (kind === 'halfPayment') { effect.paymentBefore = 800; effect.paymentAfter = 400; }
    if (kind === 'immunity') { effect.paymentBefore = 800; effect.paymentAfter = 0; }
    if (kind === 'rest' || kind === 'slow') effect.playerIds = ['preview-0', 'preview-1'];
    if (kind === 'supply') effect.playerIds = ['preview-0'];
    room.value = { ...room.value, version: 2, motion: { id: `town-effect-${++sequence}`, playerId: 'preview-0', from: room.value.players[0]!.position,
      path, teleport: !walking, sourceSkinId: card?.skinId ?? (walking ? 'card_dora_takecopter' : null), boardEffect: effect,
      beforeEvent: card && !skin.startsWith('card_') ? { id: 'event-' + sequence, name: card.name, skinId: skin, mechanism: card.mechanism } : null } };
    return;
  }
  waitingForNotice.value = true;
  const itemKind = kind === 'seal' ? 'reaper' : kind in ITEMS ? kind as ItemKind : undefined;
  game.cardReveals = [{ key: `preview-notice-${++sequence}`, actor: '阿洛', mode: itemKind ? 'play' : 'draw', content: { id: `preview-source-${sequence}`, kind: itemKind, pool: itemKind ? 'card' : 'chance', name: boardEffectLabel(kind), effect: BOARD_EFFECTS[kind].description } }];
}
// 原卡面展示收起后才启动目标位置的效果动画；固定演示不发出对局命令。
watch(() => game.cardReveals.length, count => {
  if (!waitingForNotice.value || count) return;
  waitingForNotice.value = false;
  room.value = { ...room.value, version: 2, motion: { id: `preview-effect-${++sequence}`, playerId: 'preview-0', from: 1, path: [], teleport: true, boardEffect: sampleEffect() } };
});
/** 无入参，从整组路线的第一掷开始，或在本次走格结束后停止，无返回值。 */
function toggleSeries(): void {
  if (series.value) { series.value = 0; return; }
  sceneTurn = Math.ceil(sceneTurn / 6) * 6;
  series.value = 1;
  void replay(selected.value, true);
}
/** 输入棋盘完成的片段标识，仅演出结束后应用演示结果并开放继续，不产生对局命令。 */
function finish(id: string): void {
  const segment = room.value.motion;
  if (!playing.value || segment?.id !== id) return;
  const effect = segment.boardEffect;
  room.value = { ...room.value, version: 3,
    players: room.value.players.map((player, index) => {
      const position = effect?.moves.find(move => move.playerId === player.id)?.to
        ?? (player.id === segment.playerId ? segment.path.at(-1) : undefined) ?? player.position;
      let cash = player.cash;
      if (effect?.kind === 'tornado') cash += effect.beforeTiles.filter(tile => !tile.demolitionShield && room.value.board[tile.id]?.ownerId === player.id).length * 100;
      if (town.value && effect?.kind === 'income' && index === 0) cash += 600;
      if (town.value && effect?.kind === 'payment') cash += index === 0 ? -600 : index === 1 ? 600 : 0;
      const handLimit = effect?.kind === 'seal' && effect.playerIds?.includes(player.id) ? Math.max(1, (player.handLimit ?? 6) - 1) : player.handLimit;
      return { ...player, position, cash, handLimit };
    }),
    board: room.value.board.map(tile => ({ ...tile, ...effect?.afterTiles.find(after => after.id === tile.id) })) };
  playing.value = false; completed.value = true;
  if (series.value && throwing.value) {
    if (series.value === 6) series.value = 0;
    else { series.value++; void replay(selected.value, true); }
  }
  if (effect && !town.value) records.value = [`${boardEffectLabel(effect.kind)}已生效`, ...records.value].slice(0, 6);
}
/** 无入参，切后台时结束当前演示并清理动画，返回页面后仍可重播，无返回值。 */
function finishHidden(): void {
  if (!document.hidden || !playing.value) return;
  series.value = 0;
  if (waitingForNotice.value) { waitingForNotice.value = false; game.cardReveals = []; playing.value = false; return; }
  if (!room.value.motion) return;
  finish(room.value.motion.id); epoch.value++;
}
/** 输入预览模式，释放旧通用演出和揭卡状态，再切换展示区域。 */
function switchPreview(mode: 'all' | 'ur' | 'regular' | 'generic' | 'town'): void {
  series.value = 0;
  epoch.value++; waitingForNotice.value = false; game.cardReveals = []; playing.value = false; completed.value = false; selectedSkin.value = ''; previewMode.value = mode; room.value = initialRoom();
}
document.addEventListener('visibilitychange', finishHidden);
onBeforeUnmount(() => { document.removeEventListener('visibilitychange', finishHidden); game.cardReveals = []; });
</script>

<template>
  <main class="effects-preview" :class="{ 'town-preview': town }">
    <header><div><p class="eyebrow">大富翁-奇迹大陆 · 动画放映室</p><h1 v-if="town">小镇实景演示</h1><template v-else><h1>看看，这张牌怎么生效。</h1><p>选择效果即可播放，也可以反复重看。</p></template></div><a href="/">返回游戏 ↗</a></header>
    <nav class="preview-modes" aria-label="预览模式"><button class="button" :class="previewMode === 'ur' ? 'primary' : 'secondary'" :aria-pressed="previewMode === 'ur'" @click="switchPreview('ur')">UR 招式样板</button><button class="button" :class="previewMode === 'regular' ? 'primary' : 'secondary'" :aria-pressed="previewMode === 'regular'" @click="switchPreview('regular')">非 UR 招式样板</button><button class="button" :class="previewMode === 'generic' ? 'primary' : 'secondary'" :aria-pressed="previewMode === 'generic'" @click="switchPreview('generic')">原有通用效果</button>
      <button class="button" :class="town ? 'primary' : 'secondary'" :aria-pressed="town" @click="switchPreview('town')">3D 小镇互动</button>
      <button type="button" class="button" :class="previewMode === 'all' ? 'primary' : 'secondary'" :aria-pressed="previewMode === 'all'" @click="switchPreview('all')">全卡池 331 张</button>
    </nav>
    <FullSpellPreview v-if="previewMode === 'all'" />
    <UrSpellPreview v-else-if="!town && previewMode !== 'generic'" :key="previewMode" :regular="previewMode === 'regular'" />
    <div v-else class="preview-layout">
      <aside><label class="preview-search">效果清单 · {{ kinds.length }} 种<input v-model="search" aria-label="搜索效果" placeholder="搜索效果或说明" /></label>
        <button v-for="kind in visibleKinds" :key="kind" :class="{ selected: selected === kind && !throwing }" :disabled="playing" @click="replay(kind, false, '')">
          <span>{{ boardEffectLabel(kind) }}</span><small>{{ durationText(kind) }}</small>
        </button>
      </aside>
      <section class="preview-stage"><div class="preview-intro">
        <div v-if="throwing"><h2>海岛掷骰<span v-if="series"> · {{ series }} / 6</span></h2><p>{{ itinerary }}</p></div>
        <template v-else>
          <div><h2>{{ sampleCard?.name ?? boardEffectLabel(selected) }}</h2>
            <p v-if="town && (selected === 'income' || selected === 'fee' || selected === 'payment')">{{ cashCaptions[selected] }}</p>
            <p v-else-if="sampleCard">{{ selectedSkin.startsWith('card_') ? '道具' : '事件' }} · {{ boardEffectLabel(selected) }} · 固定演示局面</p>
            <p v-else>{{ BOARD_EFFECTS[selected].description }}</p>
          </div><span>{{ sampleCard?.rarity ?? durationText(selected) }}</span>
        </template>
      </div>
        <Board v-if="town" town :room="room" live :presentation-epoch="epoch" compact bounded @settled="finish" />
        <Board v-else :room="room" :live="true" :presentation-epoch="epoch" compact bounded me-id="preview-0" @settled="finish"><template #controls><section class="preview-news"><h3>城市新鲜事</h3><div class="mobile-city-reveal"><CardReveal /></div><p v-for="(record, index) in records" :key="index">{{ record }}</p><p v-if="!records.length && !playing">暂无新鲜事</p></section></template></Board>
        <div class="preview-footer">
          <ThemedSelect v-if="town" class="preview-skin" label="按卡名预览" :model-value="selectedSkin" :options="sampleOptions"
            :disabled="playing" @update:model-value="skin => replay(examples[skin], false, skin)" />
          <button class="button secondary" :disabled="playing" @click="replay()">{{ throwing ? '返回特效' : completed ? '再看一次' : '播放演示' }}</button>
          <button v-if="town" class="button secondary" :disabled="playing && !series" @click="toggleSeries">{{ series ? '停止连掷' : '连掷六次' }}</button>
          <button v-if="town" class="button primary" :disabled="playing" @click="replay(selected, true)">试掷骰子</button>
          <button v-else class="button primary" :disabled="!completed || playing" @click="completed = false">下一步</button>
        </div>
        <section v-if="selected === 'seal' && !throwing" class="preview-hand modern-room"><h3>我的手牌</h3><div class="dashboard-card-rail"><HandSlots :count="0" :limit="room.players[0]?.handLimit" /></div></section>
        <details v-if="!town" class="preview-material"><summary>查看原始逐帧素材</summary><div class="preview-art"><div class="preview-generated-art"><EffectSprite :key="selected" :kind="effectSpriteKind(selected)" :reverse="selected === 'kamuiRelease'" /></div><div class="preview-art-copy"><h3>逐帧动态素材</h3><p>16 帧循环 · 透明背景</p></div></div></details>
      </section>
    </div>
    <footer>使用游戏中的同一套棋盘与动画组件，局面和金额为固定演示数据，不连接真实房间。</footer>
  </main>
</template>

<style scoped>
.preview-stage :deep(.town-mode .board-viewport) { display: block; padding: 0; overflow: clip; border-radius: 16px; }
.preview-stage :deep(.town-mode .board-sizer) { display: grid; width: 100%; height: 100%; grid-template: minmax(0,1fr) / minmax(0,1fr); }
.effects-preview { min-height:100vh; padding:32px clamp(16px,4vw,64px); background:radial-gradient(ellipse at 0 0,#ffe6c5,transparent 55%),#faf3e7; color:#725442; }
.preview-modes { display:flex; flex-wrap:wrap; gap:10px; max-width:1320px; margin:0 auto 18px; }
header { display:flex; justify-content:space-between; align-items:center; gap:20px; max-width:1320px; margin:0 auto 25px; }h1 { margin:6px 0 9px; font-size:clamp(24px,3vw,38px); }header p { margin:0; color:#a18367; }header a { font-size:13px; white-space:nowrap; }
.preview-layout { display:grid; grid-template-columns:210px minmax(0,1fr); gap:22px; max-width:1320px; margin:auto; }aside { display:grid; align-content:start; gap:9px; max-height:80vh; overflow:auto; padding-right:4px; }aside button { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:16px 13px; border:1px solid #e5d3b7; border-radius:14px; background:#fffaf1; color:#8b7056; text-align:left; }aside button.selected { border-color:#c99560; background:linear-gradient(120deg,#ffe4bd,#fff3db); color:#8b5739; box-shadow:0 4px 10px #9c6a3712; }aside button span { font-size:13px; font-weight:700; }aside button small { font-size:10px; white-space:nowrap; }
.preview-search { position:sticky; top:0; z-index:1; padding:0 0 10px; background:#faf3e7; font-size:11px; color:#a18367; }.preview-search input { display:block; width:100%; margin-top:7px; padding:10px; border:1px solid #e5d3b7; border-radius:10px; background:#fffaf1; color:#725442; }
.preview-stage { min-width:0; padding:20px; border:1px solid #e9d9bf; border-radius:22px; background:#fffaf2; box-shadow:0 10px 35px #936b3810; }.preview-intro { display:flex; justify-content:space-between; gap:15px; }.preview-intro h2 { margin:0 0 5px; font-size:19px; }.preview-intro p { margin:0 0 16px; font-size:12px; color:#a18367; }.preview-intro > span { font-size:12px; white-space:nowrap; }
.preview-art { display:flex; align-items:center; gap:22px; min-height:230px; padding:10px 20px; margin-bottom:18px; border:1px solid #d7c8bc; border-radius:18px; background:radial-gradient(ellipse at 22% 48%,#635067,#352d3b 56%,#302a33); overflow:hidden; }.preview-generated-art { position:relative; width:230px; height:230px; flex-shrink:0; --vfx-size:230px; }.preview-art-copy { color:#f6e7d0; }.preview-art-copy > small { color:#d2b990; font-size:9px; letter-spacing:3px; }.preview-art-copy h3 { margin:10px 0; font-size:21px; }.preview-art-copy p { color:#cfbcc0; font-size:12px; line-height:1.9; }.preview-art-copy > span { color:#dfc49c; font-size:10px; }
.preview-stage :deep(.board-viewport) { height:clamp(340px,55vh,620px); min-height:0; }.preview-stage :deep(.board-container) { padding:0; }.preview-stage :deep(.board-center) { pointer-events:none; }.preview-footer { display:flex; gap:10px; align-items:center; padding-top:18px; margin-top:5px; border-top:1px dashed #e7d9bf; }footer { max-width:1320px; margin:18px auto 0; font-size:12px; color:#a99077; }
.preview-stage :deep(.board-center h2) { display:none; }.preview-stage :deep(.board-center) { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; }.preview-stage :deep(.turn-display) { margin:0; }.preview-stage :deep(.turn-order) { margin-top:8px; }
.preview-stage :deep(.turn-display) { gap:7px; padding:10px; max-width:94%; }.preview-stage :deep(.turn-identity) { min-width:85px; }.preview-stage :deep(.turn-display .die) { width:35px; height:35px; flex-shrink:0; }
.preview-stage :deep(.board-center) { pointer-events:auto; }
.preview-stage :deep(.board-center-controls) { flex:1; min-height:0; width:100%; overflow:auto; }
.preview-news { position:relative; width:100%; height:100%; min-height:150px; padding:10px; text-align:left; }
.preview-news .mobile-city-reveal { position:absolute; inset:0; z-index:5; pointer-events:none; }
.preview-news :deep(.card-reveal-panel) { border-radius:12px; pointer-events:auto; }
.preview-news h3 { margin:0 0 10px; font-size:15px; }.preview-news > p { padding:8px 0; margin:0; border-top:1px solid #e5d6b9; font-size:11px; line-height:1.6; }
.preview-hand { margin-top:20px; }.preview-hand h3 { font-size:14px; }
.preview-material { margin-top:18px; }.preview-material summary { cursor:pointer; font-size:12px; color:#a18367; }.preview-material .preview-art { margin:10px 0 0; }
@media(max-width:760px) { .effects-preview { padding:20px 12px; }.preview-layout { grid-template-columns:1fr; gap:14px; }aside { grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; max-height:250px; }.preview-search { grid-column:1/-1; }aside button { display:grid; padding:10px 8px; gap:4px; }aside button span { font-size:11px; }.preview-stage { padding:12px; }.preview-footer { flex-wrap:wrap; }.preview-footer .button { flex:1; } }
@media(max-width:480px) { .preview-art { gap:8px; padding:8px; }.preview-generated-art { width:160px; height:180px; --vfx-size:175px; }.preview-art-copy h3 { font-size:16px; }.preview-art-copy p { font-size:10px; }.preview-art-copy > small { letter-spacing:1px; } }
.town-preview { padding-block: 14px; }
.town-preview header, .town-preview .preview-modes { margin-bottom: 10px; }
.town-preview h1 { margin: 2px 0; font-size: 24px; }
.town-preview .preview-stage { padding: 14px; }
.town-preview .preview-intro p { margin-bottom: 10px; }
.town-preview .preview-footer { padding-top: 10px; border-top: none; margin: 0; }
.preview-skin { font-size: 13px; width: min(205px, 36%); color: #285241; }
.town-preview :deep(.map-legend), .town-preview :deep(.board-state-legend) { display: none; }
.town-preview :deep(.board-viewport) { height: clamp(310px, 100dvh - 298px, 720px); }
.town-preview aside { max-height: clamp(455px, 100dvh - 155px, 863px); }
@media(max-width:760px) {
  .town-preview header .eyebrow { font-size: 10px; }
  .town-preview h1 { font-size: 20px; }
  .town-preview .preview-modes { flex-wrap: nowrap; overflow-x: auto; gap: 5px; }
  .town-preview .preview-modes .button { flex: none; font-size: 12px; padding: 7px 11px; }
  .town-preview .preview-modes [aria-pressed=true] { order: -1; }
  .town-preview aside { max-height: 175px; }
  .town-preview .preview-stage { padding: 9px; }
  .town-preview .preview-footer { display: grid; grid-template-columns: minmax(0, 1fr) repeat(3, auto); gap: 5px; }
  .town-preview .preview-skin { width: 100%; min-width: 0; }
  .town-preview .preview-footer .button { font-size: 12px; padding-inline: 6px; white-space: nowrap; }
  .town-preview .preview-layout { gap: 8px; }
  .town-preview :deep(.board-viewport) { height: clamp(275px, 100dvh - 485px, 540px); }
}
</style>
