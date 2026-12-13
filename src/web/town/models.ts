import { BoxGeometry, CircleGeometry, Color, CylinderGeometry, DodecahedronGeometry, Group, InstancedMesh, Matrix4, type Material, Object3D, SphereGeometry, TorusGeometry, type BufferGeometry } from 'three';
import type { ActivityKind, Tile } from '../../shared/types';
import { AVATARS } from '../../shared/avatars';
import { brickShapes, shade } from './bricks';

const cream = '#fff2d7', gold = '#ffbe2d', wood = '#985038', ink = '#2b4255', glass = '#5bc6db';
export const roofs = ['#ef4238', '#008c9c', '#3564cf', '#e74583'];
const grass = ['#94d842', '#53d3af', '#83c7ff', '#ffb367'];

/** 无入参，创建单个场景共用的基础几何体，随渲染器统一释放。 */
export function primitives() {
  const shapes = {
    ...brickShapes(), box: new BoxGeometry(),
    round: new SphereGeometry(.5, 16, 10), leaf: new DodecahedronGeometry(.5),
    dot: new CircleGeometry(.5, 28),
    drum: new CylinderGeometry(.5, .5, 1, 16), rim: new CylinderGeometry(.5, .5, 1, 40),
    cone: new CylinderGeometry(.025, .5, 1, 10),
    sector: new CylinderGeometry(.022, .5, 1, 3, 1, true, 0, Math.PI / 4),
    tent: new CylinderGeometry(.5, .5, 1, 3).rotateX(-Math.PI / 2)
      .translate(0, -.125, 0).scale(2 / Math.sqrt(3), 4 / 3, 1),
    roof: new CylinderGeometry(0, .71, 1, 4).rotateY(Math.PI / 4),
    hoop: new TorusGeometry(.44, .06, 6, 24), taper: new CylinderGeometry(.32, .5, 1, 12),
  };
  for (const shape of Object.values(shapes)) if (!shape.hasAttribute('color')) shade(shape);
  return shapes;
}
export type Shape = keyof ReturnType<typeof primitives>;
export const storey = .255;
/** 拼装进度、普通住宅的楼层与屋顶姿态、当前要拆下的局部高度区间。 */
export interface Construction {
  assemble?: number;
  build?: { levels: number; built: number; lift: number };
  split?: { from: number; to: number; progress: number };
}

/** 按几何体合并同一批布景，颜色和变换存入实例，避免每棵树都发起绘制。 */
export class Models {
  private batches = new Map<Shape, { matrix: Matrix4; color: Color }[]>();
  private meshes = new Map<Shape, InstancedMesh>();
  private part = new Object3D();

  /** 输入形状、颜色、中心、尺寸和欧拉角，记录一个模型部件，无返回值。 */
  add(shape: Shape, color: string, x: number, y: number, z: number, w: number, h = w, d = w, rx = 0, ry = 0, rz = 0): void {
    this.part.position.set(x, y, z);
    this.part.scale.set(w, h, d);
    this.part.rotation.set(rx, ry, rz);
    this.part.updateMatrix();
    if (!this.batches.has(shape)) this.batches.set(shape, []);
    this.batches.get(shape)!.push({ matrix: this.part.matrix.clone(), color: new Color(color) });
  }

  /** 输入预制模型、基点、方向、比例和可选俯仰角，将其变换合入当前批次，无返回值。 */
  place(model: Models, x: number, y: number, z: number, yaw = 0, scale = 1, pitch = 0): void {
    const base = new Matrix4().makeRotationY(yaw).multiply(new Matrix4().makeRotationX(pitch));
    base.scale(this.part.scale.setScalar(scale)).setPosition(x, y, z);
    for (const [shape, parts] of model.batches) {
      if (!this.batches.has(shape)) this.batches.set(shape, []);
      for (const part of parts) this.batches.get(shape)!.push({ color: part.color, matrix: base.clone().multiply(part.matrix) });
    }
  }

  /** 无入参，返回最高部件的局部高度，让击中位置随不同屋顶和楼层改变。 */
  height(): number {
    let top = 0;
    for (const [shape, parts] of this.batches) for (const { matrix } of parts) {
      const m = matrix.elements;
      const stud = shape === 'peg' || shape === 'brick' || shape === 'plate' ? .236 * Math.max(0, m[5]) : 0;
      top = Math.max(top, m[13] + .5 * (Math.abs(m[1]) + Math.abs(m[5]) + Math.abs(m[9])) + stud);
    }
    return top;
  }

  /** 输入局部模型和格内姿态，返回按位置、散开程度和施工进度更新该格实例的函数。 */
  mountLot(model: Models, x: number, z: number, scale: number) {
    const ranges = Array.from(model.batches, ([shape, parts]) => ({ shape, parts, first: this.batches.get(shape)?.length ?? 0 }));
    this.place(model, x, 0, z, 0, scale);
    // 格子内的树、房屋和附加标记共享局部变换。走格时仅写这些矩阵，避免反复销毁全图缓冲。
    const base = new Matrix4(), result = new Matrix4();
    return (left: number, depth: number, size: number, lift = 0, yaw = 0,
      change?: Construction & { hinge?: Matrix4 }) => {
      const { split, build, hinge } = change ?? {};
      base.makeRotationY(yaw).scale(this.part.scale.setScalar(size)).setPosition(left, lift, depth);
      if (hinge) base.multiply(hinge);
      for (const { shape, parts, first } of ranges) {
        const mesh = this.meshes.get(shape)!;
        parts.forEach((part, i) => {
          result.multiplyMatrices(base, part.matrix);
          const local = part.matrix.elements, y = local[13];
          let progress = change?.assemble, layer = y, drop = .64;
          if (build) {
            // 吊起的屋顶下只拼入新增楼层。旧墙、门窗和地基留在原位。
            if (y >= build.levels * storey - .001) {
              result.elements[13] += (build.lift + storey * (build.built - build.levels)) * size;
            } else {
              const level = Math.floor(y / storey);
              progress = build.built - level;
              layer = (y / storey - level) * .68;
              drop = .177;
            }
          }
          if (progress != null && progress < 1) {
            // 按高度和左右位置错开下落，最后一小段轻弹咬合。砖体只做等比入场，不拉长窗框和凸点。
            const delay = Math.min(.53, .59 * layer) + (local[12] > 0 ? .067 : 0);
            const u = Math.max(0, Math.min(1, (progress - delay) / .4));
            const fall = Math.min(1, u / .8);
            const rebound = Math.max(0, u - .8) * 5;
            const travel = (1 - fall * fall) + .24 * rebound * (1 - rebound);
            result.elements[13] += size * drop * travel;
            result.elements[12] += size * local[12] * travel * .46;
            result.scale(this.part.scale.setScalar(Math.max(.001, Math.min(1, u * 3))));
          }
          if (split && y >= split.from && y < split.to) {
            // 先让门窗和墙砖绕各自中心翻出，最后收小。预乘旋转，避免长砖在翻转时被拉歪。
            const u = split.progress, delta = u * (.14 + y * .46), a = i * 2.4 + y;
            result.makeRotationZ(Math.sin(a) * u * 1.34).multiply(part.matrix);
            result.setPosition(local[12] + Math.sin(a) * delta, y + delta * (.3 + i % 3 * .23), local[14] + Math.cos(a) * delta);
            result.premultiply(base).scale(this.part.scale.setScalar(Math.max(.001, 1 - u ** 4)));
          }
          mesh.setMatrixAt(first + i, result);
        });
        mesh.instanceMatrix.needsUpdate = true;
        // 批次覆盖整张棋盘。一次性给格内平移、升顶和飞散预留空间，避免每帧遍历全图重算包围球。
        if (!mesh.userData.movable) {
          if (!mesh.boundingSphere) mesh.computeBoundingSphere();
          mesh.boundingSphere!.radius += 2;
          mesh.userData.movable = true;
        }
      }
    };
  }

  /** 输入基础几何体、材质和阴影开关，返回可独立移动的场景组。 */
  group(shapes: Record<Shape, BufferGeometry>, material: Material, shadow = true): Group {
    const group = new Group();
    for (const [shape, parts] of this.batches) {
      const mesh = new InstancedMesh(shapes[shape], material, parts.length);
      parts.forEach(({ matrix, color }, index) => {
        mesh.setMatrixAt(index, matrix);
        mesh.setColorAt(index, color);
      });
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      this.meshes.set(shape, mesh);
      group.add(mesh);
    }
    return group;
  }

  /** 输入树根、树高和主色，用错开的枝块与四粒顶砖拼成树冠，无返回值。 */
  tree(x: number, y: number, z: number, h: number, color = '#268d60'): void {
    const tip = color === '#ff92a4' || color === '#fa88a1' ? '#ffc2ba' : '#9bda36';
    this.add('soft', wood, x, y + h * .208, z, h * .169, h * .416, h * .169);
    this.add('soft', color, x, y + h * .484, z, h * .59, h * .206, h * .64);
    this.add('brick', color, x, y + h * .686, z, h * .779, h * .21, h * .493);
    this.add('brick', color, x + .079 * h, y + h * .698, z + h * .328, h * .419, h * .206, h * .197);
    this.add('plate', tip, x - h * .061, y + h * .895, z, h * .47, h * .211, h * .454);
  }

