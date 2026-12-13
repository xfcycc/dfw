import { BoxGeometry, CircleGeometry, Color, CylinderGeometry, DodecahedronGeometry, Group, InstancedMesh, Matrix4, type Material, type MeshLambertMaterial, Object3D, SphereGeometry, TorusGeometry, type BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { ActivityKind, Tile } from '../../shared/types';
import { AVATARS } from '../../shared/avatars';

const cream = '#fff2d7', gold = '#ffbe2d', wood = '#985038', ink = '#2b4255', glass = '#5bc6db';
export const roofs = ['#ed5543', '#168a99', '#476ac1', '#dc6487'];
const grass = ['#a6dc68', '#70d9b7', '#a9c6fb', '#ffc493'];

/** 无入参，创建单个场景共用的基础几何体，随渲染器统一释放。 */
export function primitives() {
  return {
    box: new BoxGeometry(), soft: new RoundedBoxGeometry(1, 1, 1, 1, .12),
    round: new SphereGeometry(.5, 16, 10), leaf: new DodecahedronGeometry(.5),
    dice: new RoundedBoxGeometry(1, 1, 1, 4, .142), dot: new CircleGeometry(.5, 28),
    drum: new CylinderGeometry(.5, .5, 1, 16), rim: new CylinderGeometry(.5, .5, 1, 40),
    cone: new CylinderGeometry(.025, .5, 1, 10),
    sector: new CylinderGeometry(.022, .5, 1, 3, 1, true, 0, Math.PI / 4),
    roof: new CylinderGeometry(0, .71, 1, 4).rotateY(Math.PI / 4),
    hoop: new TorusGeometry(.44, .06, 6, 24), taper: new CylinderGeometry(.32, .5, 1, 12),
  };
}
export type Shape = keyof ReturnType<typeof primitives>;
export const storey = .255;
/** 普通住宅的实际模型层数、已搭好层数和临时吊起屋顶的高度。 */
export interface Construction { levels: number; built: number; lift: number }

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
    for (const parts of this.batches.values()) for (const { matrix } of parts) {
      const m = matrix.elements;
      top = Math.max(top, m[13] + .5 * (Math.abs(m[1]) + Math.abs(m[5]) + Math.abs(m[9])));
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
      change?: { stretch?: number; split?: number; build?: Construction; hinge?: Matrix4 }) => {
      const { stretch = 1, split = 0, build, hinge } = change ?? {};
      base.makeRotationY(yaw).scale(this.part.scale.set(size, size * stretch, size)).setPosition(left, lift, depth);
      if (hinge) base.multiply(hinge);
      for (const { shape, parts, first } of ranges) {
        const mesh = this.meshes.get(shape)!;
        parts.forEach((part, i) => {
          result.multiplyMatrices(base, part.matrix);
          if (build) {
            // 屋顶和烟囱一起吊起。每层的墙、窗台和外檐从各自的楼板长出，原有楼层不缩放。
            const y = part.matrix.elements[13];
            if (y >= build.levels * storey - .001) {
              result.elements[13] += (build.lift + storey * (build.built - build.levels)) * size;
            } else {
              const level = Math.floor(y / storey);
              const k = Math.max(.001, Math.min(1, build.built - level));
              result.elements[13] -= (1 - k) * (y - storey * level) * size;
              result.elements[5] *= k;
            }
          }
          if (split) {
            // 真实的门窗、屋瓦和墙体从各自原位分离，越高的楼层位移越大。
            const h = part.matrix.elements[13], delta = split * size * (.12 + h * .48);
            result.elements[12] += Math.sin(i * 2.4 + h) * delta;
            result.elements[13] += delta * (.3 + i % 3 * .23);
            result.elements[14] += Math.cos(i * 2.4 + h) * delta;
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

  /** 输入树根、树高和树冠颜色，添加错落的枝叶和树荫，无返回值。 */
  tree(x: number, y: number, z: number, h: number, color = '#268d60'): void {
    this.add('drum', wood, x, y + h * .27, z, h * .135, h * .54);
    this.add('leaf', color, x, y + h * .65, z, h * .77, h * .83);
    this.add('leaf', color, x + .16 * h, y + .64 * h, z + .16 * h, h * .45, h * .57);
    this.add('leaf', color === '#ff92a4' ? '#ffbaab' : '#95cc40', x - .09 * h, y + .85 * h, z + .07 * h, h * .5, h * .4);
  }

  /** 输入底部坐标和树高，由两层枝叶组成海松，无返回值。 */
  pine(x: number, y: number, z: number, h: number): void {
    this.add('drum', wood, x, y + .21 * h, z, h * .115, .44 * h);
    this.add('cone', '#13745a', x, y + h * .49, z, h * .62, h * .58);
    this.add('cone', '#32aa71', x, y + h * .78, z, h * .5, h * .57);
  }

  /** 输入地面坐标和花色，添加一小丛花草，无返回值。 */
  flowers(x: number, y: number, z: number, tint: string): void {
    this.add('leaf', '#459b4b', x, y + .055, z, .23, .19, .17);
    this.add('leaf', '#80bc3d', x + .09, y + .047, z + .04, .18, .14, .16);
    this.add('round', tint, x, y + .135, z + .025, .078);
    this.add('round', cream, x + .102, y + .112, z + .04, .064);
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
      this.add('roof', accent, x, .235, z, .68, .4, .53);
      this.add('roof', cream, x, .21, z + .11, .33, .35, .36);
      this.add('roof', wood, x, .183, z + .128, .24, .29, .35);
      this.add('box', '#ffe5a4', x, .055, z + .29, .24, .055, .16);
    } else if (tile.id % 5 === 0) {
      this.add('drum', wood, dx, .202, z - .08, .029, .4);
      this.add('cone', accent, dx, .46, z - .08, .47, .16);
      this.add('round', cream, dx, .551, z - .08, .055);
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
    for (let i = 0; i < 2; i++) this.add('drum', '#fff0cb', x + side * (.16 + .128 * i), .009, z + .26 - .055 * i, .088 + .03 * i, .018);
  }

  /** 输入房屋中心、地面、层数及屋顶颜色，添加分层檐口、门窗与烟囱，无返回值。 */
  cottage(x: number, y: number, z: number, level: number, roof: string): void {
    const top = y + storey * level;
    for (let i = 0; i < level; i++) {
      const base = y + i * storey;
      this.add('soft', cream, x, base + storey / 2, z, .52, storey, .44);
      this.add('box', wood, x, base + .015, z, .54, .03, .46);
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
    this.add('roof', roof, x, top + .127, z, .65, .28, .57);
    this.add('box', roof, x, top, z, .65, .046, .57);
    this.add('box', wood, x + .16, top + .16, z - .08, .08, .24, .09);
    this.add('box', '#e79962', x + .16, top + .296, z - .08, .105, .046, .114);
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
          this.add('round', glass, dx, .22, z, .23, .39, .58);
          for (const band of [-.175, 0, .175]) this.add('hoop', cream, dx, .229, z + band, .257, .424, .19);
          this.add('box', '#d7f8e9', dx, .414, z, .032, .021, .34);
          this.add('soft', '#255a5c', dx, .146, z + .288, .127, .231, .021);
          this.add('box', '#91fafa', dx, .174, z + .304, .084, .115, .018);
          this.flowers(dx, .032, z + .346, i % 2 ? '#ff5845' : '#ffcd22');
        }
      } else if (tile.buildingSeries === 'windmill') {
        const h = millHeight(level);
        this.add('taper', cream, x, h / 2, z, .43, h);
        this.add('box', wood, x, .121, z + .184, .11, .24, .04);
        this.add('drum', roof, x, .029, z, .453, .058);
        for (let i = 1; i <= level; i++) {
          const y = .161 + (i - 1) * .165;
          for (const side of [-1, 1]) this.add('soft', ink, x + side * (.214 - y * .078 / h), y, z, .042, .108, .073);
        }
        this.add('drum', wood, x, h, z, .412, .049);
        this.add('cone', roof, x, h + .1, z, .51, .27);
        this.add('round', gold, x, h + .229, z, .074);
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
            this.add('round', j % 2 ? gold : '#fc4029', fx, fy, fz, .107);
            this.add('leaf', '#92d452', fx + .018, fy + .051, fz, .074, .04, .049, 0, 0, .53);
          }
        }
        this.add('box', wood, x, .115, z + .284, .705, .052, .046);
        for (let i = -2; i <= 2; i++) this.add('soft', '#ffdd94', x + i * .163, .117, z + .303, .059, .223, .04);
        this.add('soft', '#c1723e', x + .206, .071, z + .357, .258, .135, .142);
        this.add('box', '#ffcd72', x + .206, .104, z + .357, .27, .03, .152);
        for (let i = -1; i <= 1; i++) this.add('round', i === 0 ? gold : '#ed372d', x + .206 + i * .076, .156, z + .357, .083);
      } else this.cottage(x, 0, z - .05, level, roof);
      if (tile.mortgaged) {
        for (let i = -2; i <= 2; i++) this.add('box', ink, x + i * .14, .06, z + .35, .07, .06, .15, 0, -.52);
      }
    } else if (tile.type === 'jail') {
      this.add('soft', '#859bb1', x, .23, z, .62, .46, .54);
      this.add('box', ink, x, .19, z + .273, .36, .38, .02);
      for (let i = -1; i <= 1; i++) this.add('box', cream, x + i * .1, .19, z + .29, .024, .38, .02);
      this.add('soft', ink, x, .46, z, .72, .074, .64);
      for (const side of [-1, 1]) {
        for (let i = -1; i <= 1; i++) this.add('box', '#a6bfd2', x + side * .285, .531, z + i * .22, .13, .114, .14);
        this.add('box', '#425975', x + side * .31, .205, z, .03, .23, .16);
      }
      this.add('drum', '#e75648', x, .562, z, .13, .13);
      this.add('round', gold, x, .63, z, .125);
    } else if (tile.type === 'chance') {
      this.place(dieModel(true), x, .254, z, 0, .508, Math.PI);
    } else if (tile.type === 'fortune') {
      this.add('soft', '#d54c35', x, .16, z, .57, .28, .42);
      lid.add('soft', wood, x, .33, z - .14, .58, .18, .31, -.56);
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
      lid.add('soft', '#ffbf25', x, .413, z, .62, .133, .54);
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
      for (let i = -1; i <= 1; i++) this.add('cone', '#80eeff', x + .25 + i * .114, .216, z - .27, .197, i ? .426 : .688, .197, 0, 0, -.26 * i);
    }
    if (tile.demolitionShield) {
      this.add('soft', '#2679b9', x - .29, .298, z + .286, .273, .278, .071);
      this.add('soft', '#39b3df', x - .29, .231, z + .286, .197, .197, .078, 0, 0, .785);
      this.add('leaf', cream, x - .29, .301, z + .338, .113, .181, .058);
    }
    if (tile.treasure) {
      this.add('soft', wood, x + .257, .092, z + .27, .256, .184, .16);
      this.add('soft', gold, x + .257, .155, z + .27, .266, .035, .177);
      this.add('soft', gold, x + .257, .1, z + .27, .042, .195, .177);
    }
    if (tile.concertStacks) {
      this.add('drum', '#862990', x + .33, .316, z - .195, .039, .56);
      this.add('soft', '#eb499f', x + .261, .563, z - .195, .18, .079, .061, 0, 0, .292);
      this.add('round', '#fa65b8', x + .267, .175, z - .195, .15, .107, .109);
    }
    if (tile.corruptionTurns) this.add('hoop', '#ff4a67', x, .07, z, .912, .912, .43, Math.PI / 2);
    if (tile.meteorCharges) {
      this.add('leaf', '#804856', x + .246, .419, z + .233, .234);
      this.add('cone', '#ff6429', x + .308, .55, z + .231, .244, .402, .24, 0, 0, -.423);
      this.add('leaf', gold, x + .26, .492, z + .299, .122, .221, .117, 0, 0, -.319);
    }
  }

  /** 输入地块、位置和业主色，添加底座、产权边框与路障，无返回值。 */
  slab(tile: Tile, x: number, z: number, owner?: string): void {
    this.add('soft', '#805745', x, -.399, z, .915, .335, .915);
    this.add('soft', '#d7985b', x, -.24, z, .967, .196, .967);
    this.add('soft', owner || cream, x, -.095, z, .98, .17, .98);
    const color = tile.mortgaged ? '#b7bbc2' : tile.type === 'property' ? grass[tile.district % 4] : '#ffe19a';
    this.add('soft', color, x, -.035, z, owner ? .81 : .91, .07, owner ? .81 : .91);
    if (tile.barrier) {
      // 立在前沿，留出棋托和建筑的占地。
      for (const side of [-1, 1]) this.add('box', ink, x + side * .23, .116, z + .455, .04, .26, .04);
      this.add('soft', gold, x, .19, z + .455, .66, .13, .05);
      for (const i of [-1, 0, 1]) this.add('box', ink, x + i * .18, .19, z + .455, .08, .13, .055, 0, 0, -.38);
    }
  }

  /** 输入泊位与帆色，用同一批几何体拼出甲板、两舷和帆装，无返回值。 */
  boat(x: number, z: number, color: string): void {
    for (const side of [-1,1]) {
      this.add('round', '#c2f6e9', x + .11, -.507, z + side * .244, 1.061, .028, .077, 0, -side * .195);
      this.add('round', '#edffed', x + .762, -.507, z + side * .367, .278, .029, .054, 0, -side * .195);
      this.add('soft', cream, x, -.305, z + side * .218, .92, .057, .044);
      for (const offset of [-.318, -.146, .026]) {
        this.add('drum', gold, x + offset, -.39, z + side * .246, .076, .021, .076, Math.PI / 2);
        this.add('drum', ink, x + offset, -.39, z + side * .258, .049, .012, .049, Math.PI / 2);
      }
      this.add('drum', '#e84b35', x + .27, -.333, z + side * .246, .167, .044, .167, Math.PI / 2);
      this.add('box', cream, x + .27, -.333, z + side * .27, .046, .159, .008);
      this.add('drum', ink, x + .27, -.333, z + side * .274, .081, .013, .081, Math.PI / 2);
    }
    this.add('round', wood, x, -.44, z, 1.12, .33, .51);
    this.add('soft', cream, x, -.34, z, .94, .09, .46);
    this.add('soft', color, x, -.407, z, 1.03, .092, .49);
    for (let i = -2; i <= 2; i++) this.add('box', i % 2 ? '#d5854a' : '#edaa60', x, -.279, z + i * .074, .862, .035, .071);
    this.add('drum', wood, x, .11, z, .04, .99);
    this.add('round', gold, x, .655, z, .075);
    this.add('cone', cream, x - .13, .11, z, .47, .81, .13, 0, 0, -.24);
    this.add('cone', color, x + .17, .055, z, .4, .66, .13, 0, 0, .31);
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
      fair.add('round', red, side * .307, .408, .166, .119, .158, .131);
      fair.add('drum', gold, side * .307, .335, .166, .081, .035);
    }
  } else if (kind === 'bridge') {
    fair.add('soft', teal, 0, .052, 0, .778, .105, .716);
    for (let i = -2; i <= 2; i++) {
      const h = .304 - .079 * Math.abs(i);
      fair.add('soft', '#90f3ff', i * .145, h, 0, .137, .049, .442);
      for (const side of [-1,1]) {
        fair.add('drum', wood, i * .145, h, .227 * side, .044, .428);
        fair.add('round', gold, i * .145, h + .225, .227 * side, .073);
        if (i < 2) fair.add('box', red, i * .145 + .072, h + (i < 0 ? .213 : .136), .227 * side, .17, .041, .041, 0, 0, i < 0 ? .487 : -.487);
      }
    }
  } else if (kind === 'packet') {
    fair.add('soft', '#b82642', 0, .319, 0, .454, .628, .147, -.213);
    fair.add('soft', '#fa4642', 0, .31, .047, .46, .585, .13, -.213);
    fair.add('soft', '#ffd864', 0, .456, .082, .311, .311, .049, -.213, 0, Math.PI / 4);
    fair.add('round', red, 0, .359, .154, .184, .184, .077);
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
      fair.add('round', cream, Math.sin(a + .393) * .371, .22, Math.cos(a + .393) * .371, .061);
    }
    fair.add('hoop', gold, 0, .229, 0, .78, .78, .535, Math.PI / 2);
    fair.add('drum', gold, 0, .387, 0, .097, .277);
    fair.add('round', '#ffe69a', 0, .529, 0, .13);
    fair.add('round', cream, .15, .294, .208, .1);
  } else if (kind === 'rps') {
    // 剪刀手、纸张和石头并排立在蓝色的擂台上。
    fair.add('drum', '#3e6bce', 0, .082, 0, .726, .164);
    fair.add('drum', '#fff1c6', 0, .169, 0, .69, .026);
    fair.add('soft', '#ffac36', 0, .359, -.088, .309, .307, .218);
    for (const side of [-1,1]) fair.add('round', gold, side * .082, .567, -.077, .149, .34, .157, 0, 0, -.296 * side);
    fair.add('round', '#ffe36b', -.061, .382, .027, .212, .118, .117, 0, 0, -.424);
    fair.add('leaf', '#607394', -.206, .261, .131, .264, .242, .192);
    fair.add('soft', '#ffffff', .159, .285, .135, .186, .222, .052, -.115, 0, -.278);
  } else if (kind === 'blindbox') {
    fair.add('soft', '#ed6599', 0, .182, 0, .49, .362, .463);
    fair.add('soft', ink, 0, .124, .213, .27, .121, .065);
    fair.add('soft', '#92e8ed', 0, .474, 0, .5, .323, .418);
    for (let i = 0; i < 5; i++) fair.add('round', [gold, red, violet, teal, cream][i], (i % 3 - 1) * .134 + (i > 2 ? .062 : 0), i > 2 ? .537 : .418, .186, .147);
    fair.add('soft', '#e9407e', 0, .663, 0, .546, .093, .491);
    fair.add('round', gold, 0, .257, .247, .118);
    fair.add('round', cream, 0, .715, 0, .111);
  } else {
    const carousel = kind === 'horse', tint = carousel ? red : violet;
    fair.add('drum', tint, 0, .034, 0, .704, .068);
    if (carousel) {
      fair.add('drum', gold, 0, .333, 0, .084, .576);
      for (let j = 0; j < 3; j++) {
        const pony = new Models();
        const coat = j ? '#fcab5d' : cream;
        pony.add('drum', gold, 0, .285, .219, .026, .487);
        pony.add('round', coat, 0, .218, .219, .288, .137, .127);
        pony.add('round', coat, .107, .315, .219, .163, .116, .113, 0, 0, -.471);
        pony.add('round', ink, .121, .332, .268, .025);
        pony.add('round', teal, .003, .281, .219, .117, .046, .148);
        for (const side of [-1,1]) pony.add('drum', coat, side * .081, .154, .217, .052, .13, .052, 0, 0, -.388 * side);
        fair.place(pony, 0, 0, 0, j * Math.PI * 2 / 3);
      }
    } else {
      fair.add('drum', cream, 0, .24, 0, .541, .432);
      fair.add('soft', ink, 0, .188, .223, .196, .267, .136);
    }
    for (let i = 0; i < 8; i++) {
      const angle = Math.PI * i / 4;
      fair.add('sector', i % 2 ? cream : tint, 0, .567, 0, .78, .275, .78, 0, angle - Math.PI / 8);
      fair.add('round', i % 2 ? cream : tint, Math.sin(angle) * .295, .43, Math.cos(angle) * .295, .284, .093, .205, 0, angle);
    }
    fair.add('drum', wood, 0, .771, 0, .029, .22);
    fair.add('box', tint, .09, .814, 0, .18, .108, .04);
    fair.add('round', gold, 0, .69, 0, .091);
  }
  return fair;
}

