import {
  Color, DirectionalLight, Group, HemisphereLight, InstancedMesh, Matrix4, OrthographicCamera,
  PCFSoftShadowMap, PlaneGeometry, Raycaster, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { boardDimensions, isKamui, RULES } from '../../shared/rules';
import type { ActivityKind, PublicPlayer, Tile } from '../../shared/types';
import type { Ground, View } from './camera';
import { createTownDie } from './dice';
import { planThrow, type Toss } from './throw';
import { type Construction, harbor, millHeight, Models, primitives, release, sails, wheel, wheelRim, wheelSite } from './models';
import { mascot } from './figures';
import type { TownSeat } from './figurePool';
import { sea } from './sea';
import { plastic } from './bricks';
import { garden } from './garden';
import { tileLights, type TileLight } from './lights';
import { drawingBuffer } from './pixels';
import { createEffects, type TownFrame } from './effects';

export interface Piece extends Ground, TownSeat {
  tile: number;
  active: boolean;
  elevation: number;
  direction: number;
  size: number;
  together: number;
}

/** 局部形变只作用于当前帧的建筑、附加道具和地基。 */
interface Deformation extends Construction {
  open?: number; lift?: number; turn?: number; sink?: number;
  shake?: number; scale?: number; iconLift?: number; iconSize?: number;
}
export interface Site {
  pose: ReturnType<typeof lotPose>; tile: Tile; height: number; floor: number;
  move: (change?: Deformation) => void;
}

/** 输入一格中心和停留人数，返回为棋子留出前排后的街景位置与比例。 */
function lotPose({ x, z }: Ground, people = 0) {
  if (!people) return { x, z, scale: 1 };
  if (people > 4) return { x, z: z - .356, scale: .268 };
  if (people === 4) return { x, z: z - .346, scale: .288 };
  if (people === 3) return { x, z: z - .317, scale: .34 };
  return { x: x + (people === 1 ? .218 : 0), z: z - .218, scale: .624 };
}

/** 输入棋盘画布和镜头动画状态，返回场景更新、绘制和销毁方法。只接收公开的展示数据。 */
export function createTown(canvas: HTMLCanvasElement, cameraAnimating: () => boolean) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false });
  const buffer = drawingBuffer(renderer);
  renderer.setClearColor('#69d4dc');
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new Scene();
  const figures = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, .1, 200);
  const shapes = primitives();
  const material = plastic();
  const sun = new DirectionalLight('#fff4df', 2.16);
  sun.position.set(-9, 16, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -.00035;
  sun.shadow.normalBias = .014;
  const sky = new HemisphereLight('#f3fcff', '#e6c3d2', 1.67);
  scene.add(sky, sun);
  const fill = sun.clone();
  fill.castShadow = false;
  figures.add(sky.clone(), fill);
  const ocean = sea();
  const ride = wheel().group(shapes, material, false);
  const bulbs = new InstancedMesh(shapes.round, material, wheelRim.count * 2);
  const bulb = new Matrix4();
  for (let i = 0; i < bulbs.count; i++) bulbs.setColorAt(i, new Color(i % 2 ? '#ffac13' : '#fffba9').multiplyScalar(2));
  bulbs.frustumCulled = false;
  ride.add(bulbs);
  const boats = ['#e74742','#2767c4'].map(color => {
    const model = new Models();
    model.boat(0, 0, color);
    return model.group(shapes, material, false);
  });
  const halo = new Models();
  // 四个金色角扣贴着当前玩家的棋托，亮色顶面高于地板上的凸点。
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    halo.add('soft', '#ffa916', x * .243, .029, z * .276, .202, .059, .075);
    halo.add('soft', '#ffce1a', x * .306, .029, z * .176, .076, .059, .138);
    halo.add('stud', '#fffbd7', x * .304, .065, z * .276, .067, .027, .067);
  }
  const ring = halo.group(shapes, material, false);
  // 紧贴棋托的暗部与向背光面淡出的软阴影共用一次绘制。走格时只更新实例，不重算整城的阴影图。
  const shades = new InstancedMesh(new PlaneGeometry(.815, .766).rotateX(-Math.PI / 2), new ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec2 p;
      void main() {
        p = 2.0 * uv - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 p;
      void main() {
        vec2 q = abs(p) - vec2(.534, .476);
        float d = length(max(q,0.)) + min(max(q.x,q.y),0.);
        float contact = 1.0 - smoothstep(.04, .23, d);
        float shade = 1.0 - smoothstep(-.15, .457, d);
        gl_FragColor = vec4(.11, .07, .15, .28 * contact + .31 * shade);
      }`,
  }), RULES.maxPlayers);
  shades.frustumCulled = false;
  const shadow = new Matrix4(), shadowScale = new Vector3();
  const joint = new Matrix4(), jointTurn = new Matrix4(), jointOffset = new Matrix4();
  const dice = createTownDie(shapes, material);
  const effects = createEffects(shapes, material);
  figures.add(ring, shades, dice.stage, effects.stage, camera);
  scene.add(ocean.surface, dice.village, ride, ...boats, effects.light);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let backdrop = new Group(), blocks = new Group();
  let visitors: ReturnType<typeof garden> | undefined;
  let count = 0, signature = '';
  const blades = sails();
  const mills: Group[] = [];
  const sites: Site[] = [];
  const shifts = new Map<number, { from: ReturnType<typeof lotPose>; to: ReturnType<typeof lotPose>; start: number }>();
  let occupants = new Map<number, PublicPlayer[]>();
  let previous: Tile[] = [];
  let lastActivities: Record<number, ActivityKind> = {};
  let lights: ReturnType<typeof tileLights> | undefined;
  const assembling: Site[] = [];
  let builtAt = 0;
  const pawns = new Map<string, ReturnType<typeof mascot>>();
  const ray = new Raycaster(), cursor = new Vector2();
  let centers: Ground[] = [];

  /** 输入地图内的归一化指针坐标，按实际绘制的前后顺序返回棋子或建筑所属的格号。 */
  function pick(x: number, y: number): number | undefined {
    ray.setFromCamera(cursor.set(x * 2 - 1, 1 - y * 2), camera);
    // 场景和人物共用深度，只有确实在前方的棋子才会优先命中。
    const pawn = ray.intersectObjects([...pawns.values()].map(p => p.model))[0];
    const hit = ray.intersectObject(blocks)[0];
    if (pawn && (!hit || pawn.distance <= hit.distance)) {
      let object = pawn.object;
      while (object.parent && object.parent !== figures) object = object.parent;
      return object.userData.tile;
    }
    if (!hit) return;
    const id = centers.findIndex(p => Math.abs(p.x - hit.point.x) <= .5 && Math.abs(p.z - hit.point.z) <= .5);
    if (id >= 0) return id;
  }

  /** 输入格子、坐标、所有者颜色、活动图案、驻足玩家和特效状态，仅在可见模型变化时重建实例。 */
  function update(board: Tile[], points: Ground[], colors: Map<string, string>, activities: Record<number, ActivityKind>,
    residents: Map<number, PublicPlayer[]>, casting: boolean): void {
    centers = points;
    if (count !== board.length) {
      previous = [];
      count = board.length;
      lights?.dispose();
      lights = tileLights(points);
      scene.add(lights.mesh);
      const { columns, rows } = boardDimensions(count);
      release(backdrop);
      const flowers: Ground[] = [];
      backdrop = harbor(columns, rows, flowers).group(shapes, material);
      scene.add(backdrop);
      ocean.extent.set(columns / 2, rows / 2);
      const island = Math.min(columns, rows) / 2 - 1.63;
      visitors = garden(shapes, material, island, flowers);
      backdrop.add(visitors.group);
      dice.arrange(island);
      const site = wheelSite(island);
      ride.position.set(site.x, site.y, site.z);
      ride.rotation.y = site.yaw;
      ride.scale.setScalar(site.scale);
      const radius = Math.max(columns, rows) * .76;
      Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius });
      sun.shadow.camera.updateProjectionMatrix();
    }
    const key = JSON.stringify(board.map(t => [t.type, t.level, t.buildingSeries, colors.get(t.ownerId ?? ''),
      t.mortgaged, !!(t.kamuiCasterId && t.kamuiTurns), activities[t.id], t.district, t.barrier,
      t.portalTileId, !!t.zeroCasterId, t.demolitionShield, t.treasure, !!t.concertStacks, !!t.corruptionTurns, !!t.meteorCharges]));
    if (key === signature) {
      const start = performance.now();
      for (const id of new Set([...occupants.keys(), ...residents.keys()])) {
        if (occupants.get(id)?.length === residents.get(id)?.length) continue;
        shifts.set(id, { from: sites[id].pose, to: lotPose(points[id], residents.get(id)?.length), start });
      }
      occupants = residents;
      return;
    }
    occupants = residents;
    signature = key;
    release(blocks);
    mills.length = 0;
    sites.length = 0;
    shifts.clear();
    const lots = new Models();
    assembling.length = 0;
    for (const tile of board) {
      const { x, z } = points[tile.id];
      const before = previous[tile.id];
      const color = colors.get(tile.ownerId ?? '');
      const newActivity = tile.type === 'activity' && lastActivities[tile.id] !== activities[tile.id];
      const growth = !!before && !casting && !reduced.matches && !document.hidden &&
        (newActivity || tile.level > before.level || tile.ownerId && !before.ownerId);
      const base = new Models();
      base.slab(tile, 0, 0, color);
      const ground = lots.mountLot(base, x, z, 1);
      // 有人停留时给棋子让出前排。地标、风车叶片和道具使用同一个局部坐标系。
      const pose = lotPose(points[tile.id], residents.get(tile.id)?.length);
      const decor = new Models(), icons = new Models(), lid = new Models();
      decor.lot(tile, 0, 0, lid, activities[tile.id], color);
      icons.effects(tile, 0, 0);
      const place = lots.mountLot(decor, pose.x, pose.z, pose.scale);
      const mark = lots.mountLot(icons, pose.x, pose.z, pose.scale);
      const lidHeight = lid.height();
      const cover = lidHeight ? lots.mountLot(lid, pose.x, pose.z, pose.scale) : undefined;
      const rotor = tile.buildingSeries === 'windmill' && tile.level && !isKamui(tile) ? blades.group(shapes, material, false) : null;
      if (rotor) {
        rotor.position.set(pose.x, millHeight(tile.level) * pose.scale, pose.z + .323 * pose.scale);
        rotor.scale.setScalar(pose.scale);
        mills.push(rotor);
      }
      sites[tile.id] = { pose, tile, height: Math.max(decor.height(), lidHeight), floor: 0, move: (change = {}) => {
        const { turn = 0, open = 0, sink = 0, shake = 0, lift = 0, scale = 1, iconLift = 0, iconSize = 1 } = change;
        const home = sites[tile.id].pose, size = home.scale * scale, left = home.x + shake;
        if (sites[tile.id].floor !== sink) {
          sites[tile.id].floor = sink;
          ground(x, z, 1, sink);
        }
        place(left, home.z, size, sink + lift, turn, change);
        if (cover) {
          // 宝箱绕后沿的合页转动，礼盒盖连同蝴蝶结斜向弹起，让出抽卡路径。
          const hinge = tile.type === 'fortune'
            ? joint.makeTranslation(0, .28, -.25).multiply(jointTurn.makeRotationX(-open * .99)).multiply(jointOffset.makeTranslation(0, -.28, .25))
            : joint.makeRotationZ(-open * .64).setPosition(.061 * open, .31 * open, -.16 * open);
          cover(left, home.z, size, sink + lift, turn, { hinge, assemble: change.assemble });
        }
        mark(left, home.z, size * iconSize, sink + lift + iconLift, turn);
        if (rotor) {
          rotor.position.set(left + Math.sin(turn) * .323 * size, sink + lift + millHeight(tile.level) * size,
            home.z + Math.cos(turn) * .323 * size);
          rotor.rotation.y = turn;
          rotor.scale.setScalar(size * Math.max(.001, Math.min(1, ((change.assemble ?? 1) - .64) * 3.5)));
        }
      } };
      if (growth) assembling.push(sites[tile.id]);
    }
    // 新房与其他街景共用同一批实例，只给变化中的格子写入拼装姿态。
    previous = board;
    lastActivities = activities;
    blocks = lots.group(shapes, material);
    if (assembling.length) builtAt = performance.now();
    for (const rotor of mills) blocks.add(rotor);
    scene.add(blocks);
    renderer.shadowMap.needsUpdate = true;
  }

  let raf = 0, lastPaint = 0, covered = false;
  let toss: Toss | null = null;
  let turn: { start: number; impact: number; align: number; kick: number; cabin: number } | undefined;
  let wheelOffset = 0;
  /** 输入帧时间，投掷途中对齐最近的座舱，命中后按轮轴冲量加速并逐渐恢复巡航，无返回值。 */
  function turnWheel(now: number): void {
    bulbs.visible = false;
    if (reduced.matches) return;
    const cruise = .156 / 1000;
    if (turn && turn.start !== toss?.start && lastPaint < turn.impact) {
      // 命中前切走时保留当前相位，取消尚未发生的冲量。
      wheelOffset = ride.rotation.z - now * cruise;
      turn = undefined;
    }
    if (toss?.wheel && turn?.start !== toss.start) {
      const { start, duration, hits, frames, wheel } = toss;
      const impact = start + duration * hits[1].frame / (frames.length - 1);
      const step = Math.PI * 2 / wheelRim.count;
      wheelOffset = ride.rotation.z - start * cruise;
      const diff = wheel.angle - impact * cruise - wheelOffset;
      const cabin = Math.round(diff / step) * step;
      turn = { start, impact, align: diff - cabin, kick: wheel.kick, cabin };
    }
    ride.rotation.z = wheelOffset + now * cruise;
    if (!turn) return;
    // 用角速度衰减曲线的积分直接求角度，掉帧、回镜、开始走格都不会让轮盘跳回原位。
    const u = Math.min(1, Math.max(0, (now - turn.start) / (turn.impact - turn.start)));
    const age = Math.max(0, now - turn.impact) / 1000, decay = .92;
    ride.rotation.z += turn.align * u * u * (3 - 2 * u) + turn.kick * decay * (1 - Math.exp(-age / decay));
    if (age <= 0 || age > 1.46) return;
    // 从实际撞到的座舱出发，顺着受力方向逐盏点亮轮缘上的灯泡，灯泡始终随轮盘旋转。
    bulbs.visible = true;
    for (let i = 0; i < bulbs.count; i++) {
      const a = turn.cabin + Math.sign(turn.kick) * (i + .5) * Math.PI * 2 / bulbs.count;
      const lit = age - .32 * i / bulbs.count;
      const size = lit <= 0 ? 0 : Math.max(0, 1 - lit / 1.16) * (.105 + .069 * Math.exp(-lit * 9));
      bulbs.setMatrixAt(i, bulb.makeScale(size, size, size).setPosition(.63 * Math.cos(a), .63 * Math.sin(a), .123));
    }
    bulbs.instanceMatrix.needsUpdate = true;
  }
  let frame: TownFrame;
  let players: Piece[] = [];
  let lean = 0;
  /** 输入帧时间，更新港湾、轮盘和船体的局部运动并绘制两层场景，无返回值。 */
  function paint(now: number): void {
    const t = reduced.matches ? 0 : now / 1000;
    ocean.time.value = t;
    visitors?.paint(t, !!toss);
    dice.paint(toss, now);
    // 走到下一格前逐渐让出落脚处。旧地块等棋子离开再回位，避免建筑从脚底穿过。
    for (const [id, { from, to, start }] of shifts) {
      const duration = to.scale < from.scale ? 89 : 147;
      const u = reduced.matches || covered ? 1 : Math.min(1, Math.max(0, (now - start) / duration));
      const k = u * u * (3 - 2 * u);
      const site = sites[id];
      site.pose = { x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k, scale: from.scale + (to.scale - from.scale) * k };
      site.move();
      if (u === 1) { shifts.delete(id); renderer.shadowMap.needsUpdate = true; }
    }
    turnWheel(now);
    lastPaint = now;
    for (const rotor of mills) rotor.rotation.z = .79 + rotor.position.x - t * .916;
    if (assembling.length) {
      const progress = reduced.matches ? 1 : Math.min(1, Math.max(0, (now - builtAt) / 618));
      for (const site of assembling) site.move({ assemble: progress });
      if (progress === 1) {
        assembling.length = 0;
        renderer.shadowMap.needsUpdate = true;
      }
    }
    for (const [id, { model: pawn, body, animate, waist }] of pawns) {
      const jump = Math.max(0, Math.min(.46, pawn.position.y));
      const breathe = reduced.matches ? 0 : Math.sin(t * 3.7 + pawn.id) * .016;
      body.rotation.set(breathe - lean - jump * .26, 0, 0);
      body.position.y = waist;
      const busy = frame.journey?.actor === id || frame.action?.actor === id || frame.action?.effect.playerIds?.includes(id)
        || frame.cash.some(change => change.playerId === id);
      animate(reduced.matches ? 0 : now, jump, 0, busy && !reduced.matches, 0, lean);
    }
    if (effects.paint(now, frame, players, pawns, sites, centers, reduced.matches)) renderer.shadowMap.needsUpdate = true;
    // 地基被砸下时，棋托、角色、阴影和角扣一起下沉，离地中的角色不受地面起伏影响。
    shades.count = 0;
    ring.visible = false;
    for (const piece of players) {
      const floor = sites[piece.tile].floor;
      const pawn = pawns.get(piece.player.id)!.model;
      pawn.position.y = piece.elevation + (piece.elevation ? 0 : floor);
      if (piece.active && piece.elevation < .62) {
        ring.visible = true;
        ring.position.set(piece.x, floor + .002, piece.z);
        ring.rotation.y = pawn.rotation.y;
        ring.scale.setScalar(piece.size);
      }
      const size = piece.size * Math.max(0, 1 - piece.elevation * .618);
      shadow.makeRotationY(pawn.rotation.y).scale(shadowScale.set(size, 1, size));
      shades.setMatrixAt(shades.count++, shadow.setPosition(piece.x + .016 * size, floor + .002, piece.z - .012 * size));
    }
    shades.instanceMatrix.needsUpdate = true;
    boats.forEach((boat, index) => {
      const side = index ? -1 : 1;
      const phase = t * .113 + index;
      const distance = ocean.extent.x + 1.34 + .121 * Math.cos(phase);
      boat.position.set(side * distance, .014 * Math.sin(t * 2.2 + index), side * ocean.extent.y * (.298 + Math.sin(phase) * .22));
      boat.rotation.set(.039 * Math.sin(t * 1.3), side * .52 + .25 * Math.sin(phase), .04 * Math.cos(t * 1.6 + index));
    });
    // 保留地块深度，脚下的阴影只能落在地面，不会越过屋顶和地标。
    renderer.autoClear = true;
    renderer.render(scene, camera);
    renderer.autoClear = false;
    renderer.render(figures, camera);
  }
  /** 输入帧时间，空闲时降低刷新频率，隐藏标签页或系统限制动效时停绘，无返回值。 */
  function idle(now: number): void {
    raf = 0;
    if (covered || document.hidden || reduced.matches) return;
    if (buffer.sample(now) || (!cameraAnimating() && now - lastPaint >= (toss || assembling.length || effects.active() ? 14 : 48))) paint(now);
    raf = requestAnimationFrame(idle);
  }
  /** 无入参，页面重新可见或动效偏好变化后恢复闲时动画，无返回值。 */
  function wake(): void {
    if (!raf && count && !covered && !document.hidden && !reduced.matches) raf = requestAnimationFrame(idle);
  }
  document.addEventListener('visibilitychange', wake);
  reduced.addEventListener('change', wake);

  /** 输入镜头、棋子、逐格光效、遮挡状态、投骰和公开演出，按 CSS 像素绘制正交视图，无返回值。 */
  function draw(view: View, pieces: Piece[], marks: TileLight[], obscured: boolean, roll: Toss | null, show: TownFrame): void {
    frame = show;
    players = pieces;
    toss = roll;
    covered = obscured;
    lights?.show(marks);
    const { width, height, yaw, pitch, scale, x, z } = view;
    // 街道纵深视角抬高时从腰部稍微仰起，露出胸前细节，棋托和双脚仍贴地。
    lean = Math.max(0, pitch - .8) * .397;
    buffer.resize(width, height);
    camera.right = width / (2 * scale);
    camera.left = -camera.right;
    camera.top = height / (2 * scale);
    camera.bottom = -camera.top;
    camera.position.set(x + 60 * Math.cos(pitch) * Math.sin(yaw), 60 * Math.sin(pitch), z + 60 * Math.cos(pitch) * Math.cos(yaw));
    camera.lookAt(x, 0, z);
    camera.updateProjectionMatrix();
    // 相机挂在人物场景下。绘制街道前先同步世界矩阵，否则首帧与转向时地面会落后人物一帧，
    // 开局发牌暂停重绘时还会把这个错位的首帧一直留在背景。
    camera.updateMatrixWorld();
    for (const [id, pawn] of pawns) {
      if (!pieces.some(p => p.player.id === id)) { release(pawn.model); pawns.delete(id); }
    }
    for (const piece of pieces) {
      const { id, color } = piece.player;
      let pawn = pawns.get(id)?.model;
      const pose = piece.player.skipTurns > 0 ? (piece.player.jailed ? 'jailed' : 'rest') : piece.player.blueBindTurns ? 'bound' : 'free';
      const skin = color + piece.figure.id + pose;
      if (!pawn || pawn.name !== skin) {
        if (pawn) release(pawn);
        const figure = mascot(color, piece.figure.id, shapes, material, pose);
        pawn = figure.model;
        pawn.name = skin;
        pawns.set(id, figure);
        figures.add(pawn);
      }
      pawn.userData.tile = piece.tile;
      const jump = Math.min(.46, piece.elevation);
      pawn.rotation.y = yaw + jump * piece.direction * 1.25;
      pawn.rotation.z = -jump * piece.direction * .39;
      pawn.rotation.x = jump * .18;
      pawn.position.set(piece.x, piece.elevation, piece.z);
      pawn.scale.setScalar(piece.size);
    }
    paint(performance.now());
    wake();
  }

  /** 无入参，离开棋盘时释放模型、阴影及绘图上下文，无返回值。 */
  function dispose(): void {
    cancelAnimationFrame(raf);
    document.removeEventListener('visibilitychange', wake);
    reduced.removeEventListener('change', wake);
    dice.dispose();
    effects.dispose();
    shades.geometry.dispose();
    shades.material.dispose();
    shades.dispose();
    ocean.surface.geometry.dispose();
    ocean.surface.material.dispose();
    boats.forEach(release);
    release(ride);
    release(ring);
    lights?.dispose();
    release(blocks);
    release(backdrop);
    pawns.forEach(({ model }) => release(model));
    Object.values(shapes).forEach(shape => shape.dispose());
    material.dispose();
    sun.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  /** 输入玩家 ID，返回头部轮廓，供头像和收支标记避开耳朵、帽尖和发髻。 */
  function outline(id: string) { return pawns.get(id)?.outline; }
  return { update, draw, pick, dispose, planThrow, outline };
}
