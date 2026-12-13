import {
  DirectionalLight, Fog, Group, HemisphereLight, PCFSoftShadowMap,
  PerspectiveCamera, Scene, WebGLRenderer,
} from 'three';
import { FIGURES, type TownSeat } from './figurePool';
import { dieModel, islandBase, market, Models, primitives, release, sails, station, wheel } from './models';
import { mascot } from './figures';
import { sea } from './sea';
import { plastic } from './bricks';
import { garden } from './garden';
import { drawingBuffer } from './pixels';

const cream = '#fff0d0', wood = '#a25533', gold = '#ffc12c', red = '#e44738', teal = '#138f95';
const guests = [{ figure: FIGURES[0], color: red }, { figure: FIGURES[1], color: teal }];

/** 输入热气球的主色，返回拼色的层叠气囊、吊索和吊篮。 */
function balloon(tint: string): Models {
  const air = new Models();
  for (let row = 0; row < 5; row++) {
    const w = [.326, .562, .689, .689, .531][row];
    for (let i = -1; i <= 1; i++) {
      air.add('soft', i === 0 ? cream : tint, w * i / 3, -.348 + .164 * row, 0, w / 3, .167, w);
    }
  }
  air.add('plate', tint, 0, .441, 0, .314, .103);
  for (const x of [-.098, .098]) for (const z of [-.098,.098]) air.add('box', wood, x, -.542, z, .017, .312, .017);
  air.add('soft', wood, 0, -.733, 0, .257, .157, .257);
  air.add('plate', gold, 0, -.674, 0, .28, .057);
  return air;
}

/** 无入参，沿两侧海岸搭建远山、村落和分层的云团，保留中间的天空。 */
function horizon(): Models {
  const far = new Models();
  for (let i = -12; i <= 12; i++) {
    const x = i * 3.7, z = -22 + 3 * Math.sin(i * 7);
    const h = 2.1 + 2.5 * Math.abs(Math.sin(i * 2.23));
    for (let j = 0; j < 4; j++) {
      far.add('soft', i % 2 ? '#569fbd' : '#69b1bb', x + j * .27, -.5 + h * (j + .5) / 4, z,
        6.7 - j * 1.69, h / 4, 5.6 - 1.11 * j);
    }
    if (Math.abs(i) < 2) continue;
    const dz = z * .54 + 2.332 * Math.sin(i);
    far.add('soft', '#edc588', x, -.428, dz, 4.46, .649, 2.67);
    far.add('soft', '#7ebb65', x, -.047, dz, 4.207, .246, 2.441);
    for (let j = -2; j <= 2; j++) {
      if (j === 0 || j === 2 && i % 3) far.cottage(x + j * .704, .079, dz - .17 * j, i % 2 ? 1 : 2, (i + j) % 3 ? red : teal);
      else far.pine(x + .67 * j, -.02, dz, .66 + .39 * Math.sin(i + j * 3));
    }
  }
  for (let i = -5; i <= 5; i++) {
    const x = i * 5.4 + 1, z = -9 - Math.abs(Math.cos(i * 3.45)) * 8;
    const y = 4.24 + 1.73 * Math.sin(i * 1.333);
    far.add('cap', '#eaffff', x, y - .15, z, 4.163, .577, 1.35);
    far.add('brick', '#ffffff', x - .591, y + .363, z, 1.945, .494, 1.047);
    far.add('peg', '#fff8e9', x + .864, y + .302, z, .936, .384, .951);
  }
  return far;
}

