import {
  BufferGeometry, CatmullRomCurve3, Color, Euler, Float32BufferAttribute, Vector3,
} from 'three';

const { abs, cos, max, min, PI, sin } = Math;
export type Point = [number, number, number];
export type Section = [...Point, number, number?];
type Sample = [number, number, number, Color];

/** 输入颜色和亮度，返回线性空间的顶点色。 */
export function tint(color: string, light = 1): Color { return new Color(color).multiplyScalar(light); }

/** 同一活动部位的曲面合成一张网格，颜色跟随顶点，不需要为斑纹和高光拆分材质。 */
export class Part {
  /** 输入棋盘简化标记，近景与棋盘共用轮廓和每个关节。 */
  constructor(readonly compact: boolean) {}

  private vertices: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];

  /** 输入周向、轴向的分段数和曲面采样函数，拼接首尾两列，无返回值。 */
  surface(cols: number, rows: number, sample: (angle: number, t: number) => Sample): void {
    if (this.compact) cols = max(8, Math.round(cols * .67));
    const start = this.vertices.length / 3;
    for (let j = 0; j <= rows; j++) for (let i = 0; i < cols; i++) {
      const [x, y, z, c] = sample(2 * PI * i / cols, j / rows);
      this.vertices.push(x, y, z);
      this.colors.push(c.r, c.g, c.b);
      if (j === rows) continue;
      const a = start + j * cols + i, b = start + j * cols + (i + 1) % cols;
      this.indices.push(a, b, a + cols, b, b + cols, a + cols);
    }
  }

  /** 输入颜色、中心、三轴半径、旋转角和曲面指数，塑造圆润的小零件，无返回值。 */
  oval(color: string, center: Point, r: Point, angle: Point = [0, 0, 0], power = 1): void {
    const rotation = new Euler(...angle);
    const size = new Vector3(...r);
    const n = power < 1 ? 24 : max(...r) > .06 ? 20 : max(...r) > .023 ? 16 : 12;
    this.surface(n, this.compact ? Math.ceil(n / 3) : n / 2, (u, t) => {
      const a = PI * (t - .5), k = max(.0001, cos(a));
      const p = new Vector3(k * sin(u), sin(a), k * cos(u));
      if (power !== 1) for (const key of ['x', 'y', 'z'] as const) p[key] = Math.sign(p[key]) * abs(p[key]) ** power;
      p.multiply(size).applyEuler(rotation);
      return [p.x + center[0], p.y + center[1], p.z + center[2], tint(color, .94 + .06 * sin(a))];
    });
  }

  /** 输入颜色或沿程配色、带宽厚的控制点与正面方向，沿曲线逐节塑出有厚度的毛束、耳廓和环尾，无返回值。 */
  sweep(color: string | ((t: number) => Color), points: Section[], front: Point = [0, 0, 1]): void {
    const path = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)), false, 'catmullrom');
    const shape = new CatmullRomCurve3(points.map(p => new Vector3(p[3], p[4] ?? p[3], 0)), false, 'catmullrom');
    const normal = new Vector3(...front), count = typeof color === 'string' ? (this.compact ? 10 : 14) : (this.compact ? 36 : 56);
    const rings = Array.from({ length: count + 1 }, (_, i) => {
      const t = i / count, tangent = path.getTangent(t);
      const width = tangent.clone().cross(normal).normalize(), depth = width.clone().cross(tangent);
      const r = shape.getPoint(t);
      return { p: path.getPoint(t), w: width.multiplyScalar(max(.0001, r.x)), d: depth.multiplyScalar(max(.0001, r.y)) };
    });
    this.surface(count > 14 ? 18 : 12, count, (u, t) => {
      const { p, w, d } = rings[Math.round(t * count)];
      const v = p.clone().addScaledVector(w, sin(u)).addScaledVector(d, cos(u));
      const c = typeof color === 'string' ? tint(color) : color(t);
      return [v.x, v.y, v.z, c.multiplyScalar(.91 + .09 * cos(u))];
    });
  }

  /** 输入落点、朝向和局部塑形函数，把一整件配饰贴到头部斜面，无返回值。 */
  mount(center: Point, angle: Point, sculpt: () => void): void {
    const start = this.vertices.length;
    sculpt();
    const rotation = new Euler(...angle, 'YXZ'), p = new Vector3(), origin = new Vector3(...center);
    for (let i = start; i < this.vertices.length; i += 3) {
      p.fromArray(this.vertices, i).applyEuler(rotation).add(origin).toArray(this.vertices, i);
    }
  }

  /** 无入参，返回按共享顶点计算法线的部件。采样数据只用于装配。 */
  geometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.vertices, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    return geometry;
  }
}

