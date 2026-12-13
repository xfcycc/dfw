<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue';
import type { ActivityKind, MotionSegment, PublicPlayer, PublicRoomState, Tile } from '../../shared/types';
import { boardDimensions, hasPropertyEffects, isKamui, landingRentFor, treasureReward } from '../../shared/rules';
import { seatName } from '../town/labels';
import { townSeats } from '../town/figurePool';
import { arcHeight, project, seatOnTile, type Ground, type TileAnchor, type TownCamera } from '../town/camera';
import type { CashChange, TownAction } from '../composables/useGameEffects';
import type { createTown, Piece } from '../town/renderer';
import type { DiceRoll } from '../town/throw';
import type { TownVehicle } from '../town/effects';
import type { TileLight } from '../town/lights';
import { ACTIVITY_NAMES } from '../activity-art';
import { fullCardSpellFor } from '../full-card-spells';
import { playSound } from '../audio';
import CharacterPawn from './CharacterPawn.vue';
import TileTrapMarker from './TileTrapMarker.vue';
import DiceFace from './DiceFace.vue';

const props = defineProps<{
  room: PublicRoomState; points: Ground[]; camera: TownCamera; meId?: string; actor?: string;
  animated: { id: string; position: number } | null; moving: boolean; stepMs: number;
  motion?: MotionSegment | null; transfers: number[]; step: number;
  movementLabel: string; impacts: number[]; inspect?: number; covered?: boolean; rolling: boolean; dice: number | null;
  roll: DiceRoll | null;
  landing: boolean; visited: Set<number>; action?: TownAction; actionLabel?: string; locked: boolean; rotating: boolean;
  activities: Record<number, ActivityKind>; countdown: number; starts: Partial<Record<number, PublicPlayer>>;
  markers: { id: number; gaining: boolean; label: string }[]; referenced: number | null;
  targeting?: boolean; eligible?: number[]; selected: number[]; hint?: string; rents: number[];
  descriptions: string[];
  money: CashChange[];
  effects: { key: string; tileId: number; label: string; start: number }[];
}>();
const emit = defineEmits<{ select: [tile: Tile, point: TileAnchor]; unavailable: [] }>();
const stage = ref<HTMLElement>();
const canvas = ref<HTMLCanvasElement>();
const ready = ref(false);
const hover = ref<number>();
const keyboardTile = ref<number>();
const { frame, view, tracking, overview, transit, inspection, route, beginMove, reset, focus, rotate, pan, zoom } = props.camera;
const players = computed(() => new Map(props.room.players.map(p => [p.id, p])));
const colors = computed(() => new Map(props.room.players.map(p => [p.id, p.color])));
const actorTile = computed(() => props.animated?.position ?? players.value.get(props.actor ?? '')?.position ?? 0);
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const hop = ref(0);
let animation = 0;
let hoverFrame = 0;
let renderer: ReturnType<typeof createTown> | undefined;
let observer: ResizeObserver | undefined;
let disposed = false;
watch(() => props.room.turnNumber, () => { route.value = false; });
watch(() => props.covered || props.locked, blocked => { if (blocked) leaveMap(); });
watch(() => props.targeting, () => { route.value = false; hover.value = undefined; });
// 地契与落地决策共用弹窗。延迟挂载、从防御切到付款时，地块编号可能不变，弹窗却换了。
watch([stage, frame, () => props.inspect, () => props.covered], ([map, , id], _, onCleanup) => {
  inspection.value = undefined;
  const layer = map?.parentElement?.querySelector('#town-stage');
  if (id == null || !map || !layer) return;
  let active: HTMLElement | null = null;
  const resize = new ResizeObserver(measure);
  /** 无入参，根据当前可见弹窗为地块留出画面，横屏优先保持左侧取景，无返回值。 */
  function measure(): void {
    const panel = layer?.querySelector<HTMLElement>('.stage-dialog > :is(.town-detail,.town-decision)') ?? null;
    if (panel !== active) {
      resize.disconnect();
      active = panel;
      if (panel) resize.observe(panel);
    }
    if (!map || !panel || id == null) { inspection.value = undefined; return; }
    const rect = map.getBoundingClientRect(), dialog = panel.getBoundingClientRect();
    const left = Math.min(rect.width, dialog.left - rect.left);
    const above = Math.min(rect.height, dialog.top - rect.top);
    const side = left >= 134 || left * rect.height > above * rect.width;
    const width = side ? left : rect.width, height = side ? rect.height : above;
    inspection.value = Math.min(width, height) < 72 ? undefined : { id, width, height };
  }
  const changes = new MutationObserver(measure);
  changes.observe(layer, { childList: true });
  measure();
  onCleanup(() => { changes.disconnect(); resize.disconnect(); });
}, { flush: 'post' });

// 飞行动作在整段路径上只起降一次，普通走格继续按每一格起跳。
const rideSkin = computed(() => props.motion?.sourceSkinId ?? props.motion?.beforeEvent?.skinId ?? '');
const vehicle = computed<TownVehicle | undefined>(() => {
  const skin = rideSkin.value;
  if (skin === 'card_dora_takecopter') return 'copter';
  if (skin === 'chance_banana_peel') return 'slide';
  if (skin === 'card_journey_kite_cloud' || skin === 'chance_somersault_cloud') return 'cloud';
  if (skin === 'card_anime_g13' || skin === 'card_dragonball_fly_air') return 'flight';
  if (skin === 'card_meme_reverse_parking' || skin === 'chance_kart_boost') return 'car';
  if (skin === 'card_trisolaris_curvature' || skin === 'card_crossover_doubleBoost' || skin === 'chance_engine_burn') return 'boost';
});
// 只在现有走格节拍之间插值。取消、重连和瞬移直接采用公开位置，不额外发送落地事件。
watch(() => props.animated, (next, previous) => {
  cancelAnimationFrame(animation);
  transit.value = undefined;
  hop.value = 0;
  if (!next) return;
  if (!previous) {
    hover.value = undefined;
    beginMove(next.position);
  }
  if (reduced.matches || !props.moving || previous?.id !== next.id || props.transfers.includes(props.step)) return;
  const from = props.points[previous.position], to = props.points[next.position];
  const start = performance.now();
  /** 输入帧时间，按步长抛物线更新棋子和跟随镜头，无返回值。 */
  function tick(time: number): void {
    const t = Math.max(0, Math.min(1, (time - start) / props.stepMs));
    let lift = 0;
    if (vehicle.value) {
      const traveled = props.step - 1 + t;
      const before = props.transfers.includes(props.step - 1) ? t : traveled;
      const after = props.transfers.includes(props.step + 1) ? 1 - t : props.motion!.path.length - traveled;
      const rise = Math.min(1, 1.64 * Math.min(before, after));
      const altitude = vehicle.value === 'slide' ? .062 : vehicle.value === 'car' ? .18 : .44 + .045 * Math.sin(traveled * 2.7);
      hop.value = rise * rise * (3 - 2 * rise) * altitude;
      // 跟随只看起降进度，避免旋翼轻微起伏和逐格跳跃把相机也带着上下晃。
      if (altitude > .2) lift = Math.min(1, 2.6 * before, 1.64 * after);
    } else hop.value = 1.28 * t * (1 - t);
    transit.value = t < 1 ? { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t, lift } : undefined;
    if (t < 1) animation = requestAnimationFrame(tick);
  }
  tick(start);
});

// 跟随当前真实路径构造这一跳的道具和入口，瞬移不会经过中途地块。
const journey = computed(() => {
  const segment = props.motion;
  if (!segment || !props.animated || !props.moving && !props.landing) return;
  const card = fullCardSpellFor(segment);
  return { actor: segment.playerId, start: performance.now(), landing: props.landing, draw: !!segment.event,
    from: props.points[segment.path[props.step - 2] ?? segment.from], through: props.transfers.includes(props.step),
    next: props.transfers.includes(props.step + 1) ? undefined : props.points[segment.path[props.step]],
    to: props.points[props.animated.position], first: props.step === 1, last: props.step === segment.path.length, stepMs: props.stepMs, vehicle: vehicle.value,
    mechanism: card?.mechanism ?? segment.beforeEvent?.mechanism, skin: rideSkin.value };
});