/** 无入参，沿钟楼布置岛上的磨坊、栈台、铺面和灯串，前排保留棋子展示位置。 */
function waterfront(): Models {
  const island = new Models();
  islandBase(island, 3.11, (x, z) => Math.abs(x) < 2.05 && z < 2.364);
  island.add('soft', '#ffe1a4', 0, -.043, .01, 3.93, .052, 1.311);
  island.place(station(), -.528, -.014, -1.419, -.172, 1.686);
  island.place(market('#f55764'), -1.158, -.025, -.238, .144, 1.49);
  island.place(market(teal), 1.273, -.025, -.208, -.292, 1.52);
  // 风车磨坊和观景轮使用对局中的帆叶和转轮。
  for (let i = 0; i < 6; i++) {
    const w = .991 - i * .057;
    island.add('soft', i === 3 ? teal : cream, -2.08, .091 + .275 * i, -.83, w, .275, w);
  }
  island.add('soft', '#ac5029', -2.08, 1.612, -.83, .911, .118, .911);
  for (let i = 0; i < 3; i++) {
    const w = 1.027 - i * .274;
    island.add(i === 2 ? 'plate' : 'soft', red, -2.08, 1.756 + i * .196, -.83, w, .202, w);
  }
  island.add('peg', gold, -2.08, 2.327, -.83, .166, .175);
  island.add('soft', wood, -2.08, .234, -.332, .252, .562, .083);
  island.add('drum', wood, -2.08, 1.583, -.48, .129, .493, .129, Math.PI / 2);
  for (const side of [-1, 1]) {
    island.add('box', teal, 2.019 + side * .281, .656, -.815, .129, 1.596, .158, 0, 0, side * .379);
    island.add('box', '#177580', 2.019 + side * .246, .601, -.968, .087, 1.456, .13, 0, 0, side * .363);
    island.pine(side * 1.222, -.047, -2.085, 1.88);
    island.pine(side * 1.833, -.046, -1.843, 1.31);
    island.tree(side * 2.487, -.04, .354, 1.417, side === 1 ? '#fa88a1' : '#60b447');
    island.tree(side * 2.369, -.04, 1.231, .981);
    for (let j = 0; j < 8; j++) island.flowers(side * (2.132 + j * .058), -.039, 1.594 - j * .193, j % 2 ? '#ff5358' : gold);
    for (let i = 0; i < 4; i++) {
      const z = .447 + .562 * i;
      island.add('soft', wood, side * 2.056, .064, z, .121, .623, .121);
      island.add('peg', cream, side * 2.056, .361, z, .141, .088);
    }
    island.add('box', wood, side * 2.056, .201, 1.291, .048, .065, 1.778);
  }
  for (let i = 0; i < 11; i++) {
    const z = .332 + i * .213;
    const width = 4.115 - Math.max(0, i - 7) * .279;
    island.add('soft', i % 2 ? '#d78654' : '#e39b64', 0, .003, z, width, .105, .204);
    for (const side of [-1,1]) {
      island.add('stud', '#bd663b', (width / 2 - .166) * side, .073, z, .106, .039);
    }
  }
  for (let i = -6; i <= 6; i++) {
    const a = i * .193;
    island.add('peg', i % 2 ? '#ad8a69' : '#e8b269', Math.sin(a) * 3.18, -.412, Math.cos(a) * 3.18, .254, .241, .25);
    if (Math.abs(i) < 4) island.flowers(Math.sin(a) * 2.67, -.04, Math.cos(a) * 2.66, i % 2 ? '#fc6263' : gold);
  }
  return island;
}

