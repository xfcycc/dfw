import { Quaternion, Vector3 } from 'three';
import { clockRoof, dieFaces, grassY, roofSites, wheelRim, wheelSite } from './models';
import { roofs } from './landmarks';
import { mix, type DiceRoute, type Rooftop } from './diceRoutes';

export interface DiceRoll {
  start: number; duration: number; value: number; seed: number; route: DiceRoute; retreat?: number;
}

type Site = ReturnType<typeof roofSites>[number];
type Wheel = ReturnType<typeof wheelSite>;
interface Impact {
  frame: number; p: Vector3; speed: number; normal: Vector3;
  kind: Rooftop | 'wheel' | 'grass';
}
const dt = 1 / 240, gravity = 23, bevel = .142;
const reach = (.5 - bevel) * Math.sqrt(3) + bevel;
const up = new Vector3(0, 1, 0);
export const surfaces = { ...roofs, clock: clockRoof };
const corner = new Vector3(1, 1, 1).normalize();
const normals = dieFaces.map(([pitch, yaw]) => new Vector3(0, 0, 1)
  .applyAxisAngle(new Vector3(1, 0, 0), pitch * Math.PI / 2).applyAxisAngle(up, yaw * Math.PI / 2).round());

/** 输入地标、首栋建筑的局部坐标系及随机采样函数，返回实际坡面上的接触点和法线。 */
function roofContact(lot: Site, site: Site, vary: () => number) {
  const surface = surfaces[lot.kind], span = surface.width * .71 / Math.SQRT2;
  const normal = new Vector3(0, span, surface.height).normalize();
  const depth = span * (.65 + vary() * .21);
  const p = new Vector3(vary() * depth * .78, surface.peak - depth * normal.z / normal.y, depth);
  const base = new Vector3(lot.x - site.x, 0, lot.z - site.z).applyAxisAngle(up, -site.yaw);
  p.applyAxisAngle(up, lot.yaw - site.yaw).multiplyScalar(lot.scale).add(base).divideScalar(site.scale);
  normal.applyAxisAngle(up, lot.yaw - site.yaw);
  return { kind: lot.kind, p, normal };
}

/** 输入轮轴、投掷坐标系与扰动，返回上行或下行座舱的椭球接触点及撞击时的相位。 */
function wheelContact(wheel: Wheel, site: Site, vary: () => number) {
  const { radius, cabin, depth } = wheelRim;
  const normal = new Vector3(-.8 + vary() * .14, .56 + vary() * .17,
    (site.kind === 'clock' ? .084 : -.38) + vary() * .148).normalize();
  // 从座舱两侧偏心撞入，接触法线避开相邻座舱，正反向均能带动轮轴。
  const angle = Math.atan2(normal.y, normal.x) + (vary() > 0 ? 1 : -1) * (.362 + vary() * .06);
  const support = new Vector3(cabin ** 2 * normal.x, cabin ** 2 * normal.y, depth ** 2 * normal.z);
  support.divideScalar(Math.sqrt(support.dot(normal)));
  const radial = new Vector3(radius * Math.cos(angle), radius * Math.sin(angle), 0).add(support);
  const arm = radial.applyAxisAngle(up, wheel.yaw - site.yaw).multiplyScalar(wheel.scale / site.scale);
  const axis = new Vector3(0, 0, 1).applyAxisAngle(up, wheel.yaw - site.yaw);
  normal.applyAxisAngle(up, wheel.yaw - site.yaw);
  const p = new Vector3(wheel.x - site.x, wheel.y - grassY, wheel.z - site.z)
    .applyAxisAngle(up, -site.yaw).divideScalar(site.scale).add(arm);
  // 转轴上的有效力臂同时决定反弹损耗和摩天轮获得的角速度。
  const lever = arm.clone().cross(normal).dot(axis);
  const inertia = .57 * (wheel.scale / site.scale) ** 2;
  return { kind: 'wheel' as const, p, normal, angle, lever, inertia };
}