// 换位时只改变展示位置，结算仍由原队列按片段编号完成。
const relocation = computed(() => props.action?.effect.moves.length ? props.action : undefined);
const actionTime = ref(0);
const arrived = computed(() => actionTime.value >= .5);
// 换位、乱序、聚拢用真人物越过街道。首尾座次独立计算，避免中途同格人数变化把轨迹拉偏。
const flights = computed(() => {
  const effect = relocation.value?.effect;
  if (!effect || !['swap','swapAny','shuffle','gravity'].includes(effect.kind)) return;
  const players = props.room.players.filter(p => !p.bankrupt);
  /** 输入格号、玩家与是否已抵达，返回这名玩家在该端的棋托中心和大小。 */
  const seat = (id: number, who: string, after: boolean) => {
    const group = players.filter(p => (after ? effect.moves.find(m => m.playerId === p.id)?.to ?? p.position : p.position) === id);
    const foot = seatOnTile(group.findIndex(p => p.id === who), group.length);
    return { x: props.points[id].x + foot.x, z: props.points[id].z + foot.z, size: foot.size };
  };
  return effect.moves.map(move => ({ id: move.playerId, from: seat(move.from, move.playerId, false), to: seat(move.to, move.playerId, true) }));
});
const airborne = computed(() => {
  const u = Math.max(0, Math.min(1, (actionTime.value - .14) / .7));
  const t = u * u * (3 - 2 * u), arc = Math.sin(u * Math.PI);
  return flights.value?.map(({ id, from, to }, i) => {
    const dx = to.x - from.x, dz = to.z - from.z, span = Math.hypot(dx, dz);
    const bend = arc * Math.min(.26, .58 / (span || 1));
    return { id, x: from.x + dx * t - dz * bend, z: from.z + dz * t + dx * bend,
      size: (from.size + (to.size - from.size) * t) * (1 - .14 * arc),
      elevation: arc * (1.06 + span * .26 + i * .16), direction: Math.sign(dx || dz) };
  });
});
// 远处的单一目标按真实出手方向跟拍，转移手牌时方向相反。短距离留在同一镜头里。
const projectile = computed(() => {
  const action = props.action;
  if (!action || relocation.value) return;
  const { effect, actor } = action;
  if (effect.triggered || effect.beforeTiles.length > 1 || (effect.playerIds?.length ?? 0) > 2 || effect.paymentBefore != null) return;
  if (['meteor', 'tornado', 'barrierHit', 'kamuiRelease', 'shieldBlock', 'treasureClaim', 'concertRent'].includes(effect.kind)) return;
  const other = props.room.players.find(p => p.id !== actor && effect.playerIds?.includes(p.id));
  const caster = players.value.get(actor);
  const destination = effect.beforeTiles[0]?.id ?? other?.position;
  if (!caster || destination == null) return;
  const a = props.points[caster.position], b = props.points[destination];
  if (Math.hypot(a.x - b.x, a.z - b.z) <= 2.2) return;
  if (effect.kind === 'steal') return { from: b, to: a, start: .21, end: .85, height: .64 };
  return { from: a, to: b, start: .155, end: effect.beforeTiles.length ? .45 : .43, height: .48 };
});
watchEffect(() => {
  if (projectile.value) {
    const { from, to, start, end, height } = projectile.value;
    const u = Math.max(0, Math.min(1, (actionTime.value - start) / (end - start)));
    props.camera.flying.value = { x: from.x + (to.x - from.x) * u, z: from.z + (to.z - from.z) * u,
      elevation: 4 * u * (1 - u) * arcHeight(from, to, height) };
  } else {
    const paths = airborne.value;
    props.camera.flying.value = paths?.find(p => p.id === props.actor) ?? paths?.[0];
  }
});
watch(() => projectile.value ? props.action : relocation.value, (transfer, _, onCleanup) => {
  actionTime.value = 0;
  if (!transfer) return;
  let frameId = 0;
  /** 输入本帧时刻，只更新模型位移，不改变原演出队列，无返回值。 */
  function advance(now: number): void {
    if (!transfer) return;
    actionTime.value = reduced.matches ? 1 : Math.min(1, Math.max(0, (now - transfer.start) / transfer.duration));
    if (actionTime.value < 1) frameId = requestAnimationFrame(advance);
  }
  advance(performance.now());
  onCleanup(() => cancelAnimationFrame(frameId));
}, { immediate: true });
/** 输入玩家，返回当前帧实际占用的格号，位置变化由服务端的移动记录决定。 */
function standingTile(player: PublicPlayer): number {
  if (props.animated?.id === player.id) return props.animated.position;
  const move = relocation.value?.effect.moves.find(m => m.playerId === player.id);
  return move ? (arrived.value ? move.to : move.from) : player.position;
}
// 驻足位置由地块与同格人数决定。旋转相机只改变朝向，棋托不能随着视线在格子里滑动。
const residents = computed(() => {
  const groups = new Map<number, PublicPlayer[]>();
  for (const player of props.room.players) {
    if (player.bankrupt) continue;
    // 采用屏幕上正在经过的格子，不能按快照终点提前收起建筑。
    const traveling = props.animated?.id === player.id;
    const id = standingTile(player);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(player);
    if (traveling && props.moving && props.motion && !props.transfers.includes(props.step)) {
      const from = props.motion.path[props.step - 2] ?? props.motion.from;
      if (from !== id) {
        if (!groups.has(from)) groups.set(from, []);
        groups.get(from)!.push(player);
      }
    }
  }
  return groups;
});
/** 输入地块和人物，按格内前排、后排给出不超出棋盘边缘的落脚点与模型比例。 */
function stance(id: number, player: PublicPlayer) {
  const group = residents.value.get(id) ?? [];
  const index = group.indexOf(player);
  return index < 0 ? seatOnTile(group.length, group.length + 1) : seatOnTile(index, group.length);
}
const seats = computed(() => townSeats(props.room));
const pieces = computed<Piece[]>(() => {
  const result: Piece[] = [];
  for (const { player, figure } of seats.value) {
    if (player.bankrupt) continue;
    const moving = props.animated?.id === player.id;
    const id = standingTile(player);
    const point = moving && transit.value || props.points[id];
    const together = residents.value.get(id)!.length;
    const foot = stance(id, player);
    let direction = 0;
    if (moving && transit.value && props.motion) {
      const fromId = props.motion.path[props.step - 2] ?? props.motion.from;
      const prev = stance(fromId, player), from = props.points[fromId], to = props.points[id];
      const remaining = Math.min(1, Math.hypot(to.x - point.x, to.z - point.z));
      foot.size += (prev.size - foot.size) * remaining;
      foot.x += (prev.x - foot.x) * remaining;
      foot.z += (prev.z - foot.z) * remaining;
      direction = (to.x - from.x) * Math.cos(view.value.yaw) - (to.z - from.z) * Math.sin(view.value.yaw);
    }
    let elevation = moving ? hop.value : 0;
    const flight = airborne.value?.find(p => p.id === player.id);
    if (flight) {
      result.push({ player, figure, tile: id, active: player.id === props.actor, together, ...flight });
      continue;
    } else if (relocation.value?.effect.moves.some(move => move.playerId === player.id)) {
      const t = actionTime.value;
      const lift = Math.min(1, Math.max(0, arrived.value ? (.88 - t) / .34 : (t - .1) / .31));
      foot.size *= 1 - lift * lift;
      elevation = .7 * (1 - (1 - lift) ** 2);
      direction = arrived.value ? 1 : -1;
    }
    result.push({ player, figure, tile: id, size: foot.size, direction, active: player.id === props.actor, together,
      x: point.x + foot.x, z: point.z + foot.z, elevation });
  }
  return result;
});

