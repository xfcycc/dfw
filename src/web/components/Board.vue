<script setup lang="ts">
import { imageUrl } from '../image-assets';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { boardDimensions, connectedRentPercent, DISTRICTS, districtName, hasPropertyEffects, isKamui, landingRentFor, ruleMoney, tileCoordinates as standardTileCoordinates } from '../../shared/rules';
import type { ActivityKind, PublicPlayer, PublicRoomState, Tile, Trade } from '../../shared/types';
import City from './City.vue';
import TownBoard from './TownBoard.vue';
import { project, seatOnTile, streets, useTownCamera, type TileAnchor } from '../town/camera';
import CharacterPawn from './CharacterPawn.vue';
import DiceFace from './DiceFace.vue';
import DesktopDiceThrow from './DesktopDiceThrow.vue';
import HolidayDiceEffects from './HolidayDiceEffects.vue';
import BoardEffectLayer from './BoardEffectLayer.vue';
import LiveCardSpellLayer from './LiveCardSpellLayer.vue';
import { boardEffectLabel, shieldHeld } from '../board-effect-presentation';
import { seatName } from '../town/labels';
import { cardSpellFor } from '../card-spell-presentation';
import { fullCardSpellFor } from '../full-card-spells';
import FullCardSpellLayer from './FullCardSpellLayer.vue';
import UniqueUrSpellLayer from './UniqueUrSpellLayer.vue';
import FullSpellProp from './FullSpellProp.vue';
import TileTrapMarker from './TileTrapMarker.vue';
import PlayerText from './PlayerText.vue';
import PropertyArt from './PropertyArt.vue';
import PropertyGrade from './PropertyGrade.vue';
import PanelFrame from './PanelFrame.vue';
import { activityArt } from '../activity-art';
import { playSound } from '../audio';

