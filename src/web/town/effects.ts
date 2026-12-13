import { Euler, Vector3, type Material } from 'three';
import type { BoardEffectTile } from '../../shared/types';
import type { CashChange, TownAction } from '../composables/useGameEffects';
import { arcHeight, type Ground } from './camera';
import { roofs, storey, type primitives } from './models';
import type { mascot } from './figures';
import type { Piece, Site } from './renderer';
import { particles } from './particles';
import { playSound } from '../audio';
import { shieldHeld } from '../board-effect-presentation';
import { urDirection } from '../ur-spell-directions';

export type TownVehicle = 'copter' | 'cloud' | 'flight' | 'car' | 'boost' | 'slide';
export interface TownFrame {
  action?: TownAction;
  journey?: {
    actor: string; start: number; from: Ground; to: Ground; next?: Ground; stepMs: number;
    through: boolean; first: boolean; last: boolean; landing: boolean; draw: boolean;
    mechanism?: string; skin: string; vehicle?: TownVehicle;
  };
  cash: CashChange[];
  changes: { start: number; tileId: number }[];
}

type Pawn = ReturnType<typeof mascot>;
const tau = Math.PI * 2;
const gold = 0xffba20, pearl = 0xfff6bd, mint = 0x22f5ba, sky = 0x51e7ff, blue = 0x2573ed;
const fire = 0xff5a27, pink = 0xff68b9, violet = 0xad55f4, indigo = 0x462078, ink = 0x283340;

/** 输入时间与起止节点，返回限制在本段内的进度。 */
function phase(t: number, from = 0, to = 1): number { return Math.min(1, Math.max(0, (t - from) / (to - from))); }
/** 输入归一化时间，返回两端静止的平滑进度。 */
function ease(t: number): number { return t * t * (3 - 2 * t); }
/** 输入地面点与世界高度，返回空间锚点。 */
function at(p: Ground, height: number) { return new Vector3(p.x, height, p.z); }