/** 无入参，在图形环境不可用时通知房间保留原版棋盘，无返回值。 */
function fallback(): void { if (!disposed) emit('unavailable'); }
onMounted(async () => {
  const element = stage.value!;
  observer = new ResizeObserver(() => {
    if (element.clientWidth && element.clientHeight) frame.value = { width: element.clientWidth, height: element.clientHeight };
  });
  observer.observe(element);
  try {
    const module = await import('../town/renderer');
    if (disposed) return;
    renderer = module.createTown(canvas.value!, props.camera.animating);
    ready.value = true;
  } catch (error) { console.warn('立体小镇初始化失败', error); fallback(); }
});
const { rollingAtCenter, toss } = props.camera;
// 轨迹只解算一次，回镜沿用原位置。轻量版不会加载 Three.js 或建立物理场景。
watch([ready, () => props.roll], ([loaded, roll]) => {
  if (!loaded || !roll) { toss.value = null; return; }
  if (toss.value?.start === roll.start) toss.value = { ...toss.value, retreat: roll.retreat };
  else toss.value = renderer!.planThrow(roll, boardDimensions(props.points.length).rows / 2 - 1.63);
});
const landingPoint = computed(() => project(view.value, toss.value!.landing));
// 足下的描边由立体场景绘制，地名仍保留独立的键盘焦点和点击区域。
const lighting = computed<TileLight[]>(() => props.room.board.map(({ id }) => {
  if (rollingAtCenter.value) return;
  if (props.impacts.includes(id) || id === props.inspect || id === props.referenced || (props.landing && actorTile.value === id)
    || (props.targeting && props.selected.includes(id))) return 'selected';
  const targeting = props.targeting && !inspection.value;
  if (targeting && !props.eligible?.includes(id)) return 'dim';
  if (!props.animated && hover.value === id) return 'hover';
  if (route.value && distance(id) >= 1 && distance(id) <= 6) return 'eligible';
  if (targeting) return 'eligible';
}));
// 命中时把公开外观合入展示副本。不改房间快照、抵押状态和实际操作对象。
const visibleBoard = computed(() => {
  const after = props.action?.changed && props.action.effect.afterTiles;
  if (!after || !after.length) return props.room.board;
  return props.room.board.map(tile => {
    const result = after.find(t => t.id === tile.id);
    return result ? { ...tile, ...result } : tile;
  });
});
const layout = computed(() => {
  if (!ready.value) return;
  return { board: visibleBoard.value, points: props.points, colors: colors.value, activities: props.activities, residents: residents.value };
});
let rendered: typeof layout.value;
// 等画布挂载后，在 Vue 排姓名牌前完成棋子装配。首帧和换装时就能读到实际宽度。
watchEffect(() => {
  const next = layout.value;
  if (!next || !renderer) return;
  try {
    if (next !== rendered) {
      renderer.update(next.board, next.points, next.colors, next.activities, next.residents, !!props.action);
      rendered = next;
    }
    renderer.draw(view.value, pieces.value, lighting.value, !!props.covered, toss.value,
      { action: props.action, journey: journey.value, cash: props.money, changes: props.effects });
  } catch (error) { console.warn('立体小镇绘制失败', error); fallback(); }
});
onBeforeUnmount(() => {
  props.camera.flying.value = undefined;
  toss.value = null;
  disposed = true;
  observer?.disconnect();
  cancelAnimationFrame(hoverFrame);
  cancelAnimationFrame(animation);
  transit.value = undefined;
  inspection.value = undefined;
  renderer?.dispose();
});

