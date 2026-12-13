import { DirectionalLight, HemisphereLight, OrthographicCamera, Scene, WebGLRenderer } from 'three';
import type { Tile } from '../../shared/types';
import { plastic } from './bricks';
import { millHeight, Models, primitives, release, sails } from './models';

const size = 192;

/** 输入公开地块外观，返回与立体地图同款的桌面模型，不读取房间状态。 */
function plot(tile: Tile, color?: string): Models {
  const lot = new Models(), lid = new Models();
  lot.lot(tile, 0, 0, lid, tile.activityKind ?? undefined, color);
  lot.place(lid, 0, 0, 0);
  if (tile.buildingSeries === 'windmill' && tile.level && !tile.kamuiTurns) lot.place(sails(), 0, millHeight(tile.level), .323);
  lot.add('soft', '#edac54', 0, -.099, 0, .946, .16, .946);
  lot.add('soft', '#89cf49', 0, -.037, 0, .97, .074, .97);
  for (const side of [-1, 1]) for (const edge of [-1, 1]) lot.add('stud', '#99df54', side * .34, .021, edge * .34, .133, .046);
  return lot;
}

/** 无入参，返回可见地块缩略图共用的渲染器。没有可用上下文时由组件显示原图。 */
function studio() {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) return;
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setSize(size, size, false);
  const shapes = primitives(), material = plastic();
  const camera = new OrthographicCamera(-.78, .78, .78, -.78, .1, 25);
  const scene = new Scene();
  const sun = new DirectionalLight('#fff5e1', 2.12);
  sun.position.set(-4, 7, 5);
  scene.add(new HemisphereLight('#fffaff', '#ffcece', 1.83), sun);

  /** 输入地块信息和业主色，返回供本帧拷贝的缩略图。 */
  function take(tile: Tile, color?: string) {
    // 帐篷和高层建筑使用相同的底座比例，镜头中心随实际高度上移。
    const parts = plot(tile, color);
    const center = parts.height() * .36;
    camera.position.set(3.62, 4.7 + center, 8);
    camera.lookAt(0, center, 0);
    const subject = parts.group(shapes, material, false);
    scene.add(subject);
    renderer.render(scene, camera);
    release(subject);
    return renderer.domElement;
  }
  /** 无入参，最后一个积木图标离开页面时归还显存。 */
  function dispose(): void {
    Object.values(shapes).forEach(shape => shape.dispose());
    material.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return { take, dispose };
}

const queue = new Map<HTMLCanvasElement, () => void>();
let booth: ReturnType<typeof studio>;
let frame = 0, users = 0;

/** 按帧分批绘制可见地产，滚动列表时复用同一份上下文，无入参和返回值。 */
function paint(): void {
  const start = performance.now();
  for (const [canvas, draw] of queue) {
    queue.delete(canvas);
    draw();
    if (performance.now() - start > 6) break;
  }
  frame = queue.size ? requestAnimationFrame(paint) : 0;
}

/** 输入画布、公开地块、业主色和回退处理，返回卸载时取消排队、释放占用的方法。 */
export function picture(canvas: HTMLCanvasElement, tile: Tile, color: string | undefined, fallback: () => void) {
  users++;
  queue.set(canvas, () => {
    booth ??= studio();
    const paintTo = canvas.getContext('2d');
    if (!booth || !paintTo) return fallback();
    canvas.width = canvas.height = size;
    paintTo.drawImage(booth.take(tile, color), 0, 0);
  });
  if (!frame) frame = requestAnimationFrame(paint);
  return () => {
    queue.delete(canvas);
    if (--users) return;
    cancelAnimationFrame(frame);
    frame = 0;
    booth?.dispose();
    booth = undefined;
  };
}