  /** 输入底部坐标和树高，用三层逐渐收窄的绿砖搭出海松，无返回值。 */
  pine(x: number, y: number, z: number, h: number): void {
    this.add('soft', wood, x, y + .128 * h, z, h * .142, .256 * h, h * .142);
    this.add('soft', '#08735b', x, y + h * .374, z, h * .602, h * .24, h * .602);
    this.add('plate', '#079c67', x, y + h * .609, z, h * .426, h * .239, h * .426);
    this.add('peg', '#56c943', x, y + h * .853, z, h * .234, h * .252, h * .234);
  }

  /** 输入地面坐标和花色，添加一小丛花草，无返回值。 */
  flowers(x: number, y: number, z: number, tint: string): void {
    this.add('brick', '#328a42', x + .036, y + .045, z + .024, .235, .09, .132);
    this.add('stud', tint, x - .023, y + .12, z + .024, .101, .06, .101);
    this.add('stud', cream, x + .094, y + .111, z + .024, .083, .044, .083);
  }

  /** 输入地块及地面坐标，根据所属街区布置花园、松林和海滩休憩区，无返回值。 */
  garden(tile: Tile, x: number, z: number, owner?: string): void {
    const side = tile.id % 2 ? 1 : -1;
    const accent = owner || roofs[tile.district % 4];
    const dx = x + side * .16;
    const h = .41 + tile.id % 3 * .06;
    // 出售前保留中央的空地，买入后用业主色的帐篷标明尚未建房。
    if (tile.ownerId) {
      this.add('soft', '#d99d63', x, .035, z, .66, .07, .45);
      this.add('tent', accent, x, .223, z, .59, .31, .423);
      this.add('tent', cream, x, .196, z + .214, .415, .26, .047);
      this.add('tent', '#573438', x, .171, z + .24, .25, .208, .016);
      this.add('brick', accent, x, .347, z, .44, .073, .158, 0, Math.PI / 2);
      for (const direction of [-1, 1]) this.add('stud', gold, x + direction * .269, .084, z + .204, .081, .046);
      this.add('brick', '#ffe5a4', x, .043, z + .297, .223, .081, .124);
    } else if (tile.id % 5 === 0) {
      this.add('drum', wood, dx, .202, z - .08, .029, .4);
      this.add('plate', accent, dx, .426, z - .08, .396, .072, .396);
      this.add('peg', cream, dx, .495, z - .08, .188, .081);
      this.add('soft', cream, dx, .066, z - .08, .25, .06, .39);
      for (const i of [-1, 0, 1]) this.add('box', '#f96850', dx, .098, z - .08 + i * .116, .244, .008, .05);
    } else {
      if (tile.district === 1 || tile.id % 4 === 1) {
        this.pine(dx, .005, z - .1, h * 1.2);
        this.pine(dx - side * .18, .005, z - .2, h * .73);
      } else this.tree(dx, .005, z - .107, h, tile.district === 3 || tile.id % 4 === 2 ? '#ff92a4' : '#318c50');
      if (tile.id % 3 === 0) {
        for (let i = -1; i <= 1; i++) this.add('soft', cream, x - side * .18 + i * .13, .103, z - .23, .07, .206, .05);
        this.add('box', '#dfac6c', x - side * .18, .098, z - .23, .4, .06, .055);
      }
    }
    this.flowers(x - side * .25, .006, z + .115, tile.id % 2 ? '#fe5351' : gold);
    for (let i = 0; i < 2; i++) this.add('soft', '#fff0cb', x + side * (.126 + .126 * i), .012, z + .21, .115, .024, .111);
  }

  /** 输入房屋中心、地面、层数及屋顶颜色，添加分层檐口、门窗与烟囱，无返回值。 */
  cottage(x: number, y: number, z: number, level: number, roof: string): void {
    const top = y + storey * level;
    for (let i = 0; i < level; i++) {
      const base = y + i * storey;
      // 错缝墙体按楼层分组，升楼时每块墙砖、窗框和屋顶沿用同一座房子的坐标。
      const joint = i % 2 ? .327 : .193;
      this.add('soft', cream, x - .26 + joint / 2, base + .083, z, joint, .129, .44);
      this.add('soft', '#ffe6b5', x + joint / 2, base + .083, z, .52 - joint, .129, .44);
      this.add('soft', cream, x, base + .201, z, .52, .109, .44);
      this.add('soft', wood, x, base + .013, z, .54, .026, .46);
      for (const side of [-1, 1]) {
        this.add('box', ink, x + .162 * side, base + .14, z + .221, .11, .13, .018);
        this.add('box', glass, x + .162 * side, base + .143, z + .23, .08, .085, .014);
        this.add('box', wood, x + .162 * side, base + .071, z + .237, .132, .024, .064);
        this.add('box', '#347289', x + .26 * side, base + .13, z, .015, .12, .14);
        this.add('box', glass, x + .15 * side, base + .134, z - .22, .1, .12, .012);
      }
      if (i) this.add('box', '#eb955b', x, base + .064, z + .233, .44, .04, .094);
    }
    this.add('soft', roof, x, y + .11, z + .22, .13, .22, .04);
    this.add('round', gold, x + .036, y + .11, z + .24, .026);
    this.add('soft', roof, x, top + .038, z, .665, .082, .577);
    this.add('soft', roof, x, top + .123, z, .478, .091, .571);
    this.add('soft', roof, x, top + .215, z, .245, .097, .561);
    for (let i = -1; i <= 1; i++) this.add('stud', roof, x, top + .286, z + i * .182, .115, .049, .115);
    this.add('peg', '#be6038', x + .189, top + .24, z - .127, .105, .16, .114);
  }

  /** 输入地块、坐标、箱盖模型、活动及业主颜色，分别记录固定设施和可开合附件。 */
  lot(tile: Tile, x: number, z: number, lid: Models, activity?: ActivityKind, owner?: string): void {
    const level = tile.level, district = tile.district % 4;
    const roof = roofs[district] ?? roofs[0];
    if (tile.kamuiCasterId && tile.kamuiTurns) {
      this.add('drum', '#503d77', x, .02, z, .74, .04);
      this.add('hoop', '#bf94ff', x, .06, z, .69, .69, .69, Math.PI / 2);
    } else if (tile.type === 'property') {
      if (!level) {
        this.garden(tile, x, z, owner);
      } else if (tile.buildingSeries === 'greenhouse') {
        this.add('soft', '#e5b36c', x, .021, z, level * .232 + .083, .042, .68);
        for (let i = 0; i < level; i++) {
          const dx = x + (i - (level - 1) / 2) * .24;
          this.add('soft', '#378c7d', dx, .11, z, .225, .22, .57);
          this.add('soft', glass, dx, .278, z, .226, .147, .568);
          for (const side of [-1, 1]) this.add('brick', '#91fafa', dx, .377, z + side * .138, .276, .066, .14, 0, Math.PI / 2);
          for (const band of [-.18, 0, .18]) this.add('soft', cream, dx, .232, z + band, .234, .261, .029);
          this.add('soft', '#255a5c', dx, .146, z + .288, .127, .231, .021);
          this.add('box', '#91fafa', dx, .174, z + .304, .084, .115, .018);
          this.flowers(dx, .032, z + .346, i % 2 ? '#ff5845' : '#ffcd22');
        }
      } else if (tile.buildingSeries === 'windmill') {
        const h = millHeight(level);
        for (let i = 0; i <= level; i++) {
          const w = .407 - i * .037, step = h / (level + 1);
          this.add('soft', cream, x, (i + .5) * step, z, w, step, w);
        }
        this.add('box', wood, x, .121, z + .184, .11, .24, .04);
        this.add('soft', roof, x, .029, z, .452, .058, .452);
        for (let i = 1; i <= level; i++) {
          const y = .161 + (i - 1) * .165;
          for (const side of [-1, 1]) this.add('soft', ink, x + side * (.214 - y * .078 / h), y, z, .042, .108, .073);
        }
        this.add('soft', wood, x, h, z, .412, .049, .412);
        this.add('plate', roof, x, h + .074, z, .364, .105, .364);
        this.add('peg', roof, x, h + .178, z, .185, .107, .185);
        this.add('drum', wood, x, h, z + .204, .073, .226, .073, Math.PI / 2);
        this.flowers(x + .239, 0, z + .203, '#ec4341');
      } else if (tile.buildingSeries === 'orchard') {
        this.add('soft', '#91bb3f', x, .012, z, .769, .024, .726);
        for (let i = 0; i < level; i++) {
          const dx = x + (i - (level - 1) / 2) * .243, dz = z - (i % 2 ? .193 : -.028);
          const h = .478 + .075 * i;
          this.tree(dx, .015, dz, h, i % 2 ? '#46963d' : '#2f8c4a');
          // 果实沿树冠外沿摆放，旋转到背面也能看到品种与层次。
          for (let j = 0; j < 5; j++) {
            const a = .31 + j * 1.257;
            const fx = dx + Math.sin(a) * h * .355, fz = dz + Math.cos(a) * h * .364;
            const fy = .022 + h * (j % 2 ? .756 : .612);
            this.add('peg', j % 2 ? gold : '#fc4029', fx, fy, fz, .105, .092);
            this.add('leaf', '#92d452', fx + .018, fy + .051, fz, .074, .04, .049, 0, 0, .53);
          }
        }
        this.add('box', wood, x, .115, z + .284, .705, .052, .046);
        for (let i = -2; i <= 2; i++) this.add('soft', '#ffdd94', x + i * .163, .117, z + .303, .059, .223, .04);
        this.add('soft', '#c1723e', x + .206, .071, z + .357, .258, .135, .142);
        this.add('box', '#ffcd72', x + .206, .104, z + .357, .27, .03, .152);
        for (let i = -1; i <= 1; i++) this.add('round', i === 0 ? gold : '#ed372d', x + .206 + i * .076, .156, z + .357, .083);
      } else this.cottage(x, 0, z, level, roof);
      if (tile.mortgaged) {
        for (let i = -2; i <= 2; i++) this.add('box', ink, x + i * .14, .06, z + .35, .07, .06, .15, 0, -.52);
      }
    } else if (tile.type === 'jail') {
      for (let i = 0; i < 3; i++) this.add('soft', i === 1 ? '#728ba9' : '#859bb1', x, .077 + i * .152, z, .62, .154, .54);
      this.add('box', ink, x, .19, z + .273, .36, .38, .02);
      for (let i = -1; i <= 1; i++) this.add('box', cream, x + i * .1, .19, z + .29, .024, .38, .02);
      this.add('soft', ink, x, .46, z, .72, .074, .64);
      for (const side of [-1, 1]) {
        for (let i = -1; i <= 1; i++) this.add('peg', '#a6bfd2', x + side * .285, .549, z + i * .22, .13, .114, .14);
        this.add('box', '#425975', x + side * .31, .205, z, .03, .23, .16);
      }
      this.add('drum', '#e75648', x, .562, z, .13, .13);
      this.add('round', gold, x, .63, z, .125);
    } else if (tile.type === 'chance') {
      this.place(dieModel(true), x, .254, z, 0, .508, Math.PI);
    } else if (tile.type === 'fortune') {
      this.add('soft', '#d54c35', x, .16, z, .57, .28, .42);
      lid.add('brick', wood, x, .33, z - .14, .58, .18, .31, -.56);
      for (const side of [-1, 1]) lid.add('box', gold, x + side * .192, .33, z - .14, .054, .19, .324, -.56);
      for (const side of [-1, 1]) this.add('box', gold, x + side * .192, .17, z, .053, .31, .435);
      this.add('soft', gold, x, .278, z, .598, .057, .472);
      this.add('soft', gold, x, .196, z + .22, .128, .129, .05);
      this.add('round', ink, x, .2, z + .25, .055);
      for (let i = 0; i < 3; i++) {
        const dx = x + (i - 1) * .156, y = .393 + (i % 2) * .156;
        this.add('drum', '#ffae13', dx, y, z + .054, .23, .062, .23, .99, 0, .4 - .4 * i);
        this.add('hoop', '#fff59a', dx, y + .024, z + .071, .2, .2, .19, -.58, .4 - .4 * i);
      }
    } else if (tile.type === 'supply' || tile.type === 'start') {
      this.add('soft', '#f06447', x, .195, z, .55, .39, .49);
      this.add('box', cream, x, .194, z, .105, .385, .501);
      this.add('box', cream, x, .194, z, .56, .385, .091);
      lid.add('plate', '#ffbf25', x, .413, z, .62, .133, .54);
      lid.add('box', cream, x, .413, z, .105, .145, .56);
      lid.add('box', cream, x, .413, z, .63, .145, .091);
      for (const side of [-1, 1]) lid.add('hoop', '#ed3155', x + side * .106, .549, z, .247, .159, .24, 0, 0, side * .52);
      lid.add('round', '#ff535a', x, .503, z, .131);
    } else {
      this.place(fairground(activity), x, 0, z - .027, -.129);
    }
  }

