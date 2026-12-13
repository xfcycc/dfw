import { InstancedMesh, Matrix4, MeshBasicMaterial, Vector3, type Material } from 'three';
import { grassY, Models, type primitives } from './models';
import type { Ground } from './camera';

type Bug = 'butterfly' | 'bee' | 'ladybird';
const ink = '#292c49', honey = '#ffc12d';
const wings = [['#ff6c34','#ffd439'], ['#4185ff','#69f7fb'], ['#f05a9c','#ffbaea']];

/** 输入昆虫种类和配色序号，返回身体和两组独立活动的翅膀或虫足。头朝局部正 Z。 */
function insect(kind: Bug, tint: number) {
  const body = new Models(), sides: Models[] = [];
  const bee = kind === 'bee', beetle = kind === 'ladybird';
  if (beetle) {
    body.add('cap', ink, 0, .07, 0, .44, .147, .52);
    body.add('cap', ink, 0, .103, .241, .26, .183, .168);
  } else if (bee) {
    for (let i = -2; i <= 2; i++) {
      const s = .37 - Math.abs(i) * .046;
      body.add('cap', i % 2 ? ink : honey, 0, 0, i * .119, s, s, .129);
    }
  } else body.add('cap', ink, 0, 0, 0, .127, .13, .557);
  for (const side of [-1, 1]) {
    const wing = new Models();
    sides.push(wing);
    if (beetle) {
      body.add('cap', '#f4442c', side * .119, .164, -.046, .225, .19, .447);
      for (const z of [-.146,.062]) body.add('stud', ink, side * .124, .266, z, .089, .031);
      // 前后足与另一边的中足组成一组，交替触地。
      for (let i = -1; i <= 1; i++) {
        const leg = i === 0 ? -side : side;
        wing.add('box', ink, leg * .213, .027, i * .138, .136, .054, .039, 0, -leg * i * .3);
      }
      body.add('cap', '#fff7de', side * .069, .157, .302, .038);
      continue;
    }
    body.add('box', ink, side * .089, .065, .276, .035, .038, .249, -.54, side * .39);
    body.add('cap', ink, side * .141, .135, .384, .062);
    if (bee) {
      body.add('cap', ink, side * .083, .032, .303, .052, .082, .041);
      wing.add('cap', '#e5feff', side * .23, .074, -.044, .398, .061, .206, 0, side * .43);
      wing.add('stud', '#8ce4f7', side * .318, .112, -.094, .119, .029);
    } else {
      const [base, spot] = wings[tint % wings.length];
      for (const large of [true, false]) {
        const dx = (large ? .316 : .234) * side, z = large ? .157 : -.182;
        const w = large ? .5 : .378, h = large ? .318 : .246;
        const yaw = side * (large ? -.39 : .34);
        wing.add('cap', ink, dx, 0, z, w, .064, h, 0, yaw);
        wing.add('cap', base, dx, 0, z, w - .072, .081, h - .059, 0, yaw);
        wing.add('stud', large ? spot : '#ffffe8', dx * 1.24, .059, z * 1.15, large ? .138 : .087, .046);
      }
    }
  }
  return { body, sides };
}

