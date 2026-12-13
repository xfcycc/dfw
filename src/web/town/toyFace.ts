import { CanvasTexture, InstancedMesh, MeshPhongMaterial, SRGBColorSpace } from 'three';
import { Models, type primitives } from './models';
import type { Person } from './figureLooks';

const ink = '#432737', pink = '#ea777b';

/** 输入人物外观，返回脸、耳朵与双手共用的底色。 */
export function complexion(p: Person): string {
  return p.hat === 'sun' || p.hat === 'pilot' ? '#f1b480' : '#ffdbb5';
}

/** 输入角色外观，生成环绕脸颊的彩绘。横坐标按经度展开，正面在中间，不会在转头时滑动。 */
function portrait(look: Person): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 320;
  const pen = c.getContext('2d')!;
  const { mood, hat } = look;
  pen.fillStyle = complexion(look);
  pen.fillRect(0, 0, c.width, c.height);
  pen.translate(c.width / 2, c.height / 2);
  pen.lineCap = pen.lineJoin = 'round';
  /** 输入颜色、中心、双轴半径与转角，在头部曲面画一块椭圆，无返回值。 */
  function oval(color: string, x: number, y: number, rx: number, ry = rx, angle = 0): void {
    pen.fillStyle = color;
    pen.beginPath();
    pen.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    pen.fill();
  }
  /** 输入颜色和曲线路径，描边宽度为零时填色，无返回值。 */
  function path(color: string, d: string, width = 0): void {
    const shape = new Path2D(d);
    if (!width) { pen.fillStyle = color; pen.fill(shape); return; }
    pen.strokeStyle = color;
    pen.lineWidth = width;
    pen.stroke(shape);
  }
  if (hat === 'mask') {
    path('#252439', 'M-260 11 Q0 51 260 11 V166 H-260 Z');
    path('#53485c', 'M-145 72 Q0 99 145 72', 5);
  }
  for (const s of [-1, 1]) {
    pen.save();
    pen.scale(s, 1);
    if (hat !== 'mask') {
      const y = 52;
      pen.save();
      pen.translate(105, y);
      pen.scale(1, .64);
      const blush = pen.createRadialGradient(0, 0, 3, 0, 0, 49);
      blush.addColorStop(0, '#ff806bad');
      blush.addColorStop(1, '#ff775400');
      pen.fillStyle = blush;
      pen.fillRect(-50, -51, 100, 102);
      pen.restore();
      oval('#fff3ca', 96, 44, 4.5, 3.1);
      if (hat === 'goggles' || hat === 'sun') {
        oval('#c7794b', 104, 51, 2.9);
        oval('#c7794b', 119, 42, 3.3);
        oval('#c7794b', 113, 59, 2.5);
      }
    }
    if (hat === 'pirate' && s === -1) {
      path('#342432', 'M-130 -96 L164 64', 13);
      oval('#281f2c', 64, 12, 45, 43, .275);
      path('#75606a','M32 -6 Q55 -27 83 -20', 4);
    } else if (mood === 'sleepy' || (mood === 'wink' && s === 1)) {
      path(ink, mood === 'sleepy' ? 'M30 10 Q59 35 91 6' : 'M31 18 Q56 -11 87 14', 9);
      if (mood === 'wink') path(ink, 'M74 7 L90 1', 5);
    } else {
      const brow = '#6f422e';
      if (mood === 'bold') path(brow, 'M33 -24 Q58 -44 86 -45', 9);
      else path(brow, 'M38 -46 Q59 -58 78 -47', 5);
    }
    pen.restore();
  }
  if (hat !== 'mask') {
    if (mood === 'laugh' || mood === 'wink' || mood === 'grin') {
      path('#762f39', mood === 'laugh' ? 'M-31 45 Q0 55 31 45 C29 92 -26 92 -31 45Z' : 'M-22 45 Q0 52 22 45 C19 81 -19 81 -22 45Z');
      oval(pink, 0, mood === 'laugh' ? 72 : 64, mood === 'laugh' ? 16 : 12, 6);
    } else {
      path('#833b3b', mood === 'bold' ? 'M-15 54 Q-4 62 17 49' : 'M-17 50 Q0 66 17 50', 5);
    }
  }
  const texture = new CanvasTexture(c);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** 输入眼睛、闭眼弧线、外观和近景开关，装配睁眼和闭眼两种表情，返回眨眼轴的高度。 */
export function expression(eyes: Models, lids: Models, look: Person, closeUp: boolean): number {
  const { mood, iris } = look;
  const height = -.018;
  for (const s of [-1, 1]) {
    if (look.hat === 'pirate' && s === -1) continue;
    if (mood === 'sleepy' || (mood === 'wink' && s === 1)) continue;
    const x = s * .127, z = .271;
    const yaw = s * .326;
    const w = .131;
    const h = mood === 'bold' ? .112 : mood === 'sweet' ? .153 : .14;
    // 每一层沿眼球法向偏移。高光固定在镜头左上侧，左右眼不会镜像反光。
    const eye = new Models();
    eye.add('orb', '#301d2c', 0, 0, -.002, w, h, .038);
    eye.add('orb', iris, 0, -.009, .005, w * .881, h * .789, .033);
    eye.add('orb', '#2b1c2c', 0, .009, .011, w * .763, h * .737, .028);
    eye.add('orb', '#fffefa', -.023, .028, .023, .036, .037, .01);
    eye.add('orb', '#fff9de', .023, -.02, .022, .014, .014, .007);
    if (closeUp) {
      eye.add('orb', '#ffdeb0', -.005, -.044, .019, .025, .008, .004, 0, 0, -.136);
      if (mood === 'sweet') eye.add('orb', ink, .052 * s, .043, -.003, .061, .015, .014, 0, 0, .596 * s);
    }
    eyes.place(eye, x, 0, z, yaw);
    lids.add('lid', ink, x, 0, z + .005, w, w, w, 0, yaw);
  }
  return height;
}

/** 输入外观、共享头型和阴影开关，返回可回收的彩绘头部。随棋子一起释放专属贴图。 */
export function face(look: Person, shapes: ReturnType<typeof primitives>, shadow: boolean) {
  const map = portrait(look);
  const paint = new MeshPhongMaterial({ map, specular: '#272533', shininess: 26, vertexColors: true });
  const mesh = new InstancedMesh(shapes.cheek, paint, 1);
  mesh.scale.set(.694, .576, .584);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  mesh.addEventListener('dispose', () => { map.dispose(); paint.dispose(); });
  return mesh;
}