  /** 输入公开地块和坐标，为生效中的传送门、护盾与特殊地产添加标识，无返回值。 */
  effects(tile: Tile, x: number, z: number): void {
    if (tile.kamuiCasterId && tile.kamuiTurns) return;
    if (tile.portalTileId != null) {
      this.add('round', '#343171', x, .358, z + .18, .433, .587, .131);
      this.add('hoop', '#6cfaf7', x, .359, z + .205, .521, .656, .482);
      this.add('hoop', '#9b62f4', x, .36, z + .207, .649, .782, .624);
      this.add('hoop', '#dcacff', x, .36, z + .258, .284, .443, .237, 0, 0, -.478);
    }
    if (tile.zeroCasterId) {
      for (let i = -1; i <= 1; i++) {
        const h = i ? .122 : .191;
        for (let j = 0; j < 3; j++) this.add(j === 2 ? 'peg' : 'soft', j === 1 ? '#80eeff' : '#c2fbff',
          x + .25 + i * (.112 + .022 * j), h * (j + .5), z - .27, .138 - j * .019, h);
      }
    }
    if (tile.demolitionShield) {
      this.add('soft', '#2679b9', x - .29, .298, z + .286, .273, .278, .071);
      this.add('soft', '#39b3df', x - .29, .231, z + .286, .197, .197, .078, 0, 0, .785);
      this.add('leaf', cream, x - .29, .301, z + .338, .113, .181, .058);
    }
    if (tile.treasure) {
      this.add('soft', wood, x + .257, .092, z + .27, .256, .184, .16);
      this.add('brick', gold, x + .257, .172, z + .27, .266, .044, .15);
      this.add('soft', gold, x + .257, .1, z + .27, .042, .195, .177);
    }
    if (tile.concertStacks) {
      this.add('drum', '#862990', x + .33, .316, z - .195, .039, .56);
      this.add('soft', '#eb499f', x + .261, .563, z - .195, .18, .079, .061, 0, 0, .292);
      this.add('peg', '#fa65b8', x + .267, .175, z - .195, .143, .107, .143);
    }
    if (tile.corruptionTurns) this.add('hoop', '#ff4a67', x, .07, z, .912, .912, .43, Math.PI / 2);
    if (tile.meteorCharges) {
      this.add('peg', '#804856', x + .246, .419, z + .233, .213, .186, .213, 0, 0, -.38);
      this.add('peg', '#ff6429', x + .306, .561, z + .231, .168, .15, .168, 0, 0, -.38);
      this.add('peg', gold, x + .352, .681, z + .231, .104, .11, .104, 0, 0, -.38);
    }
  }

  /** 输入地块、位置和业主色，拼装承重砖、产权色框和带凸点的地板，无返回值。 */
  slab(tile: Tile, x: number, z: number, owner?: string): void {
    for (const side of [-1, 1]) {
      this.add('soft', side === 1 ? '#a9582e' : '#bd693a', x + side * .233, -.442, z, .466, .218, .929);
      this.add('soft', side === 1 ? '#ea9936' : '#ffc357', x, -.262, z + side * .239, .958, .148, .478);
    }
    this.add('soft', owner || cream, x, -.104, z, .978, .17, .978);
    const color = tile.mortgaged ? '#b7bbc2' : tile.type === 'property' ? grass[tile.district % 4] : '#ffe19a';
    this.add('soft', color, x, -.025, z, owner ? .813 : .92, .05, owner ? .813 : .92);
    // 留出中心支撑面给建筑和棋托。边缘的凸点随地基一起下沉，不参与房屋腾挪。
    for (const side of [-1, 1]) for (let j = 0; j < 4; j++) {
      const offset = (j - 1.5) * .217;
      this.add('stud', color, x + offset, .017, z + side * .326, .127, .037, .127);
      if (j === 1 || j === 2) this.add('stud', color, x + side * .326, .017, z + offset, .127, .037, .127);
    }
    if (tile.barrier) {
      // 立在前沿，留出棋托和建筑的占地。
      for (const side of [-1, 1]) this.add('box', ink, x + side * .23, .116, z + .455, .04, .26, .04);
      for (const side of [-1, 1]) this.add('brick', gold, x + side * .165, .19, z + .455, .33, .13, .126);
      for (const i of [-1, 0, 1]) this.add('box', ink, x + i * .18, .19, z + .455, .08, .13, .134, 0, 0, -.38);
    }
  }

  /** 输入屋顶尺寸、峰高和颜色，为四面坡拼出斜砖。正面保留平滑接触区供骰子反弹，无返回值。 */
  slope({ width, height, peak, color }: typeof clockRoof): void {
    const span = width * .71 / Math.SQRT2, pitch = Math.atan2(height, span);
    const dark = '#' + new Color(color).multiplyScalar(.47).getHexString();
    const face = new Models();
    this.add('roof', color, 0, peak - height / 2, 0, width, height, width);
    this.add('soft', dark, 0, peak - height - .018, 0, width + .033, .061, width + .033);
    for (let row = 1; row <= 4; row++) {
      const z = span * row / 4, y = peak - height * row / 4;
      face.add('box', dark, 0, y, z, 2 * z, .009, .018, pitch);
      face.add('soft', color, 0, y + .016, z - .008, 2 * z - .019, .017, .022, pitch);
      for (let j = 2 - row; j < row - 1; j += 2) {
        face.add('box', dark, span * j / 4, y + height / 8, z - span / 8,
          .013, .006, Math.hypot(height, span) / 4, pitch);
      }
    }
    this.place(face, 0, 0, 0, 0);
    for (const side of [-1, 0, 1]) {
      const z = span * .812, y = peak - .812 * height;
      face.add('stud', color, side * span * .45, y + .012, z + .015, span * .246, .044, span * .246, pitch);
    }
    for (let i = 1; i < 4; i++) this.place(face, 0, 0, 0, i * Math.PI / 2);
  }

