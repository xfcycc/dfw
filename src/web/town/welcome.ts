import {
  DirectionalLight, Fog, Group, HemisphereLight, MeshLambertMaterial, PCFSoftShadowMap,
  PerspectiveCamera, Scene, WebGLRenderer,
} from 'three';
import type { PublicPlayer } from '../../shared/types';
import { dieModel, market, mascot, Models, primitives, release, sails, station, wheel } from './models';
import { sea } from './sea';
import { drawingBuffer } from './pixels';

const cream = '#fff0d0', wood = '#a25533', gold = '#ffc12c', red = '#e44738', teal = '#138f95';
const guests = [{ avatarId: 'explorer', color: red }, { avatarId: 'bunny', color: '#ad68c2' }];

/** 输入热气球的主色，返回交替拼色的气囊、吊索与藤篮。 */
function balloon(tint: string): Models {
  const air = new Models();
  for (let i = 0; i < 12; i++) {
    const a = Math.PI * i / 6;
    const x = Math.sin(a), z = Math.cos(a);
    air.add('round', i % 2 ? cream : tint, x * .226, 0, z * .226, .278, .907, .536, 0, a);
    if (i % 3 === 0) air.add('drum', wood, .108 * x, -.542, .108 * z, .013, .312);
  }
  air.add('round', tint, 0, .309, 0, .49, .342);
  air.add('taper', wood, 0, -.733, 0, .267, .157, .267, Math.PI);
  air.add('drum', gold, 0, -.674, 0, .28, .04);
  return air;
}

/** 无入参，沿两侧海岸搭建远山、村落和分层的云团，保留中间的天空。 */
function horizon(): Models {
  const far = new Models();
  for (let i = -12; i <= 12; i++) {
    const x = i * 3.7, z = -22 + 3 * Math.sin(i * 7);
    const h = 2.1 + 2.5 * Math.abs(Math.sin(i * 2.23));
    far.add('leaf', i % 2 ? '#569fbd' : '#69b1bb', x, -.5, z, 11, h * 2, 8, 0, i);
    if (Math.abs(i) < 2) continue;
    const dz = z * .54 + 2.332 * Math.sin(i);
    far.add('round', '#edc588', x, -.54, dz, 6, .76, 4);
    far.add('round', '#7ebb65', x, -.39, dz, 5.7, 1.01, 3.6);
    for (let j = -2; j <= 2; j++) {
      if (j === 0 || j === 2 && i % 3) far.cottage(x + j * .704, .079, dz - .17 * j, i % 2 ? 1 : 2, (i + j) % 3 ? red : teal);
      else far.pine(x + .67 * j, -.02, dz, .66 + .39 * Math.sin(i + j * 3));
    }
  }
  for (let i = -5; i <= 5; i++) {
    const x = i * 5.4 + 1, z = -9 - Math.abs(Math.cos(i * 3.45)) * 8;
    const y = 4.24 + 1.73 * Math.sin(i * 1.333);
    for (let j = -2; j <= 2; j++) {
      far.add('round', '#ffffff', x + j * .683, y + .24 * Math.cos(j), z, 1.94, 1.49 - Math.abs(j) * .43, 1.9);
    }
  }
  return far;
}

