import type { WebGLRenderer } from 'three';

/** 输入场景渲染器，返回画布尺寸更新和逐帧采样。只调整 WebGL 像素，不改变投影、拾取和 DOM。 */
export function drawingBuffer(renderer: WebGLRenderer) {
  let width = 0, height = 0, ratio = 1, previous = 0, late = 0;
  const canvas = renderer.domElement;

  /** 输入当前布局宽高，限制超大窗口的像素总量，返回是否重新分配了画布。 */
  function resize(w: number, h: number): boolean {
    if (!w || !h) return false;
    if (width !== w || height !== h) {
      width = w;
      height = h;
      ratio = Math.min(2, Math.max(1.25, devicePixelRatio), Math.sqrt(2800000 / (w * h)));
      late = 0;
    }
    if (canvas.width === Math.floor(w * ratio) && canvas.height === Math.floor(h * ratio)) return false;
    renderer.setDrawingBufferSize(w, h, ratio);
    return true;
  }

  /** 输入浏览器动画帧时间，连续卡顿才逐档降低超采样，返回是否需要立即重绘。 */
  function sample(now: number): boolean {
    const delta = now - previous;
    previous = now;
    if (ratio <= 1 || delta > 500) { late = 0; return false; }
    late = delta > 37 ? late + 1 : Math.max(0, late - 2);
    if (late < 15) return false;
    late = 0;
    ratio = Math.max(1, ratio * .75);
    return resize(width, height);
  }
  return { resize, sample };
}