// 外圈放地名和地契，内圈放玩家头像。随镜头投影，转到任何方位后文字仍保持正立。
const cells = computed(() => {
  const { columns, rows } = boardDimensions(props.points.length);
  return props.points.map((point, id) => {
    const pos = project(view.value, point);
    const edgeX = Math.abs(point.x) === (columns - 1) / 2 ? Math.sign(point.x) : 0;
    const edgeZ = Math.abs(point.z) === (rows - 1) / 2 ? Math.sign(point.z) : 0;
    const gap = edgeX && edgeZ ? .65 : .9;
    const label = project(view.value, { x: point.x + edgeX * gap, z: point.z + edgeZ * gap });
    const dx = label.x - pos.x, dy = label.y - pos.y;
    const { scale, pitch } = view.value;
    const high = residents.value.has(id) || visibleBoard.value[id].level > 1;
    // 正对镜头的远端格会把立牌投到棋子头部，按模型高度把它移到上方。
    const clearance = high && dy < 0 && Math.abs(dx) < scale * .64
      ? Math.min(pos.y - 17, Math.cos(pitch) * scale * (props.moving && residents.value.has(id) ? 1.32 : 1.03) + Math.min(24, scale * .27)) : 0;
    return { ...pos, dx, dy, corner: !!(edgeX && edgeZ), labelY: clearance > 0 ? Math.min(dy, -clearance) : dy };
  });
});
/** 输入棋子，返回屏幕上的脚底、头顶和横向占用范围，供名牌、地名和收支标记避让。 */
function silhouette(piece: Piece) {
  const { pitch, scale } = view.value;
  const foot = project(view.value, piece, piece.elevation);
  const head = renderer?.outline(piece.player.id);
  const size = piece.size * scale;
  return { piece, ...foot, radius: size * (head?.half ?? .38),
    top: foot.y - size * (.72 * Math.cos(pitch) + (head?.crown ?? .4)) };
}
/** 输入棋子、收支总行数和本行序号，返回绕开同格人物、地名和界面边缘的坐标。 */
function badge(piece: Piece, rows = 0, line = 0) {
  const { scale, pitch, width, height } = view.value;
  const { dx, dy, corner } = cells.value[piece.tile];
  const shared = piece.together > 1;
  // 同格头像按屏幕上棋子的左右顺序排成一行，整组避让。近竖直视角下也不会叠到另一名玩家脸上。
  const group = shared && (!compact.value || rows) ? pieces.value.filter(p => p.tile === piece.tile) : [piece];
  const heads = group.map(silhouette).sort((a, b) => a.x - b.x);
  const first = heads[0], last = heads[heads.length - 1];
  const half = rows ? rows * 14.5 : shared ? Math.min(12, Math.max(7, scale * .09 + 2)) : Math.max(9, Math.min(19, scale * .19 + 2));
  const spacing = half * 2 + 4;
  const offset = (heads.findIndex(h => h.piece === piece) - (heads.length - 1) / 2) * spacing;
  const named = !shared && (closeUp.value || piece.active && !compact.value);
  const length = piece.player.id === props.meId ? 1 : seatName(piece.player).length;
  const w = rows ? 88 : named ? Math.min(61, Math.max(31, scale * .6), half + 10 + length * 7) : half + (heads.length - 1) * spacing / 2;
  const size = piece.size * scale;
  const gap = rows ? Math.min(45, scale * .23) : compact.value || shared ? 3 : 9;
  const x = (first.x + last.x) / 2;
  const above = { x, y: Math.min(...heads.map(h => h.top)) - half - gap };
  const below = { x, y: Math.max(...heads.map(h => h.y)) + size * .29 * Math.sin(pitch) + half + gap };
  const shift = Math.sign(dx || 1) * (Math.max(...heads.map(h => Math.abs(h.x - x) + h.radius)) + w + gap);
  const mid = (first.y + last.y) / 2 - .37 * size * Math.cos(pitch);
  const inner = { x: x - shift, y: mid }, outer = { x: x + shift, y: mid };
  // 优先放到路内。转弯时依次试探四个方位，避开相邻立牌、其他棋子和屏幕操作区。
  const sides = dy > 0 ? [above, below] : [below, above];
  if (!shared && !corner && Math.abs(dx) > scale * .63) sides.unshift(inner, outer);
  else sides.push(inner, outer);
  const at = sides.find(p => {
    if (p.x < w || p.x > width - w || p.y < half + 36 || p.y > height - half - 43) return false;
    if (cells.value.some(c => Math.abs(c.x + c.dx - p.x) < w + Math.min(56, scale * .47)
      && Math.abs(c.y + c.labelY - p.y) < half + (detail.value ? 23 : compact.value ? 9 : 15))) return false;
    return !pieces.value.some(other => {
      if (other.tile === piece.tile) return false;
      const head = project(view.value, other, other.elevation + .64 * other.size);
      const outline = renderer?.outline(other.player.id);
      return Math.abs(head.x - p.x) < w + (outline?.half ?? .38) * other.size * scale
        && Math.abs(head.y - p.y) < half + (outline?.crown ?? .4) * other.size * scale;
    });
  }) ?? (rows ? (above.y >= 39 + half ? above : below) : sides[0]);
  if (rows) {
    const y = Math.min(height - 47 - half, Math.max(39 + half, at.y));
    return { left: Math.min(width - w, Math.max(w, at.x)) + 'px', top: y + (line - (rows - 1) / 2) * 29 + 'px' };
  }
  const angle = at === above ? 0 : at === below ? 180 : at.x < x ? -90 : 90;
  return { left: at.x + offset + 'px', top: at.y + 'px', '--player': piece.player.color, '--tail': angle + 'deg',
    '--tip-left': angle === 90 ? '0' : angle === -90 ? '100%' : '50%', '--tip-top': angle === 180 ? '0' : angle === 0 ? '100%' : '50%' };
}
const plane = computed(() => {
  const { yaw, pitch } = view.value;
  const c = Math.cos(yaw), s = Math.sin(yaw), h = Math.sin(pitch);
  return 'matrix(' + [c, s * h, -s, c * h, 0, 0].join(',') + ')';
});
const detail = computed(() => view.value.scale >= 85);
const closeUp = computed(() => view.value.scale > 115);
// 转到低视角时，远近两格的屏幕间距小于格宽，路牌也需要提前收起次要行。
const gapY = computed(() => view.value.scale * Math.sin(view.value.pitch));
const numbered = computed(() => view.value.scale < 32 || gapY.value < 22);
const compact = computed(() => view.value.scale < 46 || gapY.value < 31);
const tiny = computed(() => view.value.scale < 25 || gapY.value < 17);
const miniature = computed(() => view.value.scale < 17 || gapY.value < 14);
/** 输入起点格号，沿路牌外侧放置小头像，在窄屏保留格号和地名的整行空间。 */
function startTag(id: number) {
  const { dx, labelY } = cells.value[id];
  const extra = tiny.value ? 13 : numbered.value ? 16 : 22;
  const length = Math.hypot(dx, labelY) || 1;
  return { left: 'calc(50% + ' + dx * (1 + extra / length) + 'px)',
    top: 'calc(50% + ' + labelY * (1 + extra / length) + 'px)' };
}
const notice = computed(() => props.room.board[hover.value ?? props.referenced ?? -1]);
const currentTile = computed(() => props.room.board[actorTile.value]);
const result = computed(() => props.rolling || props.room.status === 'finished' ? null : props.animated ? props.dice : props.room.dice);
const shortNames: Record<ActivityKind, string> = {
  casino: '赌场', horse: '赛马', roulette: '轮盘', packet: '红包', rps: '猜拳',
  treasure: '宝箱', bridge: '玻璃桥', minority: '夜市', blindbox: '盲盒',
};
/** 输入地块，按实际可用字宽返回地名或明确的短名称。 */
function signName(tile: Tile): string {
  if (detail.value) return props.activities[tile.id] ? ACTIVITY_NAMES[props.activities[tile.id]] : tile.name;
  if (isKamui(tile)) return tiny.value ? '封' : '封印';
  if (tile.barrier) return tiny.value ? '障' : '路障';
  if (tile.meteorCharges) return tiny.value ? '星' : '陨星';
  if (tiny.value && tile.portalTileId != null) return '↔';
  const kind = props.activities[tile.id];
  if (kind) return tiny.value ? shortNames[kind].slice(-1) : shortNames[kind];
  if (tiny.value && tile.type !== 'property') return tile.name.slice(0, 1);
  if (tile.type === 'property' && numbered.value) return String(tile.id);
  if (tile.type === 'supply') return '补给';
  return tile.name;
}
/** 输入地块，返回房东是否因服刑而暂时无法收租。 */
function ownerJailed(tile: Tile): boolean {
  const owner = players.value.get(tile.ownerId ?? '');
  return !!owner?.jailed && owner.skipTurns > 0;
}
/** 输入未停租的地块，返回格式化的参考租金。 */
function rent(tile: Tile): string {
  return landingRentFor(tile, props.room).toLocaleString();
}
/** 输入地块，返回悬停、键盘与读屏共用的公开状态；完整结算说明仍由地契展示。 */
function tileStatus(tile: Tile): string {
  const rotation = props.room.activityRotation;
  if (tile.type === 'activity' && rotation && props.countdown <= 3 && props.countdown > 0) {
    const next = rotation.next[rotation.tileIds.indexOf(tile.id)];
    return next ? props.countdown + ' 回合后换为' + ACTIVITY_NAMES[next] : '';
  }
  if (isKamui(tile)) return '封印中 · 剩余 ' + tile.kamuiTurns + ' 回合';
  return [
    tile.demolitionShield ? '防拆护盾 ' + (tile.demolitionShieldCharges || 1) + ' 层' : '',
    tile.treasure ? '宝藏 · 停留免租，预计 +¥' + treasureReward(tile, props.room.economy).toLocaleString() : '',
    tile.zeroCasterId ? '停租中' : '',
    tile.concertStacks ? '演唱会 ' + tile.concertStacks + ' 层' : '',
    tile.corruptionTurns ? '侵蚀剩余 ' + tile.corruptionTurns + ' 次' : '',
    tile.portalTileId == null ? '' : '连接 ' + props.room.board[tile.portalTileId]?.name,
  ].filter(Boolean).join(' · ');
}
/** 输入停留的玩家，返回影响本次出行的公开状态，金额和持续时间仍以原排行榜为准。 */
function travelerName(player: PublicPlayer): string {
  const state = player.skipTurns > 0 ? (player.jailed ? '监禁' : '休息') + ' ' + player.skipTurns + ' 次'
    : player.blueBindTurns ? '蓝银缠绕' : player.nextMoveDouble ? '下次移动翻倍' : player.nextRollHalf ? '下次基础步数减半' : '';
  return player.name + (state ? '（' + state + '）' : '');
}
const noticeText = computed(() => {
  if (!notice.value) return '';
  const tile = notice.value, id = tile.id;
  const start = props.starts[id];
  const owner = players.value.get(tile.ownerId ?? '');
  const property = tile.type === 'property' ? [
    owner ? owner.name + ' · ' + tile.level + ' 级' : '待售 ¥' + tile.price.toLocaleString(),
    tile.mortgaged ? '已抵押' : ownerJailed(tile) ? '租金 ¥0 · 房东服刑中' : (tile.treasure || !owner ? '参考租金 ¥' : '租金 ¥') + rent(tile),
  ] : [];
  const status = signs.value[id].status;
  const obstacle = tile.barrier ? '路障 · 首次截停' : tile.meteorCharges ? '陨星剩余 ' + tile.meteorCharges + ' 次截停' : '';
  return [id + ' 号 ' + tile.name, isKamui(tile) ? '' : obstacle, ...property, status, start ? start.name + '的起点' : '',
    ...pieces.value.filter(p => p.tile === id).map(p => '停留 · ' + travelerName(p.player))].filter(Boolean).join('　');
});
/** 输入格号和聚焦事件，仅响应键盘切换，避免指针按下时格子从手下滑走。 */
function keyboardFocus(id: number, event: FocusEvent): void {
  if (!(event.currentTarget as Element).matches(':focus-visible')) return;
  hover.value = id;
  keyboardTile.value = id;
  const { x, y } = cells.value[id];
  const margin = view.value.scale * .55;
  if (x < margin || y < margin + 32 || x > view.value.width - margin || y > view.value.height - margin - 46) focus(id);
}
/** 输入地块，返回可见的单行产权或地块状态。 */
function caption(tile: Tile): string {
  if (isKamui(tile)) return detail.value ? '封印' : '';
  if (tile.barrier || tile.meteorCharges) return detail.value
    ? (tile.barrier ? '路障' : '') + (tile.meteorCharges ? '陨星' + tile.meteorCharges : '')
    : tile.id + '号';
  if (tile.portalTileId != null) return '↔ ' + tile.portalTileId + '号';
  if (tile.treasure) return detail.value ? '宝藏免租' : '宝藏';
  if (tile.zeroCasterId) return '停租';
  if (tile.mortgaged) return '抵押';
  if (tile.type === 'activity' && props.countdown > 0 && props.countdown <= 3)
    return props.countdown + (detail.value ? ' 回合轮换' : '回合');
  if (tile.type !== 'property') return '';
  if (!tile.ownerId) return detail.value ? '¥' + tile.price.toLocaleString() : '';
  if (ownerJailed(tile)) return detail.value ? tile.level + '级 停租' : '停租';
  const bonus = props.rents[tile.id];
  return tile.level + '级' + (bonus === 35 ? '★★' : bonus === 20 ? '★' : '') + (closeUp.value ? ' 租¥' + rent(tile) : '');
}
// 只在地块信息或显示档位变更时重算牌面，运镜、跳跃和滚轮逐帧只需更新投影。
const signs = computed(() => visibleBoard.value.map(tile => {
  const trade = props.markers.find(marker => marker.id === tile.id);
  const show = !compact.value || gapY.value >= 31 && (tile.portalTileId != null || tile.treasure || !tile.ownerId || tile.mortgaged || props.targeting);
  return { tile, name: signName(tile), trade, status: tileStatus(tile), text: trade?.label ?? (show ? caption(tile) : ''),
    enhanced: !compact.value && !tile.barrier && !tile.meteorCharges && hasPropertyEffects(tile, props.room.constructionEffects) };
}));
// 极小全景按实际投影避让。保留格子的点击和读屏信息，只省略重叠的路牌。
const hiddenSigns = computed(() => {
  if (!miniature.value && !props.moving) return;
  const hidden = new Set<number>();
  // 走格只让与公仔或头顶旋翼重叠的立牌暂时退场，保留道路两边的目的地提示。
  if (props.moving) {
    const actor = pieces.value.find(p => p.player.id === props.animated?.id);
    if (actor) {
      const head = silhouette(actor), scale = view.value.scale;
      const blade = vehicle.value === 'copter' ? actor.size * scale : 0;
      const width = Math.max(head.radius, blade * .55) + Math.min(52, scale * .46);
      const pad = detail.value ? 24 : compact.value ? 9 : 15;
      cells.value.forEach((cell, id) => {
        const y = cell.y + cell.labelY;
        if (Math.abs(cell.x + cell.dx - head.x) < width && y > head.top - pad - blade * .5 && y < head.y + pad) hidden.add(id);
      });
    }
  }
  if (!miniature.value) return hidden;
  const used: { x: number; y: number }[] = [];
  const priorities = signs.value.map(({ tile, trade }) => {
    const id = tile.id;
    const target = props.targeting && props.eligible?.includes(id);
    const priority = id === hover.value || id === props.referenced || props.selected.includes(id) ? 5
      : target || trade || tile.barrier || tile.meteorCharges ? 4
      : residents.value.has(id) || props.starts[id] ? 3
      : tile.type !== 'property' || id % 5 === 0 ? 2 : tile.ownerId ? 1 : 0;
    return { id, priority };
  });
  for (const { id, priority } of priorities.sort((a, b) => b.priority - a.priority)) {
    if (hidden.has(id)) continue;
    const cell = cells.value[id], x = cell.x + cell.dx, y = cell.y + cell.labelY;
    if (!priority || used.some(p => Math.abs(p.x - x) < 17 && Math.abs(p.y - y) < 14)) hidden.add(id);
    else used.push({ x, y });
  }
  return hidden;
});
// 本人的金额由现金栏从地块飞入，其他人的收支与同格建造提示分行显示。
const incomes = computed(() => props.money.filter(change => {
  if (change.playerId === props.meId && !reduced.matches) return false;
  const pos = cells.value[change.tileId];
  return pos.x >= 0 && pos.x <= view.value.width && pos.y >= 0 && pos.y <= view.value.height;
}));
/** 输入反馈所在格号、同格序号和是否为建造，返回避开边界的提示位置。 */
function feedbackPosition(id: number, line: number, building = false) {
  const pos = cells.value[id], { width, height, scale } = view.value;
  const piece = pieces.value.find(p => p.tile === id);
  const count = incomes.value.filter(change => change.tileId === id).length;
  // 同格交租时也沿用名牌的避让，先为整组金额找空位，再逐行显示。
  if (!building && piece) return badge(piece, count, line);
  const below = pos.y + Math.min(80, scale * .5) + 17;
  const top = building ? pos.y - Math.max(40, scale * .83)
    : below + 29 * (count - 1) <= height - 60 ? below + line * 29 : pos.y - scale * .83 - 20 - line * 29;
  const inset = building ? 46 : Math.min(103, width * .4);
  return { left: Math.min(width - inset, Math.max(inset, pos.x)) + 'px',
    top: Math.max(75, Math.min(height - 67, top)) + 'px' };
}
/** 输入地块，返回数格预览信息，优先提示公开的特殊效果，租金与格子详情一致。 */
function routeHint(tile: Tile): string {
  if (isKamui(tile)) return '封印';
  if (tile.barrier || tile.meteorCharges) return tile.barrier ? '路障' : '陨星';
  if (tile.portalTileId != null) return '通往 ' + tile.portalTileId + ' 号';
  if (tile.treasure) return '免租 +¥' + treasureReward(tile, props.room.economy).toLocaleString();
  if (tile.type !== 'property') return tile.id + ' 号';
  if (tile.mortgaged) return '已抵押';
  if (ownerJailed(tile)) return '服刑停租';
  if (tile.zeroCasterId) return '停租';
  return tile.ownerId ? '租 ¥' + rent(tile) : '¥' + tile.price.toLocaleString();
}
const nextLots = computed(() => Array.from({ length: 6 }, (_, i) =>
  props.room.board[(actorTile.value + i + 1) % props.points.length]));
