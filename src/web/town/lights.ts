import { InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial } from 'three';
import type { Ground } from './camera';

export type TileLight = 'dim' | 'eligible' | 'hover' | 'selected' | undefined;
const intensity = { dim: 1, eligible: 2, hover: 3, selected: 4 };

/** 输入格子中心，返回共用一个绘制批次的地面高亮。建筑和角色能正常遮住后方的光圈。 */
export function tileLights(points: Ground[]) {
  const marks = new InstancedBufferAttribute(new Float32Array(points.length), 1);
  const geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  geometry.setAttribute('mark', marks);
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float mark;
      varying float state;
      varying vec2 ground;
      void main() {
        state = mark;
        ground = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying float state;
      varying vec2 ground;
      void main() {
        if (state < .5) discard;
        vec2 q = abs(ground) - .373;
        float edge = .115 - length(max(q, 0.)) - min(max(q.x, q.y), 0.);
        float aa = max(.003, fwidth(edge));
        float mask = smoothstep(-aa, aa, edge);
        if (state < 1.5) {
          gl_FragColor = vec4(.012, .042, .061, mask * .58);
        } else {
          vec3 color = state > 3.5 ? vec3(1.,.535,.006) :
                       state > 2.5 ? vec3(.86,.99,1.) : vec3(.0,.68,.31);
          float rim = 1. - smoothstep(.055 - aa, .055 + aa, edge);
          float gleam = 1. - smoothstep(.0, .025 + aa, abs(edge - .05));
          gl_FragColor = vec4(mix(color, vec3(1.), gleam), mask * (.14 + rim * .86));
        }
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new InstancedMesh(geometry, material, points.length);
  const matrix = new Matrix4();
  points.forEach(({ x, z }, i) => mesh.setMatrixAt(i, matrix.makeTranslation(x, .007, z)));
  let previous: TileLight[] | undefined;

  /** 输入逐格光效，仅在选区改变时上传新状态，无返回值。 */
  function show(lights: TileLight[]): void {
    if (lights === previous) return;
    previous = lights;
    mesh.visible = lights.some(Boolean);
    if (!mesh.visible) return;
    lights.forEach((value, i) => marks.setX(i, value ? intensity[value] : 0));
    marks.needsUpdate = true;
  }
  /** 无入参，换图或退出时释放选区材质与缓冲，无返回值。 */
  function dispose(): void {
    mesh.removeFromParent();
    mesh.dispose();
    geometry.dispose();
    material.dispose();
  }
  return { mesh, show, dispose };
}