  /** 输入泊位与帆色，用同一批几何体拼出甲板、两舷和帆装，无返回值。 */
  boat(x: number, z: number, color: string): void {
    for (const side of [-1,1]) {
      this.add('soft', '#c2f6e9', x + .11, -.507, z + side * .244, 1.061, .028, .077, 0, -side * .195);
      this.add('brick', '#edffed', x + .762, -.507, z + side * .367, .232, .046, .094, 0, -side * .195);
      this.add('soft', cream, x, -.305, z + side * .218, .92, .057, .044);
      for (const offset of [-.318, -.146, .026]) {
        this.add('drum', gold, x + offset, -.39, z + side * .246, .076, .021, .076, Math.PI / 2);
        this.add('drum', ink, x + offset, -.39, z + side * .258, .049, .012, .049, Math.PI / 2);
      }
      this.add('drum', '#e84b35', x + .27, -.333, z + side * .246, .167, .044, .167, Math.PI / 2);
      this.add('box', cream, x + .27, -.333, z + side * .27, .046, .159, .008);
      this.add('drum', ink, x + .27, -.333, z + side * .274, .081, .013, .081, Math.PI / 2);
    }
    this.add('cap', wood, x, -.446, z, 1.073, .259, .474);
    this.add('soft', cream, x, -.34, z, .94, .09, .46);
    this.add('soft', color, x, -.407, z, 1.03, .092, .49);
    for (let i = -2; i <= 2; i++) this.add('box', i % 2 ? '#d5854a' : '#edaa60', x, -.279, z + i * .074, .862, .035, .071);
    this.add('drum', wood, x, .11, z, .04, .99);
    this.add('stud', gold, x, .618, z, .098, .069, .098);
    for (let i = 0; i < 5; i++) {
      const w = .421 - i * .072;
      this.add('soft', cream, x - w / 2, -.164 + .149 * i, z, w, .149, .102);
      if (i < 4) this.add('soft', color, x + w / 2, -.164 + .149 * i, z, w, .149, .122);
    }
    for (const side of [-1,1]) this.add('brick', wood, x + .287 * side, -.237, z, .241, .068, .125);
    this.add('box', color, x + .12, .56, z, .24, .118, .029);
    this.add('box', cream, x + .083, .56, z, .037, .12, .032);
  }
}

/** 输入当前公开的活动种类，返回对应的微缩场地。轮换揭晓前始终保留上一处场地。 */
function fairground(kind?: ActivityKind): Models {
  const fair = new Models();
  const red = '#e73446', teal = '#0b969c', violet = '#8041b9';
  if (kind === 'treasure') {
    // 合拢的拱盖配蓝宝石锁扣，与财富格打开的红箱子区分。
    fair.add('soft', '#175575', 0, .18, 0, .609, .318, .434);
    fair.add('drum', '#148c98', 0, .327, 0, .441, .613, .441, 0, 0, Math.PI / 2);
    fair.add('brick', teal, 0, .539, 0, .373, .053, .18);
    for (const side of [-1, 1]) {
      fair.add('box', gold, side * .226, .16, 0, .055, .314, .454);
      fair.add('drum', gold, side * .226, .323, 0, .469, .061, .469, 0, 0, Math.PI / 2);
      fair.add('leaf', side > 0 ? red : violet, side * .264, .076, .299, .131, .132, .137);
    }
    for (const h of [.053, .31]) fair.add('soft', gold, 0, h, 0, .644, .064, .47);
    fair.add('soft', '#ffe475', 0, .278, .233, .175, .175, .071, 0, 0, .785);
    fair.add('leaf', '#1ea1ff', 0, .278, .272, .126);
    for (let i = 0; i < 5; i++) fair.add('drum', i % 2 ? '#ffe25e' : gold, .314, .022 + i * .047, .117, .167, .047);
  } else if (kind === 'minority') {
    fair.place(market('#d95335'), 0, .009, -.055);
    for (const side of [-1,1]) {
      fair.add('drum', ink, side * .307, .482, .166, .044, .232);
      fair.add('cap', red, side * .307, .408, .166, .119, .158, .131);
      fair.add('drum', gold, side * .307, .335, .166, .081, .035);
    }
  } else if (kind === 'bridge') {
    fair.add('soft', teal, 0, .052, 0, .778, .105, .716);
    for (let i = -2; i <= 2; i++) {
      const h = .304 - .079 * Math.abs(i);
      fair.add('soft', '#90f3ff', i * .145, h, 0, .137, .049, .442);
      for (const side of [-1,1]) {
        fair.add('drum', wood, i * .145, h, .227 * side, .044, .428);
        fair.add('peg', gold, i * .145, h + .225, .227 * side, .078, .052);
        if (i < 2) fair.add('box', red, i * .145 + .072, h + (i < 0 ? .213 : .136), .227 * side, .17, .041, .041, 0, 0, i < 0 ? .487 : -.487);
      }
    }
  } else if (kind === 'packet') {
    fair.add('soft', '#b82642', 0, .319, 0, .454, .628, .147, -.213);
    fair.add('soft', '#fa4642', 0, .31, .047, .46, .585, .13, -.213);
    fair.add('soft', '#ffd864', 0, .456, .082, .311, .311, .049, -.213, 0, Math.PI / 4);
    fair.add('stud', red, 0, .359, .154, .184, .059, .184, Math.PI / 2 - .213);
    fair.add('leaf', gold, 0, .359, .192, .113, .113, .059);
    for (let i = 0; i < 4; i++) {
      fair.add('drum', i % 2 ? gold : '#ffdd51', .26, .034 + i * .052, .152, .226, .053);
      fair.add('drum', i % 2 ? gold : '#ffdd51', -.213, .025 + i * .045, .231, .199, .046);
    }
  } else if (kind === 'roulette') {
    fair.add('drum', ink, 0, .086, 0, .609, .17);
    fair.add('drum', gold, 0, .18, 0, .735, .069);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      fair.add('sector', i % 2 ? red : ink, 0, .296, 0, .658, .165, .658, 0, a);
      fair.add('stud', cream, Math.sin(a + .393) * .371, .245, Math.cos(a + .393) * .371, .067, .034);
    }
    fair.add('hoop', gold, 0, .229, 0, .78, .78, .535, Math.PI / 2);
    fair.add('drum', gold, 0, .387, 0, .097, .277);
    fair.add('round', '#ffe69a', 0, .529, 0, .13);
    fair.add('round', cream, .15, .294, .208, .1);
  } else if (kind === 'rps') {
    // 剪刀手、纸张和石头并排立在蓝色的擂台上。
    fair.add('soft', '#3e6bce', 0, .082, 0, .69, .164);
    fair.add('soft', '#fff1c6', 0, .169, 0, .65, .026);
    for (const x of [-.26, .26]) for (const z of [-.26, .26]) fair.add('stud', '#fff1c6', x, .196, z, .096, .032);
    fair.add('soft', '#ffac36', 0, .359, -.088, .309, .307, .218);
    for (const side of [-1,1]) fair.add('cap', gold, side * .092, .567, -.077, .139, .34, .151, 0, 0, -.296 * side);
    fair.add('cap', '#ffe36b', -.061, .382, .027, .212, .118, .117, 0, 0, -.424);
    fair.add('leaf', '#607394', -.206, .261, .131, .264, .242, .192);
    fair.add('soft', '#ffffff', .159, .285, .135, .186, .222, .052, -.115, 0, -.278);
  } else if (kind === 'blindbox') {
    fair.add('soft', '#ed6599', 0, .182, 0, .49, .362, .463);
    fair.add('soft', ink, 0, .124, .213, .27, .121, .065);
    fair.add('soft', '#92e8ed', 0, .474, 0, .5, .323, .418);
    for (let i = 0; i < 5; i++) fair.add('round', [gold, red, violet, teal, cream][i], (i % 3 - 1) * .134 + (i > 2 ? .062 : 0), i > 2 ? .537 : .418, .186, .147);
    fair.add('plate', '#e9407e', 0, .663, 0, .526, .093, .507);
    fair.add('stud', gold, 0, .257, .247, .118, .051, .118, Math.PI / 2);
  } else {
    const carousel = kind === 'horse', tint = carousel ? red : violet;
    fair.add('drum', tint, 0, .034, 0, .704, .068);
    if (carousel) {
      fair.add('drum', gold, 0, .333, 0, .084, .576);
      for (let j = 0; j < 3; j++) {
        const pony = new Models();
        const coat = j ? '#fcab5d' : cream;
        pony.add('drum', gold, 0, .285, .219, .026, .487);
        pony.add('cap', coat, 0, .218, .219, .288, .137, .127);
        pony.add('cap', coat, .107, .315, .219, .163, .116, .113, 0, 0, -.34);
        pony.add('round', ink, .121, .332, .274, .025);
        pony.add('soft', teal, .003, .281, .219, .117, .046, .148);
        for (const side of [-1,1]) pony.add('soft', coat, side * .081, .154, .217, .052, .13, .052, 0, 0, -.388 * side);
        fair.place(pony, 0, 0, 0, j * Math.PI * 2 / 3);
      }
    } else {
      fair.add('drum', cream, 0, .24, 0, .541, .432);
      fair.add('soft', ink, 0, .188, .223, .196, .267, .136);
    }
    for (let i = 0; i < 8; i++) {
      const angle = Math.PI * i / 4;
      fair.add('sector', i % 2 ? cream : tint, 0, .567, 0, .78, .275, .78, 0, angle - Math.PI / 8);
      fair.add('soft', i % 2 ? cream : tint, Math.sin(angle) * .324, .43, Math.cos(angle) * .324, .259, .093, .13, 0, angle);
      fair.add('stud', i % 2 ? cream : tint, Math.sin(angle) * .237, .561, Math.cos(angle) * .237, .112, .046, .112, 0, angle - Math.PI / 2, -.64);
    }
    fair.add('drum', wood, 0, .771, 0, .029, .22);
    fair.add('box', tint, .09, .814, 0, .18, .108, .04);
    fair.add('peg', gold, 0, .69, 0, .107, .077);
  }
  return fair;
}