/** 输入入口画布和大厅标记，返回选角同步、绘制和资源回收方法。 */
export function createWelcome(canvas: HTMLCanvasElement, lobby: boolean) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  const buffer = drawingBuffer(renderer);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const camera = new PerspectiveCamera(33, 1, .1, 160);
  const scene = new Scene();
  scene.fog = new Fog('#d2f4fa', 12, 38);
  const shapes = primitives();
  const material = plastic();
  const sun = new DirectionalLight('#fff0d3', 2.25);
  sun.position.set(-5, 9, 6);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -4.7, right: 4.7, top: 4.7, bottom: -4.7 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.bias = -.00023;
  sun.shadow.normalBias = .012;
  const seaView = sea(3.11);
  const display = new Group();
  const visitors = garden(shapes, material, 3.11);
  display.add(visitors.group);
  scene.add(sun, new HemisphereLight('#f7fdff', '#f6ceb9', 1.59), seaView.surface, display);
  display.add(horizon().group(shapes, material, false), waterfront().group(shapes, material));
  const rotor = sails().group(shapes, material, false);
  rotor.position.set(-2.08, 1.583, -.208);
  rotor.scale.setScalar(2.22);
  const ride = wheel().group(shapes, material, false);
  ride.position.set(2.019, 1.452, -.814);
  ride.scale.setScalar(1.935);
  ride.rotation.y = -.389;
  display.add(rotor, ride);
  const balloons = [red, teal, '#ff9b49'].map(tint => balloon(tint).group(shapes, material, false));
  const boats = [teal, red, '#3069ad'].map(tint => {
    const boat = new Models();
    boat.boat(0, 0, tint);
    return boat.group(shapes, material, false);
  });
  display.add(...balloons, ...boats);
  let lineup = new Group();
  let figures: (ReturnType<typeof mascot> & { key: string; arrived: number })[] = [];

  /** 输入公开席位和本机玩家 ID，同步人偶和准备标记，未变的席位复用原模型，无返回值。 */
  function seat(seats: TownSeat[], ownId?: string): void {
    const next = lobby ? seats.map(({ player, figure }) => ({
      figure, color: player.color, own: player.id === ownId, ready: player.ready && player.online,
    })).sort((a, b) => Number(b.own) - Number(a.own)) : guests;
    const keys = next.map(p => JSON.stringify([p.figure.id, p.color, 'ready' in p && p.ready]));
    if (keys.length === figures.length && keys.every((key, i) => key === figures[i].key)) return;
    const now = performance.now();
    const previous = lineup;
    lineup = new Group();
    const blocks = new Models();
    const count = next.length;
    const size = !lobby || count < 3 ? 1.47 : count === 3 ? 1.26 : 1.013;
    figures = next.map((player, index) => {
      const same = figures[index]?.key === keys[index];
      const figure = same ? figures[index] : mascot(player.color, player.figure.id, shapes, material, 'showcase');
      const row = index >= 3;
      const columns = row ? count - 3 : Math.min(3, count);
      const col = index % 3;
      const order = col === 0 ? 0 : col === 1 ? 1 : -1;
      const x = (columns === 2 ? (!lobby ? col : (col - .5) * 1.1) : order * (row ? 1.235 : 1.059)) * size;
      const z = row ? .543 : index ? 1.391 : 1.662;
      // 给前排最高的兔耳和帽尖留出空间。五人时后排两席等高，换角不带动旁边的展台。
      const rear = columns === 2 ? 1.928 : col === 0 ? 2.028 : 1.728;
      const y = row ? rear : index ? .277 : .37;
      const s = index === 0 ? size * (count > 3 ? 1.18 : 1.263) : size;
      const layers = row ? 6 : 1, layer = (y - .069) / layers;
      for (let i = 0; i < layers; i++) {
        const shade = row ? (i % 2 ? '#c88c55' : '#bb7c4c') : '#98553a';
        blocks.add('soft', shade, x, .014 + (i + .5) * layer, z, size * .914, layer, size * .843);
      }
      blocks.add('soft', cream, x, y - .095, z, size * .961, .129, size * .881);
      blocks.add('soft', player.color, x, y - .033, z, size * .872, .066, size * .818);
      for (const side of [-1, 1]) for (const end of [-1, 1]) {
        blocks.add('stud', player.color, x + side * size * .377, y + .016, z + end * size * .35, size * .097, .039);
      }
      if ('ready' in player) {
        const ready = player.ready;
        const front = z + size * .444;
        blocks.add('drum', '#84472c', x, y - .1, front, .19, .051, .19, Math.PI / 2);
        blocks.add('drum', ready ? '#159673' : '#f0a331', x, y - .1, front + .024, .152, .033, .152, Math.PI / 2);
        if (ready) {
          blocks.add('box', cream, x - .025, y - .116, front + .044, .057, .019, .014, 0, 0, -.78);
          blocks.add('box', cream, x + .017, y - .102, front + .044, .092, .019, .014, 0, 0, .87);
        } else blocks.add('box', cream, x, y - .1, front + .044, .081, .019, .014);
      }
      figure.model.position.set(x, y, z);
      figure.model.scale.setScalar(s);
      figure.model.rotation.y = -.22 * x;
      lineup.add(figure.model);
      const arrived = same ? figures[index].arrived : now + (figures.length ? 0 : index * 68);
      return { ...figure, key: keys[index], arrived };
    });
    // add 已把复用的人偶从旧组移出，此时只释放替换掉的模型和旧展台。
    release(previous);
    if (!lobby || count === 1) {
      blocks.place(dieModel(), -1.403, .599, 1.234, .385, 1.087);
      for (let i = 0; i < 4; i++) {
        blocks.add('rim', '#ce7417', -1.602, .065 + i * .078, 1.989, .436, .02);
        blocks.add('rim', gold, -1.602, .104 + i * .078, 1.989, .456, .059);
      }
      blocks.add('hoop', '#fff290', -1.602, .368, 1.989, .397, .397, .223, Math.PI / 2);
      if (lobby) blocks.place(market('#f86843'), 1.419, .063, 1.583, -.316, 1.55);
    }
    lineup.add(blocks.group(shapes, material));
    display.add(lineup);
    renderer.shadowMap.needsUpdate = true;
  }

  let anchor = 0, pointer = 0, target = 0;
  /** 输入画布实际宽高，按首页菜单、房间面板或手机预览区的留白设置透视构图，无返回值。 */
  function resize(width: number, height: number): void {
    if (!width || !height) return;
    const ratio = width / height;
    const strip = lobby && height < innerHeight * .77;
    const portrait = !lobby && ratio <= 1.06;
    const span = strip ? Math.max(5.737, 7.123 / ratio)
      : portrait ? Math.max(height < 686 ? 13.98 : height < 850 ? 12.82 : 11.653, 6.968 / ratio) : Math.max(6.612, (lobby ? 14.125 : 12.161) / ratio);
    const midX = strip || portrait ? .5 : lobby ? .248 : .709;
    const midY = strip ? .506 : portrait ? (height < 686 ? .455 : .48) : .525;
    anchor = midX;
    buffer.resize(width, height);
    camera.fov = Math.atan(span / 22.4) * 360 / Math.PI;
    camera.setViewOffset(width, height, (.5 - midX) * width, (.5 - midY) * height, width, height);
    camera.updateProjectionMatrix();
  }

  /** 输入归一化水平指针位置，使前后景产生有限的视差变化，无返回值。 */
  function look(x: number): void { target = Math.max(-1, Math.min(1, (x - anchor) * 2.6)); }

  /** 输入相对时间和静态偏好，绘制海湾、棋子和风帆，无返回值。 */
  function draw(now: number, still: boolean): void {
    const t = still ? 0 : now * .001;
    pointer = still ? 0 : pointer + (target - pointer) * .073;
    const x = pointer * .978 + .294 * Math.sin(t * .294);
    camera.position.set(x, 2.982 + pointer * .078, 11.2);
    camera.lookAt(0, 1.51, 0);
    seaView.time.value = t;
    visitors.paint(t);
    rotor.rotation.z = .517 - t * .726;
    ride.rotation.z = .2 * t;
    const side = lobby ? -1 : 1;
    balloons.forEach((air, i) => {
      air.position.set(side * [-3.844, 4.628, -10.651][i] + .236 * Math.sin(t * .29 + i * 2),
        [4.113, 3.066, 4.92][i] + .149 * Math.sin(t * .61 + i), [-4.106, -7.1, -3.3][i]);
      air.scale.setScalar([1.373, 1.54, 2.072][i]);
      air.rotation.z = .047 * Math.cos(t * .38 + i);
    });
    boats.forEach((boat, i) => {
      const wave = t * .153 + i;
      boat.position.set(side * [-4.614, 3.9, -7.044][i] + .922 * Math.cos(wave), .037 * Math.sin(2.36 * t + i), [1.224, 1.914, 4.319][i]);
      boat.rotation.set(.025 * Math.sin(t * 1.38), i ? .38 : -.46, .031 * Math.cos(t * 1.69 + i));
    });
    figures.forEach(({ body, animate, arrived }, index) => {
      const u = Math.min(1, Math.max(0, (now - arrived) / 420));
      const bounce = still ? 0 : 4 * u * (1 - u);
      body.rotation.z = Math.sin(2 * t + index) * (still ? 0 : .018) + bounce * .053;
      body.rotation.y = -pointer * .12;
      body.rotation.x = (still ? 0 : Math.sin(2.972 * t + index) * .019) - .11 * bounce;
      animate(still ? 0 : now, 0, bounce, false, pointer);
    });
    renderer.render(scene, camera);
  }

  /** 无入参，离开首页或房间开局时释放缓冲、纹理和上下文，无返回值。 */
  function dispose(): void {
    release(display);
    seaView.surface.geometry.dispose();
    seaView.surface.material.dispose();
    Object.values(shapes).forEach(shape => shape.dispose());
    material.dispose();
    sun.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return { seat, resize, look, sample: buffer.sample, draw, dispose };
}
