import { LatheGeometry, MeshPhongMaterial, Uint8BufferAttribute, Vector2, type BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/** 无入参，返回积木共用的塑料材质。实例色决定零件颜色，顶点色只为拼合处压暗。 */
export function plastic() {
  return new MeshPhongMaterial({ vertexColors: true, specular: '#504a49', shininess: 32 });
}

/** 输入几何体和底缘的明度，返回带接缝阴影的几何体。颜色按场景初始化一次。 */
export function shade<T extends BufferGeometry>(shape: T, foot = 255): T {
  const p = shape.getAttribute('position');
  const colors = new Uint8Array(p.count * 3).fill(255);
  if (foot < 255) for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < -.42) colors.fill(foot, i * 3, i * 3 + 3);
  }
  shape.setAttribute('color', new Uint8BufferAttribute(colors, 3, true));
  return shape;
}

/** 输入倒角分段、半径和底缘亮度，返回共用顶点的塑料砖体。纯色零件无需按贴图边界拆点。 */
function molded(segments: number, radius: number, foot: number) {
  const box = new RoundedBoxGeometry(1, 1, 1, segments, radius).deleteAttribute('uv');
  return shade(mergeVertices(box), foot);
}

/** 无入参，返回带底脚和倒角的凸点、单粒砖、双粒砖与四粒方砖。 */
export function brickShapes() {
  const stud = shade(mergeVertices(new LatheGeometry([
    new Vector2(.512, -.5), new Vector2(.49, .33), new Vector2(.443, .5), new Vector2(0, .5),
  ], 12).deleteAttribute('uv')), 143);
  const soft = molded(1, .062, 196);
  // 将凸点并进砖体，零件飞出、翻滚和装配时不会分离，也不需要逐个提交绘制。
  /** 输入横纵凸点数，返回以砖体中心为原点的整体零件。 */
  function piece(cols: number, rows: number) {
    const parts: BufferGeometry[] = [soft];
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      parts.push(stud.clone().scale(.59 / cols, .24, .59 / rows)
        .translate((i + .5) / cols - .5, .616, (j + .5) / rows - .5));
    }
    return mergeGeometries(parts);
  }
  return { soft, stud, peg: piece(1, 1), brick: piece(2, 1), plate: piece(2, 2),
    cap: molded(2, .185, 224), dice: molded(4, .142, 255) };
}