/** 输入岛半径及岸线，返回木栈桥及两侧扶栏。 */
function pier(radius: number, shore: number): Models {
  const model = new Models();
  const start = radius * .85, length = shore - start;
  const boards = Math.ceil(length / .16);
  for (let i = 0; i < boards; i++) {
    const z = start + (i + .5) * length / boards;
    const color = i % 2 ? '#c88151' : '#edab71';
    model.add('soft', color, 0, -.014, z, .65, .091, length / boards * .988);
    for (const side of [-1, 1]) model.add('stud', color, side * .209, .047, z, .092, .034, .092);
  }
  for (const side of [-1, 1]) {
    for (const pos of [start, start + length / 2, shore]) {
      model.add('soft', wood, side * .31, -.151, pos, .091, .756, .091);
      model.add('peg', cream, side * .31, .21, pos, .104, .067, .104);
    }
    model.add('box', '#c27548', side * .31, .144, start + length / 2, .044, .053, length);
    model.add('box', '#eab876', side * .305, .071, start + length / 2, .035, .022, length);
  }
  return model;
}

// 屋面高度、建筑变换和草坪顶面供场景与碰撞共用。
export const clockRoof = { width: .865, height: .721, peak: 2.4795, color: '#e73b35' };
export const grassY = -.05;

/** 输入岛屿半径，按南、东、北、西四座栈桥的顺序返回建筑变换，让反弹自然落在不同区域。 */
export function roofSites(radius: number) {
  const unit = Math.min(1.55, radius * .24);
  return [
    { kind: 'bakery', x: .248 * radius, z: .607 * radius, yaw: -2.53, scale: unit * .945 },
    { kind: 'beacon', x: .51 * radius, z: -.51 * radius, yaw: -.524, scale: unit },
    { kind: 'clock', x: -.48 * radius, z: -.435 * radius, yaw: 1.046, scale: unit },
    { kind: 'lodge', x: -.534 * radius, z: .41 * radius, yaw: 2.02, scale: unit },
  ] as const;
}

/** 无入参，返回以钟楼为中心的车站建筑群。 */
export function station(): Models {
  const town = new Models();
  town.add('soft', '#bd7751', 0, .059, 0, 1.483, .118, .855);
  town.add('soft', cream, 0, .133, 0, 1.506, .047, .896);
  for (let i = 0; i < 3; i++) town.add('soft', i % 2 ? '#e3a573' : cream, 0, .026 + i * .052, .57 - i * .078, .483, .052, .1);
  for (const side of [-1, 1]) {
    town.cottage(side * .43, .155, 0, 2, '#16899a');
    town.add('box', '#175268', side * .49, .467, .293, .327, .054, .213, .22);
    for (let i = 0; i < 3; i++) town.add('box', '#ffdd9f', side * (.35 + .12 * i), .477, .295, .048, .055, .215, .22);
    town.flowers(side * .524, .155, .373, '#ff4f4c');
  }
  for (let i = 0; i < 8; i++) town.add('soft', i % 2 ? '#ffc05b' : '#ffce75', 0, .243 + .196 * i, 0, .6, .196, .62);
  for (const h of [.25, .955, 1.71]) town.add('box', cream, 0, h, 0, .699, .09, .699);
  for (const x of [-.275,.275]) for (const z of [-.275,.275]) town.add('box', '#ffedc3', x, .925, z, .071, 1.502, .071);
  town.add('box', '#b3382c', 0, 1.77, 0, .821, .073, .821);
  town.slope(clockRoof);
  town.add('peg', gold, 0, 2.474, 0, .131, .117);
  town.add('drum', wood, 0, 2.676, 0, .024, .369);
  town.add('soft', '#d93936', .156, 2.759, 0, .313, .163, .048);
  town.add('box', cream, .143, 2.761, .023, .095, .087, .019, 0, 0, .785);
  for (let i = 0; i < 4; i++) {
    const face = new Models();
    for (const side of [-1, 1]) face.add('stud', '#ffce75', side * .235, 1.618, .323, .108, .042, .108, Math.PI / 2);
    face.add('soft', wood, 0, .487, .321, .245, .419, .042);
    face.add('round', glass, 0, .738, .312, .189, .188, .038);
    face.add('round', gold, .069, .452, .348, .04);
    face.add('drum', ink, 0, 1.328, .34, .531, .067, .531, Math.PI / 2);
    face.add('round', '#fffbe2', 0, 1.328, .378, .458, .458, .04);
    for (let tick = 0; tick < 12; tick++) {
      const a = tick * Math.PI / 6;
      face.add('box', ink, Math.sin(a) * .186, 1.328 + Math.cos(a) * .186, .402, .018, .035, .01, 0, 0, -a);
    }
    face.add('box', ink, -.045, 1.374, .411, .03, .148, .02, 0, 0, .749);
    face.add('box', ink, .068, 1.376, .411, .181, .025, .02, 0, 0, .609);
    face.add('round', '#ce4530', 0, 1.329, .434, .048);
    town.place(face, 0, 0, 0, i * Math.PI / 2);
  }
  return town;
}

/** 输入招牌颜色，返回临海摊位的遮阳篷、柜台和水果。 */
export function market(color: string): Models {
  const stall = new Models();
  stall.add('soft', '#b7683d', 0, .116, 0, .604, .232, .32);
  stall.add('box', '#ffe2a8', 0, .245, .018, .676, .051, .435);
  for (const side of [-1,1]) stall.add('drum', wood, side * .269, .437, -.091, .042, .427);
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * .111;
    stall.add('soft', i % 2 ? cream : color, x, .616, 0, .113, .103, .539, .295);
    stall.add('soft', i % 2 ? cream : color, x, .536, .231, .111, .134, .092);
    stall.add('stud', i % 2 ? cream : color, x, .665, .062, .078, .037, .078, .295);
    if (i !== 3) stall.add('round', i < 3 ? '#ef473d' : gold, x * .79, .313, .08, .093);
  }
  return stall;
}

// 座舱分布、尺寸与转轴方向由建模和碰撞共同使用。
export const wheelRim = { count: 8, radius: .653, cabin: .129, depth: .1595, yaw: -.541 };

/** 输入半径，返回游乐区轴心和比例，用于对齐支架、轮盘与座舱接触点。 */
export function wheelSite(radius: number) {
  const scale = Math.min(1.37, radius * .264);
  return { x: radius * .67, y: -.04 + .9 * scale, z: radius * .345, scale, yaw: wheelRim.yaw };
}

/** 输入风车等级，返回轮轴距地高度。 */
export function millHeight(level: number): number { return .32 + level * .13; }

/** 无入参，以风车轮轴为中心构造可旋转的四片帆叶。 */
export function sails(): Models {
  const blades = new Models();
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 2 * i, x = Math.cos(angle), y = Math.sin(angle);
    blades.add('box', wood, x * .198, y * .198, 0, .396, .033, .029, 0, 0, angle);
    blades.add('brick', cream, x * .243 - y * .057, y * .243 + x * .057, 0, .281, .049, .102, Math.PI / 2, angle);
    blades.add('box', '#f65b40', x * .344 - y * .057, y * .344 + x * .057, 0, .049, .103, .028, 0, 0, angle);
  }
  blades.add('stud', gold, 0, 0, .035, .15, .06, .15, Math.PI / 2);
  return blades;
}

/** 输入岛屿、半径、码头角度和建筑姿态，沿曲线从桥头铺到门前，返回踏石中心供花草避让。 */
function gardenPath(town: Models, r: number, angle: number, lot: ReturnType<typeof roofSites>[number]) {
  const stones = [];
  const x = Math.sin(angle) * .85 * r, z = Math.cos(angle) * .85 * r;
  const endX = lot.x + Math.sin(lot.yaw) * .59 * lot.scale, endZ = lot.z + Math.cos(lot.yaw) * .59 * lot.scale;
  const bendX = .42 * x + .2 * endX, bendZ = .42 * z + .2 * endZ;
  const length = Math.hypot(endX - x, endZ - z), steps = Math.ceil(length / Math.min(.33, r * .116));
  for (let i = 0; i < steps; i++) {
    const t = (i + .5) / steps, u = 1 - t;
    const px = x * u * u + bendX * 2 * t * u + endX * t * t, pz = z * u * u + bendZ * 2 * t * u + endZ * t * t;
    stones.push({ x: px, z: pz });
    const yaw = Math.atan2((bendX - x) * u + (endX - bendX) * t, (bendZ - z) * u + (endZ - bendZ) * t);
    town.add('soft', i % 2 ? '#f2cf96' : '#ffe8b8', px, grassY - .021, pz,
      Math.min(.417, .15 * r) * (i % 2 ? 1 : .87), .047, .87 * length / steps, 0, yaw + .067 * Math.cos(i * 3));
  }
  return stones;
}