/** 输入投掷种子、首栋建筑和可选的第二接触面，返回连续的刚体姿态、碰撞记录与轮轴角速度变化。 */
function cast(seed: number, site: Site, next?: Site | Wheel) {
  const position = new Vector3(), rotation = new Quaternion();
  const turn = new Quaternion(), arm = new Vector3(), tangent = new Vector3(), torque = new Vector3();
  const frames: { p: Vector3; q: Quaternion }[] = [];
  const hits: Impact[] = [];
  /** 无入参，返回本次公开片段决定的抛掷差异，不参与点数计算。 */
  function vary(): number {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  }
  /** 输入表面法线，返回骰心到最低圆角的向量，同时计入球形倒角。 */
  function support(normal: Vector3): Vector3 {
    arm.copy(normal).applyQuaternion(turn.copy(rotation).invert());
    arm.set(Math.sign(arm.x), Math.sign(arm.y), Math.sign(arm.z)).multiplyScalar(bevel - .5);
    return arm.applyQuaternion(rotation).addScaledVector(normal, -bevel);
  }

  const first = roofContact(site, site, vary);
  const second = next && ('kind' in next ? roofContact(next, site, vary) : wheelContact(next, site, vary));
  const slope = first.normal;
  rotation.setFromUnitVectors(corner, slope).premultiply(turn.setFromAxisAngle(slope, vary() * Math.PI));
  if (!second) rotation.premultiply(turn.setFromAxisAngle(new Vector3(1, 0, 0), vary() * .17));
  position.copy(first.p).sub(support(slope));
  const velocity = new Vector3(vary() * 2.88, -9.9 + vary() * 1.5, -1.7 + vary() * 1.28);
  const spin = new Vector3(-4.8 + vary() * 4.2, vary() * 9, vary() * 7);
  const flight = Math.round(102 + vary() * 12) * dt;
  const bounce = { clock: .34, beacon: .39, lodge: .28, bakery: .32, wheel: .42 };
  let rebound = bounce[site.kind], kick = 0;
  const turf = .365 + vary() * .084;

  if (second) {
    // 两个接触点的圆角都沿法线贴合。先求中间自由飞行所需的速度、转轴，再逆推首次撞击前的状态。
    // 后续逐步积分沿用同一个碰撞解算器，空中不插入关键帧、不校正落点。
    const goal = second.p.clone().addScaledVector(second.normal, reach);
    const duration = Math.round(110 + vary() * 19) * dt;
    velocity.subVectors(goal, position).divideScalar(duration);
    velocity.y += gravity * duration / 2;
    const delta = new Quaternion().setFromUnitVectors(corner, second.normal)
      .premultiply(turn.setFromAxisAngle(second.normal, vary() * Math.PI)).multiply(turn.copy(rotation).invert());
    spin.set(delta.x, delta.y, delta.z).normalize().multiplyScalar(2 * Math.acos(delta.w) / duration);
    const exit = velocity.dot(slope);
    const impulse = (velocity.y + 8.8 + vary() * 1.6) / slope.y;
    rebound = exit / (impulse - exit);
    // 首次撞击的法向经过骰心，只有切向摩擦改变自转，逆推时同时还原它对线速度的影响。
    tangent.crossVectors(spin, arm).add(velocity).projectOnPlane(slope).normalize().multiplyScalar(.12 * impulse);
    velocity.add(tangent).addScaledVector(slope, -impulse);
    spin.addScaledVector(torque.crossVectors(arm, tangent), 6);
  }
  position.addScaledVector(velocity, -flight);
  position.y -= .5 * gravity * flight ** 2;
  velocity.y += gravity * flight;
  rotation.premultiply(turn.setFromAxisAngle(tangent.copy(spin).normalize(), -spin.length() * flight));

  /** 输入接触方向、反弹系数及可转动的座舱，施加法向和切向冲量，返回入射速度。 */
  function collide(normal: Vector3, restitution: number, cabin?: ReturnType<typeof wheelContact>): number {
    tangent.crossVectors(spin, arm).add(velocity);
    const speed = -tangent.dot(normal);
    if (speed <= 0) return 0;
    // 单位质量立方体的转动惯量为 1/6，撞到座舱时再计入轮轴的转动惯量。
    torque.crossVectors(arm, normal);
    const mass = 1 + 6 * torque.lengthSq() + (cabin ? cabin.lever ** 2 / cabin.inertia : 0);
    const impulse = (1 + (speed > 1.6 ? restitution : 0)) * speed / mass;
    if (cabin) kick = -impulse * cabin.lever / cabin.inertia;
    velocity.addScaledVector(normal, impulse);
    spin.addScaledVector(torque, 6 * impulse);
    tangent.crossVectors(spin, arm).add(velocity).projectOnPlane(normal);
    const slip = tangent.length();
    if (slip > .0001) {
      tangent.divideScalar(slip);
      torque.crossVectors(arm, tangent);
      const friction = Math.min(impulse * (normal === up ? .56 : .12), slip / (1 + 6 * torque.lengthSq()));
      velocity.addScaledVector(tangent, -friction);
      spin.addScaledVector(torque, -6 * friction);
    }
    return speed;
  }

  const airborneHits = second ? 2 : 1;
  for (let i = 0; i < (second ? 535 : 396); i++) {
    const target = hits.length === 0 ? first : hits.length === 1 ? second : undefined;
    const normal = target?.normal ?? up;
    const gap = position.dot(normal) + support(normal).dot(normal) - (target ? target.p.dot(normal) : 0);
    if (gap <= .00001 && (!target || target === first || velocity.dot(normal) < 0)) {
      position.addScaledVector(normal, -gap);
      const x = arm.x, z = arm.z;
      if (!target && velocity.y < -5) { arm.x *= .32; arm.z *= .32; }
      const speed = collide(normal, target === first ? rebound : target ? bounce[target.kind] : turf,
        target?.kind === 'wheel' ? target : undefined);
      if (target || speed > 1.55 && i - hits.at(-1)!.frame > 12) {
        const p = new Vector3(x, arm.y, z).add(position);
        hits.push({ frame: i, p, speed, normal, kind: target?.kind ?? 'grass' });
      }
      if (!target) {
        const drag = speed > 1.6 ? .64 : .982;
        spin.multiplyScalar(drag);
        velocity.x *= drag;
        velocity.z *= drag;
      }
    }
    frames.push({ p: position.clone(), q: rotation.clone() });
    if (hits.length > airborneHits && position.y < .505 && spin.lengthSq() < .55 && velocity.lengthSq() < .1) break;
    position.addScaledVector(velocity, dt);
    position.y -= .5 * gravity * dt ** 2;
    velocity.y -= gravity * dt;
    rotation.premultiply(turn.setFromAxisAngle(tangent.copy(spin).normalize(), spin.length() * dt));
  }

  // 极小的余摆收敛到最近面，保留自然停下时的水平转角。点数只决定出手前的六面朝向。
  const localUp = arm.copy(up).applyQuaternion(turn.copy(rotation).invert());
  const top = normals.reduce((a, b) => localUp.dot(a) > localUp.dot(b) ? a : b);
  rotation.premultiply(turn.setFromUnitVectors(arm.copy(top).applyQuaternion(rotation), up));
  const end = frames.at(-1)!;
  for (let i = 1; i <= 18; i++) {
    const q = end.q.clone().slerp(rotation, 1 - (1 - i / 18) ** 2);
    const v = arm.copy(up).applyQuaternion(turn.copy(q).invert());
    const y = bevel + (.5 - bevel) * (Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z));
    frames.push({ p: new Vector3(end.p.x, y, end.p.z), q });
  }
  const wheel = second?.kind === 'wheel' ? { angle: second.angle, kick } : undefined;
  return { frames, hits, top, wheel, rebound, second };
}