import '../activities.css';
import { useGameEffects } from '../composables/useGameEffects';
const props = defineProps<{ room: PublicRoomState; town?: boolean; opening?: boolean; inspect?: number; covered?: boolean; classicLayout?: boolean; dashboardTarget?: string; statusTarget?: string; diceTarget?: string; desktopDice?: boolean; spectator?: boolean; spectatorFollow?: boolean; compact?: boolean; bounded?: boolean; decision?: boolean; stretch?: boolean; meId?: string; incomingTrade?: Trade | null; targeting?: boolean; targetHint?: string; eligibleTiles?: number[]; selectedTarget?: number | null; selectedTargets?: number[]; live?: boolean; presentationEpoch?: number; paused?: boolean }>();
const emit = defineEmits<{ unavailable: []; select: [tile: Tile, point?: TileAnchor]; animating: [active: boolean]; settled: [id: string]; view: [mode: 'follow' | 'landscape'] }>();
const container = ref<HTMLElement>();
const viewport = ref<HTMLElement>();
const feedbackArea = ref<HTMLElement>();
const size = ref(700);
const availableWidth = ref(700);
const availableViewportHeight = ref(0);
const zoom = ref(1);
const fullMap = ref(false);
const referencedTile = ref<number | null>(null);
const following = computed(() => !!props.spectator && !!props.spectatorFollow);
const mobileOverview = computed(() => !!props.dashboardTarget && !props.spectator && !props.classicLayout);
/** 无入参，返回是否按平面小屏拆分目标。立体地图整条街只演一次，各目标同时使用实际投影。 */
function localEffects(): boolean { return !props.town && !!(props.dashboardTarget || props.spectator) && window.matchMedia('(max-width:1100px), (max-height:579px), (pointer:coarse)').matches; }
const { money, tiles: tileEffects, rolling, celebrating, motion, boardEffect, boardEffectKey, townAction, lightSpell, finishBoardEffect, animatedPosition, moving, landing, step, transfers, diceFace, diceResult, diceRollMs, townRoll, moveStepMs } = useGameEffects(() => props.room, () => !!props.live, id => { emit('settled', id); }, () => props.meId, () => props.presentationEpoch ?? 0, () => !!props.desktopDice, () => !!props.paused, () => props.town ? 'town' : localEffects() ? 'local' : 'flat');
const localEffectCamera = computed(() => !!boardEffect.value && localEffects());
const effectCamera = ref({ left: 0, top: 0 });
const spellWidth = computed(() => props.town ? townCamera.frame.value.width : localEffectCamera.value ? availableWidth.value : size.value * zoom.value);
const spellHeight = computed(() => props.town ? townCamera.frame.value.height : localEffectCamera.value ? availableViewportHeight.value : height.value * zoom.value);
/** 输入地块编号，将实际坐标转换到当前演出视窗，返回动画锚点。 */
function spellPoint(id: number): { x: number; y: number } {
  const point = effectPoint(id);
  return localEffectCamera.value ? { x: point.x - effectCamera.value.left, y: point.y - effectCamera.value.top } : point;
}
/** 输入玩家、格号及终点标记，返回演出视窗坐标，远处施术者从视窗边缘入场。 */
function spellPlayerPoint(playerId: string, position: number, after = false): { x: number; y: number } {
  const point = effectPlayerPoint(playerId, position, after);
  if (!props.town && !localEffectCamera.value) return point;
  const { left, top } = localEffectCamera.value ? effectCamera.value : { left: 0, top: 0 };
  return { x: Math.max(24, Math.min(spellWidth.value - 24, point.x - left)), y: Math.max(24, Math.min(spellHeight.value - 24, point.y - top)) };
}
let observer: ResizeObserver | undefined;
let lastWidth = 0;
let lastHeight = 0;
let lastLength = 0;
let lastViewportHeight = 0;
let followFrame = 0;
const districts = computed(() => DISTRICTS.map((fallback, side) => { const tile = props.room.board.find(tile => tile.district === side); return tile ? districtName(tile) : fallback; }));
const startIncome = computed(() => ruleMoney(props.room.economy, 'startIncome', 1000));
const startOwners = computed(() => {
  const owners: Partial<Record<number, PublicPlayer>> = {};
  if (props.room.board[0]?.type === 'supply') {
    for (const player of props.room.players) {
      if (!player.bankrupt && player.startPosition !== undefined) owners[player.startPosition] = player;
    }
  }
  return owners;
});
const connectedRents = computed(() => props.room.board.map(tile => connectedRentPercent(props.room.board, tile)));
const desktopSingleScreen = computed(() => !!props.stretch && !props.classicLayout && !props.spectator && !props.dashboardTarget);
/** 输入地图格数和可用宽高，桌面按长方形排布闭环，返回行列数；不改变格号顺序。 */
const dimensions = computed(() => {
  const standard = boardDimensions(props.room.board.length);
  if (!desktopSingleScreen.value || !availableViewportHeight.value) return standard;
  const total = props.room.board.length / 2 + 2;
  // 低高度窗口让外圈地块更扁，给内圈卡牌和排行保留空间；仍保持至少约 50px 的格高。
  const compactRows = availableViewportHeight.value < 620 ? Math.floor(availableViewportHeight.value / 50) : 0;
  const rows = Math.max(7, Math.min(standard.rows, Math.max(compactRows, Math.ceil(total * availableViewportHeight.value / (availableWidth.value + availableViewportHeight.value)))));
  return { rows, columns: total - rows };
});
/** 输入格号和总格数，返回当前布局中的顺时针网格坐标，供地块、棋子和特效共用。 */
function tileCoordinates(index: number, length: number): { row: number; column: number } {
  if (!desktopSingleScreen.value) return standardTileCoordinates(index, length);
  const horizontal = dimensions.value.columns - 1; const vertical = dimensions.value.rows - 1;
  if (index <= horizontal) return { row: 1, column: index + 1 };
  if (index <= horizontal + vertical) return { row: index - horizontal + 1, column: horizontal + 1 };
  if (index <= horizontal * 2 + vertical) return { row: vertical + 1, column: horizontal * 2 + vertical - index + 1 };
  return { row: length - index + 1, column: 1 };
}
/** 输入本人收到的待处理报价，返回接收方将获得和失去的地产标记；观战与其他玩家不显示。 */
const tradeMarkers = computed(() => {
  const trade = props.incomingTrade;
  if (props.spectator || !props.room.tradePending || !trade || trade.toId !== props.meId) return [];
  return [...trade.giveTiles.map(id => ({ id, gaining: true, label: '将收到' })), ...trade.wantTiles.map(id => ({ id, gaining: false, label: '将失去' }))];
});
const height = computed(() => { if (props.town) return townCamera.frame.value.height; if (desktopSingleScreen.value && availableViewportHeight.value) return Math.max(1, availableViewportHeight.value - 2); if (props.spectator && props.compact && !following.value && !localEffectCamera.value && availableViewportHeight.value) return Math.max(1, availableViewportHeight.value - 10); const inset = props.compact ? 10 : 9; const gap = props.compact ? 4 : 3; return (size.value - inset * 2 + gap) / dimensions.value.columns * dimensions.value.rows + inset * 2 - gap; });
const current = computed(() => props.room.players.find(player => player.id === (props.room.status === 'finished' ? props.room.winnerId : props.room.turnOrder[props.room.turnIndex])));
const openingStartTile = computed(() => {
  const me = props.room.players.find(player => player.id === props.meId);
  if (props.spectator || !me || me.position !== me.startPosition) return;
  if ((me.personalTurns ?? 0) === 0 || (me.personalTurns === 1 && current.value?.id === me.id && props.room.phase === 'pre_roll' && !props.room.motion)) return me.startPosition;
});
const diceFullscreen = computed(() => !!motion.value && diceResult.value !== null && !moving.value && !landing.value);
// 只有实际投掷六面骰才切到岛心，其他数值保留原数字显示。
const townDie = computed(() => props.town && diceFullscreen.value ? townRoll.value : null);
const motionPlayer = computed(() => props.room.players.find(player => player.id === motion.value?.playerId));
const followedPlayer = computed(() => motionPlayer.value ?? current.value);
const townPoints = computed(() => streets(props.room.board.length));
const townDescriptions = computed(() => props.town ? props.room.board.map(describeTile) : []);
const townLocked = computed(() => !!boardEffect.value || !!lightSpell.value);
// 多目标沿用服务端的整组结果。街道型效果优先看中段，分散目标保留第一个落点。
const impactTiles = computed(() => boardEffect.value?.boardEffect?.beforeTiles.map(tile => tile.id) ?? []);
const effectCaption = computed(() => {
  if (!props.town) return;
  const segment = boardEffect.value;
  if (!segment?.boardEffect) return lightSpell.value?.card.name;
  const effect = segment.boardEffect;
  const label = cardSpellFor(segment)?.name ?? fullCardSpellFor(segment)?.name ?? segment.beforeEvent?.name ?? boardEffectLabel(effect.kind);
  const ids = impactTiles.value;
  if (townAction.value?.changed) {
    const before = effect.beforeTiles[0], after = effect.afterTiles.find(t => t.id === before?.id);
    if (ids.length > 1) {
      let built = 0, damaged = 0, protectedCount = 0;
      for (const a of effect.beforeTiles) {
        const b = effect.afterTiles.find(t => t.id === a.id);
        if (!b) continue;
        if (b.level > a.level) built++;
        if (b.level < a.level) damaged++;
        if (shieldHeld(effect.kind, a, b)) protectedCount++;
      }
      const summary = [built && '升级 ' + built + ' 处', damaged && '降级 ' + damaged + ' 处',
        protectedCount && '护盾抵挡 ' + protectedCount + ' 处'].filter(Boolean);
      if (summary.length) return summary.join(' · ');
    }
    if (ids.length === 1 && after && before.level !== after.level) return props.room.board[before.id].name + ' · ' + before.level + ' 级 → ' + after.level + ' 级';
    if (effect.paymentBefore != null && effect.paymentAfter != null) return '待付 ¥' + effect.paymentBefore.toLocaleString() + ' → ¥' + effect.paymentAfter.toLocaleString();
    if (effect.kind === 'shieldBlock') return '护盾抵挡 · 建筑保留';
    if (effect.kind === 'barrierHit' && before && after) {
      if (before.barrier && !after.barrier) return '路障已消耗 · 停在' + props.room.board[before.id].name;
      if ((before.meteorCharges ?? 0) > (after.meteorCharges ?? 0)) return '陨星截停 · 剩余 ' + (after.meteorCharges ?? 0) + ' 层';
    }
  }
  if (ids.length > 3) return label + ' · 影响 ' + ids.length + ' 处地产';
  if (ids.length > 1) return label + ' · ' + ids.join('、') + ' 号地块';
  if (ids.length) return label + ' · ' + props.room.board[ids[0]].name;
  const actors = props.room.players.filter(p => p.id !== segment.playerId && effect.playerIds?.includes(p.id));
  if (actors.length === 1) {
    const other = seatName(actors[0]);
    const actor = motionPlayer.value && seatName(motionPlayer.value);
    if (actor && effect.kind === 'steal') return label + ' · ' + other + ' → ' + actor;
    if (actor && effect.kind === 'swap') return label + ' · ' + actor + ' ↔ ' + other;
    return label + ' · ' + other;
  }
  if (effect.moves.length > 1) return label + ' · ' + effect.moves.length + ' 人移动';
  return label;
});
const effectTarget = computed(() => {
  // 收支轻提示没有移动目标，不能把镜头从付款人拉到收款人的地块。
  const segment = boardEffect.value;
  if (!segment) return;
  const { boardEffect: effect, from } = segment;
  if (!effect || effect.paymentBefore != null || townAction.value?.departing) return from;
  if (props.town && effect.moves.length) {
    return (effect.moves.find(move => move.playerId === segment.playerId) ?? effect.moves[0]).to;
  }
  if (props.town && impactTiles.value.length > 3) return impactTiles.value[Math.floor(impactTiles.value.length / 2)];
  const playerId = (props.town && effect.playerIds?.find(id => id !== segment.playerId)) || effect.playerIds?.[0] || segment.playerId;
  return effect.beforeTiles[0]?.id ?? effect.moves[0]?.to ?? props.room.players.find(player => player.id === playerId)?.position ?? from;
});
const teleport = computed(() => moving.value && transfers.value.includes(step.value));
const actorPosition = computed(() => animatedPosition.value?.position ?? followedPlayer.value?.position ?? 0);
const townCamera = useTownCamera(townPoints, actorPosition, following.value, effectTarget, teleport, townAction);
watch(() => townCamera.frame.value.width, width => { if (props.town) size.value = width; });
watch(() => props.town && props.targeting, active => townCamera.selectTarget(!!active, props.eligibleTiles), { immediate: true });
const visitedTiles = computed(() => new Set(motion.value?.path.slice(0, step.value) ?? []));
const movementLabel = computed(() => {
  const name = props.room.board[animatedPosition.value?.position ?? 0]?.name ?? '目的地';
  if (rolling.value) return props.town && motion.value?.boardEffect?.kind === 'movement' ? '时间溯行 · 重新掷骰…' : '正在掷骰…';
  if (landing.value) return '到达 ' + name;
  if (moving.value) {
    if (transfers.value.includes(step.value)) return '传送至 ' + name;
    const walked = step.value - transfers.value.filter(index => index <= step.value).length;
    const source = props.town && motion.value ? fullCardSpellFor(motion.value)?.name ?? motion.value.beforeEvent?.name : null;
    return (source || '正在移动') + ' · ' + walked + ' / ' + ((motion.value?.path.length ?? 0) - transfers.value.length) + ' 格';
  }
  return diceResult.value !== null ? '掷出 ' + diceResult.value + ' 点' : '准备移动…';
});
const effectTiles = computed(() => new Set(boardEffect.value && (cardSpellFor(boardEffect.value) || fullCardSpellFor(boardEffect.value)) ? [] : boardEffect.value?.boardEffect?.beforeTiles.map(tile => tile.id) ?? []));
const effectPlayers = computed(() => new Set(boardEffect.value?.boardEffect?.moves.map(move => move.playerId) ?? []));
const effectTileSize = computed(() => props.town ? townCamera.view.value.scale : (size.value - (props.compact ? 20 : 18)) / dimensions.value.columns * zoom.value);
const spellTileSize = computed(() => props.town ? Math.max(29, effectTileSize.value) : Math.min(effectTileSize.value, (height.value - (props.compact ? 20 : 18)) / dimensions.value.rows * zoom.value));
const lightSpellPoint = computed(() => { const light=lightSpell.value; return light ? spellPlayerPoint(light.playerId,props.room.players.find(p=>p.id===light.playerId)!.position) : {x:0,y:0}; });
// 金额轻提示读取实际公开参与者，既覆盖全员分红，也不把未获奖励的人补成目标。
const lightSpellTargets = computed(() => {
  const light = lightSpell.value;
  if (!light) return [];
  // 房租的参与者还包括债权人，触发本次落地的道具只出现在付款人身上。
  const ids = props.town && light.effect?.kind === 'fee' ? [light.playerId] : light.effect?.playerIds;
  return (ids?.length ? ids : [light.playerId]).map(id => ({ id, ...spellPlayerPoint(id, props.room.players.find(p => p.id === id)!.position) }));
});
const trapTiles = computed(() => props.room.board.filter(tile => tile.barrier || (tile.meteorCharges ?? 0) > 0));
/** 输入带截停效果的地块，返回读屏说明，封印期间保留标记并说明暂停。 */
function trapLabel(tile: Tile): string {
  return `${tile.barrier ? '，路障，首位经过者停下' : ''}${tile.meteorCharges ? `，陨星剩余${tile.meteorCharges}次截停` : ''}${(tile.barrier || tile.meteorCharges) && tile.kamuiCasterId && tile.kamuiTurns ? '，截停效果封印暂停中' : ''}`;
}
/** 输入地块，返回朝内圈边缘的标记坐标与尺寸；独立于地图缩放，保留小图辨识度。 */
function trapMarkerStyle(tile: Tile): Record<string, string> {
  const cell = tileCoordinates(tile.id, props.room.board.length);
  const inset = props.compact ? 10 : 9; const gap = props.compact ? 4 : 3;
  const cellWidth = (size.value - inset * 2 + gap) / dimensions.value.columns * zoom.value;
  const cellHeight = (height.value - inset * 2 + gap) / dimensions.value.rows * zoom.value;
  const horizontal = cell.row === 1 || cell.row === dimensions.value.rows;
  const direction = (horizontal ? cell.row === 1 : cell.column === 1) ? 1 : -1;
  const corner = horizontal && (cell.column === 1 || cell.column === dimensions.value.columns);
  const cornerDirection = cell.column === 1 ? 1 : -1;
  const markerSize = Math.max(18, Math.min(28, Math.min(cellWidth, cellHeight) * .48));
  const point = effectPoint(tile.id);
  return {
    left: `${point.x + (corner ? cornerDirection * (cellWidth + gap * zoom.value) / 2 : horizontal ? 0 : direction * (cellWidth - gap * zoom.value) / 2)}px`,
    top: `${point.y + (horizontal ? direction * (cellHeight - gap * zoom.value) / 2 : 0)}px`,
    transform: `translate(${corner ? cornerDirection === 1 ? '0' : '-100%' : horizontal ? '-50%' : direction === 1 ? '-35%' : '-65%'}, ${corner ? direction === 1 ? '0' : '-100%' : horizontal ? direction === 1 ? '-35%' : '-65%' : '-50%'})`,
    '--trap-size': `${markerSize}px`,
    '--trap-direction': horizontal ? 'row' : 'column',
  };
}
/** 输入地块编号，返回与棋子一致的缩放后中心坐标，供演出定位。 */
function effectPoint(id: number): { x: number; y: number } {
  if (props.town) return project(townCamera.view.value, townPoints.value[id]);
  const cell = tileCoordinates(id, props.room.board.length);
  const inset = props.compact ? 10 : 9; const gap = props.compact ? 4 : 3;
  return { x: (inset + (cell.column - .5) * (size.value - inset * 2 + gap) / dimensions.value.columns) * zoom.value,
    y: (inset + (cell.row - .5) * (height.value - inset * 2 + gap) / dimensions.value.rows) * zoom.value };
}
/** 输入玩家、格号及是否取换位终点，返回含同格错位的棋子坐标，仅供演出展示。 */
function effectPlayerPoint(playerId: string, position: number, after = false): { x: number; y: number } {
  const effect = boardEffect.value?.boardEffect;
  const together = props.room.players.filter(player => !player.bankrupt && (after ? effect?.moves.find(move => move.playerId === player.id)?.to ?? player.position : player.position) === position);
  const offset = (together.findIndex(player => player.id === playerId) - (together.length - 1) / 2) * 16;
  const point = effectPoint(position);
  if (props.town) {
    const index = together.findIndex(player => player.id === playerId);
    if (index < 0) return point;
    const foot = seatOnTile(index, together.length), tile = townPoints.value[position];
    return project(townCamera.view.value, { x: tile.x + foot.x, z: tile.z + foot.z }, foot.size * .48);
  }
  return { x: point.x + offset, y: point.y };
}
const rotating = ref(false);
const displayedActivityKinds = ref<Record<number, ActivityKind>>({});
let rotationTimer: ReturnType<typeof setTimeout> | undefined;
let artSwapTimer: ReturnType<typeof setTimeout> | undefined;
let rotationBaseline = true;
const turnsUntilRotation = computed(() => props.room.activityRotation ? props.room.activityRotation.period - props.room.activityRotation.completedTurns % props.room.activityRotation.period : 0);
/** 输入房间，提取两个活动角当前图案用于翻转中点替换。 */
function activityKinds(room: PublicRoomState): Record<number, ActivityKind> { return Object.fromEntries(room.board.filter(t => t.activityKind).map(t => [t.id, t.activityKind! ])); }
watch(() => props.live, live => { if (!live) { rotationBaseline = true; rotating.value = false; clearTimeout(rotationTimer); clearTimeout(artSwapTimer); } });
/** 输入房间及本地重置标记，同步时取消旧轮转，其余按轮转版本播放动画，无返回值。 */
watch([() => props.room, () => props.presentationEpoch], ([next, epoch], [previous, previousEpoch]) => {
  const fresh = activityKinds(next);
  if (epoch !== previousEpoch) { rotating.value = false; clearTimeout(rotationTimer); clearTimeout(artSwapTimer); displayedActivityKinds.value = fresh; rotationBaseline = !props.live; return; }
  if (rotationBaseline || !previous || !props.live || next.recoveryPending || next.gameId !== previous.gameId || document.hidden) { displayedActivityKinds.value = fresh; rotationBaseline = !props.live; return; }
  if (next.activityRotation?.revision === previous.activityRotation?.revision) { if (!rotating.value) displayedActivityKinds.value = fresh; return; }
  rotating.value = true; playSound('rotation_switch'); clearTimeout(rotationTimer); clearTimeout(artSwapTimer);
  artSwapTimer = setTimeout(() => { displayedActivityKinds.value = fresh; }, 600);
  rotationTimer = setTimeout(() => { rotating.value = false; }, 1200);
}, { immediate: true });
watch(turnsUntilRotation, (next, previous) => { if (previous && next !== previous && next >= 1 && next <= 3 && props.live && !props.room.recoveryPending && !rotationBaseline) playSound('rotation_count'); });
onBeforeUnmount(() => { clearTimeout(rotationTimer); clearTimeout(artSwapTimer); });
watch([motion, () => rotating.value, lightSpell], ([value, rotation, light]) => { emit('animating', !!value || !!rotation || !!light); }, { flush: 'sync' });
// 操作面板置于未缩放的内圈，保持手机端文字和按钮可读。
const centerStyle = computed(() => {
  const inset = props.compact ? 10 : 9;
  const gap = props.compact ? 4 : 3;
  const cellWidth = (size.value - inset * 2 + gap) / dimensions.value.columns;
  const cellHeight = (height.value - inset * 2 + gap) / dimensions.value.rows;
  if (!props.compact) return { left: `${(inset + cellWidth) * zoom.value}px`, top: `${(inset + cellHeight) * zoom.value}px`, width: `${(dimensions.value.columns - 2) * cellWidth - gap}px`, height: `${(dimensions.value.rows - 2) * cellHeight - gap}px`, transform: `scale(${zoom.value})`, transformOrigin: 'top left' };
  const panelWidth = props.stretch && availableWidth.value < 760 ? Math.min(((dimensions.value.columns - 2) * cellWidth - gap) * zoom.value, availableWidth.value - 24) : ((dimensions.value.columns - 2) * cellWidth - gap) * zoom.value;
  return {
    left: `${(size.value * zoom.value - panelWidth) / 2}px`, top: `${(inset + cellHeight) * zoom.value}px`,
    width: `${panelWidth}px`,
    height: `${((dimensions.value.rows - 2) * cellHeight - gap) * zoom.value}px`,
  };
});
const icons = { activity: '✦', supply: '▣', start: '➜', chance: '?', fortune: '✦', jail: 'Ⅱ', property: '⛺' };
/** 输入地块，返回平面与立体棋盘共用的地块说明。 */
function describeTile(tile: Tile): string {
  const name = `${tile.id}号 ${tile.name}`;
  if (tile.type !== 'property') return name + trapLabel(tile);
  const owner = tileOwner(tile);
  const rent = isKamui(tile) ? '封印中，租金0' : owner?.jailed && owner.skipTurns > 0 ? '租金0，房东服刑中'
    : tile.treasure ? '宝藏免租' : '租金' + landingRentFor(tile, props.room);
  return `${name}，价格${tile.price}，${rent}，${owner?.name ?? '待购入'}，${tile.level}级${tile.mortgaged ? '，已抵押' : ''}${trapLabel(tile)}`;
}
/** 输入地块，返回其所有者的显示颜色。 */
function ownerColor(tile: Tile): string | undefined { return tileOwner(tile)?.color; }
/** 输入地块，按拥有者底色的相对亮度返回对比度更高的名牌文字颜色。 */
function ownerTextColor(tile: Tile): string {
  const color = ownerColor(tile) ?? '#8490a4';
  const [red, green, blue] = [1, 3, 5].map(offset => {
    const channel = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  });
  const luminance = .2126 * red! + .7152 * green! + .0722 * blue!;
  return (luminance + .05) / .05 >= 1.05 / (luminance + .05) ? '#000' : '#fff';
}
/** 输入地块，返回其拥有者，未售出地块返回空。 */
function tileOwner(tile: Tile): PublicPlayer | undefined { return props.room.players.find(player => player.id === tile.ownerId); }
/** 输入地块索引，返回当前可见的棋子列表。 */
function occupants(id: number) {
  return props.room.players.filter(player => !player.bankrupt && (animatedPosition.value?.id === player.id ? animatedPosition.value.position : player.position) === id);
}
/** 输入公开玩家，返回棋子位置和箭头尺寸；全图按格子缩小，同格角色略错开显示。 */
function pawnStyle(player: PublicPlayer) {
  const position = animatedPosition.value?.id === player.id ? animatedPosition.value.position : player.position;
  const cell = tileCoordinates(position, props.room.board.length);
  const together = occupants(position); const offset = (together.findIndex(p => p.id === player.id) - (together.length - 1) / 2) * 16;
  const inset = props.compact ? 10 : 9; const gap = props.compact ? 4 : 3;
  const overview = fullMap.value && (!!props.dashboardTarget || !!props.spectator);
  return { left: `${(inset + (cell.column - 0.5) * (size.value - inset * 2 + gap) / dimensions.value.columns) * zoom.value + offset * (overview ? Math.min(1, zoom.value) : 1)}px`, top: `${(inset + (cell.row - 0.5) * (height.value - inset * 2 + gap) / dimensions.value.rows) * zoom.value}px`, '--pawn-color': player.color,
    '--pawn-size': overview ? `${Math.max(12, Math.min(42, spellTileSize.value * .72))}px` : undefined,
    '--pawn-arrow-size': overview ? `${Math.max(8, Math.min(22, spellTileSize.value * .42))}px` : props.dashboardTarget || props.spectator ? '28px' : undefined };
}
/** 输入报价地产编号，返回内圈侧的箭头坐标、朝向及文字偏移，箭头向外指向对应地块。 */
function tradeMarkerStyle(id: number) {
  const cell = tileCoordinates(id, props.room.board.length);
  const inset = props.compact ? 10 : 9; const gap = props.compact ? 4 : 3;
  const cellWidth = (size.value - inset * 2 + gap) / dimensions.value.columns;
  const cellHeight = (height.value - inset * 2 + gap) / dimensions.value.rows;
  const dx = cell.row === 1 || cell.row === dimensions.value.rows ? 0 : cell.column === 1 ? -1 : 1;
  const dy = dx ? 0 : cell.row === 1 ? -1 : 1;
  const offset = (dx ? cellWidth : cellHeight) / 2 * zoom.value + 18;
  return {
    left: `${(inset + (cell.column - 0.5) * cellWidth) * zoom.value - dx * offset}px`,
    top: `${(inset + (cell.row - 0.5) * cellHeight) * zoom.value - dy * offset}px`,
    '--trade-arrow-angle': `${Math.atan2(dy, dx) * 180 / Math.PI - 90}deg`,
    '--trade-label-x': `${-dx * 44}px`, '--trade-label-y': `${-dy * 38}px`,
  };
}
/** 无入参，读取地图可用尺寸；桌面玩家以原字号铺满单屏，其他模式选点保留当前视野，无返回值。 */
function resizeBoard(): void {
  if (props.town) return;
  const width = container.value?.clientWidth ?? 700;
  const availableHeight = viewport.value?.clientHeight ?? 0;
  if (width <= 0) return;
  if (width === lastWidth && availableHeight === lastViewportHeight && window.innerHeight === lastHeight && props.room.board.length === lastLength) return;
  availableWidth.value = width;
  availableViewportHeight.value = availableHeight;
  lastWidth = width; lastHeight = window.innerHeight; lastLength = props.room.board.length;
  lastViewportHeight = availableHeight;
  if (desktopSingleScreen.value) size.value = Math.max(1, width - 2);
  else if (props.spectator && props.compact && !following.value) size.value = Math.max(1, width - 6);
  else if (props.stretch) size.value = Math.max(dimensions.value.columns * 112 + 16, width - 6);
  else size.value = props.compact ? Math.max(760, dimensions.value.columns * 64, Math.min(1280, width)) : Math.max(560, Math.min(900, width, window.innerHeight - 280));
  if (desktopSingleScreen.value) { spellView = undefined; zoom.value = 1; fullMap.value = true; return; }
  if (localEffectCamera.value) { focusEffect(); return; }
  if (boardEffect.value && (cardSpellFor(boardEffect.value) || fullCardSpellFor(boardEffect.value))) { fitBoard(); return; }
  if (props.targeting) return;
  if (props.spectator && following.value) { fullMap.value = false; zoom.value = 1; }
  else if (props.spectator || mobileOverview.value || fullMap.value || !props.stretch) fitBoard();
  else expandBoard();
}
/** 输入待定位玩家，默认使用当前移动者；恢复可读格距并调整局部视野，无返回值。 */
function expandBoard(player = followedPlayer.value): void {
  fullMap.value = false; zoom.value = 1;
  void nextTick(() => {
    cancelAnimationFrame(followFrame);
    if (props.dashboardTarget) locatePlayer(player, true);
    else if (viewport.value) viewport.value.scrollLeft = Math.max(0, (size.value - availableWidth.value) / 2);
  });
}
/** 输入待定位的玩家与是否平滑滚动，将本地地图视野移到其动画位置，无返回值。 */
function locatePlayer(player?: PublicPlayer, smooth = false): void {
  if (!player || !viewport.value) return;
  const position = animatedPosition.value?.id === player.id ? animatedPosition.value.position : player.position;
  const cell = tileCoordinates(position, props.room.board.length);
  const inset = props.compact ? 10 : 9; const gap = props.compact ? 4 : 3;
  viewport.value.scrollTo({ left: (inset + (cell.column - 0.5) * (size.value - inset * 2 + gap) / dimensions.value.columns) * zoom.value - viewport.value.clientWidth / 2, top: (inset + (cell.row - 0.5) * (height.value - inset * 2 + gap) / dimensions.value.rows) * zoom.value - viewport.value.clientHeight / 2, behavior: smooth ? 'smooth' : 'instant' });
}
/** 无入参，定位当前行动者；跟随时使用动画中的角色，避免提前跳到下一回合，无返回值。 */
function locateCurrent(): void { cancelAnimationFrame(followFrame); locatePlayer(followedPlayer.value, true); }
/** 输入地块编号及手机标志，强调对应地块；手机恢复可读缩放后将视窗移到地块，无返回值。 */
async function referenceTile(id: number, mobile: boolean): Promise<void> {
  if (!props.room.board.some(tile => tile.id === id)) return;
  cancelAnimationFrame(followFrame);
  referencedTile.value = id;
  if (props.town) { townCamera.focus(id); return; }
  if (mobile) { fullMap.value = false; zoom.value = 1; await nextTick(); }
  const view = viewport.value; const tile = view?.querySelector<HTMLElement>(`[data-cash-tile="${id}"]`);
  if (!view || !tile) return;
  const bounds = view.getBoundingClientRect(); const target = tile.getBoundingClientRect();
  const outside = target.left < bounds.left || target.right > bounds.right || target.top < bounds.top || target.bottom > bounds.bottom;
  if (mobile || outside) view.scrollTo({ left: view.scrollLeft + target.left + target.width / 2 - bounds.left - view.clientLeft - view.clientWidth / 2, top: view.scrollTop + target.top + target.height / 2 - bounds.top - view.clientTop - view.clientHeight / 2, behavior: 'smooth' });
}
/** 输入页面点击事件，点击引用与当前强调地块之外的位置时取消强调，无返回值。 */
function clearReference(event: MouseEvent): void {
  if (!(event.target instanceof Element) || event.target.closest('.chat-tile-reference') || event.target.closest(`[data-cash-tile="${referencedTile.value}"]`)) return;
  referencedTile.value = null;
}
defineExpose({ referenceTile });
/** 无入参，观战跟随与玩家局部地图按棋子实际位置平滑追踪，点选、全图及特效期间暂停，无返回值。 */
function followPawn(): void {
  cancelAnimationFrame(followFrame);
  if (props.town || boardEffect.value || props.targeting || fullMap.value || !(following.value || !props.spectator && props.dashboardTarget) || !viewport.value || referencedTile.value != null) return;
  const view = viewport.value;
  const pawn = Array.from(view.querySelectorAll<HTMLElement>('.map-character')).find(element => element.dataset.playerId === followedPlayer.value?.id);
  if (!pawn) return;
  let cameraLeft = view.scrollLeft; let cameraTop = view.scrollTop;
  let previousTime = performance.now();
  const until = previousTime + moveStepMs + 120;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** 输入帧时间，按时间间隔渐近棋子中心，走格结束或切换行动者后继续收敛镜头，无返回值。 */
  const frame = (now: number): void => {
    const bounds = view.getBoundingClientRect();
    const position = pawn.getBoundingClientRect();
    const left = Math.max(0, Math.min(view.scrollWidth - view.clientWidth, view.scrollLeft + position.left + position.width / 2 - bounds.left - view.clientLeft - view.clientWidth / 2));
    const top = Math.max(0, Math.min(view.scrollHeight - view.clientHeight, view.scrollTop + position.top + position.height / 2 - bounds.top - view.clientTop - view.clientHeight / 2));
    const dx = left - cameraLeft; const dy = top - cameraTop;
    const blend = reducedMotion ? 1 : 1 - Math.exp(-(now - previousTime) / 80);
    previousTime = now;
    cameraLeft += dx * blend; cameraTop += dy * blend;
    view.scrollTo({ left: cameraLeft, top: cameraTop, behavior: 'instant' });
    if (now < until || Math.abs(dx) > 1 || Math.abs(dy) > 1) followFrame = requestAnimationFrame(frame);
  };
  followFrame = requestAnimationFrame(frame);
}
/** 无入参，恢复局部地图并定位本人附近，无返回值。 */
function locateMe(): void { expandBoard(props.room.players.find(player => player.id === props.meId)); }
/** 无入参，按地图视窗的宽高完整展示棋盘，无返回值。 */
function fitBoard(): void {
  fullMap.value = true;
  const detached = !!props.dashboardTarget || !!props.spectator && !!props.compact;
  const heightLimit = detached || props.bounded ? Math.max(1, (viewport.value?.clientHeight ?? height.value) - 10) / height.value : props.stretch ? Math.max(240, window.innerHeight - Math.max(0, container.value?.getBoundingClientRect().top ?? 0) - 24) / height.value : 1;
  zoom.value = Math.max(detached ? 0.01 : props.bounded ? 0.15 : 0.3, Math.min(1, heightLimit, ((container.value?.clientWidth ?? size.value) - 6) / size.value));
  void nextTick(() => viewport.value?.scrollTo({ left: 0, top: 0, behavior: 'instant' }));
}
let spellView: { zoom: number; size: number; fullMap: boolean; left: number; top: number } | undefined;
/** 无入参，保持可读格距，将镜头定位到当前唯一生效目标，无返回值。 */
function focusEffect(): void {
  const segment = boardEffect.value;
  if (!segment?.boardEffect) return;
  cancelAnimationFrame(followFrame);
  fullMap.value = false; zoom.value = 1;
  size.value = Math.max(size.value, dimensions.value.columns * 112 + 16);
  void nextTick(() => {
    if (boardEffect.value !== segment || !viewport.value) return;
    const point = effectPoint(effectTarget.value ?? segment.from);
    viewport.value.scrollTo({ left: point.x - viewport.value.clientWidth / 2, top: point.y - viewport.value.clientHeight / 2, behavior: 'instant' });
    effectCamera.value = { left: viewport.value.scrollLeft, top: viewport.value.scrollTop };
  });
}
// 输入当前目标演出，桌面单屏保持铺满；其他布局临时调整视野并在需要时恢复，无返回值。
watch(boardEffect, effect => {
  if (props.town || desktopSingleScreen.value) return;
  if (effect && (localEffects() || cardSpellFor(effect) || fullCardSpellFor(effect))) {
    if (!spellView && (localEffects() || !fullMap.value)) spellView = { zoom: zoom.value, size: size.value, fullMap: fullMap.value, left: viewport.value?.scrollLeft ?? 0, top: viewport.value?.scrollTop ?? 0 };
    if (localEffects()) focusEffect(); else fitBoard();
  } else if (spellView) {
    const previous = spellView; spellView = undefined;
    zoom.value = previous.zoom; size.value = previous.size; fullMap.value = previous.fullMap;
    void nextTick(() => viewport.value?.scrollTo({ left: previous.left, top: previous.top, behavior: 'instant' }));
  }
}, { flush: 'sync' });
// 输入布局、观战模式与地图规模变化，重新测量可用区域。
watch([() => props.town, () => props.classicLayout, () => props.dashboardTarget, () => props.stretch, () => props.spectator, () => props.room.board.length, following], async () => {
  fullMap.value = false; lastWidth = 0;
  if (props.town) {
    zoom.value = 1; spellView = undefined;
    size.value = townCamera.frame.value.width;
    return;
  }
  await nextTick(); resizeBoard();
}, { flush: 'post' });
// 观战从所选模式开始，单屏保留全景。玩家第一次走格可以自动跟随，临时切换平面布局也保留视角。
watch([() => props.room.gameId, following], () => {
  if (following.value) townCamera.focus(followedPlayer.value?.position ?? 0, true);
  else townCamera.reset();
}, { immediate: !!props.spectator });
watch([following, () => props.spectator, () => props.dashboardTarget, () => props.targeting, fullMap, referencedTile, boardEffect, () => followedPlayer.value?.id, () => followedPlayer.value?.position, () => animatedPosition.value?.position, moving, zoom, size, height, availableWidth, availableViewportHeight], followPawn, { flush: 'post' });
watch([() => props.room.roomId, () => props.room.gameId], () => { referencedTile.value = null; });
onMounted(() => {
  observer = new ResizeObserver(resizeBoard);
  if (container.value) observer.observe(container.value);
  if (viewport.value) observer.observe(viewport.value);
  window.addEventListener('resize', resizeBoard);
  document.addEventListener('click', clearReference);
});
onBeforeUnmount(() => { cancelAnimationFrame(followFrame); observer?.disconnect(); window.removeEventListener('resize', resizeBoard); document.removeEventListener('click', clearReference); emit('animating', false); });
</script>
<template>
  <div ref="container" class="board-container" :class="{ 'town-mode': town, 'game-board': compact, 'dense-board': compact && dimensions.columns >= 14, 'immersive-board': stretch, 'detached-board': !!dashboardTarget }" :style="{ '--map-zoom': zoom, '--town-background': `url(${imageUrl('/images/board/town-background.png')})`, '--tile-background': `url(${imageUrl('/images/board/tile-common.png')})`, '--property-levels': `url(${imageUrl('/images/board/property-levels.png')})`, '--turn-arrow': `url(${imageUrl('/images/board/turn-arrow.svg')})` }">
    <div v-if="!town && (!stretch || dashboardTarget || spectator)" class="board-tools"><span class="eyebrow">{{ room.board.length }} 格城市 <span class="board-direction">· 顺时针前进 ↻</span></span><div class="board-controls"><button v-if="compact && !spectator" class="board-control" :aria-pressed="fullMap" @click="fitBoard">全图</button><button v-if="spectator && compact" class="board-control" :aria-pressed="following" @click="emit('view', 'follow')">跟随模式</button><button v-if="dashboardTarget && !spectator && meId" class="board-control" :aria-pressed="!fullMap" @click="locateMe">我的附近</button><button v-if="compact" class="board-control" @click="locateCurrent">定位棋子</button><label v-if="!spectator || !compact">缩放 <input v-model.number="zoom" aria-label="地图缩放" type="range" :min="dashboardTarget ? 0.01 : bounded ? 0.15 : 0.3" max="1.3" step="0.01" /></label></div></div>
    <p v-if="targetHint && !stretch" class="target-map-hint" role="status">{{ targetHint }}</p>
    <div ref="viewport" class="board-viewport">
      <div class="board-sizer" :style="town ? undefined : { width: `${size * zoom}px`, height: `${height * zoom}px` }">
        <slot v-if="town" name="stage" />
        <TownBoard v-if="town" :room="room" :inspect="inspect" :camera="townCamera" :covered="covered" :points="townPoints" :me-id="meId"
          :actor="opening ? undefined : followedPlayer?.id" :impacts="impactTiles" :animated="animatedPosition" :movement-label="movementLabel" :rolling="rolling" :dice="diceResult" :moving="moving" :motion="motion" :transfers="transfers" :step="step"
          :step-ms="moveStepMs" :roll="townDie" :landing="landing" :visited="visitedTiles" :action="townAction" :action-label="effectCaption" :locked="townLocked"
          :rotating="rotating" :activities="displayedActivityKinds" :countdown="turnsUntilRotation" :starts="startOwners"
          :markers="tradeMarkers" :referenced="referencedTile" :targeting="targeting" :eligible="eligibleTiles"
          :selected="selectedTargets ?? (selectedTarget == null ? [] : [selectedTarget])" :hint="targetHint"
          :rents="connectedRents" :descriptions="townDescriptions" :money="money" :effects="tileEffects"
          @select="(tile, point) => emit('select', tile, point)" @unavailable="emit('unavailable')" />
        <template v-else>
        <div class="board" :style="{ width: `${size}px`, height: `${height}px`, transform: `scale(${zoom})`, gridTemplateColumns: `repeat(${dimensions.columns}, 1fr)`, gridTemplateRows: `repeat(${dimensions.rows}, 1fr)` }">
          <button v-for="tile in room.board" :key="tile.id" :data-cash-tile="tile.id" class="tile" :class="[tile.type, `district-${tile.district}`, effectTiles.has(tile.id) ? `effect-target-${boardEffect?.boardEffect?.kind}` : '', { 'kamui-frozen': !!tile.kamuiCasterId && !!tile.kamuiTurns, 'is-rotating': tile.type === 'activity' && rotating, owned: tile.ownerId, mortgaged: tile.mortgaged, [`level-${tile.level}`]: true, 'my-position': tile.id === (animatedPosition && animatedPosition.id === meId ? animatedPosition.position : room.players.find(p => p.id === meId)?.position), 'motion-trail': visitedTiles.has(tile.id), 'motion-landing': landing && animatedPosition?.position === tile.id, 'current-position': compact && (animatedPosition?.id === current?.id ? animatedPosition?.position : current?.position) === tile.id, 'chat-referenced': referencedTile === tile.id, 'target-eligible': targeting && eligibleTiles?.includes(tile.id), 'target-selected': targeting && (selectedTargets ? selectedTargets.includes(tile.id) : selectedTarget === tile.id), 'target-unavailable': targeting && !eligibleTiles?.includes(tile.id) }]" :aria-description="startOwners[tile.id] ? `${startOwners[tile.id]?.name}的起点` : undefined" :aria-pressed="targeting ? (selectedTargets ? selectedTargets.includes(tile.id) : selectedTarget === tile.id) : undefined" :style="{ gridRow: tileCoordinates(tile.id, room.board.length).row, gridColumn: tileCoordinates(tile.id, room.board.length).column, '--owner': ownerColor(tile) }" :aria-label="describeTile(tile)" @click="emit('select', tile)">
            <svg v-if="referencedTile === tile.id" class="chat-reference-glow" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><rect x="2" y="2" width="96" height="96" rx="7" pathLength="100" /></svg>
            <span v-if="compact" class="tile-ground" aria-hidden="true"></span>
            <PropertyArt v-if="compact && tile.type === 'property'" class="property-tile-art" :level="tile.level" :series="tile.buildingSeries" />
            <span v-if="tile.ownerId" class="owner-strip"></span><span v-if="!stretch && tile.type === 'property' && tile.ownerId" class="tile-grade">{{ tile.level }}级</span>
            <span v-if="!compact && tile.type === 'property' && tile.level" class="building-decor" aria-hidden="true"><i v-for="building in tile.level" :key="building"></i><b v-if="tile.level === 3">★</b></span>
            <img v-if="tile.type !== 'property' && (compact || tile.type === 'supply')" class="special-tile-art"  :src="tile.type === 'activity' && tile.activityKind ? activityArt(`${displayedActivityKinds[tile.id] ?? tile.activityKind}-tile`) : imageUrl(`/images/tiles/${tile.type}.png`)" alt="" draggable="false" /><span v-if="!compact && tile.type !== 'supply'" class="tile-icon" :class="{ built: tile.level > 0 }" :key="`${tile.level}-${tile.ownerId}`">{{ tile.type === 'property' && tile.level > 0 ? '▥' : icons[tile.type] }}</span>
            <span v-for="effect in tileEffects.filter(effect => effect.tileId === tile.id)" :key="effect.key" class="tile-effect" :class="effect.kind" aria-hidden="true">{{ effect.kind === 'built' ? '✦' : effect.kind === 'bought' ? '⌂' : '✧' }}</span>
            <strong>
              <span class="tile-name" :title="tile.name" :class="{ 'has-property-effects': tile.type === 'property' && hasPropertyEffects(tile, room.constructionEffects) }">{{ tile.name }}</span>
              <PropertyGrade v-if="stretch && !desktopSingleScreen && tile.type === 'property'" :level="tile.level" />
              <span v-if="startOwners[tile.id] && tile.id === openingStartTile" class="start-avatar-hint">我的起点</span>
            </strong>
            <CharacterPawn
              v-if="startOwners[tile.id]"
              class="start-avatar"
              :class="{ mine: !spectator && startOwners[tile.id]?.id === meId }"
              :avatar-id="startOwners[tile.id]?.avatarId"
              :color="startOwners[tile.id]?.color"
              :title="`${startOwners[tile.id]?.id === meId && !spectator ? '我' : startOwners[tile.id]?.name}的起点`"
            />
            <small v-if="tile.type !== 'supply'">{{ tile.type === 'property' ? (tile.mortgaged ? '已抵押' : `¥${tile.price.toLocaleString()}${connectedRents[tile.id] === 35 ? ' ★★' : connectedRents[tile.id] === 20 ? ' ★' : ''}`) : ({ supply: '', start: `+${startIncome.toLocaleString()}`, chance: '好运降临', fortune: '惊喜奖励', jail: '休息一轮', activity: '游园活动' }[tile.type]) }}</small>
            <span v-if="stretch && tile.type === 'property'" class="tile-owner-label" :class="{ 'is-unowned': !tile.ownerId }" :style="{ '--owner-ink': tile.ownerId ? ownerTextColor(tile) : undefined }" :title="tile.ownerId ? `属于 ${tileOwner(tile)?.name ?? '玩家'}${tile.ownerId === meId && !spectator ? '（我）' : ''}${tile.mortgaged ? ' · 已抵押' : ''}` : '待购入'">
              <CharacterPawn v-if="tile.ownerId" :avatar-id="tileOwner(tile)?.avatarId" :color="ownerColor(tile)" />
              <PropertyGrade v-if="desktopSingleScreen && tile.ownerId" :level="tile.level" />
              <span class="tile-owner-name">{{ tile.ownerId ? tileOwner(tile)?.name ?? '玩家' : '待购入' }}</span>
              <b v-if="tile.ownerId && tile.ownerId === meId && !spectator" class="tile-owner-self">我</b>
            </span>
            <span v-else-if="compact && tile.type === 'property'" class="tile-ownership" :title="room.players.find(player => player.id === tile.ownerId)?.name ?? '待购入'"><i v-if="tile.ownerId" :style="{ background: ownerColor(tile) }"></i><PlayerText :text="room.players.find(player => player.id === tile.ownerId)?.name ?? '待购入'" :players="room.players" /><b v-if="tile.ownerId"> · {{ tile.level }}级</b></span>
            <span v-else-if="!stretch && tile.level" class="building-level">{{ '●'.repeat(tile.level) }}</span>
            <span v-if="tile.type === 'activity' && turnsUntilRotation <= 3" class="activity-tile-countdown">{{ turnsUntilRotation }}回合后轮换</span>
            <span class="tile-number">{{ tile.id }}</span>
          </button>
          <div v-for="(change, index) in money" :key="change.key" class="money-float" :class="{ expense: change.amount < 0 }" :style="{ gridRow: tileCoordinates(change.tileId, room.board.length).row, gridColumn: tileCoordinates(change.tileId, room.board.length).column, '--float-offset': `${index % 3 * 14}px` }" aria-hidden="true"><small><PlayerText :text="change.name" :players="room.players" /></small>{{ change.amount > 0 ? '+' : '−' }}¥{{ Math.abs(change.amount).toLocaleString() }}</div>
        </div>
        <div v-if="trapTiles.length" class="trap-map-layer" aria-hidden="true">
          <TileTrapMarker v-for="tile in trapTiles" :key="tile.id" class="trap-map-marker" :style="trapMarkerStyle(tile)" :barrier="tile.barrier" :meteor-charges="tile.meteorCharges ?? 0" :paused="!!tile.kamuiCasterId && !!tile.kamuiTurns" />
        </div>
        <div v-if="rotating" class="activity-rotation-glow" aria-hidden="true"></div>
        <div v-if="tradeMarkers.length" class="trade-map-layer">
          <div v-for="marker in tradeMarkers" :key="marker.id" class="trade-map-marker" :class="marker.gaining ? 'is-gaining' : 'is-losing'" :style="tradeMarkerStyle(marker.id)" role="img" :aria-label="`${marker.label}：${room.board[marker.id]?.name ?? ''} · ${marker.id}号地产`">
            <span class="trade-map-label" aria-hidden="true">{{ marker.label }}</span>
            <span class="trade-map-arrow" aria-hidden="true"></span>
          </div>
        </div>
        <div class="pawn-layer" aria-label="玩家位置">
          <div v-for="player in room.players.filter(p => !p.bankrupt)" :key="player.id" :data-player-id="player.id" class="map-character" :class="{ mine: player.id === meId, acting: player.id === current?.id, 'effect-pawn-hidden': effectPlayers.has(player.id), 'is-moving': moving && animatedPosition?.id === player.id, 'is-landing': landing && animatedPosition?.id === player.id }" :style="{ ...pawnStyle(player), '--step-duration': `${moveStepMs}ms` }" :title="`${player.name}${player.id === meId ? '（我）' : ''}`">
            <CharacterPawn variant="pawn" :avatar-id="player.avatarId" :color="player.color" :moving="moving && animatedPosition?.id === player.id" :landing="landing && animatedPosition?.id === player.id" />
            <span v-if="(player.defenseSpecializationTurns ?? 0) > 0" class="pawn-defense-shield" role="img" :aria-label="`${player.name}的防御特化剩余${player.defenseSpecializationTurns}回合`">🛡️</span>
          </div>
        </div>
        </template>
        <div v-if="!town && boardEffect" class="board-spell-stage" :style="{left:`${localEffectCamera ? effectCamera.left : 0}px`,top:`${localEffectCamera ? effectCamera.top : 0}px`,width:`${spellWidth}px`,height:`${spellHeight}px`}">
        <LiveCardSpellLayer v-if="cardSpellFor(boardEffect)" :key="boardEffectKey" :segment="boardEffect" :players="room.players" :board="room.board" :point="spellPoint" :player-point="spellPlayerPoint" :tile-size="spellTileSize" :width="spellWidth" :height="spellHeight" @done="finishBoardEffect" />
        <FullCardSpellLayer v-else-if="fullCardSpellFor(boardEffect)" :key="boardEffectKey" :segment="boardEffect" :players="room.players" :point="spellPoint" :player-point="spellPlayerPoint" :tile-size="spellTileSize" :width="spellWidth" :height="spellHeight" @done="finishBoardEffect" />
        <BoardEffectLayer v-else-if="boardEffect.boardEffect" :key="boardEffectKey" :id="boardEffect.id" :actor-id="boardEffect.playerId" :effect="boardEffect.boardEffect" :players="room.players" :board="room.board" :point="spellPoint" :player-point="spellPlayerPoint" :zoom="zoom" :tile-size="effectTileSize" :board-width="spellWidth" :board-height="spellHeight" @done="finishBoardEffect" />
        </div>
        <slot name="effect-overlay" :point="effectPoint" :player-point="effectPlayerPoint" :tile-size="effectTileSize" :width="town ? spellWidth : size * zoom" :height="town ? spellHeight : height * zoom" />
        <UniqueUrSpellLayer v-if="!town && lightSpell?.card.rarity==='UR'" :key="lightSpell.key" :card="lightSpell.card" :actor="lightSpellPoint" :targets="[lightSpellPoint]" :effect="lightSpell.effect??undefined" :width="town ? spellWidth : size*zoom" :height="town ? spellHeight : height*zoom" :tile-size="spellTileSize" compact/>
        <template v-else-if="!town && lightSpell"><div v-for="target in lightSpellTargets" :key="`${lightSpell.key}:${target.id}`" class="light-spell" :style="{left:`${target.x}px`,top:`${target.y}px`}"><FullSpellProp :card="lightSpell.card"/></div></template>
        <Teleport v-if="!town || $slots.controls" :to="dashboardTarget || 'body'" :disabled="!dashboardTarget" defer>
        <div class="board-center" :class="{ 'workbench-center': compact && $slots.controls, 'has-decision': decision }" :style="town || dashboardTarget ? undefined : centerStyle">
          <span class="center-label"><span class="status-dot"></span>{{ spectator ? '公共观战席' : '大富翁-奇迹大陆' }}</span>
          <h2>{{ compact ? '把城市，' : '一步好运' }}<br /><span>{{ compact ? '变成你的主场。' : '一城财富' }}</span></h2>
          <City />
          <div v-if="celebrating" class="village-confetti" aria-hidden="true"><i v-for="leaf in 18" :key="leaf" :style="{ '--leaf': leaf }">{{ leaf % 3 === 0 ? '✦' : '▰' }}</i></div>
          <Teleport :to="statusTarget || 'body'" :disabled="!statusTarget" defer>
          <div class="turn-display"><PanelFrame v-if="stretch" variant="notice" ornament="right" />
            <template v-if="town && opening">
              <span class="town-lottery-icon" aria-hidden="true">✦</span>
              <div class="turn-identity"><strong>开场抽签</strong><small>{{ room.players.length }} 位玩家 · {{ room.board.length }} 格</small></div>
            </template>
            <template v-else>
              <CharacterPawn v-if="current" :avatar-id="current.avatarId" :color="current.color" />
              <div class="turn-identity"><strong><template v-if="town">{{ current ? seatName(current) : '玩家' }}{{ room.status === 'playing' ? current?.id === meId && !spectator ? ' · 你的回合' : ' 的回合' : '' }}</template><PlayerText v-else :text="current?.name ?? '玩家'" :players="room.players" />{{ stretch ? '' : room.status === 'finished' ? '赢下了城市' : '的回合' }}</strong><small>{{ room.status === 'finished' ? '本局财富赢家' : `第 ${room.turnNumber} 次行动` }}</small><small v-if="room.cityRentPercent !== undefined" class="city-rent-status" :title="`每发放 ${room.turnOrder.length} 次起点奖励，全城租金增加 10 个百分点`">全城租金 +{{ room.cityRentPercent }}%</small></div>
            </template>
            <slot name="action-status" :presentation="effectCaption || (town && animatedPosition ? movementLabel : undefined)" />
            <DiceFace v-if="!diceTarget && (desktopDice && stretch || !diceFullscreen && (!stretch || room.dice !== null))" :class="{ 'turn-die-placeholder': desktopDice && stretch && (diceFullscreen || room.dice === null) }" :aria-hidden="desktopDice && stretch && (diceFullscreen || room.dice === null) ? true : undefined" :value="room.dice" />
            <slot name="summary" />
          </div>
          </Teleport>
          <div v-if="$slots.controls" class="board-center-controls"><slot name="controls" /></div>
          <div class="turn-order"><span v-for="id in room.turnOrder" :key="id" :class="{ active: id === current?.id, eliminated: room.players.find(p => p.id === id)?.bankrupt }" :style="{ '--player-color': room.players.find(p => p.id === id)?.color }"><PlayerText :text="room.players.find(p => p.id === id)?.name ?? '玩家'" :players="room.players" /></span></div>
          <slot name="center-overlay" />
        </div>
        </Teleport>
      </div>
    </div>
    <Teleport to="body">
      <DesktopDiceThrow v-if="!townDie && (desktopDice || town) && diceFullscreen && motion && motionPlayer && diceResult !== null" :key="motion.id" :board="container" :player="motionPlayer" :mine="!spectator && motionPlayer.id === meId" :value="diceResult" :rolling="rolling" :duration="diceRollMs" />
    </Teleport>
    <div ref="feedbackArea" class="board-local-feedback"></div>
    <Teleport :to="diceTarget || feedbackArea || 'body'" defer>
      <Transition name="dice-overlay">
        <div v-if="!desktopDice && !town && diceFullscreen && motion && motionPlayer" :key="motion.id" class="dice-overlay" :class="{ 'is-rolling': rolling }" role="status" aria-live="polite">
          <div class="dice-stage" aria-hidden="true"><HolidayDiceEffects :rolling="rolling" /><DiceFace :value="rolling ? diceFace : diceResult" :rolling="rolling" :settled="!rolling" /></div>
          <div class="dice-overlay-caption"><strong><PlayerText :text="motionPlayer.name" :players="room.players" /></strong><span>{{ movementLabel }}</span></div>
        </div>
      </Transition>
      <Transition name="motion-feedback">
        <div v-if="!town && motion && motionPlayer && !diceFullscreen && !motion.boardEffect" :key="motion.id" class="board-motion-feedback" :class="{ 'is-rolling': rolling, 'is-settled': !rolling }" :style="{ '--motion-color': motionPlayer.color }" role="status" aria-live="polite">
          <div v-if="diceResult !== null" class="dice-stage" aria-hidden="true"><HolidayDiceEffects :rolling="rolling" /><DiceFace :value="rolling ? diceFace : diceResult" :rolling="rolling" :settled="!rolling" /></div>
          <CharacterPawn v-else :avatar-id="motionPlayer.avatarId" :color="motionPlayer.color" :moving="moving" />
          <div class="motion-caption"><strong><PlayerText :text="motionPlayer.name" :players="room.players" /></strong><span>{{ movementLabel }}</span><div v-if="!rolling && motion.path.length" class="motion-progress" aria-hidden="true"><i :style="{ width: `${step / motion.path.length * 100}%` }"></i></div></div>
        </div>
      </Transition>
    </Teleport>
    <div class="map-legend"><span v-for="(name, i) in districts" :key="i"><i :class="`district-${i}`"></i>{{ name }}</span></div>
    <div v-if="compact" class="board-state-legend"><span>彩色边框 · 地产主人</span><span>0级土地 · 1～3级建筑</span><span><TileTrapMarker :barrier="true" :meteor-charges="0" :paused="false" />路障 · 经过即停</span><span><TileTrapMarker :barrier="false" :meteor-charges="1" :paused="false" />陨星 · 数字为剩余截停次数</span><span>▨ 条纹 · 已抵押</span></div>
  </div>