/** 输入格号，返回沿街顺时针的格数标记，仅用于数格，不推断截停或移动结果。 */
function distance(id: number): number {
  const n = props.points.length;
  return (id + n - actorTile.value) % n;
}
/** 无入参，切换持续跟随。 */
function follow(): void {
  if (tracking.value) reset();
  else focus(actorTile.value, true);
}
/** 无入参，数格期间借用全景，收起后保留原视角。 */
function toggleRoute(): void {
  route.value = !route.value;
}
/** 输入棋盘内的按键事件，方向键沿环路换格，视角快捷键不拦截聊天、弹窗和浏览器组合键。 */
function keydown(event: KeyboardEvent): void {
  if (rollingAtCenter.value || props.locked || props.covered || event.ctrlKey || event.altKey || event.metaKey) return;
  const id = (event.target as HTMLElement).dataset.cashTile;
  const key = event.key.toLowerCase();
  if (id !== undefined && ['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(key)) {
    const delta = key === 'arrowright' || key === 'arrowdown' ? 1 : -1;
    const n = props.points.length, next = (Number(id) + n + delta) % n;
    stage.value?.querySelector<HTMLButtonElement>('[data-cash-tile="' + next + '"]')?.focus({ preventScroll: true });
  } else if (key === 'home') reset();
  else if (key === 'q' || key === 'e') rotate(key === 'q' ? -Math.PI / 4 : Math.PI / 4);
  else if (key === '+' || key === '=') zoom(1.25);
  else if (key === '-') zoom(.8);
  else if (key === 'f' && !event.repeat) follow();
  else if (key !== 'escape' || !route.value) return;
  route.value = false;
  event.preventDefault();
}
const fingers = new Map<number, { x: number; y: number }>();

let dragged = false;
let orbit = false;
let turnBuffer = 0;
let twisting = false;
/** 输入指针事件，返回已扣除桌面页面缩放的地图坐标。 */
function local(event: MouseEvent) {
  const rect = stage.value!.getBoundingClientRect();
  return { x: (event.clientX - rect.left) * view.value.width / rect.width, y: (event.clientY - rect.top) * view.value.height / rect.height };
}
/** 输入地图上的鼠标或触屏事件，返回可见模型所属格。名牌和键盘仍使用按钮自身格号。 */
function modelAt(event: MouseEvent): number | undefined {
  const { x, y } = local(event);
  const scale = view.value.scale;
  if (!cells.value.some(p => Math.abs(p.x - x) < scale && y > p.y - scale * 1.65 && y < p.y + scale)) return;
  return renderer?.pick(x / view.value.width, y / view.value.height);
}
/** 无入参，离开地图时停止本帧待处理的拾取并清理提示，无返回值。 */
function leaveMap(): void {
  cancelAnimationFrame(hoverFrame);
  hover.value = undefined;
}
/** 输入按下事件，记录单指平移或右键旋转起点，无返回值。 */
function down(event: PointerEvent): void {
  cancelAnimationFrame(hoverFrame);
  if (rollingAtCenter.value || props.locked || (event.target as Element).closest('nav, .route-toggle, .route-list')) return;
  if (!fingers.size) { dragged = false; orbit = event.button === 2 || event.shiftKey; }
  fingers.set(event.pointerId, local(event));
  if (fingers.size > 1) { dragged = true; turnBuffer = 0; twisting = false; }
  (event.target as Element).setPointerCapture(event.pointerId);
}
/** 输入拖动事件，单指平移、双指缩放和旋转或右键转动视角，无返回值。 */
function move(event: PointerEvent): void {
  cancelAnimationFrame(hoverFrame);
  const prev = fingers.get(event.pointerId);
  if (rollingAtCenter.value || props.locked) return;
  if (!prev) {
    if (event.pointerType !== 'touch' && !props.animated && (event.target === canvas.value || (event.target as Element).matches('.surface'))) {
      // 高频鼠标只拾取这一帧最后一个位置。真正点击仍按当下坐标同步拾取。
      hoverFrame = requestAnimationFrame(() => {
        if (!props.animated && !props.covered && !props.locked) hover.value = modelAt(event);
      });
    }
    return;
  }
  const next = local(event);
  const dx = next.x - prev.x, dy = next.y - prev.y;
  if (!dragged && Math.hypot(dx, dy) < 5) return;
  dragged = true;
  route.value = false;
  hover.value = undefined;
  const other = [...fingers.values()].find(p => p !== prev);
  if (other) {
    const ax = prev.x - other.x, ay = prev.y - other.y, bx = next.x - other.x, by = next.y - other.y;
    const span = Math.hypot(ax, ay), length = Math.hypot(bx, by);
    // 留一点转角余量给单纯的捏合。两指靠得太近时暂停缩放旋转，避免交叉后突然翻面。
    const stable = Math.min(span, length) > 24;
    const angle = stable ? Math.atan2(ax * by - ay * bx, ax * bx + ay * by) : 0;
    turnBuffer += angle;
    const twist = twisting ? angle : 0;
    twisting ||= Math.abs(turnBuffer) > .1;
    pan(dx / 2, dy / 2, stable ? length / span : 1,
      (next.x + other.x - view.value.width) / 2, (next.y + other.y - view.value.height) / 2, twist);
  } else if (orbit) rotate(-dx * .007, dy * .006, true);
  else pan(dx, dy);
  fingers.set(event.pointerId, next);
}
/** 输入滚轮事件，跟随时保持行动者在画面内，自由视角以光标为中心缩放。 */
function wheel(event: WheelEvent): void {
  if (rollingAtCenter.value || props.locked) return;
  route.value = false;
  hover.value = undefined;
  const { x, y } = local(event);
  const factor = Math.exp(-Math.max(-200, Math.min(200, event.deltaY)) * .002);
  if (tracking.value) zoom(factor);
  else pan(0, 0, factor, x - view.value.width / 2, y - view.value.height / 2);
}
/** 输入点击和可选的地面格，优先命中前方模型，拖动结束时忽略合成点击，无返回值。 */
function choose(event: MouseEvent, tile?: Tile): void {
  if (rollingAtCenter.value || props.locked || (dragged && event.detail !== 0 && !(event.target as Element).closest('.route-list'))) return;
  const id = event.detail === 0 || (event.target as Element).closest('.sign,.start-tag,.route-list') ? undefined : modelAt(event);
  const selected = id === undefined ? tile : props.room.board[id];
  hover.value = undefined;
  if (selected) {
    playSound('click');
    const anchor = event.detail === 0 ? cells.value[selected.id] : local(event);
    const pawn = pieces.value.find(piece => piece.tile === selected.id);
    const subject = pawn ? project(view.value, pawn, .52 * pawn.size) : project(view.value, props.points[selected.id], .2);
    emit('select', selected, { x: anchor.x, y: anchor.y, subject });
  }
}
</script>
<template>
  <section ref="stage" class="town" aria-label="立体小镇棋盘" :class="{ compact, tiny, miniature, detail, traveling: animated, throwing: rollingAtCenter, casting: action }"
    :style="{ '--cell': view.scale + 'px', '--plane': plane }"
    @keydown="keydown" @contextmenu.prevent @pointerdown="down" @pointermove="move" @pointerup="fingers.delete($event.pointerId)"
    @pointercancel="fingers.delete($event.pointerId)" @lostpointercapture="fingers.delete($event.pointerId)" @wheel.prevent="wheel"
    @pointerleave="leaveMap">
    <canvas ref="canvas" aria-hidden="true" :class="{ pointing: hover != null }"
      @webglcontextlost.prevent="fallback" @click="choose($event)" @pointerleave="leaveMap" />
    <div v-if="!ready" class="town-loading" role="status">正在铺设小镇街道…</div>
    <div v-if="action && actionLabel && !covered" class="readout spell-name" role="status">
      <i :style="{ background: colors.get(action.actor) }"></i><strong>{{ actionLabel }}</strong>
    </div>
    <div v-for="{ tile, name, text, trade, status, enhanced } in signs" :key="tile.id" class="plot"
      :style="{ left: cells[tile.id].x + 'px', top: cells[tile.id].y + 'px', '--owner': colors.get(tile.ownerId ?? ''),
        '--sx': cells[tile.id].dx + 'px', '--sy': cells[tile.id].dy + 'px', '--label-y': cells[tile.id].labelY + 'px' }"
      :class="{ occupied: residents.has(tile.id), chosen: targeting && selected.includes(tile.id),
        unavailable: lighting[tile.id] === 'dim', eligible: targeting && !inspection && eligible?.includes(tile.id) && (!miniature || eligible.length < 12),
        trail: visited.has(tile.id), highlighted: referenced === tile.id,
        obstacle: !isKamui(tile) && (tile.barrier || tile.meteorCharges), frozen: tile.zeroCasterId && !isKamui(tile),
        arrived: (landing && actorTile === tile.id) || inspect === tile.id, special: tile.type !== 'property', owned: tile.ownerId,
        pointing: hover === tile.id && (!targeting || eligible?.includes(tile.id)), trade: !!trade, flip: rotating && tile.type === 'activity' }">
      <button type="button" class="lot" data-sound-on-select :data-cash-tile="tile.id" :tabindex="(keyboardTile ?? actorTile) === tile.id ? 0 : -1" :aria-label="descriptions[tile.id]"
        :aria-pressed="targeting ? selected.includes(tile.id) : undefined"
        :aria-description="[status, starts[tile.id] ? starts[tile.id]?.name + '的起点' : ''].filter(Boolean).join('，') || undefined"
        @pointermove="!locked && !covered && !animated && !fingers.size && $event.pointerType !== 'touch' && (hover = tile.id)" @pointerleave="hover = undefined"
        @focus="keyboardFocus(tile.id,$event)" @blur="hover = keyboardTile = undefined" @click="choose($event, tile)">
        <span class="surface"></span>
        <CharacterPawn v-if="starts[tile.id] && compact && !targeting && !route" class="start-tag" :style="startTag(tile.id)"
          :avatar-id="starts[tile.id]?.avatarId" :color="starts[tile.id]?.color"
          :title="(starts[tile.id]?.id === meId ? '我' : starts[tile.id]?.name) + '的起点'" />
        <span v-show="!hiddenSigns?.has(tile.id)" class="sign" :style="{ '--chars': Math.max(2, name.length + (enhanced ? 1.15 : 0) + (starts[tile.id] && !compact ? 1.45 : 0)) }">
          <span class="land-name">
            <CharacterPawn v-if="starts[tile.id] && !compact" class="start-owner" :avatar-id="starts[tile.id]?.avatarId" :color="starts[tile.id]?.color"
              :title="(starts[tile.id]?.id === meId ? '我' : starts[tile.id]?.name) + '的起点'" />
            <span :class="{ 'long-title': name.length >= 4, 'extra-long': name.length > 4 }">{{ name }}</span>
            <b v-if="enhanced">✦</b>
          </span>
          <small v-if="text" class="deed">{{ text }}</small>
          <span v-else-if="compact && !tiny && tile.ownerId && tile.level" class="level-pips" aria-hidden="true"><i v-for="n in tile.level" :key="n"></i></span>
        </span>
      </button>
      <strong v-if="route && distance(tile.id) >= 1 && distance(tile.id) <= 6" class="step-marker">{{ distance(tile.id) }}</strong>
      <TileTrapMarker v-if="!detail && (tile.barrier || tile.meteorCharges)" class="town-trap" :barrier="tile.barrier" :meteor-charges="tile.meteorCharges ?? 0" :paused="isKamui(tile)" />
    </div>
    <div v-for="effect in effects" :key="effect.key" class="spark" aria-hidden="true">
      <strong :style="feedbackPosition(effect.tileId, 0, true)">{{ effect.label }}</strong>
    </div>
    <div v-for="piece in pieces" :key="piece.player.id" :data-player-id="piece.player.id" class="traveler"
      :title="seatName(piece.player) + ' · 棋子 ' + piece.figure.name"
      :class="{ active: piece.active, shared: piece.together > 1, receipt: incomes.some(c => c.tileId === piece.tile),
        hopping: piece.elevation > 0 || moving && animated?.id === piece.player.id }" :style="badge(piece)">
      <CharacterPawn :avatar-id="piece.player.avatarId" :color="piece.player.color" variant="pawn" />
      <span class="traveler-name" v-if="piece.together === 1 && (closeUp || piece.active)">{{ piece.player.id === meId ? '我' : seatName(piece.player) }}</span>
      <b v-if="room.winnerId === piece.player.id" class="crown" aria-label="胜者">♛</b>
      <b v-else-if="piece.player.defenseSpecializationTurns">🛡</b>
    </div>
    <span v-for="(change, index) in incomes" :key="change.key" class="income" :class="{ loss: change.amount < 0 }"
      :style="feedbackPosition(change.tileId, incomes.slice(0,index).filter(c => c.tileId === change.tileId).length)">
      <span>{{ players.has(change.playerId) ? seatName(players.get(change.playerId)!) : change.name }}</span>
      {{ change.amount > 0 ? '+' : '−' }}¥{{ Math.abs(change.amount).toLocaleString() }}
    </span>
    <div v-if="rollingAtCenter && toss && !rolling" class="dice-land" :style="{ left: landingPoint.x + 'px', top: landingPoint.y + 'px', '--side': toss.site.scale * view.scale + 'px' }" role="status">
      <strong>{{ toss.value }} 点</strong>
    </div>
    <template v-if="!locked && !covered && !inspection && !rollingAtCenter">
      <div class="readout" :class="{ picking: targeting }" role="status">
        <template v-if="targeting">{{ hint || '选择高亮地块' }}</template>
        <template v-else-if="route">顺时针数格 · 不含道具和截停效果</template>
        <template v-else-if="notice && !animated">{{ noticeText }}</template>
        <template v-else>
          <DiceFace v-if="result != null" :value="result" />
          <svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2 6 5m12 0 2-3M4 13a8 8 0 1 0 16 0 8 8 0 1 0-16 0Z"/><path d="m9 16 2-5 5-2-2 5Z"/></svg>
          <strong>{{ animated ? movementLabel : currentTile ? currentTile.name + ' · ' + currentTile.id + ' 号' : '全城地图' }}</strong>
          <span v-if="room.status === 'finished'" class="help">本局结束</span>
          <span v-else-if="!animated" class="help">{{ room.board.length }} 格 · 顺时针</span>
        </template>
      </div>
      <button v-if="!animated && !targeting" class="route-toggle" type="button" :aria-pressed="route" @click="toggleRoute"
        aria-label="顺时针数格" title="标记当前行动者前方 1 到 6 格">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="17" r="2.5"/><path d="M8 17h9a3 3 0 0 0 0-6H7a3 3 0 0 1 0-6h10M15 2l3 3-3 3"/></svg>数格
      </button>
      <div v-if="route && !animated && !targeting" class="route-list" role="group" aria-label="顺时针前六格，点击查看地块">
        <button v-for="(tile,i) in nextLots" :key="tile.id" type="button" @click="choose($event, tile)"
          :style="{ '--owner': colors.get(tile.ownerId ?? '') }">
          <b>{{ i + 1 }}</b><span>{{ tile.name }}</span><small>{{ routeHint(tile) }}</small>
        </button>
      </div>
      <nav aria-label="立体视角" @click="route = false">
        <button type="button" :aria-pressed="overview" @click="reset" title="恢复全图与初始朝向（Home）">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M7 12l5-4 5 4-5 4Z"/></svg>全图
        </button>
        <button type="button" :aria-pressed="tracking" @click="follow" title="跟随当前行动者（F）">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/></svg>跟随
        </button>
        <button v-if="meId && players.has(meId) && !players.get(meId)?.bankrupt" type="button" @click="focus(animated?.id === meId ? animated.position : players.get(meId)!.position)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>找我
        </button>
        <i></i>
        <button v-for="dir in [-1,1]" :key="dir" type="button" :aria-label="dir < 0 ? '向左旋转' : '向右旋转'"
          title="Q / E 旋转，按住右键拖动调整朝向和俯仰" @click="rotate(dir * Math.PI / 4)">
          <svg viewBox="0 0 24 24" :style="{ transform: 'scaleX(' + -dir + ')' }" aria-hidden="true"><path d="M3 12a9 8 0 1 1 3 6M3 6v6h6"/></svg>
        </button>
        <i></i>
        <button type="button" aria-label="缩小" @click="zoom(.8)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg></button>
        <button type="button" aria-label="放大" @click="zoom(1.25)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14"/></svg></button>
      </nav>
    </template>
  </section>