/** 输入公开投骰与岛半径，按地标的真实朝向筛出净空足够的轨迹，返回镜头、模型和读数共用的投掷。 */
export function planThrow(roll: DiceRoll, radius: number) {
  const sites = roofSites(radius), wheel = wheelSite(radius);
  const site = sites.find(s => s.kind === roll.route.from)!;
  const next = roll.route.to === 'wheel' ? wheel : sites.find(s => s.kind === roll.route.to);
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  /** 输入局部位置，返回对应的岛上坐标。 */
  function world(p: Vector3) {
    return { x: site.x + (p.x * c + p.z * s) * site.scale, z: site.z + (p.z * c - p.x * s) * site.scale };
  }
  /** 输入完整的候选轨迹，检查两个接触点、末段翻滚及沿途净空，只筛选出手方式。 */
  function clear(path: ReturnType<typeof cast>): boolean {
    const { frames, hits, second, wheel: push, rebound } = path;
    const end = world(frames.at(-1)!.p);
    const ground = second ? 2 : 1;
    if (hits.length < ground + 2 || frames.length < 265 || frames.length >= (second ? 553 : 414)
        || Math.hypot(end.x, end.z) > radius * .46) return false;
    if (second && (rebound <= .15 || rebound > .97 || hits[1].p.distanceTo(second.p) > .003)) return false;
    // 连撞后仍给落地翻滚留出可见的行程，避免在草地上一触即停。
    if (second && frames[hits[ground].frame].p.distanceTo(frames.at(-1)!.p) < .32) return false;
    if (push && Math.abs(push.kick) < 2.05) return false;
    for (let j = 0; j < frames.length; j += 4) {
      const p = frames[j].p;
      if (p.y > 3.65) continue;
      const { x, z } = world(p);
      // 离开最后一个接触面后，台阶、轮舱和邻近屋檐到骰心都应留出半对角线。
      const flying = j >= hits[0].frame && j < hits[ground].frame;
      // 骰子可以从轮盘上空飞过。轴心以下也要避开支架。
      if (!(next === wheel && flying) && Math.hypot(x - wheel.x, z - wheel.z,
        Math.max(0, grassY + p.y * site.scale - wheel.y)) < .8 * wheel.scale + reach * site.scale) return false;
      for (const lot of sites) {
        if (lot === site && j < hits[1].frame || lot === next && flying) continue;
        if (p.y * site.scale > surfaces[lot.kind].peak * lot.scale + .81 * site.scale) continue;
        if (Math.hypot(x - lot.x, z - lot.z) < lot.scale * .89 + .77 * site.scale) return false;
      }
    }
    return true;
  }
  let path = cast(mix(roll.seed), site, next);
  for (let i = 1; !clear(path); i++) {
    // 连续偏出草地时改用在各档岛宽都能停稳的抛法，保留原来的两处接触面与点数。
    if (i === 32) {
      path = cast(mix(!next ? 32 : roll.route.to === 'beacon' ? 105 : 115), site, next);
      break;
    }
    path = cast(mix(roll.seed + i * 0x9e3779b1), site, next);
  }
  const { frames, hits, top } = path;
  const face = new Quaternion().setFromUnitVectors(normals[roll.value - 1], top);
  return { ...roll, frames, hits, face, site, wheel: path.wheel, strike: world(hits[0].p),
    second: next ? world(hits[1].p) : undefined, landing: world(frames.at(-1)!.p) };
}
export type Toss = ReturnType<typeof planThrow>;