/** 输入共用模型和材质，返回绑定棋子、建筑及地块的演出层。全部位置均为世界坐标。 */
export function createEffects(shapes: ReturnType<typeof primitives>, material: Material) {
  const batch = particles(shapes, material);
  const { add, beam, light } = batch;
  const start = new Vector3(), end = new Vector3(), tip = new Vector3(), tail = new Vector3();
  const rotation = new Euler(0, 0, 0, 'YXZ');
  const touched = new Map<number, number>();
  const ribbons = new Map<string, Vector3[]>();
  const heights = new Map<number, number>();
  let running = false, sounded = -1, frameId = 0, lastAction: number | undefined;

  /** 输入世界位置、颜色和强度，取画面中最强的光源同时照亮棋子和建筑。 */
  function shine(p: Vector3, color: number, power: number): void {
    if (power <= light.intensity) return;
    light.position.copy(p);
    light.color.set(color);
    light.intensity = power;
  }

  /** 输入中心点、颜色、直径与倾角，沿实际深度绘制一圈发光短砖，无返回值。 */
  function ring(p: Vector3, color: number, size: number, tilt = 0, width = .28): void {
    add('band', color, p.x, p.y, p.z, size, size, width * size, Math.PI / 2 + tilt);
  }

  /** 输入起终点、进度与颜色，沿空间抛物线描绘逐渐变细的尾迹，返回当前轨迹头部位置。 */
  function trail(a: Vector3, b: Vector3, t: number, color: number, height = .48) {
    const lift = arcHeight(a, b, height);
    for (let i = 8; i >= 0; i--) {
      const u = phase(t - i * .023);
      tip.lerpVectors(a, b, u);
      tip.y += 4 * u * (1 - u) * lift;
      if (i < 8 && u > 0) {
        const w = (.089 - i * .009) * phase(1 - t, 0, .1);
        beam(tail, tip, color, w * .42);
        add('peg', i % 2 ? pearl : color, tip.x, tip.y, tip.z, w, w * .83, w, u * 7, u * 12, .31);
      }
      tail.copy(tip);
    }
    return tip;
  }

  /** 输入冲击点、颜色、时间和力度，抛出翻滚的单粒砖与短亮片，落地小跳后收回，无返回值。 */
  function burst(p: Vector3, color: number, t: number, power = 1): void {
    if (t <= 0 || t >= 1) return;
    const fade = 1 - t;
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4, d = (.09 + (1 - fade * fade) * (.32 + i % 5 * .114)) * power;
      const at = .7 + (i % 3) * .055, flight = phase(t / at), bounce = phase(t, at, 1);
      const h = p.y * (1 - flight * flight) + (flight * (1 - flight) * (1.5 + i % 4 * .53)
        + bounce * (1 - bounce) * .48) * power;
      const w = (.072 + i % 3 * .023) * (1 - bounce ** 2) * power;
      add(i % 3 ? 'peg' : 'spark', i % 3 ? color : pearl, p.x + Math.cos(a) * d, h + w * .46, p.z + Math.sin(a) * d,
        w, w * (i % 3 ? .76 : 1.68), w, a + flight * 7, t * 5, a + t * 9);
    }
    shine(p, color, fade ** 3 * power * 1.4);
  }

  /** 输入脚下位置、直径和时间，让冲击沿地面扩散，并被前景物件正确遮挡。 */
  function ripple(p: Ground, tint: number, t: number, size = 1): void {
    if (t <= 0 || t >= 1) return;
    const scale = size * (1 - (1 - t) ** 3);
    add('pool', tint, p.x, .011, p.z, 1.65 * size * Math.sin(Math.PI * t), 1.65 * size * Math.sin(Math.PI * t), 1, -Math.PI / 2);
    ring(start.set(p.x, .019, p.z), tint, scale * 1.58, 0, .39 * (1 - t));
  }

  /** 输入目标、高度、宽度、时间和颜色，用透明护板与依次扣合的角砖护住实体，无返回值。 */
  function dome(p: Ground, h: number, size: number, t: number, shade = sky): void {
    const k = ease(phase(t, .08, .44)) * (1 - ease(phase(t, .75, .98)));
    const d = size * k;
    if (k <= 0) return;
    const top = (h + .21) * k;
    add('shell', shade, p.x, top / 2, p.z, d, top, d);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, dx = Math.sin(a), dz = Math.cos(a);
      const joint = ease(phase(t - i * .037, .14, .42));
      const edge = d * (.458 + .24 * (1 - joint));
      const x = p.x + dx * edge, z = p.z + dz * edge;
      const y = top * (.22 + .78 * joint);
      // 长边由三块双粒砖拼成，凸点在任意尺寸的护盾上都保持圆形。
      for (let j = -1; j <= 1; j++) {
        add('brick', shade, x + dz * j * d * .263, y, z - dx * j * d * .263, d * .262, .089 * k, d * .131, 0, a);
      }
      const tx = x + dz * d * .414, tz = z - dx * d * .414;
      add('thread', pearl, tx, y / 2, tz, .034 * k, y, .034 * k);
      add('peg', blue, tx, y, tz, d * .119, .115 * k, d * .119);
    }
    shine(start.set(p.x, top * .5, p.z), shade, .29 * k);
  }

  /** 输入位置、大小和倾角，绘制有包边的实体卡背，不透露手牌或候选内容。 */
  function card(p: Vector3, scale: number, tilt: number, yaw: number): void {
    add('soft', gold, p.x, p.y, p.z, .35 * scale, .488 * scale, .043 * scale, -.32, yaw, tilt);
    add('soft', indigo, p.x, p.y, p.z, .303 * scale, .443 * scale, .052 * scale, -.32, yaw, tilt);
    // 四颗装饰扣贯穿卡背，倾斜或翻面时都保持贴合，且不泄露私人牌面。
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      const badge = tail.set(x * .057, y * .057, 0).multiplyScalar(scale).applyEuler(rotation.set(-.32, yaw, tilt)).add(p);
      add('stud', pearl, badge.x, badge.y, badge.z, .086 * scale, .102 * scale, .086 * scale, Math.PI / 2 - .32, yaw);
    }
  }

  /** 输入落点、大小与转角，在转动的硬币两面绘制同心压纹。 */
  function coin(p: Vector3, scale: number, angle: number): void {
    const d = .185 * scale;
    add('drum', gold, p.x, p.y, p.z, d, d * .24, d, angle, .16, .33);
    add('drum', pearl, p.x, p.y, p.z, d * .78, d * .276, d * .78, angle, .16, .33);
    add('drum', 0xff9a13, p.x, p.y, p.z, d * .59, d * .305, d * .59, angle, .16, .33);
  }

  /** 输入传送点、能量和旋转相位，在地块上张开有内外圈的空间入口。 */
  function gate(p: Ground, k: number, t: number, color = violet): void {
    const r = .88 * k;
    add('soft', 0x301959, p.x, .046, p.z, r * .82, .079 * k, r * .82, 0, t * 2);
    ring(start.set(p.x, .062, p.z), color, 1.16 * r, 0, .58);
    ring(start.set(p.x, .081, p.z), sky, .91 * r, 0, .29);
    for (let i = 0; i < 10; i++) {
      const a = i * .628 + t * 12;
      const y = ((i / 10 + t * 2) % 1) * k;
      add(i % 2 ? 'spark' : 'peg', i % 2 ? sky : color, p.x + Math.sin(a) * r * .48, y, p.z + Math.cos(a) * r * .48,
        .112 * k, (i % 2 ? .2 : .119) * k, .093 * k, .49, a, 0);
    }
  }

  /** 输入原始卡牌分镜、目标屋顶和时间，沿真实屋顶的高度落下，给不同拆除方式独立的接触动作。 */
  function impact(action: TownAction, p: Vector3, t: number): void {
    const { x, y, z } = p;
    const u = phase(t, .16, .445), fade = 1 - ease(phase(t, .445, .62));
    const k = ease(phase(t, .11, .25)) * fade;
    if (!k) return;
    const scene = urDirection(action.skin)?.scene;
    const h = y + 2.67 * (1 - u * u);
    if (action.effect.kind === 'meteor') {
      const px = x + (1 - u) * 1.26, py = h + .21 * k;
      // 尾焰沿入射方向分成炽热的砖芯和向外翻出的火星，撞地后从尾端逐块熄灭。
      for (let i = 0; i < 5; i++) {
        const u = phase(1 - t, .38 + i * .026, .45 + i * .022);
        const w = (.443 - .068 * i) * u * k;
        const rise = (.27 + i * .205) * k;
        add('peg', i % 2 ? gold : fire, px + .36 * rise, py + rise, z, w, .258 * u * k, w, 0, i * 1.52, -.33);
        const a = i * 2.4 + t * 14;
        add('spark', i % 2 ? fire : pearl, px + .36 * rise + Math.cos(a) * k * .27, py + rise,
          z + Math.sin(a) * k * .27, .09 * u * k, .234 * u * k, .09 * u * k, .21, a, -.33);
      }
      add('plate', 0x783b32, px, py, z, .591 * k, .478 * k, .591 * k, 8 * t, 5 * t);
      add('shell', fire, px, py, z, .76 * k, .76 * k, .76 * k, 8 * t, 5 * t);
      shine(start.set(px, py, z), fire, .83 * k);
    } else if (scene === 'punch' || action.skin.includes('palm')) {
      add('soft', fire, x, h + .41 * k, z, .83 * k, .58 * k, .61 * k);
      for (let i = 0; i < 4; i++) add('soft', 0xf43a36, x + (.3 - i * .2) * k, h + .19 * k, z + .13 * k, .21 * k, .4 * k, .51 * k);
      add('drum', gold, x, h + .72 * k, z, .77 * k, .23 * k);
    } else if (action.skin.endsWith('golden_staff')) {
      add('drum', 0xf13c25, x, h + 1.27 * k, z, .321 * k, 2.54 * k);
      for (const dy of [.12, .36, 1.91, 2.28]) add('drum', gold, x, h + dy * k, z, .37 * k, .17 * k);
    } else if (scene === 'explosion' || scene === 'firestorm' || action.mechanism === 'blast') {
      for (let i = 0; i < 3; i++) ring(start.set(x, y + i * .195 + .32, z), i % 2 ? gold : fire, k * (1.35 - i * .22));
      add('thread', pearl, x, y + 1.18, z, .097 * k, 2.44, .098 * k);
      add('shell', fire, x, y * .6, z, 2.19 * phase(t, .37, .54) * k);
      shine(p, fire, 2.5 * k);
    } else if (scene === 'repulsion' || scene === 'heaven') {
      for (let i = 0; i < 3; i++) ring(start.set(x, y * .51, z), i % 2 ? pearl : violet, k * (1.94 - i * .47), i * .32);
    } else {
      // 普通拆除让几道冲击线沿建筑轮廓收紧，保留陨星专有的坠落火球。
      const electric = scene === 'thunderlord' || scene === 'railgun';
      for (let i = 0; i < 5; i++) {
        const a = i * tau / 5 + t * 3;
        start.set(x + Math.sin(a) * (.19 + 1 - u), h + .43, z + Math.cos(a) * (.19 + 1 - u));
        end.set(x + Math.sin(a) * .23, h - .35, z + Math.cos(a) * .23);
        beam(start, end, i % 2 ? pearl : electric ? sky : fire, .056 * k);
      }
      ring(start.set(x, h, z), gold, k * 1.11);
    }
  }

  /** 输入原屋顶、受损地块、下落进度与风暴标志，让瓦片和木梁在新楼层出现后继续抛落、触地回弹。 */
  function debris(roof: Vector3, site: Site, t: number, wind: boolean): void {
    if (t <= 0 || t >= 1) return;
    const tile = site.tile, size = site.pose.scale;
    const color = tile.buildingSeries === 'greenhouse' ? 0x5bc6db : roofs[tile.district % 4];
    for (let i = 0; i < 9; i++) {
      const u = phase(t - i % 4 * .027, 0, .91), flight = Math.min(u / .77, 1);
      const bounce = phase(u, .77, 1), w = size * (1 - bounce ** 2);
      const a = i * 2.4 + (wind ? (1 - (1 - u) ** 2) * 4.7 : 0);
      const r = (.2 + (.24 + i % 3 * .1) * (1 - (1 - u) ** 3)) * size;
      const height = roof.y * (.73 + i % 3 * .12) * (1 - flight ** 2)
        + size * (flight * (1 - flight) * ((wind ? 3.8 : 1.38) + i % 4 * .38) + .57 * bounce * (1 - bounce)) + .04 * w;
      const timber = i % 3 === 0;
      add(timber ? 'brick' : 'peg', timber ? 0x985038 : i % 2 ? color : 0xffe5b2, roof.x + Math.sin(a) * r, height, roof.z + Math.cos(a) * r,
        (timber ? .295 : .178) * w, .121 * w, (timber ? .136 : .17) * w, a + u * 9, u * 6, a + u * 4);
    }
  }

  /** 输入工地、实际屋顶高度、目标楼层和时间，先架起吊臂，再让卷扬绳随屋檐升降并回收。 */
  function crane(site: Site, roof: number, levels: number, t: number): void {
    const k = ease(phase(t, .04, .17)) * (1 - ease(phase(t, .91, 1)));
    if (!k) return;
    const { x, z, scale } = site.pose, s = scale * k;
    const post = x + .392 * scale, back = z - .3 * scale, height = (levels * storey + 1.25) * s;
    add('soft', ink, post, .047 * s, back, .19 * s, .094 * s, .21 * s);
    for (const side of [-1, 1]) add('box', gold, post + side * .056 * s, height / 2, back, .043 * s, height, .07 * s);
    for (let i = 0; i < 7; i++) {
      const dx = (i % 2 ? 1 : -1) * .056 * s;
      beam(start.set(post - dx, height * i / 7, back), end.set(post + dx, height * (i + 1) / 7, back), 0xf69322, .029 * s);
    }
    add('peg', gold, post, height, back, .193 * s, .184 * s, .159 * s);
    add('box', ink, post, height, back + .081 * s, .133 * s, .11 * s, .018 * s);
    const reach = ease(phase(t, .14, .22)) * (1 - ease(phase(t, .87, .95)));
    if (!reach) return;
    const tipX = post + (x - post) * reach, tipZ = back + (z - back) * reach;
    beam(start.set(post, height, back), end.set(tipX, height, tipZ), gold, .083 * s);
    add('soft', ink, tipX, height, tipZ, .184 * s, .086 * s, .112 * s);
    const lower = ease(phase(t, .21, .3)) * (1 - ease(phase(t, .84, .91)));
    const hook = height - (height - roof - .156 * s) * lower;
    add('brick', gold, tipX, hook, tipZ, .246 * lower * s, .119 * s, .148 * s);
    for (const side of [-1, 1]) {
      const px = tipX + side * .058 * s;
      beam(start.set(px, height, tipZ), end.set(px, hook, tipZ), ink, .023 * s);
      beam(start.set(px, hook, tipZ), end.set(tipX + .31 * side * s * lower, hook - .424 * s * lower, tipZ), ink, .029 * s * lower);
    }
  }

  /** 输入被命中的街景、前后外观和演出时间，只改变这一格的真实模型。 */
  function land(site: Site, center: Ground, before: BoardEffectTile, after: BoardEffectTile, action: TownAction,
    t: number, origin: Vector3, owner?: string): void {
    const { kind } = action.effect, { mechanism, changed } = action;
    const scene = urDirection(action.skin)?.scene;
    const { x, z, scale } = site.pose;
    const top = site.height * scale;
    const strike = phase(t, .445, .9), grow = phase(t, .5, .87);
    const wave = Math.sin(strike * 13) * (1 - strike) ** 2;
    const damage = after.level < before.level, build = after.level > before.level;
    const classic = !site.tile.buildingSeries || site.tile.buildingSeries === 'classic';
    const protectedLot = shieldHeld(kind, before, after);
    const wind = scene !== 'heaven' && (kind === 'tornado' || mechanism === 'global_demolition');
    const frozen = mechanism === 'absoluteZero' || !!after.zeroCasterId && !before.zeroCasterId;
    const hit = kind === 'meteor' || kind === 'barrierHit' || damage || protectedLot;
    const tint = protectedLot || frozen ? sky : hit ? fire : build ? mint : kind === 'concert' ? pink : gold;
    const barrier = kind === 'barrier' || kind === 'barrierHit' && before.barrier;
    if (!changed) heights.set(before.id, top);
    const roof = barrier ? at(center, .23) : at(site.pose, heights.get(before.id) ?? top);
    if (barrier) roof.z += .455;
    else if (kind === 'barrierHit') roof.set(x + .246 * scale, .419 * scale, z + .233 * scale);
    else if (kind === 'treasure' || kind === 'treasureClaim') roof.set(x + .257 * scale, .168 * scale, z + .27 * scale);
    if (protectedLot) roof.y += .13;
    const pose: Parameters<Site['move']>[0] = {};
    touched.set(before.id, frameId);
    if (t > .155 && t < .45 && !['meteor', 'barrierHit', 'treasureClaim', 'concertRent'].includes(kind) && !wind) {
      const p = trail(origin, roof, phase(t, .155, .45), protectedLot ? fire : tint);
      add('spark', tint, p.x, p.y, p.z, .163, .223, .163, 0, t * 9, t * 12);
      shine(p, tint, .54);
    }
    if (wind) {
      const k = Math.sin(phase(t, .12, .91) * Math.PI);
      for (let i = 0; i < 26; i++) {
        const u = (i / 26 + t * 2) % 1, a = u * 17 + t * 13, r = (.36 + u * .56) * k;
        add(i % 4 ? 'soft' : 'brick', i % 4 ? 0xe2ffff : 0x54b395,
          x + Math.sin(a) * r, u * 1.78, z + Math.cos(a) * r, .46 * k, .072 * k, .083 * k, 0, a, .14);
      }
      if (!protectedLot) pose.turn = .31 * k * Math.sin(t * 34);
    }
    if (kind === 'kamui' || kind === 'kamuiRelease' || kind === 'blackhole') {
      const k = Math.sin(phase(t, .08, .95) * Math.PI);
      const vanish = kind === 'kamuiRelease' ? 1 - ease(grow) : ease(phase(t, .22, .5));
      if (kind === 'blackhole') {
        // 黑洞只卷走附加物。房屋、地基与产权始终保持原样。
        pose.iconSize = 1 - vanish;
        pose.iconLift = vanish * top;
        add('plate', 0x24123f, x, top + .32, z, .548 * k, .439 * k, .548 * k, t * 5, t * 7, .51);
        ring(start.set(x, top + .32, z), violet, 1.15 * k, -.35, .59);
        ring(start, pink, .89 * k, -.2);
        for (let i = 0; i < 11; i++) {
          const u = (t * 2.4 + i / 11) % 1, angle = t * 15 + i * 2.4;
          const r = (.24 + .52 * (1 - u)) * k;
          add('spark', i % 2 ? pink : sky, x + Math.cos(angle) * r, top * u + .32, z + Math.sin(angle) * r,
            .067 * k, .135 * k, .04 * k, .56, angle);
        }
      } else {
        gate(site.pose, k * 1.2, t);
        const moving = kind === 'kamuiRelease' ? changed : !changed;
        if (moving) {
          pose.turn = vanish * tau;
          pose.scale = 1 - .995 * vanish;
          pose.lift = .32 * Math.sin(vanish * Math.PI);
        }
      }
    } else if (frozen || mechanism === 'corruption' || mechanism === 'nzothWrath' || after.portalTileId != null && before.portalTileId == null) {
      const k = Math.sin(phase(t, .24, .94) * Math.PI);
      if (after.portalTileId != null) gate(site.pose, k, t);
      else for (let i = 0; i < 8; i++) {
        const a = i * tau / 8, h = (.57 + (i % 3) * .32) * k;
        for (let j = 0; j < 3; j++) {
          const w = k * (.202 - j * .039), r = .4 + j * .042;
          add(j === 2 ? 'peg' : 'soft', frozen ? (j === 1 ? sky : 0xc2fbff) : (j === 1 ? indigo : 0xc72a54),
            x + Math.cos(a) * r, h * (j + .5) / 3, z + Math.sin(a) * r, w, h / 3, w, 0, -a);
        }
      }
      pose.iconSize = ease(grow);
    } else if (protectedLot || kind === 'shield' || kind === 'stoneGuard' || after.demolitionShield && !before.demolitionShield) {
      const orange = action.skin === 'card_eva_at_field';
      const shade = orange ? 0xff9135 : sky;
      dome(site.pose, top, scale * 1.29 + .21, t, shade);
      if (protectedLot) {
        // 护盾承接撞击，余火向外反弹，房屋不参与坍塌或地基下沉。
        const u = phase(t, .445, .77);
        const rebound = trail(roof, at({ x: x + .84, z: z - .91 }, top + .32), u, fire, .65);
        add('peg', gold, rebound.x, rebound.y, rebound.z, (1 - u) * .24 * Math.sin(Math.PI * u));
        burst(roof, sky, strike);
      } else pose.iconSize = ease(grow);
      if (scene === 'gates') {
        for (let i = 0; i < 3; i++) {
          const h = (.6 + top) * ease(phase(t, .14 + i * .08, .39 + i * .08)) * (1 - ease(phase(t, .72, .96)));
          const depth = z + (.43 + i * .126) * scale;
          for (const side of [-1, 1]) add('drum', fire, x + side * .43 * scale, h / 2, depth, .064, h);
          add('box', i % 2 ? gold : ink, x, h, depth, 1.12 * scale, Math.min(.089, h), .12);
        }
      } else if (orange) {
        const k = Math.sin(phase(t, .16, .94) * Math.PI);
        for (let i = 0; i < 8; i++) {
          const a = i * tau / 8;
          start.set(x + Math.sin(a) * scale * .68, top * .59, z + Math.cos(a) * scale * .68);
          end.set(x + Math.sin(a + tau / 8) * scale * .68, top * .59, z + Math.cos(a + tau / 8) * scale * .68);
          beam(start, end, shade, .071 * k);
        }
      }
    } else if (kind === 'concert' || kind === 'concertRent') {
      const beat = Math.sin(t * Math.PI * 10);
      pose.turn = .116 * beat * Math.sin(t * Math.PI);
      pose.sink = -.054 * Math.max(0, beat) * Math.sin(t * Math.PI);
      for (let i = 0; i < 6; i++) {
        const u = (t * 1.6 + i / 6) % 1, a = i * 2.4 + t * 3;
        const k = Math.sin(u * Math.PI) * Math.sin(t * Math.PI);
        const x1 = x + Math.cos(a) * .52, z1 = z + Math.sin(a) * .52, y1 = .26 + u * 1.18;
        const c = [pink, sky, gold][i % 3];
        add('peg', c, x1, y1, z1, .14 * k, .113 * k, .12 * k);
        add('box', c, x1 + .06 * k, y1 + .14 * k, z1, .04 * k, .28 * k, .05 * k);
        add('soft', c, x1 + .11 * k, y1 + .26 * k, z1, .14 * k, .069 * k, .061 * k, 0, 0, -.27);
      }
      shine(roof, beat > 0 ? pink : sky, Math.abs(beat) * .73);
    } else if (kind === 'treasure' || kind === 'treasureClaim') {
      const claim = kind === 'treasureClaim';
      if (claim) {
        for (let i = 0; i < 8; i++) {
          const u = phase(t - i * .036, .27, .69);
          const p = tip.lerpVectors(roof, origin, u);
          p.y += 3.9 * u * (1 - u);
          coin(p, Math.sin(Math.PI * u), i + u * 8);
        }
      } else if (changed) pose.iconLift = (1 - ease(grow)) * .68;
      burst(roof, gold, strike);
    } else if (kind === 'barrierHit') {
      // 截停只打碎脚边的一层标识，不挤压房屋。其余标识由服务端的命中后地块继续显示。
      const warn = Math.sin(phase(t, .05, .5) * Math.PI);
      add('shell', fire, roof.x, roof.y, roof.z, .55 * warn);
      if (barrier && changed) {
        const u = phase(t, .5, .91), size = 1 - u ** 3;
        for (const side of [-1, 1]) {
          const dx = roof.x + side * (.16 + u * .41), y = .19 * (1 - u) + 1.87 * u * (1 - u);
          add('brick', gold, dx, y, roof.z, .32 * size, .13 * size, .126 * size, u * 4, 0, side * u * 5);
          add('box', ink, dx, y, roof.z, .08 * size, .13 * size, .056 * size, u * 4, 0, side * u * 5 - .38);
        }
      }
      burst(roof, barrier ? gold : fire, strike, .9);
    } else if (hit || barrier) {
      if (kind === 'meteor' || damage && !wind) impact(action, roof, t);
      if (barrier && !changed && kind === 'barrier') {
        const y = .19 + (1 - phase(t, .18, .5) ** 2) * 1.92;
        for (const side of [-1, 1]) add('brick', gold, roof.x + side * .165, y, roof.z, .33, .13, .126);
        for (const i of [-1, 0, 1]) add('box', ink, roof.x + i * .18, y, roof.z, .08, .13, .134, 0, 0, -.38);
      }
      if (damage) {
        const partial = classic && after.level > 0;
        const breakUp = phase(t, wind ? .31 : .41, .5);
        if (!changed && breakUp) pose.split = {
          from: partial ? after.level * storey : 0, to: partial ? before.level * storey : Infinity, progress: breakUp,
        };
        if (partial) {
          // 降层时仅拆走中间的砖。切换模型的那一帧补回楼层差，原来的屋顶随后自由落下、扣紧。
          const fall = phase(t, .5, .69), click = phase(t, .69, .81);
          const gap = changed ? (before.level - after.level) * storey : 0;
          const lift = (gap + .1 * ease(breakUp)) * (1 - fall ** 2) + .184 * click * (1 - click);
          pose.build = { levels: site.tile.level, built: site.tile.level, lift };
        } else if (changed) pose.assemble = grow;
        debris(roof, site, phase(t, .45, .97), wind);
      }
      pose.sink = -.115 * wave;
      pose.shake = wave * .077;
      burst(roof, barrier ? gold : fire, strike, damage ? .72 : 1.08);
    } else if (build || before.ownerId !== after.ownerId) {
      const raise = ease(phase(t, .28, .51)) * (1 - ease(phase(t, .68, .86)));
      if (build && site.tile.level && classic) {
        const built = before.level + (after.level - before.level) * ease(phase(t, .5, .78));
        pose.build = { levels: site.tile.level, built, lift: .39 * raise };
      } else if (build && changed) pose.assemble = grow;
      const k = Math.sin(phase(t, .3, .94) * Math.PI);
      if (build && (scene === 'crane' || mechanism === 'remoteConstruction')) {
        const lift = pose.build ? pose.build.lift + (pose.build.built - pose.build.levels) * storey : 0;
        crane(site, top + lift * scale, after.level, t);
      }
      for (const side of [-1, 1]) for (const back of [-1, 1]) {
        const h = k * (.47 + top);
        if (scene === 'timber' || scene === 'pigs') {
          add('box', 0xb87635, x + side * .38 * scale, h / 2, z + back * .38 * scale, .076 * k, h, .076 * k);
          add('box', 0xffca70, x, h * (side > 0 ? .63 : .95), z + back * .38 * scale, .91 * scale * k, .062 * k, .048);
        } else add('thread', owner || mint, x + side * .38 * scale, h / 2, z + back * .38 * scale, .043 * k, h, .043 * k);
      }
      ring(start.set(x, .06 + grow * top, z), gold, k * 1.09 * scale);
      if (!build && owner) {
        const h = (top + .45) * k;
        add('drum', gold, x, h * .52, z, .042 * k, h);
        add('soft', owner, x + .18 * k, h * .93, z, .37 * k, .214 * k, .059 * k, 0, Math.sin(t * 25) * .16);
      }
      burst(at(site.pose, top), gold, phase(t, .69, 1), .78);
    } else {
      pose.sink = -.069 * wave;
      burst(roof, mechanism === 'senbonzakura' ? pink : tint, strike);
    }
    site.move(pose);
    ripple(center, tint, phase(t, .43, .87));
  }

  /** 输入人偶、抬手进度和默认角度，糯米的空爪向前伸过脸颊，无返回值。 */
  function raiseHand(pawn: Pawn, strength: number, angle: number): void {
    pawn.hand.rotation.z = (pawn.hasWand ? 1.45 : angle) * strength;
    if (pawn.hasWand) pawn.hand.position.z = .07 + .109 * strength;
  }

  /** 输入人偶、冲击量和情绪，驱动腰轴和双肩，保持头身比例及底座位置，无返回值。 */
  function react(pawn: Pawn, strength: number, happy = false): void {
    const { body } = pawn;
    body.rotation.x = (happy ? -.19 : .39) * strength;
    body.rotation.z = .18 * strength;
    // 糯米握杖的爪子只向外轻摆，另一只爪在脸颊前挥动。
    pawn.left.rotation.z = (pawn.hasWand ? -.235 : happy ? -1.15 : -.55) * strength;
    if (happy) raiseHand(pawn, strength, 1.84);
    else pawn.squint(strength);
  }

  /** 输入公开参与者与手牌来源，围绕实际棋子执行状态施加、卡背转移和解除。 */
  function affect(piece: Piece, pawn: Pawn, action: TownAction, t: number, origin: Vector3): void {
    const { effect, mechanism } = action, { kind } = effect;
    const { x, z, size } = piece;
    const h = size * 1.08, head = at(piece, h);
    const target = piece.player.id !== action.actor;
    const progress = phase(t, .405, .89);
    const k = Math.sin(Math.PI * phase(t, .25, .96));
    const release = kind === 'release' || kind === 'statusExpired';
    const guarded = ['immunity','halfPayment','trapImmune','waiver'].includes(kind)
      || ['defenseSpecialization','vectorReflect','nuwaMend','aquaPurify','xiaowuSacrifice'].includes(mechanism);
    const disabled = ['slow','seal','jail','rest','gambleLose','steal'].includes(kind) || ['sap','blueSilverBind','revealingSwords','kingsPressure','reaper','skip'].includes(mechanism);
    const cards = ['supply','recycle','steal','discover','handDestruction'].includes(kind)
      || ['projection','cards','cards_one','cards_two','all_cards','directed','fusion','geniusClub'].includes(mechanism);
    const color = release ? mint : guarded ? sky : disabled ? violet : cards ? pink : gold;
    if (target && t > .16 && t < .43 && kind !== 'steal') {
      const p = trail(origin, head, phase(t, .16, .43), color);
      add('spark', color, p.x, p.y, p.z, .2, .28, .18, 0, t * 9, t * 11);
      shine(p, color, .86);
    }
    const response = Math.sin(progress * 10) * (1 - progress) ** 2;
    if (progress > 0) react(pawn, disabled ? response : Math.sin(progress * Math.PI), !disabled);
    ripple(piece, color, progress, size * 1.34);
    if (action.skin === 'card_jojo_time_stop' || action.skin === 'card_moon_box') {
      // 原地重新结算的牌只在脚下停表，不让棋子走到另一格。
      const stop = ease(phase(t, 0, .41)), direction = action.skin === 'card_moon_box' ? -1 : 1;
      const r = .81 * k;
      ring(start.set(x, .066, z), gold, 2 * r);
      for (let i = 0; i < 12; i++) {
        const a = i * tau / 12;
        add('box', i % 3 ? pearl : gold, x + Math.sin(a) * r, .094, z + Math.cos(a) * r, .046 * k, .059 * k, .176 * k, 0, a);
      }
      for (const rate of [1, 5]) {
        const a = (stop * 4.4 + .86) * rate * direction, d = rate === 1 ? .67 : .9;
        beam(start.set(x, .116, z), end.set(x + Math.sin(a) * r * d, .116, z + Math.cos(a) * r * d), rate === 1 ? fire : gold, .069 * k);
      }
      dome(piece, h, 1.24 * size, t, violet);
    } else if (mechanism === 'fusion') {
      const merge = ease(phase(t, .14, .53));
      const center = at(piece, h + .28);
      for (const side of [-1, 1]) {
        const a = side * merge * tau, r = (1 - merge) * .72;
        const p = start.set(x + side * r * Math.cos(a), h + .28 + r * .38 * Math.sin(a), z + side * r * Math.sin(a));
        const f = Math.sin(phase(t, .06, .55) * Math.PI);
        add('shell', side === 1 ? fire : blue, p.x, p.y, p.z, .65 * f);
        card(p, f, side * .21, pawn.model.rotation.y + a);
      }
      const u = phase(t, .52, .94);
      burst(center, pearl, phase(t, .49, .79));
      center.y -= u ** 3 * .65;
      card(center, 1.27 * Math.sin(Math.PI * u), 0, pawn.model.rotation.y + 6 * u);
    } else if (release) {
      // 身体先被束紧，挣脱时锁环沿断口抛开，角色随之抬头。
      const split = ease(phase(t, .43, .86)), bound = (1 - split) * ease(phase(t, 0, .22));
      pawn.body.rotation.x += bound * .34;
      pawn.squint(bound);
      for (let i = 0; i < 12; i++) {
        const a = i * tau / 12, r = (.44 + split * .68) * size;
        add('band', i % 2 ? gold : ink, x + Math.cos(a) * r, h * (.51 + split * Math.sin(a * 4) * .41),
          z + Math.sin(a) * r, .33 * bound * size, .21 * bound * size, .26 * bound * size, i % 2 * 1.5 + split * 5, -a + 1.57);
      }
      burst(head, mint, progress, .92);
    } else if (kind === 'teleport') {
      gate(piece, k * size, t);
      pawn.body.rotation.y += Math.PI * 2 * ease(phase(t, .25, .93));
      pawn.body.position.y += k * .29;
      burst(head, violet, progress, .61);
    } else if (guarded) {
      dome(piece, h, 1.28 * size, t, mint);
      if (effect.paymentBefore != null && effect.paymentAfter != null) {
        // 待付金额只展示拦截，不将其表现成已经发生的资金转移。
        const u = phase(t, .11, .86), d = Math.abs(u - .45);
        coin(start.set(x + .29 + d * 1.42, h * .56 + d * 1.6, z), k * 1.85, u * 8);
      }
      burst(head, mint, progress, .62);
    } else if (cards) {
      if (kind === 'steal' && target) {
        const u = phase(t, .21, .85);
        card(trail(head, origin, u, gold, .64), Math.sin(Math.PI * u) * 1.26, .28, pawn.model.rotation.y + (u - .5) * 5);
        const recoil = Math.sin(phase(t, .19, .53) * Math.PI);
        react(pawn, recoil);
        burst(head, pink, phase(t, .2, .51), .68);
      } else {
        // 数量固定，观战视角也不能从动画推断私人手牌张数。
        const give = kind === 'handDestruction' || kind === 'recycle';
        if (give) burst(head, violet, phase(t, .27, .77));
        for (let i = -1; i <= 1; i++) {
          const u = phase(t, (give ? .36 : .18) + i * .044, .88 + i * .035);
          const fan = Math.sin(u * Math.PI);
          const p = start.set(x + i * .29 * fan, h * .55 + fan * (.87 - Math.abs(i) * .08), z + Math.cos(u * Math.PI) * .24);
          card(p, fan * .89, -i * .37, pawn.model.rotation.y + 5 * (1 - u) ** 3);
        }
      }
    } else if (kind === 'gambleLose') {
      // 票面裂成两半飘落，未中奖不会出现到账金币。
      for (const side of [-1, 1]) {
        const px = x + side * (.098 + .38 * progress) * size, y = h * (1.34 - 1.23 * progress ** 2);
        add('soft', pearl, px, y, z, .18 * k, .41 * k, .048 * k, -.51, t * 5, side * progress);
      }
      pawn.body.rotation.x += .34 * k;
      pawn.squint(k);
    } else if (disabled) {
      if (kind === 'jail' || kind === 'seal' || mechanism === 'blueSilverBind' || mechanism === 'revealingSwords') {
        const prison = kind === 'jail', shade = prison ? ink : blue;
        const locks = mechanism === 'revealingSwords' ? 3 : 7;
        for (let i = 0; i < locks; i++) {
          const a = i * tau / locks + (prison || locks === 3 ? 0 : t * 6);
          const px = x + Math.cos(a) * size * .46, pz = z + Math.sin(a) * size * .46;
          if (locks === 3) {
            const u = phase(t - i * .09, .13, .37);
            add('thread', gold, px, h * (.7 + 1.62 * (1 - u * u)), pz, .066 * k, 1.36 * h * k, .077 * k);
            burst(start.set(px, .12, pz), gold, phase(t - i * .09, .37, .59), .35);
          } else add('drum', shade, px, k * h * .536, pz, k * .051, k * h * 1.072, k * .051, 0, -a, prison ? 0 : .46);
        }
        for (const height of [.15, .78]) ring(start.set(x, height * k * h, z), prison ? gold : sky, size * 1.04 * k, 0, .41);
      } else if (kind === 'rest' && mechanism !== 'sap') {
        pawn.body.rotation.x += .34 * k;
        pawn.body.rotation.z += .24 * k;
        pawn.squint(k);
        for (let i = 0; i < 4; i++) {
          const u = (i * .25 + t * 1.9) % 1;
          add('shell', sky, x + Math.sin(t * 8 + i) * .12 + u * .32, h * (.77 + u * .74), z + .16 * size,
            k * .26 * Math.sin(u * Math.PI));
        }
      } else {
        if (mechanism === 'sap') {
          const u = phase(t, .17, .42), a = 1.41 * (1 - u * u) + .39 * Math.sin(progress * Math.PI);
          const y = h + size * (.46 * Math.sin(a) + .07);
          add('soft', 0xa8572c, x + .21 * size, y, z, .86 * k, .17 * k, .17 * k, 0, 0, -a);
          add('drum', gold, x + .49 * size, y - .28 * Math.sin(a), z, .2 * k, .1 * k, .2 * k, 0, 0, 1.57 - a);
          burst(head, gold, progress, .74);
        }
        for (let i = 0; i < 5; i++) {
          const angle = t * 11 + i * tau / 5;
          const a = x + Math.cos(angle) * .37, b = z + Math.sin(angle) * .37;
          add('spark', i % 2 ? pearl : gold, a, h + .16, b, .115 * k, .19 * k, .097 * k, 0, angle, t * 7);
        }
        pawn.body.rotation.z += k * .34;
        pawn.squint(k);
        if (kind === 'slow') {
          for (const dir of [-1, 1]) add('cone', sky, x, h + .32 + dir * .103 * k, z, .22 * k, .225 * k, .22 * k, dir < 0 ? 0 : Math.PI);
          ring(start.set(x, h + .32, z), violet, k * .51, t * 7);
        }
      }
    } else {
      // 加速、鼓舞和奖励从脚下向上卷起，位于棋子背面的部分由角色自身遮挡。
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4 + t * 5, u = (i / 9 + t * 1.64) % 1;
        const p = start.set(x + Math.sin(a) * .38, h * u * 1.34, z + Math.cos(a) * .38);
        if (kind === 'gambleWin' || kind === 'rentDouble') coin(p, k, t * 14 + i);
        else add('spark', i % 2 ? pearl : mint, p.x, p.y, p.z, .07 * k, .32 * k, .073 * k, .29, a);
      }
      burst(head, gold, progress, .78);
    }
  }

  /** 输入原始演出及实际模型，按公开施术者、目标和命中时机驱动同一帧。 */
  function cast(action: TownAction, t: number, players: Piece[], pawns: Map<string, Pawn>, sites: Site[], centers: Ground[]): void {
    const { actor, effect } = action;
    const source = players.find(p => p.player.id === actor), caster = pawns.get(actor);
    const targets = players.filter(p => effect.playerIds?.includes(p.player.id) && p.player.id !== actor);
    const aim = centers[effect.beforeTiles[0]?.id] ?? targets[0] ?? centers[effect.moves[0]?.to] ?? source;
    if (!aim) return;
    const origin = at(source ?? aim, .72);
    const gift = source && effect.kind === 'supply' && !action.skin && ['supply', 'start'].includes(sites[source.tile].tile.type);
    if (source && caster) {
      const windup = effect.kind === 'barrierHit' || gift ? 0 : Math.sin(phase(t, 0, .43) * Math.PI);
      const look = Math.atan2(aim.x - source.x, aim.z - source.z) - caster.model.rotation.y;
      if (source !== aim) caster.body.rotation.y = Math.max(-1.28, Math.min(1.28, Math.atan2(Math.sin(look), Math.cos(look)))) * windup;
      caster.body.rotation.x = .25 * windup * Math.sin(phase(t, 0, .39) * tau);
      raiseHand(caster, windup, 1.86);
      if (effect.kind === 'steal' && targets.length) {
        const catchCard = Math.sin(phase(t, .68, .99) * Math.PI);
        react(caster, catchCard, true);
        burst(at(source, .82 * source.size), gold, phase(t, .8, 1), .6);
      }
      caster.hand.localToWorld(origin.set(.05, -.14, .06));
      const landmark = sites[source.tile];
      if (gift || action.event && ['chance', 'fortune'].includes(landmark.tile.type)) {
        const open = gift ? Math.sin(phase(t, 0, .68) * Math.PI) : windup;
        origin.set(landmark.pose.x, landmark.height * landmark.pose.scale + .09, landmark.pose.z);
        landmark.move(landmark.tile.type === 'chance' ? { lift: .126 * windup, turn: windup * .83 } : { open });
        touched.set(source.tile, frameId);
        if (gift) {
          // 同一次补给只表现一次，卡背从盒内飞到正在抬起的手掌。
          const u = phase(t, .1, .8);
          react(caster, Math.sin(phase(t, .57, .95) * Math.PI), true);
          const hand = caster.hand.localToWorld(end.set(.1, -.09, .08));
          origin.y = .43 * landmark.pose.scale;
          card(trail(origin, hand, u, gold, .82), Math.sin(u * Math.PI) * 1.1, -.24, caster.model.rotation.y + 3.4 * (1 - u) ** 4);
          burst(at(source, .8 * source.size), gold, phase(t, .71, .95), .63);
        }
      }
      const charge = effect.kind === 'barrierHit' || effect.kind === 'treasureClaim' ? 0 : Math.sin(phase(t, 0, .32) * Math.PI);
      if (action.skin && !action.event && !effect.triggered) {
        const fan = Math.sin(phase(t, 0, .25) * Math.PI);
        card(start.copy(origin).addScaledVector(caster.model.up, .16 * fan), fan * .75, -.28, caster.model.rotation.y + t * 7);
      }
      add('spark', pearl, origin.x, origin.y, origin.z, .225 * charge, .28 * charge, .217 * charge, 0, t * 8, .36);
      add('shell', gold, origin.x, origin.y, origin.z, .43 * charge);
      shine(origin, gold, .34 * charge);
    }
    if (t >= .445 && sounded !== action.start) {
      sounded = action.start;
      if (t < .61) {
        const upgrade = effect.beforeTiles.some(a => effect.afterTiles.some(b => a.id === b.id && a.level < b.level));
        if (upgrade) playSound('build');
        else if (['steal','supply','recycle','discover'].includes(effect.kind)) playSound('card');
        else if (['treasureClaim','gambleWin'].includes(effect.kind)) playSound('coin');
        else if (['demolish','tornado','meteor','barrierHit'].includes(effect.kind)) playSound('rotation_switch');
      }
    }
    for (const before of effect.beforeTiles) {
      const after = effect.afterTiles.find(tile => tile.id === before.id) ?? before;
      const owner = players.find(player => player.player.id === after.ownerId)?.player.color;
      land(sites[before.id], centers[before.id], before, after, action, t, origin, owner);
      for (const p of players) if (p.tile === before.id) {
        const u = phase(t, .445, .85);
        const reward = effect.kind === 'treasureClaim';
        react(pawns.get(p.player.id)!, reward ? Math.sin(u * Math.PI) : Math.sin(u * 10) * (1 - u) ** 2, reward || after.level > before.level);
      }
    }
    const portals = new Set<number>();
    for (const move of effect.moves) {
      const from = centers[move.from], to = centers[move.to];
      const k = Math.sin(phase(t, .06, .91) * Math.PI);
      if (!portals.has(move.from)) gate(from, k, t);
      if (!portals.has(move.to)) gate(to, k, 1 - t, sky);
      portals.add(move.from); portals.add(move.to);
      const piece = players.find(p => p.player.id === move.playerId);
      const u = phase(t, .28, .7);
      if (piece && ['swap', 'swapAny', 'shuffle', 'gravity'].includes(effect.kind)) {
        // 记录模型实际经过的位置，按各自棋托的颜色拖出短尾迹，不复制第二个角色。
        const path = ribbons.get(move.playerId) ?? [];
        const foot = at(piece, piece.elevation + .057);
        if (!path.length || path.at(-1)!.distanceToSquared(foot) > .0025) path.push(foot);
        if (path.length > 9) path.shift();
        ribbons.set(move.playerId, path);
        const glow = Math.min(1, piece.elevation * 2);
        for (let j = 1; j < path.length; j++) {
          beam(path[j - 1], path[j], piece.player.color, glow * .13 * j / path.length);
          add('spark', pearl, path[j].x, path[j].y, path[j].z, glow * .076);
        }
        ring(foot, pearl, glow * .48);
        shine(foot, mint, glow * .42);
      } else if (u > 0 && u < 1) {
        const p = trail(at(from, .61), at(to, .61), u, sky);
        add('spark', pearl, p.x, p.y, p.z, .198);
        shine(p, sky, .66);
      }
      burst(at(to, .15), mint, phase(t, .67, 1), .7);
    }
    if (effect.beforeTiles.length || effect.moves.length) return;
    const all = ['handDestruction','seal','morale','supply'].includes(effect.kind) || action.mechanism.startsWith('all_');
    if (source && !gift && (!targets.length || all && effect.playerIds?.includes(actor))) targets.push(source);
    for (const p of targets) affect(p, pawns.get(p.player.id)!, action, t, origin);
  }

  /** 输入真实走格片段、当前棋子和时间，飞行道具固定到身体，落点事件从地标处出现。 */
  function ride(journey: NonNullable<TownFrame['journey']>, now: number, p: Piece, pawn: Pawn, site: Site): void {
    const { x, z, size, elevation } = p;
    const { skin, mechanism, landing, through, vehicle, from, to } = journey;
    const t = phase((now - journey.start) / (landing ? 495 : journey.stepMs));
    const dx = to.x - from.x, dz = to.z - from.z;
    const strength = landing ? 1 - ease(t) : journey.first ? ease(phase(t, 0, .52)) : 1;
    if (!through && vehicle === 'slide') {
      // 滑倒时棋托贴着街道走，身体后仰。刹停后果皮从脚下滑出，人物重新站直。
      const s = strength * size, slip = landing ? .59 * (1 - strength) : 0;
      const px = x + slip * dx, pz = z + slip * dz;
      pawn.body.rotation.x = -.83 * strength;
      pawn.body.rotation.z = .28 * strength * Math.sin(now * .023);
      pawn.squint(strength);
      pawn.hand.rotation.z = 2.2 * strength;
      for (let i = 0; i < 3; i++) {
        const angle = i * tau / 3 + now * .013;
        const sx = Math.sin(angle), sz = Math.cos(angle);
        add('soft', 0xffdf24, px + sx * .248 * s, .061 * s, pz + sz * .248 * s, .153 * s, .078 * s, .5 * s, 0, angle);
        add('soft', gold, px + sx * .474 * s, .116 * s, pz + sz * .474 * s, .123 * s, .079 * s, .18 * s, -.79, angle);
      }
    } else if (!through && skin === 'card_tactic_retreat_best') {
      // 后撤时手里的符纸和角色一起转身，不替换服务端路径。
      pawn.body.rotation.x = .24 * strength;
      pawn.hand.rotation.z = 1.31 * strength;
      const hand = pawn.hand.localToWorld(start.set(.14, -.13, .11));
      const s = strength * size, yaw = pawn.model.rotation.y;
      add('soft', 0xffdd62, hand.x, hand.y, hand.z, .237 * s, .45 * s, .032 * s, -.36, yaw, -.28);
      const edge = end.set(0, .103 * s, 0).applyEuler(rotation.set(-.36, yaw, -.28));
      for (let i = -1; i <= 1; i++) {
        const mark = tip.copy(hand).addScaledVector(edge, i);
        add('box', 0xcb392c, mark.x, mark.y, mark.z, .154 * s, .032 * s, .044 * s, -.36, yaw, i ? -.28 : .42);
      }
    }
    if (skin === 'card_dora_anywhere_door' && journey.last) {
      // 门框固定在终点，棋子穿门以后两扇门才合拢。
      const k = landing ? 1 - ease(t) : ease(phase(t, 0, .52));
      const yaw = Math.atan2(to.x - from.x, to.z - from.z);
      const center = to;
      for (const side of [-1, 1]) {
        const a = Math.cos(yaw) * side * size, b = -Math.sin(yaw) * side * size;
        add('soft', pink, center.x + a * .48, .64 * size * k, center.z + b * .48, .085, 1.31 * size * k, .093, 0, yaw);
        const open = landing ? t : 1 - k;
        add('soft', 0xff9ed7, center.x + a * (.48 - .23 * open), .61 * size * k, center.z + b * (.48 - .23 * open),
          .46 * size * open, 1.21 * size * k, .073, 0, yaw);
      }
      add('brick', pink, center.x, 1.28 * size * k, center.z, .99 * size, .104 * k, .156, 0, yaw);
    }
    if (landing) {
      const bounce = Math.sin(t * 11) * (1 - t) ** 2;
      // 落地时棋托扣合，整块地板随重量短促下压。地标、箱盖及同格人偶沿用同一高度。
      pawn.body.rotation.x += .27 * bounce;
      pawn.hand.rotation.z += .58 * bounce;
      pawn.left.rotation.z -= .58 * bounce;
      const sink = -.046 * bounce;
      ripple(p, gold, t, size);
      if (journey.draw && ['chance', 'fortune'].includes(site.tile.type)) {
        const up = Math.sin(t * Math.PI);
        site.move(site.tile.type === 'chance' ? { sink, lift: .12 * up, turn: ease(t) * tau } : { sink, open: up });
        const source = at(site.pose, site.height * site.pose.scale + .11);
        card(trail(source, at(p, .69 * size), t, gold), up * .78, -.24, 4 * t);
      } else site.move({ sink });
      touched.set(p.tile, frameId);
      return;
    }
    if (through) {
      gate(journey.from, 1 - t, t);
      gate(p, Math.sin(t * Math.PI), t, sky);
      burst(at(p, .28), sky, t, .8);
    } else if (vehicle) {
      // 车头、云尾和喷流沿真实的格间方向转弯。相机旋转只改变观察角度。
      const next = journey.next;
      const turn = next ? ease(phase(t, .46, 1)) : 0;
      const yaw = next ? Math.atan2(dx + (next.x - to.x - dx) * turn, dz + (next.z - to.z - dz) * turn) : Math.atan2(dx, dz);
      const forwardX = Math.sin(yaw), forwardZ = Math.cos(yaw);
      const s = size * Math.min(1, elevation / (vehicle === 'car' ? .15 : .23));
      if (vehicle === 'slide') {
        for (const side of [-1, 1]) {
          const px = x + dz * side * .15, pz = z - dx * side * .15;
          beam(start.set(px, .032, pz), end.set(px - dx * .49, .032, pz - dz * .49), pearl, .034 * strength);
        }
      } else if (vehicle === 'cloud') {
        add('plate', gold, x, elevation - .061 * s, z, s * .98, s * .24, s * .81, 0, yaw);
        for (let i = 0; i < 7; i++) {
          const a = i * tau / 7, d = (.36 + .089 * Math.sin(now * .013 + 3 * i)) * s;
          add('peg', i % 2 ? pearl : 0xffdc60, x + .35 * s * Math.sin(a), elevation - .016 * s,
            z + .33 * s * Math.cos(a), d, d * .71, d);
        }
        for (let i = 1; i <= 5; i++) {
          const d = s * (.3 - i * .042);
          add('soft', i % 2 ? gold : pearl, x - forwardX * s * (.32 + i * .14),
            elevation + (.055 * Math.sin(i + now * .014) - .085) * s, z - forwardZ * s * (.32 + i * .14), d, d * .65, d);
        }
      } else if (vehicle === 'copter') {
        const y = elevation + size * (pawn.height + .116), a = now * .033;
        add('drum', gold, x, y - .13 * s, z, .049 * s, .32 * s);
        add('soft', gold, x, y, z, 1.09 * s, .052 * s, .119 * s, 0, a);
        add('round', fire, x, y + .037 * s, z, .15 * s);
        ring(start.set(x, y, z), pearl, .88 * s, 0, .1);
      } else if (vehicle === 'car') {
        const y = elevation - .06 * s;
        const front = skin === 'card_meme_reverse_parking' ? -1 : 1;
        add('plate', fire, x, y, z, .72 * s, .21 * s, .93 * s, 0, yaw);
        add('soft', 0x6dd7ea, x + forwardX * front * .35 * s, y + .16 * s, z + forwardZ * front * .35 * s,
          .61 * s, .23 * s, .08 * s, -.29 * front, yaw);
        for (const side of [-1, 1]) for (const axle of [-1, 1]) {
          const a = x + (forwardX * axle * .28 + forwardZ * side * .34) * s, b = z + (forwardZ * axle * .28 - forwardX * side * .34) * s;
          add('drum', ink, a, y - .054 * s, b, .214 * s, .095 * s, .214 * s, 0, yaw, 1.57);
          add('soft', axle === front ? gold : pearl, a - forwardZ * side * .14 * s, y, b + forwardX * side * .14 * s,
            .14 * s, .096 * s, .43 * s, 0, yaw);
        }
      } else for (const side of [-1, 1]) {
        if (vehicle === 'flight') {
          const flap = Math.sin(now * .017);
          for (let i = 0; i < 4; i++) {
            const w = (.26 + .088 * i) * s * side;
            add('soft', i % 2 ? pearl : 0xfffcf6, x + forwardZ * w, elevation + (.49 + .22 * flap - .079 * i) * s,
              z - forwardX * w, .136 * s, (.61 - .088 * i) * s, .126 * s, 0, yaw, -.88 * side);
          }
        } else {
          const a = x + forwardZ * side * .203 * s, b = z - forwardX * side * .203 * s;
          beam(start.set(a, elevation, b), end.set(a - forwardX * s, .14, b - forwardZ * s), gold, .128 * s);
          add('spark', pearl, a, elevation, b, s * .25);
        }
      }
    } else if (mechanism || skin) {
      const u = Math.sin(Math.PI * t);
      for (const side of [-1, 1]) {
        const offset = side * .19;
        beam(start.set(from.x + dz * offset, .164, from.z - dx * offset),
          end.set(x + dz * offset, elevation + .18, z - dx * offset), side > 0 ? mint : gold, .078 * u);
      }
    }
  }

  /** 输入实际收支、帧时间、棋子和街景，在双方手中或财富地标间传递金币，无返回值。 */
  function payment(cash: CashChange[], now: number, players: Piece[], pawns: Map<string, Pawn>, sites: Site[]): void {
    for (const change of cash) {
      const t = phase((now - change.start) / 1120);
      const player = players.find(p => p.player.id === change.playerId);
      if (!player || t >= 1 || change.reward === 'treasure') continue;
      const gain = change.amount > 0;
      // 只有同一批恰好两笔且收支相抵时，才有明确的另一端。多人事件各自结算。
      const batch = cash.filter(item => item.start === change.start);
      const pair = batch.length === 2 && batch.find(item => item.amount === -change.amount);
      const other = pair ? players.find(p => p.player.id === pair.playerId) : undefined;
      const landmark = sites[change.tileId];
      const reward = !other && change.reward === 'event' && (landmark.tile.type === 'fortune' || landmark.tile.type === 'chance');
      const reaction = phase(t, gain && (other || reward) ? .46 : .08, .95);
      const pawn = pawns.get(player.player.id)!;
      react(pawn, .72 * Math.sin(reaction * Math.PI), gain);
      burst(at(player, .9 * player.size), gold, phase(reaction, .13, .83), .53);
      if (gain && other) continue;
      const here = pawn.hand.localToWorld(new Vector3(.15, .06, .13));
      const there = other ? pawns.get(other.player.id)!.hand.localToWorld(new Vector3(.15, .06, .13)) : at(player, 1.34);
      if (reward) {
        const open = Math.sin(phase(t, 0, .71) * Math.PI);
        const box = landmark.tile.type === 'fortune';
        landmark.move(box ? { open } : { lift: .12 * open, turn: .83 * open });
        touched.set(change.tileId, frameId);
        there.set(landmark.pose.x, (box ? .36 : landmark.height) * landmark.pose.scale, landmark.pose.z);
        shine(there, gold, .86 * open);
      } else if (!other) there.x += .52;
      const height = other ? 1.1 + Math.min(3.8, here.distanceTo(there) * .19) : reward ? .97 : .49;
      for (let i = 0; i < 7; i++) {
        const u = phase(t - i * .049, 0, .695);
        if (u <= 0 || u >= 1) continue;
        const k = Math.sin(Math.PI * u);
        // 先从手边升起再离开，远处收款人在画外时，跟随镜头仍能看到付款动作。
        const travel = ease(phase(u, .17, .83));
        const p = tip.lerpVectors(here, there, gain ? 1 - travel : travel);
        p.z += k * (.24 - i * .08);
        p.x += k * Math.sin(i * 3) * .15;
        p.y += k * height;
        coin(p, Math.min(1, k * 2.3) * 1.11, i * 2.3 + u * 9);
      }
    }
  }

  /** 输入帧时刻、演出、棋子和街景，返回是否有建筑结束动作，需要刷新静态阴影。 */
  function paint(now: number, frame: TownFrame, players: Piece[], pawns: Map<string, Pawn>, sites: Site[], centers: Ground[], reduced: boolean): boolean {
    const { action, journey, cash, changes } = frame;
    if (lastAction !== action?.start) {
      ribbons.clear();
      heights.clear();
      lastAction = action?.start;
    }
    if (!running && (reduced || !action && !journey && !cash.length && !changes.length)) return false;
    frameId++;
    batch.begin();
    running = !reduced && !!(action || journey || cash.length || changes.length);
    if (running) {
      if (action) cast(action, phase((now - action.start) / action.duration), players, pawns, sites, centers);
      if (journey) {
        const p = players.find(piece => piece.player.id === journey.actor);
        if (p) ride(journey, now, p, pawns.get(journey.actor)!, sites[p.tile]);
      }
      if (!action) payment(cash, now, players, pawns, sites);
      for (const change of changes) {
        const site = sites[change.tileId], u = phase((now - change.start) / 850);
        ripple(centers[change.tileId], gold, u);
        burst(at(site.pose, site.height * site.pose.scale), gold, u, .85);
      }
    }
    // 当前帧从原模型直接计算姿态。只给已结束动作的地块复位，避免整条街的模型矩阵每帧写两遍。
    let restored = false;
    for (const [id, updated] of touched) if (updated !== frameId) {
      sites[id]?.move();
      touched.delete(id);
      restored = true;
    }
    batch.end();
    return restored;
  }

  return { stage: batch.stage, light, paint, active: () => running, dispose: batch.dispose };
}
