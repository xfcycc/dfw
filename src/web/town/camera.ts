import { computed, onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue';
import { boardDimensions, tileCoordinates } from '../../shared/rules';
import type { Toss } from './throw';
import type { TownAction } from '../composables/useGameEffects';

export interface Ground { x: number; z: number }
// 点击点和需要避让的棋子或建筑，均相对地图左上角。
export interface TileAnchor { x: number; y: number; subject: { x: number; y: number } }
export interface View extends Ground {
  width: number; height: number; scale: number; yaw: number; pitch: number;
}

/** 输入同格序号与人数，返回棋托偏移及比例。特效、普通走格和换位使用相同的脚下坐标。 */
export function seatOnTile(slot: number, count: number) {
  if (count === 1) return { size: .798, x: -.192, z: .105 };
  if (count === 2) return { size: .559, x: (slot - .5) * .56, z: .212 };
  // 按最宽的双马尾和最高的兔耳留空。三人呈三角，四人两排，旋转时仍固定在格内。
  if (count === 3) return { size: .435, x: slot === 2 ? 0 : (slot - .5) * .552, z: slot === 2 ? .322 : -.105 };
  if (count === 4) return { size: .389, x: (slot % 2 - .5) * .53, z: slot < 2 ? -.198 : .355 };
  const column = slot < 3 ? slot - 1 : slot - 3 - (count - 4) / 2;
  return { size: .343, x: column * .346, z: slot < 3 ? -.104 : .365 };
}

/** 输入两处地面锚点与抛掷高度，返回飞行最高点相对连线的高度，供场景和跟拍共用。 */
export function arcHeight(a: Ground, b: Ground, rise: number): number {
  return Math.min(3.8, rise + Math.hypot(a.x - b.x, a.z - b.z) * .18);
}

/** 输入地块数，返回与原版同序、以市中心为原点的地面坐标。 */
export function streets(length: number): Ground[] {
  const { columns, rows } = boardDimensions(length);
  return Array.from({ length }, (_, id) => {
    const { column, row } = tileCoordinates(id, length);
    return { x: column - (columns + 1) / 2, z: row - (rows + 1) / 2 };
  });
}

/** 输入正交相机、世界坐标和离地高度，返回地图内的 CSS 像素坐标。 */
export function project(view: View, point: Ground, elevation = 0) {
  const { width, height, yaw, pitch, scale } = view;
  const x = point.x - view.x, z = point.z - view.z;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return {
    x: width / 2 + scale * (x * c - z * s),
    y: height / 2 + scale * ((x * s + z * c) * Math.sin(pitch) - elevation * Math.cos(pitch)),
  };
}

/** 输入像素位移和相机，反算棋盘平面内的位移，供旋转后的拖拽与缩放使用。 */
function groundDelta(view: View, dx: number, dy: number): Ground {
  const c = Math.cos(view.yaw), s = Math.sin(view.yaw);
  const y = dy / Math.sin(view.pitch);
  return { x: (dx * c + y * s) / view.scale, z: (y * c - dx * s) / view.scale };
}

const origin = { x: 0, z: 0 };
const followPitch = .68;
const initial = { yaw: -.26, pitch: .8, ...origin, scale: 0 };

/** 输入动画进度，返回两端速度为零、范围在 0 到 1 的插值比例。 */
function smooth(progress: number): number {
  const t = Math.max(0, Math.min(1, progress));
  return t * t * (3 - 2 * t);
}

/** 输入原视角、投掷轨迹和帧时间，返回能看清空中碰撞和最终骰面的跟拍视角。 */
function throwView(view: View, toss: Toss, now: number): View {
  const { site, landing, strike, second, hits, frames } = toss;
  const progress = (now - toss.start) / toss.duration;
  const hit = hits[0].frame / (frames.length - 1);
  if (second) {
    // 从岛内侧横看两座楼，撞轮舱时向轮盘正面偏转。两次撞击之间不切镜，也不提前俯拍草地。
    const dx = second.x - strike.x, dz = second.z - strike.z;
    const span = Math.hypot(dx, dz) / site.scale;
    const side = Math.atan2(-dz, dx);
    const inside = side + (dx * strike.z > dz * strike.x ? Math.PI : 0);
    // 玩家正好在另一侧时，从就近的一面略微俯视，避免为两栋矮屋来回转半圈。
    const reverse = !toss.wheel && Math.cos(inside - view.yaw) < -.31;
    const yaw = toss.wheel ? side * .52 - .26 : inside + (reverse ? Math.PI : 0);
    const impact = hits[1].frame / (frames.length - 1);
    const ground = hits[2].frame / (frames.length - 1);
    const cross = smooth((progress - hit) / (impact - hit));
    const pan = smooth((progress - impact) / (ground - impact + (toss.wheel ? .14 : .09)));
    const zoom = smooth((progress - impact) / .43);
    const pitch = 1.068 - (reverse ? .228 : .466) * (1 - zoom);
    // 窄屏开场也留出完整轮缘。骰子接近座舱时顺着飞行方向推近，让转动留在画面里。
    const follow = toss.wheel ? .465 + .283 * cross : .36 + .28 * cross;
    const wide = Math.min(view.width / (span + (toss.wheel ? 3.8 : 3.3)), view.height * .16, 104)
      * (toss.wheel ? 1 + .245 * cross : 1);
    const close = Math.min(view.width * .22, view.height * .205, 136);
    const scale = (wide + (close - wide) * zoom) / site.scale;
    const height = hits[0].p.y + (hits[1].p.y - hits[0].p.y) * cross + .28;
    const h = (height + (.43 - height) * pan) * site.scale / Math.tan(pitch);
    const x = strike.x + dx * follow, z = strike.z + dz * follow;
    return { ...view, yaw, pitch, scale, x: x + (landing.x - x) * pan - Math.sin(yaw) * h,
      z: z + (landing.z - z) * pan - Math.cos(yaw) * h };
  }
  const pan = smooth((progress - hit + .035) / .36);
  const zoom = smooth((progress - hit) / .54);
  // 入镜时看向此次碰撞的坡面，跟拍从具体接触点过渡到实际停下的位置。
  const side = Math.sin(view.yaw - site.yaw) > 0 ? 1 : -1;
  const yaw = site.yaw + side * (1.058 + .225 * zoom) + frames.at(-1)!.p.x * .084;
  const pitch = .562 + .506 * zoom;
  const scale = Math.min(view.width * .166, view.height * .153, 101) * (1 + zoom * .36) / site.scale;
  const h = ((hits[0].p.y + .12) * (1 - pan) + .43 * pan) * site.scale / Math.tan(pitch);
  const x = strike.x + (landing.x - strike.x) * .15, z = strike.z + (landing.z - strike.z) * .15;
  return { ...view, yaw, pitch, scale, x: x + (landing.x - x) * pan - Math.sin(yaw) * h,
    z: z + (landing.z - z) * pan - Math.cos(yaw) * h };
}

/** 输入实际地图宽高，返回同时容纳当前位置、地名与底部工具的近景格宽。 */
function nearScale(size: { width: number; height: number }): number {
  return Math.max(1, Math.min(180, size.width / 3.5, (size.height - 68) / 2.16));
}

/** 输入地图尺寸与视角，返回完整展示环路、名牌及导航所能用的最大像素格宽。 */
function fitScale(view: View, length: number): number {
  const { columns, rows } = boardDimensions(length);
  const c = Math.abs(Math.cos(view.yaw)), s = Math.abs(Math.sin(view.yaw));
  const margin = view.height < 460 ? 94 : 106;
  return Math.max(1, Math.min((view.width - 10) / (columns * c + rows * s + 1.64),
    (view.height - margin) / ((columns * s + rows * c) * Math.sin(view.pitch) + .98)));
}

/** 输入街道、行动格、跟随偏好、演出目标、传送与立体演出状态，返回渲染与交互共用的镜头。 */
export function useTownCamera(points: Ref<Ground[]>, actor: Ref<number>, follow: boolean, target: Ref<number | undefined>,
    teleport: Ref<boolean>, action: Ref<TownAction | undefined>) {
  const frame = ref({ width: 1, height: 1 });
  const preference = ref({ ...initial, tracking: follow, automatic: !follow });
  const selection = ref<typeof preference.value>();
  const pose = computed({
    get: () => selection.value ?? preference.value,
    set: value => { if (selection.value) selection.value = value; else preference.value = value; },
  });
  const route = ref(false);
  const toss = shallowRef<Toss | null>(null);
  const rollingAtCenter = computed(() => !!toss.value && !toss.value.retreat);
  // 手机转屏和展开地图都会改变可用像素，手动镜头保持原中心与相对倍率。
  watch(frame, (next, previous) => {
    if (previous.width <= 1 || previous.height <= 1) return;
    // 选目标时转屏，退出后也要恢复到新尺寸下等比例的原视野。
    const ratio = nearScale(next) / nearScale(previous);
    for (const saved of [preference.value, selection.value]) {
      if (!saved?.scale) continue;
      saved.scale = Math.min(305, Math.max(fitScale({ ...saved, ...next }, points.value.length) * .8, saved.scale * ratio));
    }
  }, { flush: 'sync' });
  const tracking = computed(() => pose.value.tracking);
  const transit = shallowRef<Ground & { lift: number }>();
  const flying = shallowRef<Ground & { elevation: number }>();
  const inspection = shallowRef<{ id: number; width: number; height: number }>();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const overview = computed(() => !tracking.value && !pose.value.scale);
  const desired = computed<View>(() => {
    const next = { ...pose.value, ...frame.value };
    if (rollingAtCenter.value) return throwView(next, toss.value!, performance.now());
    // 弹窗只暂借镜头。以剩余可见区域为画框，关闭后沿用玩家原先的方位、缩放和跟随状态。
    const box = inspection.value;
    if (box && target.value == null && points.value[box.id]) {
      const center = points.value[box.id];
      next.pitch = .73;
      next.scale = Math.min(185, box.width / 2.78, box.height / 2.62);
      const shift = groundDelta(next, (next.width - box.width) / 2, (next.height - box.height) / 2 - next.scale * .16);
      return { ...next, x: center.x + shift.x, z: center.z + shift.z };
    }
    // 近处把人和建筑放进同一镜头，远处先看出手再平移到目标。只借用视图，不改玩家的跟随偏好。
    const show = action.value;
    if (show && target.value != null) {
      const source = points.value[actor.value], aim = points.value[target.value];
      const lots = show.effect.beforeTiles.map(tile => points.value[tile.id]);
      const wide = lots.length > 1 || show.effect.moves.length > 1 || (show.effect.playerIds?.length ?? 0) > 2;
      if (lots.length > 1 && !flying.value) {
        // 在玩家当前朝向下量取整段街道的包围框。相邻目标同框，分散到不同海岸时保留跟随近景。
        const unit = { ...next, ...origin, width: 0, height: 0, scale: 1, pitch: Math.max(.83, next.pitch) };
        const projected = lots.map(point => project(unit, point));
        const x = projected.map(p => p.x), y = projected.map(p => p.y);
        const left = Math.min(...x), right = Math.max(...x), top = Math.min(...y), bottom = Math.max(...y);
        const scale = Math.min(176, next.width / (right - left + 3.1), next.height / (bottom - top + 3.36));
        if (scale >= fitScale(next, points.value.length) * 1.28 && scale >= Math.min(next.width, next.height) / 7.7) {
          const center = groundDelta(unit, (right + left) / 2, (bottom + top) / 2 - .53);
          return { ...next, ...center, pitch: unit.pitch, scale };
        }
      }
      if (aim && !(wide && overview.value)) {
        const focus = show.departing ? lots[0] ?? aim : aim;
        const near = !flying.value && source && Math.hypot(focus.x - source.x, focus.z - source.z) <= 2.2;
        const center = flying.value ?? (near ? { x: (source.x + focus.x) / 2, z: (source.z + focus.z) / 2 } : aim);
        const street = Math.abs(aim.x) === Math.abs(points.value[0].x);
        const narrow = Math.abs(street ? Math.cos(next.yaw) : Math.sin(next.yaw)) > .74;
        next.pitch = Math.max(narrow ? .956 : .69, Math.min(1.02, next.pitch));
        next.scale = Math.min(near ? 172 : 197, next.width / (near ? 4.4 : 3.55), next.height / 3.46);
        // 穿过岛心时留出飞行前方的空间，到达屋顶或棋子时自然回到特写。
        if (flying.value) next.scale /= 1 + Math.min(1.28, flying.value.elevation * .22);
        const shift = groundDelta(next, 0, -(.58 + (flying.value?.elevation ?? 0)) * next.scale * Math.cos(next.pitch));
        return { ...next, x: center.x + shift.x, z: center.z + shift.z };
      }
    }
    if (overview.value || route.value) {
      // 竖屏全景提高俯角，给环路两侧的格号留出空间。
      if (next.width < 600 && next.height > next.width * .94 && next.pitch === initial.pitch) next.pitch = 1.04;
      return { ...next, ...origin, scale: fitScale(next, points.value.length) };
    }
    const focus = transit.value ?? points.value[actor.value];
    if (tracking.value && focus) {
      // 望向街道纵深时前排屋顶会挡住脚下动作。离街角还有一格就开始抬高，手调俯仰保持原样。
      if (next.pitch === followPitch || next.pitch === initial.pitch) {
        const corner = points.value[0];
        const alongZ = Math.max(0, 1 + Math.abs(focus.x) + corner.x) * Math.cos(next.yaw) ** 4;
        const alongX = Math.max(0, 1 + Math.abs(focus.z) + corner.z) * Math.sin(next.yaw) ** 4;
        // 只在顺着长街看时抬高，横看保持低机位。
        next.pitch += (1.22 - next.pitch) * Math.max(alongZ, alongX);
      }
      next.scale ||= Math.max(fitScale(next, points.value.length), Math.min(nearScale(next), next.width / 4.1, next.height / 2.85));
      // 整段飞行只抬起一次镜头，给头饰和旋翼留出空间。矮屏放大到装不下时临时收小取景。
      const lift = transit.value?.lift ?? 0;
      const airborne = 1.76 * Math.cos(next.pitch) + .52 * Math.sin(next.pitch);
      const limit = Math.max(1, (next.height - 82) / (airborne + .16));
      next.scale -= Math.max(0, next.scale - limit) * lift;
      // 镜头向城内留出空间，拐弯时连续转向。
      const pull = Math.min(.26, Math.min(next.width, next.height) / (next.scale * points.value.length));
      next.x = focus.x * (1 - pull);
      next.z = focus.z * (1 - pull);
      // 矮屏的外侧路牌容易被左上读数或底部工具栏挡住。只平移取景，不动玩家的倍率。
      const y = project(next, focus).y;
      const ground = Math.min(next.height * .57, 78 + Math.cos(next.pitch) * next.scale);
      const top = ground + Math.max(0, 34 + airborne * next.scale - ground) * lift;
      const bottom = Math.max(next.height * .58, next.height - 83 - Math.sin(next.pitch) * next.scale);
      const offset = groundDelta(next, 0, y - Math.max(top, Math.min(bottom, y)));
      next.x += offset.x;
      next.z += offset.z;
    }
    // 特效只借用镜头中心，保留视角、倍率与跟随偏好。目标已在画框内时完全不动。
    const subject = target.value == null ? undefined : points.value[target.value];
    if (subject) {
      const { x, y } = project(next, subject);
      const mx = Math.min(next.width * .34, next.scale * .8 + 20);
      const my = Math.min(next.height * .34, next.scale * .8 + 20);
      if (x < mx || x > next.width - mx || y < my || y > next.height - my) {
        const shift = groundDelta(next, Math.max(mx - next.width / 2, Math.min(next.width / 2 - mx, (x - next.width / 2) * .18)),
          Math.max(my - next.height / 2, Math.min(next.height / 2 - my, (y - next.height / 2) * .18)));
        next.x = subject.x - shift.x;
        next.z = subject.z - shift.z;
      }
    }
    return next;
  });
  const view = shallowRef(desired.value);
  let raf = 0, previous = 0, direct = false;
  let flight: { from: View; start: number; duration: number } | undefined;
  // 大地图从边角回到岛心跨越很远。两端减速，在第一步之前精确抵达，不把余速带入走格。
  watch(rollingAtCenter, active => {
    flight = { from: view.value, start: performance.now(), duration: active ? 298 : 380 };
  }, { flush: 'sync' });
  /** 输入时间戳及是否由走格驱动，按帧间隔趋近最新目标，允许中途改向，无返回值。 */
  function advance(now: number, walking = false): void {
    const roll = rollingAtCenter.value ? toss.value : null;
    const a = flight?.from ?? view.value, b = roll ? throwView({ ...pose.value, ...frame.value }, roll, now) : desired.value;
    const u = flight ? Math.min(1, Math.max(0, (now - flight.start) / flight.duration)) : 0;
    const t = flight ? u * u * (3 - 2 * u)
      : 1 - Math.exp(-Math.max(1, now - previous) / (flying.value ? 20 : target.value != null ? 45 : transit.value ? 61 : 94));
    previous = now;
    // 选择最短旋转方向，复位时不会倒转多圈。
    const angle = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
    const shift = Math.hypot(a.x - b.x, a.z - b.z) * b.scale + Math.abs(a.scale - b.scale)
      + (Math.abs(angle) + Math.abs(a.pitch - b.pitch)) * b.width;
    if (u === 1 || roll && !flight || shift < .23 || document.hidden || reduced.matches) {
      flight = undefined;
      view.value = b;
      raf = roll && now < roll.start + roll.duration && !document.hidden && !reduced.matches ? requestAnimationFrame(advance) : 0;
      return;
    }
    view.value = { ...b, yaw: a.yaw + angle * t, pitch: a.pitch + (b.pitch - a.pitch) * t,
      scale: a.scale + (b.scale - a.scale) * t, x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    raf = walking ? 0 : requestAnimationFrame(advance);
  }
  watch(desired, next => {
    // 传送只在实际落到出口的那一拍切镜，避免提前暴露目的地或横穿整座城。
    if (direct || (tracking.value && teleport.value) || reduced.matches || document.hidden ||
        next.width !== view.value.width || next.height !== view.value.height) {
      cancelAnimationFrame(raf);
      flight = undefined;
      view.value = next;
      // 投掷时转屏也要接着追踪同一颗骰子，不能停在刚刚横屏时的屋顶镜头。
      raf = rollingAtCenter.value && !reduced.matches && !document.hidden ? requestAnimationFrame(advance) : 0;
    } else if (tracking.value && transit.value && !inspection.value && target.value == null) {
      // 走格已有逐帧插值。沿用此次渲染更新镜头，避免相机和棋子一帧绘制两次。
      cancelAnimationFrame(raf);
      const now = performance.now();
      previous = Math.max(now - 33, previous);
      advance(now, true);
    } else if (!raf) {
      previous = performance.now();
      raf = requestAnimationFrame(advance);
    }
    direct = false;
  });
  onBeforeUnmount(() => cancelAnimationFrame(raf));

  /** 输入点选状态和可选地块，集中在一小段街道上时放大该段，退出后恢复原视角。 */
  function selectTarget(active: boolean, ids: number[] = []): void {
    if (!active) { selection.value = undefined; return; }
    const framing = { ...initial, yaw: preference.value.yaw, tracking: false, automatic: false };
    const lots = ids.map(id => points.value[id]).filter(Boolean);
    if (lots.length) {
      const xs = lots.map(p => p.x), zs = lots.map(p => p.z);
      const x = Math.min(...xs), z = Math.min(...zs), dx = Math.max(...xs) - x, dz = Math.max(...zs) - z;
      // 对角线包住任意转向下的所有目标，给外侧路牌及上下工具栏留出手指点按空间。
      const span = Math.hypot(dx, dz);
      const scale = Math.min(nearScale(frame.value), frame.value.width / (span + 3), (frame.value.height - 96) / (span + 2.2));
      if (span <= 3 && scale >= 44) {
        framing.x = x + dx / 2; framing.z = z + dz / 2; framing.pitch = .95; framing.scale = scale;
      }
    }
    selection.value = framing;
  }
  /** 输入首次走格的位置，未操作过镜头的玩家由开场全景进入持续跟随。 */
  function beginMove(id: number): void {
    route.value = false;
    if (pose.value.automatic) focus(id, true);
  }
  /** 无入参，恢复全景与初始朝向，无返回值。 */
  function reset(): void { pose.value = { ...initial, tracking: false, automatic: false }; }
  /** 输入格号和是否持续跟随，放大指定地块，无返回值。 */
  function focus(id: number, follow = false): void {
    if (!points.value[id]) return;
    pose.value = { ...pose.value, ...points.value[id], pitch: followPitch, scale: follow ? 0 : nearScale(frame.value), tracking: follow, automatic: false };
  }
  /** 输入方位和俯仰增量，直接拖动时紧跟指针，按键旋转时平滑转场，无返回值。 */
  function rotate(yaw: number, pitch = 0, drag = false): void {
    direct = drag;
    const current = drag ? view.value : pose.value;
    pose.value = { ...pose.value, yaw: current.yaw + yaw, pitch: Math.max(.54, Math.min(1.37, current.pitch + pitch)), automatic: false };
  }
  /** 输入拖动距离、缩放倍数、相对视窗中心的手势锚点及转角，更新相机，无返回值。 */
  function pan(dx: number, dy: number, factor = 1, ax = 0, ay = 0, twist = 0): void {
    direct = true;
    const current = desired.value;
    const base = raf ? view.value : current;
    // 用前后两帧的地面交点定位，双指同时旋转、捏合和平移时保持指间落点不漂移。
    const next = { ...base, yaw: base.yaw + twist };
    next.scale = Math.max(fitScale(next, points.value.length) * .8, Math.min(305, base.scale * factor));
    const before = groundDelta(base, ax - dx, ay - dy);
    const after = groundDelta(next, ax, ay);
    const { columns, rows } = boardDimensions(points.value.length);
    const x = Math.max(-columns / 2, Math.min(columns / 2, base.x + before.x - after.x));
    const z = Math.max(-rows / 2, Math.min(rows / 2, base.z + before.z - after.z));
    pose.value = { yaw: next.yaw, pitch: next.pitch, scale: next.scale, x, z, tracking: false, automatic: false };
  }
  /** 输入缩放倍数，平滑改变地图倍率，无返回值。 */
  function zoom(factor: number): void {
    const base = desired.value;
    const scale = Math.max(fitScale(base, points.value.length) * .8, Math.min(305, base.scale * factor));
    pose.value = { yaw: base.yaw, pitch: pose.value.pitch, scale, x: base.x, z: base.z, tracking: tracking.value, automatic: false };
  }
  /** 无入参，返回镜头是否已安排下一帧绘制，供海面与投骰动画共用。 */
  function animating(): boolean { return !!raf; }
  return { frame, view, toss, rollingAtCenter, tracking, overview, transit, flying, inspection, route, beginMove, selectTarget, reset, focus, rotate, pan, zoom, animating };
}

export type TownCamera = ReturnType<typeof useTownCamera>;