</template>
<style scoped>
.city-rent-status { padding: 0 6px; border-radius: 6px; background: #f4e9d7; white-space: nowrap; font-variant-numeric: tabular-nums; }
.tile .tile-name.has-property-effects { color:#b17a16; font-weight:900; }
.trap-map-layer { position:absolute; inset:0; z-index:5; pointer-events:none; }
.trap-map-marker { position:absolute; }
.board-state-legend > span { display:inline-flex; align-items:center; gap:4px; }
.board-state-legend .tile-trap-marker { --trap-size:20px; }
.board-container { position:relative; }
.board-spell-stage { position:absolute;z-index:20;pointer-events:none; }
/* 传送的棋子由立体场景绘制，保留原卡的门、光环与粒子。 */
.light-spell { position:absolute;z-index:21;width:48px;height:48px;transform:translate(-50%,-120%);pointer-events:none;animation:light-spell .9s ease-out both; }
@keyframes light-spell { 0% { opacity:0;scale:.5; } 20%,65% { opacity:1;scale:1; } 100% { opacity:0;translate:0 -16px; } }
.board-local-feedback { position:absolute; inset:0; pointer-events:none; z-index:13; }
.board-local-feedback .dice-overlay { position:absolute; gap:12px; background:#fff9ebb8; backdrop-filter:blur(2px); pointer-events:none; touch-action:auto; }
.board-local-feedback .dice-overlay .die { width:92px; height:92px; padding:16px; gap:7px; }
.board-local-feedback .board-motion-feedback { position:absolute; bottom:10px; max-width:calc(100% - 20px); gap:10px; padding:8px 12px; }
.effect-pawn-hidden { visibility:hidden; }
.pawn-defense-shield { position:absolute; top:0; left:80%; transform:translate(-50%,-32%); font-size:clamp(10px,calc(var(--pawn-size) * .38),20px); line-height:1; filter:drop-shadow(0 1px 1px #243d34aa); }
.tile.kamui-frozen .property-tile-art,.tile.kamui-frozen .tile-icon,.tile.kamui-frozen .building-decor { opacity:.25; filter:grayscale(.7); }
.tile.effect-target-kamui .property-tile-art,.tile.effect-target-kamui .tile-icon,.tile.effect-target-kamui .building-decor { transform-origin:center; animation:property-swallowed 1800ms ease-in-out both; }
.tile.effect-target-kamuiRelease .property-tile-art,.tile.effect-target-kamuiRelease .tile-icon,.tile.effect-target-kamuiRelease .building-decor { transform-origin:center; animation:property-restored 1800ms ease-in-out both; }
.tile.effect-target-blackhole { box-shadow:inset 0 0 26px #9e79b45c; }
.tile.effect-target-tornado .property-tile-art,.tile.effect-target-tornado .tile-icon,.tile.effect-target-tornado .building-decor { animation:property-storm 2400ms ease-in-out both; }
@keyframes property-swallowed { 0%,20% { scale:1; opacity:1; } 70%,100% { scale:.1; opacity:0; rotate:90deg; } }
@keyframes property-restored { 0%,25% { scale:.1; opacity:0; rotate:-90deg; } 85%,100% { scale:1; opacity:1; rotate:0deg; } }
@keyframes property-storm { 0%,25%,80%,100% { translate:0; } 35%,55%,75% { translate:-3px; } 45%,65% { translate:3px; } }

.trade-map-layer { position: absolute; inset: 0; z-index: 7; pointer-events: none; }
.tile > .start-avatar { position: absolute; top: 3px; right: 3px; z-index: 3; width: min(34px, 36%); height: auto; aspect-ratio: 1; border: 1px solid #fff9ed; border-radius: 50%; box-shadow: 0 0 0 1px #6b4d3666; }
.game-board .tile > .start-avatar { top: 38px; }
.game-board .tile.property > .start-avatar { top: 34px; }
.desktop-single-screen .game-board .tile > .start-avatar { top: 18px; }
.tile > .start-avatar.mine { box-shadow: 0 0 0 1px #6b4d36; }
.board-container:not(.game-board) .tile > strong:has(> .start-avatar-hint) { position: relative; }
.start-avatar-hint { position: absolute; top: 100%; left: 50%; transform: translateX(-50%); padding: 1px 4px; border-radius: 4px; background: #fff9e9; color: #55432d; font-size: 10px; line-height: 1.2; white-space: nowrap; pointer-events: none; }
.tile.supply > .special-tile-art { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; border-radius: inherit; pointer-events: none; }
.trade-map-marker { position: absolute; filter: drop-shadow(0 2px 3px #49311d55); }
.trade-map-marker.is-gaining { color: #248547; }
.trade-map-marker.is-losing { color: #ce3e39; }
.trade-map-label { position: absolute; left: var(--trade-label-x); top: var(--trade-label-y); transform: translate(-50%, -50%); padding: 2px 7px; border: 2px solid currentColor; border-radius: 8px; background: #fffdf5; font-size: 12px; line-height: 1.4; font-weight: 800; white-space: nowrap; }
.trade-map-arrow { position: absolute; left: 0; top: 0; width: 48px; height: 46px; transform: translate(-50%, -50%) rotate(var(--trade-arrow-angle)); }
.trade-map-arrow::before { content: ''; position: absolute; inset: 0; background: var(--turn-arrow) center / contain no-repeat; animation: trade-arrow-float 1.8s ease-in-out infinite; }
.is-gaining .trade-map-arrow::before { filter: hue-rotate(85deg) saturate(1.4); }
.is-losing .trade-map-arrow::before { filter: hue-rotate(-45deg) saturate(1.4); }
@keyframes trade-arrow-float { 50% { transform: translateY(3px); } }
@media (prefers-reduced-motion: reduce) { .trade-map-arrow::before { animation: none; } }
</style>