/** 输入海岛、半径与需让出的位置，拼装岛岸。传入花位列表时记录蝴蝶能停靠的花心，无返回值。 */
export function islandBase(town: Models, radius: number, occupied: (x: number, z: number) => boolean, flowers?: { x: number; z: number }[]): void {
  const n = Math.round(5.6 + radius * 2), unit = radius / n;
  const greens = ['#83cc40', '#8bd33f', '#93d74b', '#86ce3c'];
  for (let row = -n; row < n; row++) {
    const z = (row + .5) * unit, edge = Math.round(Math.sqrt(n * n - (row + .5) ** 2));
    // 草地下面看不到的两层用一条实心芯板承托，保留岸边露出的每块彩砖。
    town.add('box', '#966332', 0, -.347, z, (2 * edge - .2) * unit, .33, .96 * unit);
    // 同一排相邻砖的长短不同，浅色沙岸在水面上多露出半粒。
    for (let col = -edge; col < edge;) {
      const key = (row + n) * 13 + (col + n) * 7;
      const count = Math.min(edge - col, 2 + key % 3), width = count * unit;
      const x = (col + count / 2) * unit;
      const l = col === -edge ? unit * .28 : 0, r = col + count === edge ? unit * .28 : 0;
      const coast = Math.abs(z) > radius - unit ? Math.sign(z) * unit * .23 : 0;
      if (Math.hypot(Math.abs(x) + width / 2, Math.abs(z) + unit / 2) >= radius - unit) {
        town.add('soft', key % 3 ? '#c47136' : '#b46134', x, -.439, z, width, .221, unit);
        town.add('soft', key % 2 ? '#ffcc62' : '#ffdc87', x + (r - l) / 2, -.254, z + coast / 2,
          width + l + r, .156, unit + Math.abs(coast));
      }
      const color = greens[key % greens.length];
      town.add('soft', color, x, grassY - .065, z, width, .13, unit);
      // 花叶印在单块光面砖内，略低于骰子的贴地阴影，岛心仍是一整片可滚动的草地。
      const stamp = key % 17, distance = Math.hypot(x, z) / radius;
      if (stamp < 5 && distance > .105 && distance < .475) {
        const flower = stamp < 2, stem = flower ? x + unit * .34 : x;
        for (const side of [-1, 1]) town.add('box', side < 0 ? '#62b538' : '#71bd35',
          stem + side * unit * .139, grassY, z, unit * .148, .002, unit * .394, 0, -.56 * side);
        if (flower) {
          const dx = x - unit * .228, petal = stamp ? '#fff6c1' : '#ffdb49';
          flowers?.push({ x: dx, z });
          for (let j = 0; j < 2; j++) town.add('box', petal, dx, grassY, z, unit * .65, .003,
            unit * .24, 0, j * Math.PI / 2 + .31);
          town.add('box', '#ffa632', dx, grassY, z, unit * .233, .004, unit * .233, 0, .31);
        }
      }
      for (let i = 0; i < count; i++) {
        const dx = (col + i + .5) * unit;
        if (occupied(dx, z)) continue;
        town.add('stud', color, dx, grassY + .087 * unit, z, unit * .59, unit * .18, unit * .59);
      }
      col += count;
    }
  }
}

/** 输入棋盘宽深及可选的花位列表，返回海港、拼装岛岸与地标周围的固定布景。 */
export function harbor(width: number, depth: number, flowers?: { x: number; z: number }[]): Models {
  const town = new Models();
  const r = Math.min(width, depth) / 2 - 1.63;
  const site = wheelSite(r);
  const sites = roofSites(r);
  const stones = sites.flatMap((lot, i) => gardenPath(town, r, i * Math.PI / 2, lot));
  /** 输入植株中心和冠幅余量，返回是否会遮住人行踏石。 */
  const onPath = (x: number, z: number, margin: number) =>
    stones.some(stone => Math.hypot(x - stone.x, z - stone.z) < Math.min(.23, .085 * r) + margin);
  // 投掷区使用平滑封板，和草地共面。骰子翻滚、阴影和落地点仍共用 grassY。
  islandBase(town, r, (x, z) => Math.hypot(x, z) < .62 * r || onPath(x, z, .08)
    || sites.some(lot => Math.hypot(x - lot.x, z - lot.z) < .61 * lot.scale)
    || Math.hypot(x - site.x, z - site.z) < .57 * site.scale, flowers);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    town.place(pier(r, (i % 2 ? width : depth) / 2 - 1.014), 0, 0, 0, a);
    // 树和摊位留在岸边，给各栋房子的坡面、靠岸的轮舱和码头入口让出净空。
    const count = Math.max(6, Math.floor(2.47 * r));
    for (let j = 1; j < count; j++) {
      const phi = j / count * Math.PI / 2, angle = phi + a;
      const rho = r * (.793 + .092 * Math.sin(j * 4.3 + i * 1.39));
      const x = Math.cos(angle) * rho, z = Math.sin(angle) * rho;
      if (j % 2 === 0) town.add('peg', j % 4 ? '#e5b979' : '#a89d8d', x * r * 1.01 / rho, -.391, z * r * 1.01 / rho, .288, .279, .288);
      if (Math.min(Math.abs(x), Math.abs(z)) < .379 || onPath(x, z, .164)) continue;
      if (Math.hypot(x - site.x, z - site.z) < .84 * site.scale + .225) continue;
      if (sites.some(lot => Math.hypot(x - lot.x, z - lot.z) < .857 * lot.scale + .215)) continue;
      const h = Math.min(.37 * r, .558 + (j % 4) * .126);
      if (j % 4 === 2 && r > 3) town.place(market(roofs[(j + i) % 4]), x, grassY, z, -Math.PI / 2 - angle);
      else if ((j + i) % 3 === 1) town.pine(x, grassY, z, h);
      else town.tree(x, grassY, z, h, ['#219a6b', '#74b83a', '#ff92a4'][(i + j) % 3]);
      if (j % 3 !== 1 && !onPath(x * .868, z * .868, .136)) town.flowers(x * .868, grassY, z * .868, j % 2 ? '#ef473d' : gold);
    }
  }
  const base = new Models();
  base.add('soft', '#da8a52', 0, .037, 0, 1.212, .119, .552);
  for (const side of [-1, 1]) base.add('brick', gold, side * .467, .112, 0, .507, .082, .227, 0, Math.PI / 2);
  for (const side of [-1, 1]) {
    for (const edge of [-1, 1]) base.add('box', '#1a8597', side * .161, .477, edge * .142, .072, .891, .076, 0, 0, side * .37);
  }
  town.place(base, site.x, -.04, site.z, site.yaw, site.scale);
  return town;
}

/** 无入参，返回以轮心为原点的摩天轮骨架和八个球舱。 */
export function wheel(): Models {
  const model = new Models();
  for (const side of [-1, 1]) model.add('hoop', '#f3fbeb', 0, 0, side * .07, 1.395, 1.395, .39);
  const { count, radius, cabin, depth } = wheelRim;
  for (let i = 0; i < count; i++) {
    const a = 2 * Math.PI * i / count;
    const x = Math.cos(a), y = Math.sin(a);
    model.add('box', '#e76335', x * .317, y * .317, 0, .668, .039, .094, 0, 0, a);
    model.add('round', [gold,'#e9483e','#20abb9','#f78b93'][i % 4], x * radius, y * radius, 0, 2 * cabin, 2 * cabin, 2 * depth);
    model.add('stud', glass, x * radius, y * radius, .146, .15, .063, .15, Math.PI / 2);
    model.add('stud', cream, x * .409, y * .409, .057, .076, .042, .076, Math.PI / 2);
  }
  model.add('drum', gold, 0, 0, 0, .302, .429, .302, Math.PI / 2);
  model.add('stud', '#ff6145', 0, 0, .228, .2, .074, .2, Math.PI / 2);
  return model;
}

// 每个面的中心法线从正面旋转到的位置。对面相加等于七，出手前按轨迹确定朝上的一面。
export const dieFaces = [[0,0], [-1,0], [0,1], [0,-1], [1,0], [0,2]];

/** 输入是否为机会地标，返回六面成对、点窝与表面贴合的圆角骰子。 */
export function dieModel(landmark = false): Models {
  const die = new Models();
  die.add('dice', landmark ? '#8b51da' : '#fbf6e9', 0, 0, 0, 1);
  dieFaces.forEach(([pitch, yaw], i) => {
    const face = new Models(), n = i + 1;
    // 各面的点数板像嵌入圆角骨架的一片薄砖。沿用骰体原尺寸和旋转轴，六面使用相同厚度。
    face.add('soft', landmark ? '#6035a2' : '#dfcba6', 0, 0, .495, .766, .766, .015);
    face.add('soft', landmark ? '#9661e5' : '#fffaf0', 0, 0, .498, .741, .741, .014);
    const dots = n % 2 ? [[0,0]] : [];
    if (n > 1) dots.push([-1,1], [1,-1]);
    if (n > 3) dots.push([-1,-1], [1,1]);
    if (n === 6) dots.push([-1,0], [1,0]);
    for (const [u, v] of dots) {
      const d = n === 1 ? .287 : .173;
      const rim = landmark ? '#633da4' : '#c2ab8e';
      const color = landmark ? cream : n === 1 || n === 4 ? '#d72e23' : '#183745';
      face.add('dot', rim, u * .247, v * .247, .506, d + .033);
      face.add('stud', color, u * .247, v * .247, .507, d, .018, d, Math.PI / 2);
    }
    die.place(face, 0, 0, 0, yaw * Math.PI / 2, 1, pitch * Math.PI / 2);
  });
  return die;
}