/** 无入参，沿钟楼布置岛上的磨坊、栈台、铺面和灯串，前排保留棋子展示位置。 */
function waterfront(): Models {
  const island = new Models();
  island.add('drum', '#c88148', 0, -.439, 0, 6.3, .29);
  island.add('drum', '#ffdc91', 0, -.303, 0, 6.22, .283);
  island.add('drum', '#91d256', 0, -.16, 0, 5.85, .236);
  island.add('drum', '#ffe1a4', 0, -.061, .32, 4.46, .064);
  island.place(station(), -.528, -.014, -1.419, -.172, 1.686);
  island.place(market('#f55764'), -1.158, -.025, -.238, .144, 1.49);
  island.place(market(teal), 1.273, -.025, -.208, -.292, 1.52);
  // 风车磨坊和观景轮使用对局中的帆叶和转轮。
  island.add('taper', cream, -2.08, .794, -.83, 1.067, 1.69);
  for (let i = 0; i < 3; i++) island.add('drum', i === 1 ? teal : '#cd7445', -2.08, .226 + .665 * i, -.83, 1.11 - i * .122, .09);
  island.add('cone', red, -2.08, 1.978, -.83, 1.114, .815);
  island.add('round', gold, -2.08, 2.354, -.83, .16);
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
      island.add('drum', wood, side * 2.056, .064, z, .121, .623);
      island.add('drum', cream, side * 2.056, .332, z, .128, .066);
    }
    island.add('box', wood, side * 2.056, .201, 1.291, .048, .065, 1.778);
  }
  for (let i = 0; i < 11; i++) {
    const z = .332 + i * .213;
    const width = 4.115 - Math.max(0, i - 7) * .279;
    island.add('soft', i % 2 ? '#d78654' : '#e39b64', 0, .003, z, width, .105, .204);
    for (const side of [-1,1]) {
      island.add('drum', '#884b35', (width / 2 - .116) * side, .057, z, .035, .006);
      island.add('round', '#c57349', (.27 + .063 * (i % 4)) * side, .055, z + side * .049, .31, .006, .013);
    }
  }
  for (let i = -6; i <= 6; i++) {
    const a = i * .193;
    island.add('leaf', i % 2 ? '#ad8a69' : '#e8b269', Math.sin(a) * 3.03, -.416, Math.cos(a) * 3.04, .32, .44, .346);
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
  const material = new MeshLambertMaterial();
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

  /** 输入公开席位，只让新入座、切换形象或改变准备状态的角色回应，底座保持落地。 */
  function seat(players: PublicPlayer[], ownId?: string): void {
    const next = lobby ? players.slice().sort((a,b) => Number(b.id === ownId) - Number(a.id === ownId)) : guests;
    const keys = next.map(p => JSON.stringify([p.avatarId, p.color, 'ready' in p && p.ready && p.online]));
    if (keys.length === figures.length && keys.every((key, i) => key === figures[i].key)) return;
    const now = performance.now();
    release(lineup);
    lineup = new Group();
    const blocks = new Models();
    const count = next.length;
    const size = !lobby || count < 3 ? 1.47 : count === 3 ? 1.26 : 1.013;
    figures = next.map((player, index) => {
      const figure = mascot(player.color, player.avatarId, shapes, material, 'showcase');
      const row = index >= 3;
      const columns = row ? count - 3 : Math.min(3, count);
      const col = index % 3;
      const order = col === 0 ? 0 : col === 1 ? 1 : -1;
      const x = (columns === 2 ? (!lobby ? col : col - .5) : order * (row ? 1.145 : 1)) * size;
      const z = row ? .543 : index ? 1.391 : 1.662;
      const y = row ? (columns !== 2 && !col ? 1.373 : 1.173) : index ? .277 : .37;
      const s = index === 0 ? size * (count > 3 ? 1.18 : 1.263) : size;
      blocks.add('soft', '#98553a', x, (y - .041) / 2, z, size * .914, y - .069, size * .843);
      blocks.add('soft', cream, x, y - .095, z, size * .961, .129, size * .881);
      blocks.add('soft', player.color, x, y - .033, z, size * .872, .066, size * .818);
      blocks.add('rim', '#7e503c', x, y - .004, z, s * .553, .009);
      if ('ready' in player) {
        const ready = player.ready && player.online;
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
      const arrived = figures[index]?.key === keys[index] ? figures[index].arrived : now + (figures.length ? 0 : index * 68);
      return { ...figure, key: keys[index], arrived };
    });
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
    figures.forEach(({ body, eyes, arrived }, index) => {
      const u = Math.min(1, Math.max(0, (now - arrived) / 420));
      const bounce = still ? 0 : 4 * u * (1 - u);
      body.rotation.z = Math.sin(2 * t + index) * (still ? 0 : .018) + bounce * .053;
      body.rotation.y = -pointer * .12;
      body.scale.y = 1 + (still ? 0 : Math.sin(2.972 * t + index) * .014) + bounce * .085;
      eyes.scale.y = still ? 1 : Math.max(.105, Math.min(1, Math.abs((t + index * 1.713) % 4.5 - 2) * 10.314));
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