</template>
<style scoped>
.town {
  position: relative; min-width: 0; min-height: 0; overflow: clip; isolation: isolate; container-type: size;
  background: #56c8d4; color: #22444b; user-select: none; touch-action: none; cursor: grab;
}
.town:active { cursor: grabbing; }
canvas.pointing { cursor: pointer; }
.town.throwing :is(.plot, .traveler, .income, .spark) { visibility: hidden; }
.dice-land { z-index: 4; position: absolute; pointer-events: none; }
.dice-land strong {
  position: absolute; top: calc(var(--side) * .86); transform: translateX(-50%); background: #173c45; color: #ffe48a;
  padding: 5px 19px; border: 2px solid #fff7db; box-shadow: 0 3px #0e3441, 0 6px 10px #12272e44; border-radius: 9px;
  white-space: nowrap; font-size: clamp(16px, calc(var(--side) * .26), 24px); animation: show-points .19s ease-out both;
}
@keyframes show-points { from { transform: translate(-50%, -8px); opacity: 0; } 76% { transform: translate(-50%, 2px); } }
canvas, .town-loading { position: absolute; inset: 0; width: 100%; height: 100%; }
.town-loading { display: grid; place-items: center; z-index: 6; background: #c6efea; font-weight: 800; }
.plot, .traveler, .income { position: absolute; pointer-events: none; }
.lot, .surface {
  position: absolute; width: var(--cell); height: var(--cell); border: 0; border-radius: 12%; outline: none;
  transform: translate(-50%, -50%); background: transparent; color: inherit; padding: 0; cursor: pointer;
  pointer-events: none; touch-action: none;
}
.surface { inset: 0; transform: var(--plane); pointer-events: auto; }
.town.casting :is(.traveler, .sign, .town-trap, .start-tag) { opacity: 0; transition: opacity .14s; }
.town .spell-name { max-width: calc(100% - 24px); color: #fff0c3; }
.spell-name strong { text-overflow: ellipsis; overflow: hidden; white-space: nowrap; }
.spell-name i { width: 11px; height: 11px; border-radius: 50%; border: 1.5px solid #fff; }
.trail .sign::before { content: ''; position: absolute; inset: auto 0 0; height: 3px; background: #ffbf38; }
.unavailable .sign { opacity: .6; }
.highlighted .sign, .chosen .sign { outline: 3px solid #ffdc44; outline-offset: 2px; }

.sign {
  display: grid; justify-items: center; position: absolute; width: max-content; max-width: calc(var(--cell) * .91);
  top: calc(50% + var(--label-y)); left: calc(50% + var(--sx)); transform: translate(-50%, -50%);
  padding: 2px 5px; background: #fffbee; border-radius: 6px; cursor: pointer; pointer-events: auto;
  box-shadow: 0 2px #dfcda5, 0 3px 5px #15464c3d; overflow: hidden; font-weight: 800; line-height: 1.15;
  font-size: clamp(10px, calc(var(--cell) * .19), 16px); white-space: nowrap;
}
.owned .sign { box-shadow: 0 0 0 2px var(--owner), 0 3px 0 1px var(--owner), 0 4px 6px #1114; }
.special .sign { color: #fff; background: #ae5831; box-shadow: 0 2px #733520, 0 3px 5px #15464c44; }
.frozen .sign { background: linear-gradient(#ecffff, #a6e5ff); color: #145274; }
.frozen:not(.owned) .sign { box-shadow: 0 2px #5cbbdd, 0 0 0 1px #78ced9; }
.town:not(.traveling) .pointing .sign, .lot:focus-visible .sign, .trade .sign, .chosen .sign, .plot.trail .sign, .plot.arrived .sign { background: #ffe278; color: #614312; }
.land-name { display: flex; align-items: center; gap: 1px; min-width: 0; max-width: 100%; }
.land-name span, .deed, .traveler-name { overflow: hidden; text-overflow: ellipsis; }
.sign b { color: #cb7619; }
.land-name .start-owner { flex: none; width: 1.35em; height: 1.35em; border-radius: 35%; margin-right: 1px; }
.lot .start-tag {
  position: absolute; width: clamp(12px, calc(var(--cell) * .48), 17px); height: auto; aspect-ratio: 1;
  border-radius: 32%; border: 1px solid #fffbde; transform: translate(-50%, -50%); box-shadow: 0 1px 3px #15464c77; pointer-events: auto;
}
.deed { display: block; max-width: 100%; font-weight: 700; font-size: clamp(10px, calc(var(--cell) * .14), 13px); margin-top: 1px; }
.detail .sign { padding: 4px 7px; border-radius: 9px; font-size: clamp(12px,calc((var(--cell) * .9 - 14px) / var(--chars)),16px); }
.land-name .long-title { white-space: normal; text-wrap: balance; line-height: 1.08; }
.compact .sign { padding: 1px 2px; border-radius: 4px; max-width: max(19px,calc(var(--cell) * .93)); }
.compact .deed { font-size: 9px; }
.level-pips { display: flex; gap: 2px; padding: 1px 0; }
.level-pips i { width: 4px; height: 4px; background: #734623; border-radius: 50%; }
.compact .land-name .long-title { max-width: 2.1em; line-height: 1; word-break: break-all; }
.compact .land-name .extra-long { max-width: 3.1em; }
.town:not(.detail,.compact) .sign { padding-inline: 3px; }
.town:not(.detail) .sign { font-size: clamp(9px,calc((var(--cell) * .91 - 6px) / var(--chars)),clamp(10px,calc(var(--cell) * .22),14px)); }
.town:not(.detail) .land-name { letter-spacing: -.025em; }
.compact .special .sign { max-width: max(32px,calc(var(--cell) * .99)); }
.compact.tiny .sign { font-size: 9px; line-height: 1.08; border-radius: 3px; max-width: none; padding: 1px; box-shadow: 0 1px 2px #1d434855; }
.compact.tiny .owned .sign { box-shadow: 0 0 0 1.4px var(--owner); }
.tiny .deed { display: none; }
.town .plot.eligible:not(.chosen) .sign { background: #0c775a; color: white; outline: 2px solid #caffcb; outline-offset: 1px; }
.town .plot.eligible.pointing .sign, .town .plot.chosen .sign { background: #ffdf5b; color: #443212; }
.town .obstacle .sign { color: #fff8cd; background: #963817; border: 1px solid #ffdc5b; }
.town.compact:not(.tiny) .obstacle .sign { max-width: max(24px,var(--cell)); }
.town.compact .obstacle .deed { display: none; }
.miniature .traveler:not(.active) { opacity: .9; }
.miniature .traveler .character-pawn { width: 11px; }
.miniature .traveler { border-width: 1px; max-width: none; }
.tiny .step-marker { width: 14px; font-size: 9px; border-width: 1px; }
.route-list {
  z-index: 5; display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 5px; padding: 8px; border: 1px solid #fff7;
  background: #123a45f0; border-radius: 18px; box-shadow: 0 5px 15px #06363f44; position: absolute;
  top: 50%; left: 50%; transform: translate(-50%,-50%); width: min(54%,398px);
}
.route-list button {
  border-radius: 11px; background: #fffbf0; color: #22434c; border: none; display: grid; grid-template-columns: auto minmax(0,1fr);
  align-items: center; gap: 2px 6px; font-size: 14px; font-weight: 800; text-align: left; padding: 7px; cursor: pointer;
}
.route-list button:is(:hover,:focus-visible) { background: #fff0b3; }
.route-list b {
  display: grid; place-items: center; border: 2px solid var(--owner,transparent); border-radius: 50%; background: #ffe18c;
  aspect-ratio: 1; color: #704017; grid-row: 1 / 3; width: 26px;
}
.route-list small { color: #8f5b24; font-size: 12px; }
@container (width < 680px) {
  .route-list { grid-template-columns: repeat(2,minmax(0,1fr)); width: min(73%,295px); gap: 3px; padding: 5px; }
  .route-list button { font-size: 12px; padding: 5px; gap: 1px 4px; }
  .route-list b { width: 21px; }
  .route-list small { font-size: 11px; }
}
@container (height < 319px) {
  .route-list {
    grid-template-columns: repeat(3,minmax(0,1fr)); width: min(96%,370px); top: calc(50% - 5px);
    max-height: calc(100% - 80px); overflow-y: auto; touch-action: pan-y;
  }
  .route-list button { padding: 4px; gap: 1px 3px; min-height: 42px; }
  .route-list b { width: 18px; grid-row: 1; }
  .route-list small { grid-column: 1 / -1; text-align: center; }
  .route-list span { text-wrap: balance; line-height: 1.1; }
}
.step-marker {
  position: absolute; left: calc(var(--sx) * -.13); top: calc(var(--sy) * -.13); transform: translate(-50%,-50%); z-index: 4;
  display: grid; place-items: center; background: #ffed88; border: 2px solid #fffef1; border-radius: 50%; color: #6b431f;
  box-shadow: 0 2px 4px #103d4f66; width: clamp(17px,calc(var(--cell) * .54),30px); aspect-ratio: 1; font-size: clamp(10px,calc(var(--cell) * .28),16px);
}
.town-trap { --trap-size: clamp(15px, calc(var(--cell) * .35), 32px); position: absolute; left: 0; bottom: 0; }
.traveler {
  z-index: 3; transform: translate(-50%, -50%); display: flex; align-items: center; gap: 3px;
  border: 2px solid var(--player); background: #fffbee; border-radius: 9px; box-shadow: 0 2px var(--player), 0 4px 5px #19281e45;
  max-width: clamp(62px,calc(var(--cell) * 1.2),122px); font-weight: 850; font-size: 13px; white-space: nowrap;
}
.traveler-name { padding-right: 6px; }
.town:not(.compact) .traveler:not(.shared)::before {
  content: ""; position: absolute; left: var(--tip-left); top: var(--tip-top); width: 14px; height: 8px;
  transform: translate(-50%, -50%) rotate(var(--tail)) translateY(5px);
  background: var(--player); clip-path: polygon(0 0,100% 0,50% 100%); pointer-events: none;
}
.town .traveler:is(.hopping, .receipt) { opacity: 0; }
.crown { color: #d78113; position: absolute; top: -18px; right: -6px; font-size: 19px; line-height: 1; text-shadow: 0 1px 1px #fff; transform: rotate(19deg); }
.traveler.active { z-index: 4; box-shadow: 0 0 0 2px #ffe060, 0 3px 5px #17395466; }
.traveler .character-pawn { width: clamp(15px, calc(var(--cell) * .37), 34px); height: auto; aspect-ratio: 1; border: none; }
.traveler.shared .character-pawn { width: clamp(10px, calc(var(--cell) * .18), 20px); }
.compact .traveler-name, .compact .shared:not(.active) { display: none; }
.town svg { width: 18px; height: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.readout, nav, .route-toggle {
  position: absolute; display: flex; align-items: center; gap: 6px; z-index: 5; width: max-content; border: 1px solid #ffffff54;
  padding: 5px; border-radius: 11px; background: #123d50f5; color: #fff9e0;
  box-shadow: inset 0 1px #ffffff30, 0 3px #092937, 0 5px 7px #12364344;
}
.readout { pointer-events: none; top: 11px; left: 12px; min-height: 35px; max-width: calc(100% - 108px); font-size: 13px; padding: 5px 12px; }
.help { margin-left: 4px; padding-left: 9px; border-left: 1px solid #cfebe768; color: #ceefef; font-size: 12px; }
.readout .die:not(.holiday-die) :deep(.filled) { background: #174e55; }
.readout .die.movement-value :deep(strong) { color: #214e51; font-size: 14px; }
.readout .die { margin: 0; transform: none; width: 23px; height: 23px; border-radius: 6px; padding: 3px; gap: 2px; border: 0; box-shadow: none; }
.picking { background: #235c41; max-width: calc(100% - 24px); }
.route-toggle { cursor: pointer; top: 11px; right: 12px; font-size: 13px; padding: 6px 12px; font-weight: 800; min-height: 35px; }
nav { left: 50%; transform: translateX(-50%); bottom: 10px; gap: 3px; }
nav i { height: 20px; width: 1px; margin: 0 2px; background: #fff4; }
nav button {
  display: flex; align-items: center; justify-content: center; gap: 5px;
  min-width: 37px; height: 36px; padding: 0 10px; background: #245369; color: inherit; border-radius: 7px; border: 0;
  box-shadow: inset 0 1px #ffffff32, inset 0 -2px #06232e88; font-weight: 750; font-size: 14px;
  white-space: nowrap; cursor: pointer; transition: background .16s, transform .1s;
}
nav button:is(:focus-visible,[aria-pressed=true]), .route-toggle:is(:focus-visible,[aria-pressed=true]) {
  background: #ffda58; color: #253b48; box-shadow: inset 0 2px #fff5ae, inset 0 -3px #e6982e;
}
@media (hover: hover) {
  nav button:hover, .route-toggle:hover { background: #ffe49b; color: #294752; }
}
nav button:active, .route-toggle:active { transform: translateY(2px); box-shadow: inset 0 1px 2px #26140238; }
.income, .spark strong {
  z-index: 5; color: #116644; font-weight: 900; background: #fff8db; white-space: nowrap; border-radius: 12px;
  padding: 3px 7px; animation: rise 1.5s both; box-shadow: 0 2px 5px #553b0833;
}
.income { display: flex; align-items: center; gap: 4px; font-size: 13px; animation-name: receive; transform: translate(-50%, -50%); }
.income span { overflow: hidden; text-overflow: ellipsis; max-width: 6em; }
.loss { color: #bc422e; }
.spark { pointer-events: none; }
.spark strong { color: #8b5315; background: #ffeb92; position: absolute; animation-duration: 1.05s; }
.flip .sign { animation: flip 1.2s ease-in-out; }
@keyframes rise { from { transform: translate(-50%,-20%); } 55% { opacity: 1; } to { transform: translate(-50%,-74px); opacity: 0; } }
@keyframes receive { from { scale: .92; } 12% { scale: 1.05; } 24%, 76% { scale: 1; opacity: 1; } to { transform: translate(-50%, -75%); opacity: 0; } }
@keyframes flip { 50% { transform: translate(-50%,-50%) rotateY(90deg); } }
@container (width < 580px) or (height < 460px) {
  .help, nav button:not([aria-label]) svg { display: none; }
  nav { bottom: 6px; padding: 3px; gap: 2px; }
  nav button { min-width: 34px; padding: 0 7px; font-size: 13px; height: 33px; }
  .readout, .route-toggle { font-size: 11px; top: 4px; min-height: 28px; padding: 3px 8px; border-radius: 8px; }
  .readout { left: 5px; max-width: calc(100% - 80px); }
  .route-toggle { right: 5px; }
  .town svg { width: 16px; height: 16px; }
}
@container (width < 330px) {
  nav button { min-width: 29px; padding: 0 5px; font-size: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  .flip .sign, .income, .spark strong, .dice-land strong { animation: none; }
  .spark strong { transform: translateX(-50%); }
}
</style>