// 原头像仍用于席位、聊天与棋子像章。其他形象搭配 13 种小动物和 5 种头饰，换色不换伙伴。
const partners = ['red_fox','penguin','beagle','frog','panda','owl','shiba','otter','cat','cow_cat','british_shorthair','orange_tabby','dragon'];
const paired = AVATARS.filter(a => a.category !== 'animal'
  && !['explorer','detective','robot','pirate','wizard','chef','astronaut','elf'].includes(a.id));

/** 输入伙伴头部、形象索引及玩家配色，为棋子装上专属配饰，无返回值。 */
function adorn(head: Models, index: number, color: string): void {
  switch (index % 5) {
    case 0:
      head.add('drum', gold, 0, .263, 0, .29, .081);
      for (const side of [-1, 0, 1]) {
        head.add('cone', gold, side * .104, .331, .053, .11, .137, .098, 0, 0, -side * .291);
        head.add('round', '#ffe789', side * .127, .397, .053, .046);
      }
      head.add('leaf', '#f4476d', 0, .283, .147, .081, .086, .061);
      break;
    case 1:
      head.add('hoop', ink, 0, .014, -.026, .681, .604, .567);
      for (const side of [-1, 1]) {
        head.add('round', '#30334e', side * .31, -.018, -.014, .142, .251, .252);
        head.add('round', color, side * .349, -.018, -.014, .093, .204, .204);
        head.add('round', '#57f8ed', side * .383, -.018, -.014, .035, .102, .107);
      }
      break;
    case 2:
      head.add('round', '#146563', -.019, .238, .012, .345, .144, .359);
      head.add('round', '#23897e', -.044, .303, .006, .407, .156, .382, 0, 0, .19);
      head.add('round', gold, -.098, .291, .187, .075);
      head.add('drum', '#0d6266', -.03, .392, 0, .042, .063);
      break;
    case 3:
      for (const side of [-1, 1]) {
        head.add('soft', '#f05376', .09 + side * .076, .232 - .028 * side, .172, .143, .143, .062, 0, 0, -.39);
        head.add('soft', '#ffd6b6', .09 + side * .056, .232 - .023 * side, .202, .071, .019, .014, 0, 0, -.39);
      }
      head.add('round', gold, .09, .232, .209, .095);
      break;
    case 4:
      head.add('round', '#ede1c7', 0, .235, 0, .309, .097, .285);
      head.add('drum', color, 0, .258, 0, .334, .042);
      for (const side of [-1, 1]) head.add('leaf', side < 0 ? '#71cd56' : '#45954a', side * .068, .329, 0, .115, .227, .093, 0, 0, -side * .994);
      head.add('round', '#ff813a', 0, .331, .015, .122);
  }
}