/** 输入数值和过渡带宽度，返回色块边缘平滑混合的权重。 */
export function blend(x: number, width: number): number {
  const t = max(0, min(1, .5 + x / width));
  return t * t * (3 - 2 * t);
}

/** 输入是否用于棋盘，创建一组按关节分开的塑形部件。 */
export function parts(compact: boolean) {
  return { head: new Part(compact), eyes: new Part(compact), lids: new Part(compact), body: new Part(compact),
    arm: new Part(compact), feet: new Part(compact), tail: new Part(compact) };
}

export type Parts = ReturnType<typeof parts>;
export type Depth = (x: number, y: number) => number;

interface Gaze {
  y: number;
  gap: number;
  iris: string;
  glint: string;
  width?: number;
  height?: number;
  slant?: number;
  glance?: number;
  liner?: string;
  lashes?: boolean;
  oddEye?: string;
}

/** 输入睁闭两组网格、面部深度和眼型。每层沿脸颊弯曲，共用眼部中心眨动，无返回值。 */
export function glassEyes(eyes: Part, lids: Part, depth: Depth, gaze: Gaze): void {
  const { y, gap, iris, glint, width = 1, height = 1, slant = 0, glance = 0, liner = '#392338' } = gaze;
  for (const s of [-1, 1]) {
    const x = gap * s;
    const mid = tint(s > 0 && gaze.oddEye ? gaze.oddEye : iris);
    const low = s > 0 && gaze.oddEye ? mid.clone().lerp(tint('#ffe68c'), .42) : tint(glint);
    const high = tint('#422033');
    /** 输入中心偏移、双轴半径、离脸高度和颜料，贴出弧面眼球的一层，无返回值。 */
    function lens(dx: number, dy: number, w: number, h: number, lift: number, fill: string | ((b: number, r: number) => Color)): void {
      eyes.surface(w < .025 ? 14 : 36, typeof fill === 'string' ? 4 : eyes.compact ? 9 : 13, (angle, r) => {
        const b = -sin(angle) * r, u = (dx + cos(angle) * r * w) * width;
        const px = x + u, py = (dy + b * h) * height + s * u * slant;
        const c = typeof fill === 'string' ? tint(fill) : fill(b, r);
        return [px, py, depth(px, py + y) + lift + .008 * (1 - r * r), c];
      });
    }
    lens(0, .003, .095, .098, .002, liner);
    lens(0, -.006, .089, .086, .005, '#fff9f1');
    lens(glance - s * .003, -.004, .079, .089, .01, (b, r) => {
      const c = low.clone().lerp(mid, blend(b + .582, .75));
      return c.lerp(high, max(blend(b - .11, .9), blend(r - .916, .1)));
    });
    lens(glance - s * .004, .013, .043, .056, .016, '#331c2b');
    // 两侧的软箱反光落在瞳孔同一边，转头时仍有一致的光源方向。
    lens(glance - .029, .042, .021, .022, .024, '#ffffff');
    lens(glance + .031, .023, .008, .009, .024, '#ffffff');
    lens(glance + .026, -.053, .011, .008, .019, '#fff4bc');
    /** 输入相对中心坐标与线宽，返回眼睫或闭眼弧线上一点。 */
    function line(u: number, v: number, r: number): Section {
      const px = x + s * u * width, py = v * height + u * width * slant;
      return [px, py, depth(px, y + py) + .009, r];
    }
    if (gaze.lashes) eyes.sweep(liner, [line(.049, .076, 0), line(.077, .057, .007), line(.114, .065, 0)]);
    const lid = liner === '#392338' || (gaze.oddEye && s < 0) ? '#392338' : '#fff1d7';
    lids.sweep(lid, [line(-.091, -.013, 0), line(-.055, .013, .009),
      line(-.001, .026, .01), line(.052, .012, .009), line(.083, -.008, 0)]);
  }
}