/** 输入岛半径及岸线，返回木栈桥及两侧扶栏。 */
function pier(radius: number, shore: number): Models {
  const model = new Models();
  const start = radius * .85, length = shore - start;
  const boards = Math.ceil(length / .16);
  for (let i = 0; i < boards; i++) {
    model.add('soft', i % 2 ? '#c88151' : '#edab71', 0, -.014, start + (i + .5) * length / boards, .65, .091, length / boards * .975);
  }
  for (const side of [-1, 1]) {
    for (const pos of [start, start + length / 2, shore]) {
      model.add('drum', wood, side * .31, -.151, pos, .088, .756);
      model.add('drum', cream, side * .31, .21, pos, .099, .052);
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
  town.add('soft', '#ffca70', 0, .929, 0, .6, 1.58, .62);
  for (const h of [.25, .955, 1.71]) town.add('box', cream, 0, h, 0, .699, .09, .699);
  for (const x of [-.275,.275]) for (const z of [-.275,.275]) town.add('box', '#ffedc3', x, .925, z, .071, 1.502, .071);
  town.add('box', '#b3382c', 0, 1.77, 0, .821, .073, .821);
  const { width, height, peak } = clockRoof;
  town.add('roof', clockRoof.color, 0, peak - height / 2, 0, width, height, width);
  town.add('round', gold, 0, 2.486, 0, .149);
  town.add('drum', wood, 0, 2.676, 0, .024, .369);
  town.add('soft', '#d93936', .156, 2.759, 0, .313, .163, .048);
  town.add('box', cream, .143, 2.761, .023, .095, .087, .019, 0, 0, .785);
  const eave = width * .71 / Math.SQRT2;
  for (let i = 0; i < 4; i++) {
    const face = new Models();
    // 瓦缝贴合四个坡面，近景中能沿屋顶看清骰子的接触位置。
    for (let row = 1; row <= 4; row++) {
      const z = eave * row / 4, y = peak - height * row / 4;
      face.add('box', '#bc322a', 0, y, z, 2 * z, .023, .016, -Math.atan2(eave, height));
      face.add('box', '#ff7952', 0, y + .017, z - .01, 2 * z - .02, .016, .015, -Math.atan2(eave, height));
    }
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
    stall.add('round', i % 2 ? cream : color, x, .512, .231, .115, .159, .092);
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
    blades.add('soft', cream, x * .243 - y * .057, y * .243 + x * .057, 0, .281, .102, .024, 0, 0, angle);
    blades.add('box', '#f65b40', x * .344 - y * .057, y * .344 + x * .057, 0, .049, .103, .028, 0, 0, angle);
  }
  blades.add('round', gold, 0, 0, .022, .145);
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

/** 输入棋盘宽深，返回海港、草坡与沿岸的固定布景。 */
export function harbor(width: number, depth: number): Models {
  const town = new Models();
  const r = Math.min(width, depth) / 2 - 1.63;
  const site = wheelSite(r);
  town.add('drum', '#de9c58', 0, -.347, 0, r * 2.021, .377);
  town.add('drum', '#ffdb93', 0, -.217, 0, r * 2.053, .17);
  town.add('drum', '#8aca55', 0, grassY - .07, 0, r * 1.938, .14);
  const sites = roofSites(r);
  const stones = sites.flatMap((lot, i) => gardenPath(town, r, i * Math.PI / 2, lot));
  /** 输入植株中心和冠幅余量，返回是否会遮住人行踏石。 */
  const onPath = (x: number, z: number, margin: number) =>
    stones.some(stone => Math.hypot(x - stone.x, z - stone.z) < Math.min(.23, .085 * r) + margin);
  // 贴地的深浅草色和成簇草叶打散大块纯色。草叶紧贴地表，滚动区没有高起的围边或平台。
  for (let i = 0; i < 52; i++) {
    const a = i * 2.4 + .17 * Math.sin(i * 8), d = Math.sqrt((i + .32) / 52) * (.78 + .082 * Math.cos(i)) * r;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    town.add('round', ['#94d45c', '#80c351', '#9ad560'][i % 3], x, grassY - .005, z,
      (.11 + i % 5 * .038) * r, .013, (.07 + i % 3 * .026) * r, 0, a);
    if (i % 4 === 0 || onPath(x, z, .052)) continue;
    const size = Math.min(.097, r * .024) * (.8 + .21 * Math.sin(i));
    for (let j = 0; j < 2 + i % 3; j++) {
      const side = a + j * 2.4;
      town.add('leaf', j % 2 ? '#60a344' : '#c2e657', x + Math.cos(side) * size, grassY + .004,
        z + Math.sin(side) * size, size * .66, size * .71, size * 1.65, .53, 1.57 - side);
    }
    if (i % 3 === 1) town.add('round', i % 2 ? '#ffffe2' : '#ffdd5b', x, grassY + size * .43, z, size * 1.2, size * .64, size * 1.2);
  }
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    town.place(pier(r, (i % 2 ? width : depth) / 2 - 1.014), 0, 0, 0, a);
    // 树和摊位留在岸边，给各栋房子的坡面、靠岸的轮舱和码头入口让出净空。
    const count = Math.max(6, Math.floor(2.47 * r));
    for (let j = 1; j < count; j++) {
      const phi = j / count * Math.PI / 2, angle = phi + a;
      const rho = r * (.793 + .092 * Math.sin(j * 4.3 + i * 1.39));
      const x = Math.cos(angle) * rho, z = Math.sin(angle) * rho;
      if (j % 2 === 0) town.add('leaf', j % 4 ? '#e5b979' : '#a89d8d', x * r * 1.01 / rho, -.383, z * r * 1.01 / rho, .334, .368, .423);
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
    model.add('round', glass, x * radius, y * radius, .123, .144, .144, .103);
  }
  model.add('drum', gold, 0, 0, 0, .302, .429, .302, Math.PI / 2);
  model.add('round', '#ff6145', 0, 0, .206, .192);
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
    const dots = n % 2 ? [[0,0]] : [];
    if (n > 1) dots.push([-1,1], [1,-1]);
    if (n > 3) dots.push([-1,-1], [1,1]);
    if (n === 6) dots.push([-1,0], [1,0]);
    for (const [u, v] of dots) {
      const d = n === 1 ? .287 : .173;
      const rim = landmark ? '#633da4' : '#c2ab8e';
      const color = landmark ? cream : n === 1 || n === 4 ? '#d72e23' : '#183745';
      face.add('dot', rim, u * .247, v * .247, .501, d + .029);
      face.add('dot', color, u * .247, v * .247, .502, d);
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

/** 输入玩家颜色、形象、共用几何与材质、公开行动状态，返回固定底座、上身与独立眼睑。 */
export function mascot(color: string, avatar: string | undefined, shapes: ReturnType<typeof primitives>, material: MeshLambertMaterial,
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
  stand.add('rim', '#684138', 0, .011, 0, .528, .022);
  stand.add('rim', color, 0, .052, 0, .554, .076);
  stand.add('rim', '#ffca60', 0, .036, 0, .556, .012);
  stand.add('rim', '#ffe0a3', 0, .092, 0, .562, .024);
  stand.add('rim', '#fff2c7', 0, .107, 0, .522, .016);
  stand.add('rim', '#daab70', 0, .116, .032, .39, .004, .323);
  pawn.add('round', panda || bird ? ink : fur, 0, .294, 0, .393, .391, .35);
  pawn.add('round', cream, 0, .27, .129, .242, .253, .13);
  pawn.add('round', color, 0, .419, 0, .484, .147, .448);
  pawn.add('soft', color, .133, .351, .186, .091, .26, .064, 0, .25, .269);
  for (const i of [0, 1]) pawn.add('soft', cream, .153 - i * .006, .251 + i * .023, .186, .094, .013, .067, 0, .25, .269);
  pawn.add('round', gold, -.054, .397, .216, .075);
  head.add(robot ? 'soft' : 'round', traveler ? '#ffdab1' : panda ? cream : fur, 0, 0, 0, .614, .54, .536);
  if (traveler) {
    head.add('round', hair, 0, .029, -.084, .645, .567, .483);
    for (const side of [-1, 1]) {
      head.add('round', '#ffbf94', side * .293, -.036, .032, .097, .126, .087);
      head.add('round', hair, side * .248, .08, .117, .112, .279, .159, -.09, 0, .36 * side);
    }
    for (const i of [-2,-1,0,1,2]) {
      const side = i < 1 ? 1 : -1;
      head.add('round', hair, i * .091, .184, .202 - i * i * .013, .14, i ? .199 : .172, .118, -.32, 0, -.61 * side);
    }
    pawn.add('soft', '#a0542f', 0, .297, -.159, .324, .25, .184);
    pawn.add('soft', '#d68b40', 0, .326, -.237, .32, .135, .067);
    pawn.add('soft', gold, 0, .282, -.276, .059, .063, .029);
    for (const side of [-1, 1]) {
      pawn.add('round', wood, .139 * side, .32, .112, .046, .205, .087, .189);
      if (side > 0) sleeve.add('round', '#ffd4a9', .053, -.129, .038, .113, .111, .119);
      else pawn.add('round', '#ffd4a9', -.223, .256, .108, .113, .111, .119);
    }
  }
  if (bird) head.add('round', cream, 0, -.039, .102, .537, .395, .421);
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
    head.add('round', cream, 0, -.089, .19, .413, .211, .195);
  }
  if (puppy) head.add('round', cream, 0, .093, .201, .102, .314, .131);
  if (avatar === 'cow_cat') head.add('round', ink, -.134, .137, .105, .27, .203, .218);
  if (avatar === 'orange_tabby' || avatar === 'british_shorthair') {
    for (const i of [-1,0,1]) head.add('round', avatar === 'orange_tabby' ? '#bb5e2f' : '#69647e', i * .075, .157, .194, .042, .153, .076, -.54);
  }
  if (dragon) for (let i = 0; i < 3; i++) head.add('cone', '#f98556', 0, .272 - i * .041, -.078 * i, .111, .192, .108, -.29);
  for (const side of [-1, 1]) {
    if (puppy) {
      head.add('round', '#64382b', .275 * side, .007, .018, .165, .424, .248, 0, 0, side * .265);
    } else if (otter || dragon) {
      head.add('round', fur, .212 * side, .186, 0, .155, .155, .104);
      head.add('round', '#ffc38f', .212 * side, .193, .044, .096, .096, .048);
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
      head.add(bunny ? 'round' : 'cone', ear, .178 * side, y, 0, .216, h, .182, 0, 0, -.289 * side);
      head.add(bunny ? 'round' : 'cone', '#ffb0a4', .174 * side, y + .016, .068, .104, h * .67, .072, 0, 0, -.289 * side);
    }
    const ex = .112 * side, ez = robot || bird ? .304 : panda ? .286 : .247;
    if (avatar === 'detective') head.add('hoop', ink, ex, .018, ez + .023, .201, .19, .122);
    if (avatar === 'pirate' && side === -1) head.add('round', ink, ex, .022, ez, .181, .154, .078);
    else {
      eyes.add('round', robot ? '#67f5ec' : eye, ex, 0, ez, .081, .105, .06);
      eyes.add('round', '#ffffff', ex - .012, .023, ez + .024, .029);
      if (showcase) eyes.add('round', robot ? '#fffdf6' : '#a7c9e5', ex + .011, -.022, ez + .025, .014);
    }
    if (!robot) head.add('round', '#ff927e', .176 * side, -.054, ez - .03, .081, .044, .03);
    if (['cat', 'orange_tabby', 'cow_cat', 'british_shorthair', 'bunny'].includes(avatar)) {
      for (const i of [0,1]) head.add('round', '#694b44', .106 * side, -.058 - i * .031, .243 - .01 * i, .058, .012, .011, 0, .41 * side, -.16 * i * side);
    }
    stand.add('round', '#76452e', .11 * side, .13, .111, .157, .042, .178);
    stand.add('round', penguin ? gold : color, .11 * side, .158, .108, .162, .099, .185);
    if (side > 0) sleeve.add('round', fur, .019, -.082, -.01, .13, .202, .156, 0, 0, .546);
    else pawn.add('round', fur, -.189, .303, .06, .13, .202, .156, 0, 0, -.546);
  }
  if (!robot) {
    if (!bird && animal) pawn.add('round', fur, -.179, .231, -.128, .167);
    if (animal) head.add('round', bird ? '#ff9618' : eye, 0, -.039, bird ? .326 : muzzle ? .29 : .267, bird ? .098 : .054, .042, .047);
    if (!bird) for (const side of [-1, 1]) head.add('box', eye, .019 * side, -.078, muzzle ? .285 : .255, .049, .013, .015, 0, 0, .5 * side);
  }
  if (avatar === 'explorer' || avatar === 'detective') {
    head.add('drum', '#d69a55', 0, .19, 0, .673, .049);
    head.add('round', '#ffcc75', 0, .216, 0, .493, .307, .478);
    head.add('drum', wood, 0, .239, 0, .492, .045);
    if (avatar === 'explorer') {
      head.add('box', wood, 0, .255, .254, .158, .035, .06);
      for (const side of [-1, 1]) {
        head.add('round', '#167381', side * .105, .255, .232, .168, .148, .079);
        head.add('hoop', gold, side * .105, .255, .252, .189, .169, .236);
        head.add('round', '#c9ffff', side * .105 - .022, .284, .265, .06, .021, .01, 0, 0, .473);
      }
    } else head.add('round', gold, 0, .239, .25, .079);
  } else if (avatar === 'wizard') {
    head.add('drum', '#6e4fae', 0, .185, 0, .716, .053);
    head.add('cone', '#7450a8', .053, .39, 0, .499, .485, .494, 0, 0, -.231);
    head.add('round', gold, .113, .627, 0, .089);
  } else if (avatar === 'chef') {
    head.add('drum', cream, 0, .248, 0, .431, .156);
    for (const i of [-1,0,1]) head.add('round', '#fffdf0', i * .172, .332 - .039 * Math.abs(i), 0, .26, .24, .424);
  } else if (avatar === 'astronaut') {
    head.add('round', cream, 0, .037, -.117, .704, .665, .575);
    head.add('hoop', '#4074a1', 0, 0, .114, .645, .571, .615);
    for (const side of [-1,1]) head.add('round', color, .346 * side, .02, -.017, .107, .213, .214);
  } else if (avatar === 'pirate') {
    head.add('round', '#e45645', 0, .203, -.01, .537, .293, .48);
    head.add('drum', '#b0362d', 0, .174, 0, .552, .082);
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
  const body = pawn.group(shapes, material, showcase);
  const lids = eyes.group(shapes, material, false);
  lids.userData.asleep = pose === 'rest';
  lids.rotation.x = pitch;
  lids.position.set(0, .659, 0);
  lids.translateY(.017);
  const hand = sleeve.group(shapes, material, showcase);
  hand.position.set(.17, .385, .07);
  body.add(lids, hand);
  model.add(body);
  return { model, body, eyes: lids, hand };
}

/** 输入模型组，释放实例缓冲，保留各组共享的形状和材质，无返回值。 */
export function release(group: Group): void {
  group.removeFromParent();
  group.traverse(part => { if (part instanceof InstancedMesh) part.dispose(); });
}