/** 输入玩家颜色、形象、共用几何与材质、公开行动状态，返回底座、腰轴、双臂与独立眼睑。 */
export function mascot(color: string, avatar: string | undefined, shapes: ReturnType<typeof primitives>, material: Material,
  pose: 'showcase' | 'free' | 'bound' | 'rest' | 'jailed') {
  const showcase = pose === 'showcase';
  avatar ??= '';
  const pawn = new Models(), head = new Models(), eyes = new Models(), sleeve = new Models();
  const partner = paired.findIndex(a => a.id === avatar);
  if (partner >= 0) avatar = partners[partner % partners.length];
  const animal = AVATARS.find(a => a.id === avatar)?.category === 'animal';
  const traveler = !animal && avatar !== 'robot';
  const hair = avatar === 'explorer' ? '#f1a030' : avatar === 'wizard' ? '#866cb7' : avatar === 'elf' ? '#a5dd90'
    : avatar === 'astronaut' ? '#586292' : '#633f3b';
  const bunny = avatar === 'bunny', panda = avatar.includes('panda'), robot = avatar === 'robot';
  const penguin = avatar === 'penguin', frog = avatar === 'frog', bird = penguin || avatar === 'owl';
  const puppy = avatar === 'beagle', dragon = avatar === 'dragon', otter = avatar === 'otter';
  const fur = panda || penguin ? '#253348' : frog ? '#7fc93e' : robot ? '#7aa5bd'
    : dragon ? '#53c3af' : puppy || otter ? '#c68550' : avatar === 'elf' ? '#a3e6b7'
    : ['red_fox', 'orange_tabby', 'shiba'].includes(avatar) ? '#f2913d'
    : ['british_shorthair', 'owl'].includes(avatar) ? '#9990a2' : cream;
  const eye = '#232c3e';
  // 棋托下沿是模型唯一的零高度。鞋子和棋托不参加呼吸、点头或展台入场动作。
  const stand = new Models();
  stand.add('soft', '#67442f', 0, .015, 0, .493, .03, .432);
  stand.add('soft', color, 0, .061, 0, .542, .078, .473);
  stand.add('soft', '#ffcb48', 0, .041, 0, .546, .017, .478);
  stand.add('soft', '#ffedb2', 0, .101, 0, .531, .029, .46);
  for (const side of [-1, 1]) stand.add('stud', '#e4ab45', side * .175, .127, -.144, .107, .03, .107);
  pawn.add('cap', panda || bird ? ink : fur, 0, .296, 0, .355, .279, .303);
  pawn.add('cap', cream, 0, .283, .137, .202, .204, .075);
  pawn.add('soft', color, 0, .404, 0, .438, .109, .398);
  pawn.add('soft', color, .133, .351, .186, .091, .26, .064, 0, .25, .269);
  for (const i of [0, 1]) pawn.add('soft', cream, .153 - i * .006, .251 + i * .023, .186, .094, .013, .067, 0, .25, .269);
  pawn.add('stud', gold, -.054, .397, .205, .075, .034, .075, Math.PI / 2);
  head.add('cap', traveler ? '#ffdab1' : panda ? cream : fur, 0, 0, 0, .589, .49, .484);
  // 头顶保留拼接点，带帽的人偶由帽檐遮住卡口。
  if (animal && !dragon) head.add('stud', panda ? cream : fur, 0, .268, -.008, .171, .059, .171);
  if (traveler) {
    head.add('cap', hair, 0, .026, -.1, .622, .523, .394);
    head.add('cap', hair, 0, .216, .017, .625, .157, .472);
    for (const side of [-1, 1]) {
      head.add('stud', '#ffbf94', side * .298, -.046, .078, .108, .067, .108, 0, 0, Math.PI / 2);
      head.add('cap', hair, side * .256, .083, .144, .093, .207, .171);
    }
    for (const i of [-2,-1,0,1,2]) head.add('cap', hair, i * .099, .179 + (i % 2) * .013,
      .211 - i * i * .006, .104, i === 0 ? .167 : .136, .112);
    pawn.add('brick', '#a0542f', 0, .294, -.159, .313, .23, .164);
    pawn.add('soft', '#d68b40', 0, .326, -.237, .32, .135, .067);
    pawn.add('soft', gold, 0, .282, -.276, .059, .063, .029);
    for (const side of [-1, 1]) pawn.add('round', wood, .139 * side, .32, .112, .046, .205, .087, .189);
    sleeve.add('cap', '#ffd4a9', .066, -.137, .033, .112, .111, .119);
  }
  if (bird) head.add('cap', cream, 0, -.032, .215, .502, .345, .157);
  if (robot) {
    head.add('soft', '#d8edef', 0, 0, .215, .586, .414, .143);
    head.add('soft', ink, 0, 0, .218, .536, .364, .156);
    head.add('drum', ink, 0, .339, 0, .036, .14);
    head.add('round', color, 0, .421, 0, .114);
    head.add('round', '#fffee5', -.015, .438, .046, .029);
    for (const i of [-1, 0, 1]) head.add('soft', ink, i * .081, .001, -.268, .034, .144, .011);
    for (const side of [-1,1]) head.add('soft', '#6ff6d5', side * .021, -.072, .299, .05, .016, .013, 0, 0, .35 * side);
  }
  const muzzle = puppy || otter || dragon || avatar === 'shiba' || avatar === 'red_fox';
  if (muzzle) {
    head.add('cap', cream, 0, -.093, .221, .365, .152, .134);
  }
  if (puppy) head.add('cap', cream, 0, .093, .231, .088, .295, .057);
  if (avatar === 'cow_cat') head.add('cap', ink, -.149, .167, .169, .233, .159, .151);
  if (avatar === 'orange_tabby' || avatar === 'british_shorthair') {
    for (const i of [-1,0,1]) head.add('cap', avatar === 'orange_tabby' ? '#bb5e2f' : '#69647e', i * .075, .182, .22, .042, .116, .062, -.27);
  }
  if (dragon) for (let i = 0; i < 3; i++) head.add('cone', '#f98556', 0, .272 - i * .041, -.078 * i, .111, .192, .108, -.29);
  for (const side of [-1, 1]) {
    if (puppy) {
      head.add('cap', '#64382b', .289 * side, .007, .018, .144, .424, .211, 0, 0, side * .191);
    } else if (otter || dragon) {
      head.add('cap', fur, .212 * side, .242, 0, .155, .155, .132);
      head.add('stud', '#ffc38f', .212 * side, .276, .064, .081, .031, .081, Math.PI / 2);
      if (dragon) head.add('cone', gold, .151 * side, .242, 0, .126, .22, .13, 0, 0, -.356 * side);
    } else if (frog || panda || robot) {
      head.add('round', frog ? fur : robot ? color : eye, .207 * side, robot ? 0 : .199, 0, .213);
      if (panda) head.add('round', eye, .116 * side, .021, .227, .154, .168, .091, 0, 0, .58 * side);
      if (frog) head.add('round', '#97de54', .208 * side, .222, .022, .163);
    } else if (avatar === 'owl') {
      head.add('cone', '#705c72', .196 * side, .205, -.031, .196, .247, .178, 0, 0, side * -.425);
      head.add('hoop', gold, .117 * side, .032, .284, .238, .224, .18);
    } else if (animal && !bird) {
      const h = bunny ? .461 : avatar === 'red_fox' ? .36 : .227, y = bunny ? .292 : .204;
      const ear = avatar === 'red_fox' || avatar === 'cow_cat' ? ink : fur;
      if (bunny) {
        head.add('cap', ear, .17 * side, y + .028, 0, .157, h, .144, 0, 0, -.138 * side);
        head.add('cap', '#ffad9e', .174 * side, y + .063, .068, .081, h * .595, .052, 0, 0, -.138 * side);
      } else {
        head.add('roof', ear, .192 * side, y + .027, 0, .209, h, .18, 0, 0, -.221 * side);
        head.add('roof', '#ffb0a4', .192 * side, y + .033, .051, .12, h * .67, .096, 0, 0, -.221 * side);
      }
    }
    const ex = .112 * side, ez = robot || bird ? .302 : panda ? .286 : .249;
    if (avatar === 'detective') head.add('hoop', ink, ex, .018, ez + .023, .201, .19, .122);
    if (avatar === 'pirate' && side === -1) head.add('round', ink, ex, .022, ez, .181, .154, .078);
    else {
      eyes.add('round', robot ? '#67f5ec' : eye, ex, 0, ez, .081, .105, .06);
      eyes.add('round', '#ffffff', ex - .012, .023, ez + .024, .029);
      if (showcase) eyes.add('round', robot ? '#fffdf6' : '#a7c9e5', ex + .011, -.022, ez + .025, .014);
    }
    if (!robot) head.add('cap', '#ff927e', .18 * side, -.054, bird ? .291 : .244, .071, .036, .017);
    if (['cat', 'orange_tabby', 'cow_cat', 'british_shorthair', 'bunny'].includes(avatar)) {
      for (const i of [0,1]) head.add('soft', '#694b44', .106 * side, -.058 - i * .031, .245, .058, .012, .011, 0, 0, -.16 * i * side);
    }
    stand.add('soft', '#76452e', .106 * side, .128, .066, .163, .031, .241);
    stand.add('cap', penguin ? gold : color, .106 * side, .167, .071, .162, .09, .24);
  }
  sleeve.add('cap', fur, .041, -.082, -.01, .119, .2, .142, 0, 0, .416);
  sleeve.add('stud', color, .079, -.02, -.012, .091, .032, .091, 0, 0, -Math.PI / 2);
  if (!robot) {
    if (!bird && animal) pawn.add('cap', fur, -.179, .231, -.128, .147);
    if (animal) head.add('cap', bird ? '#ff9618' : eye, 0, -.039, bird ? .315 : muzzle ? .29 : .25, bird ? .098 : .054, .042, .054);
    if (!bird) for (const side of [-1, 1]) head.add('box', eye, .019 * side, -.078, muzzle ? .29 : .246, .049, .013, .015, 0, 0, .5 * side);
  }
  if (avatar === 'explorer' || avatar === 'detective') {
    head.add('cap', '#d69a55', 0, .184, .028, .69, .048, .558);
    head.add('cap', '#ffcc75', 0, .276, 0, .579, .185, .512);
    head.add('soft', wood, 0, .239, 0, .593, .052, .521);
    for (const side of [-1, 1]) head.add('stud', '#ffcc75', .131 * side, .389, 0, .141, .049, .141);
    if (avatar === 'explorer') {
      head.add('box', wood, 0, .255, .254, .158, .035, .06);
      for (const side of [-1, 1]) {
        head.add('stud', '#167381', side * .105, .269, .281, .166, .054, .146, Math.PI / 2);
        head.add('hoop', gold, side * .105, .269, .302, .189, .169, .236);
        head.add('round', '#c9ffff', side * .105 - .022, .296, .31, .06, .021, .01, 0, 0, .473);
      }
    } else head.add('round', gold, 0, .239, .25, .079);
  } else if (avatar === 'wizard') {
    head.add('cap', '#6e4fae', 0, .186, 0, .716, .053, .604);
    head.add('soft', '#8051c8', 0, .267, 0, .548, .14, .498);
    head.add('plate', '#7643ab', .038, .401, 0, .347, .138);
    head.add('peg', '#9762cf', .091, .53, 0, .179, .136);
    head.add('stud', gold, .091, .625, 0, .116, .053, .116);
  } else if (avatar === 'chef') {
    head.add('soft', cream, 0, .229, 0, .556, .118, .485);
    for (const i of [-1,0,1]) head.add('brick', '#fffdf0', i * .178, .356 - .039 * Math.abs(i), 0, .407, .18, .178, 0, Math.PI / 2);
  } else if (avatar === 'astronaut') {
    head.add('cap', cream, 0, .037, -.117, .704, .665, .575);
    head.add('hoop', '#4074a1', 0, 0, .114, .645, .571, .615);
    for (const side of [-1,1]) head.add('round', color, .346 * side, .02, -.017, .107, .213, .214);
  } else if (avatar === 'pirate') {
    head.add('cap', '#e45645', 0, .244, -.01, .576, .226, .514);
    head.add('soft', '#b0362d', 0, .174, 0, .636, .082, .536);
    head.add('round', gold, .24, .167, .134, .103);
  } else if (avatar === 'elf' || avatar === 'giant_panda') {
    for (const side of [-1,1]) head.add('leaf', side === 1 ? '#4aaf53' : '#97d242', side * .055, .327, 0, .107, .207, .093, 0, 0, -.86 * side);
  } else if (bunny) {
    for (let i = 0; i < 5; i++) head.add('round', color, .159 + .052 * Math.sin(i * 1.257), .231 + .052 * Math.cos(i * 1.257), .143, .074);
    head.add('round', gold, .159, .231, .164, .067);
  }
  if (partner >= 0) adorn(head, partner, color);
  // 限制移动的效果附在棋子上。环绕躯干的藤条和锁扣随着朝向旋转，始终露出五官。
  if (pose === 'bound') {
    for (const side of [-1, 1]) {
      pawn.add('hoop', '#2672ed', 0, .277, 0, .823, .695, .436, Math.PI / 2, .298 * side);
      pawn.add('hoop', '#72edff', 0, .304, 0, .824, .722, .265, Math.PI / 2, .298 * side);
      pawn.add('leaf', '#2972d9', side * .335, .386, .085, .114, .215, .134, -.45, 0, -.49 * side);
      pawn.add('leaf', '#83faff', side * .303, .315, .18, .081, .16, .098, .43, 0, .56 * side);
    }
  } else if (pose === 'jailed') {
    pawn.add('hoop', ink, 0, .218, 0, .702, .68, .509, Math.PI / 2);
    pawn.add('hoop', ink, 0, .301, .31, .143, .144, .19);
    pawn.add('soft', gold, 0, .193, .309, .224, .167, .087);
    pawn.add('drum', wood, 0, .196, .357, .049, .014, .049, Math.PI / 2);
  } else if (pose === 'rest') {
    for (const side of [-1, 1]) head.add('soft', ink, .387, .215 + side * .07, 0, .141, .033, .037);
    head.add('soft', ink, .387, .215, 0, .035, .173, .037, 0, 0, -.623);
  }
  // 头部单独仰起，保留平稳站立的底座，让俯视镜头下仍然看得清表情。
  const pitch = showcase ? -.175 : -.4;
  pawn.place(head, 0, .659, 0, 0, 1, pitch);
  const model = stand.group(shapes, material, showcase);
  const torso = pawn.group(shapes, material, showcase);
  const lids = eyes.group(shapes, material, false);
  lids.userData.asleep = pose === 'rest';
  lids.rotation.x = pitch;
  lids.position.set(0, .659, 0);
  lids.translateY(.017);
  const hand = sleeve.group(shapes, material, showcase), left = sleeve.group(shapes, material, showcase);
  hand.position.set(.17, .385, .07);
  left.position.set(-.17, .385, .07);
  left.scale.x = -1;
  torso.add(lids, hand, left);
  // 腰轴与鞋面相连。转身、起跳和弯腰都保留每个部件的刚性，手牌仍从掌心飞出。
  const body = new Group(), waist = .184;
  torso.position.y = -waist;
  body.position.y = waist;
  body.add(torso);
  model.add(body);
  return { model, body, eyes: lids, hand, left, waist };
}

/** 输入模型组，释放实例缓冲，保留各组共享的形状和材质，无返回值。 */
export function release(group: Group): void {
  group.removeFromParent();
  group.traverse(part => { if (part instanceof InstancedMesh) part.dispose(); });
}