/** 输入共用材质、岛半径及花砖位置，返回同批次的小动物和时钟更新入口。不参与地图拾取。 */
export function garden(shapes: ReturnType<typeof primitives>, material: Material, radius: number, flowers?: Ground[]) {
  const models = new Models(), hinge = new Matrix4(), footprint = new Vector3();
  const motions: ((time: number, step: number) => void)[] = [];
  let alert = 0, last = 0;

  /** 输入种类、停靠点、模型大小、活动半径与飞行高度，登记一只昆虫的路线，无返回值。 */
  function add(kind: Bug, x: number, z: number, y: number, size: number, range: number, rise: number): void {
    const i = motions.length, bee = kind === 'bee', walking = kind === 'ladybird';
    const { body, sides } = insect(kind, i + Math.floor(i / 3));
    const [center, left, right] = [body, ...sides].map(part => models.mountLot(part, x, z, size));
    const angle = i * 2.4, dx = Math.cos(angle), dz = Math.sin(angle);
    const distance = Math.hypot(x, z), ground = flowers && distance < radius;
    const edge = radius * .405 / distance;
    let prevX = x, prevZ = z, heading = 0;
    motions.push((t, dt) => {
      const p = t * (walking ? .47 : bee ? 1.03 : .67) + angle;
      // 经过花朵时放慢、收翅停留，起飞后抬升。由轨迹切向确定朝向，不在折返点突然掉头。
      const a = p - .86 * Math.sin(p);
      const flight = .5 - .5 * Math.cos(a), swift = ground ? alert : 0;
      // 投掷时朝岛边拐出一段弧线，收窄巡游范围，避开屋檐和骰子。回程也按实际位移转身。
      const orbit = range * (1 - .78 * swift), turn = swift * (1 - swift) * .89;
      const along = Math.sin(a) * orbit, across = flight * orbit * .83;
      const spread = 1 + (edge - 1) * swift;
      const px = x * spread - z * turn + dx * along - dz * across;
      const pz = z * spread + x * turn + dz * along + dx * across;
      if (!dt || !last) heading = Math.atan2(Math.cos(a), .415 * Math.sin(a)) - angle;
      else {
        const delta = Math.atan2(px - prevX, pz - prevZ) - heading;
        heading += Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(1, dt * 14);
      }
      prevX = px;
      prevZ = pz;
      const lift = Math.min(1, flight * 3.6 + swift);
      const high = y + lift * rise * (.78 + .19 * Math.sin(3 * p) + .09 * Math.sin(7 * p)) + (walking ? 0 : swift * .28);
      const bank = walking ? .043 * Math.cos(24 * a) : .18 * Math.sin(a * 2);
      center(px, pz, size, high, heading, { hinge: hinge.makeRotationZ(bank) });
      if (walking) {
        const stride = .045 * Math.sin(24 * a), foot = .035 * Math.cos(24 * a);
        left(px, pz, size, high, heading, { hinge: hinge.makeTranslation(0, Math.max(0, foot), stride) });
        right(px, pz, size, high, heading, { hinge: hinge.makeTranslation(0, Math.max(0, -foot), -stride) });
      } else {
        const flap = .44 + (.12 + .51 * lift) * Math.sin(t * (bee ? 39 : 23) + i);
        left(px, pz, size, high, heading, { hinge: hinge.makeRotationZ(bank - flap) });
        right(px, pz, size, high, heading, { hinge: hinge.makeRotationZ(bank + flap) });
      }
      if (ground || walking) {
        const width = size * (walking ? .52 : (bee ? .57 : .82) - .18 * lift);
        const floor = ground ? grassY + .006 : .057;
        hinge.makeRotationX(-Math.PI / 2).scale(footprint.set(width, width * .74, 1));
        shadows.setMatrixAt(shadows.count++, hinge.setPosition(px, floor, pz));
      }
    });
  }
  if (flowers) {
    const s = Math.min(.428, radius * .129);
    const n = Math.min(flowers.length, Math.ceil(radius * .82));
    for (let i = 0; i < n; i++) {
      const flower = flowers[Math.floor(i * flowers.length / n)];
      const kind = i % 3 === 2 ? 'bee' : 'butterfly';
      add(kind, flower.x, flower.z, grassY + s * .195, s, s * 1.36, s * 1.03);
    }
    add('ladybird', radius * .173, radius * .122, grassY + .004, s * .77, s * .64, 0);
    // 环路内侧的水道也有访客，跟随棋子时能从近处看见，始终与路面留出距离。
    for (let i = 0; i < 4; i++) {
      const side = i < 2 ? 1 : -1, edge = side * (radius + .438), along = radius * .43 * side;
      add(i % 2 ? 'bee' : 'butterfly', i % 2 ? along : edge, i % 2 ? edge : -along, .175, .239, .343, .292);
    }
  } else {
    add('butterfly', -2.17, 1.82, .227, .411, .448, 1.08);
    add('butterfly', 2.24, 1.826, .249, .362, .32, 1.19);
    add('bee', 1.06, 2.371, .231, .308, .242, .266);
    add('ladybird', -.7, 2.23, .058, .35, .207, 0);
  }
  const group = models.group(shapes, material, false);
  // 小虫的接触影单独合成一批，抬升时缩小，不为翅膀每次摆动重绘整岛阴影。
  const shade = new MeshBasicMaterial({ color: '#234328', transparent: true, opacity: .23, depthWrite: false });
  const shadows = new InstancedMesh(shapes.dot, shade, motions.length);
  shadows.frustumCulled = false;
  shadows.addEventListener('dispose', () => shade.dispose());
  group.add(shadows);
  /** 输入秒数与投掷状态，沿用宿主场景刷新节拍。骰子飞入时向草地外侧散开，停稳后缓慢返回。 */
  function paint(time: number, rolling = false): void {
    const step = Math.max(0, Math.min(.1, time - last));
    alert = !time ? 0 : rolling ? Math.min(1, alert + step * 2.46) : Math.max(0, alert - step * .78);
    shadows.count = 0;
    for (const move of motions) move(time, step);
    shadows.instanceMatrix.needsUpdate = true;
    last = time;
  }
  return { group, paint };
}
