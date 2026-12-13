import {
  BoxGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, MeshBasicMaterial, Object3D, PointLight, ShaderMaterial,
  Vector3, type ColorRepresentation, type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type primitives, release, type Shape } from './models';

type Part = Shape | 'shell' | 'pool' | 'spark' | 'thread' | 'band';
const up = new Vector3(0, 1, 0);

/** 输入棋盘共用几何体和材质，返回可重复使用的实例批次。光晕、护罩和实体共用棋盘深度。 */
export function particles(shapes: ReturnType<typeof primitives>, material: Material) {
  const stage = new Group();
  const light = new PointLight(0xffffff, 0, 2.25);
  const fill = light.clone();
  stage.add(fill);
  const luminous = new MeshBasicMaterial();
  const glass = new ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec3 tint;
      varying vec3 eye;
      varying vec3 n;
      void main() {
        tint = instanceColor;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.);
        n = normalMatrix * mat3(instanceMatrix) * normal;
        eye = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 tint;
      varying vec3 eye;
      varying vec3 n;
      void main() {
        float edge = pow(1. - clamp(dot(normalize(n), normalize(eye)), 0., 1.), 2.);
        gl_FragColor = vec4(mix(tint, vec3(1.), edge * .8), .14 + edge * .85);
        #include <colorspace_fragment>
      }`,
  });
  const pool = new ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec3 tint;
      varying vec2 v;
      void main() {
        tint = instanceColor;
        v = position.xy * 2.;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec3 tint;
      varying vec2 v;
      void main() {
        float d = length(v);
        gl_FragColor = vec4(tint, .63 * (1. - smoothstep(.15, 1., d)));
        #include <colorspace_fragment>
      }`,
  });
  // 一整圈由错开接缝的短砖组成。仍然只交给显卡一个环实例，传送和多人换位也共用。
  const band = mergeGeometries(Array.from({ length: 16 }, (_, i) =>
    new BoxGeometry(.158, .043, .096).translate(0, .476, 0).rotateZ(i * Math.PI / 8)));
  const geometries = { ...shapes, shell: shapes.cap, pool: shapes.dot, spark: shapes.soft, thread: shapes.box, band };
  const batches = new Map<Part, InstancedMesh>();
  const part = new Object3D(), color = new Color(), direction = new Vector3();
  part.rotation.order = 'YXZ';

  /** 输入零件类型和颜色，写入当前局部变换。仅在首次遇到大量目标时扩充该形状的缓存。 */
  function store(shape: Part, tint: ColorRepresentation): void {
    let mesh = batches.get(shape);
    if (!mesh || mesh.count === mesh.instanceMatrix.count) {
      const paint = shape === 'shell' ? glass : shape === 'pool' ? pool
        : shape === 'spark' || shape === 'thread' || shape === 'band' ? luminous : material;
      const next = new InstancedMesh(geometries[shape], paint, mesh ? mesh.count * 2 : 32);
      next.frustumCulled = false;
      next.instanceMatrix.setUsage(DynamicDrawUsage);
      next.count = mesh?.count ?? 0;
      next.setColorAt(0, color);
      next.instanceColor!.setUsage(DynamicDrawUsage);
      if (mesh) {
        next.instanceMatrix.array.set(mesh.instanceMatrix.array);
        next.instanceColor!.array.set(mesh.instanceColor!.array);
        mesh.removeFromParent();
        mesh.dispose();
      }
      stage.add(next);
      batches.set(shape, next);
      mesh = next;
    }
    part.updateMatrix();
    mesh.setMatrixAt(mesh.count, part.matrix);
    mesh.setColorAt(mesh.count++, color.set(tint));
  }

  /** 输入形状、颜色、三维位置、尺寸与旋转，追加一个跟随地图深度遮挡的实体，无返回值。 */
  function add(shape: Part, tint: ColorRepresentation, x: number, y: number, z: number,
    w: number, h = w, d = w, rx = 0, ry = 0, rz = 0): void {
    if (w < .001 || h < .001 || d < .001) return;
    part.position.set(x, y, z);
    part.scale.set(w, h, d);
    part.rotation.set(rx, ry, rz);
    store(shape, tint);
  }

  /** 输入两端世界坐标、颜色和直径，构造精确连接两个目标的立体光束。 */
  function beam(a: Vector3, b: Vector3, tint: ColorRepresentation, width: number): void {
    direction.subVectors(b, a);
    const length = direction.length();
    if (length < .001 || width < .001) return;
    part.position.lerpVectors(a, b, .5);
    part.scale.set(width, length, width);
    part.quaternion.setFromUnitVectors(up, direction.normalize());
    store('thread', tint);
  }

  /** 无入参，清空本帧计数并关闭上一帧的动态光源。 */
  function begin(): void {
    light.intensity = 0;
    for (const mesh of batches.values()) mesh.count = 0;
  }

  /** 无入参，上传本帧实际使用的实例，并让棋子和街道受同一光源照亮。 */
  function end(): void {
    fill.position.copy(light.position);
    fill.color.copy(light.color);
    fill.intensity = light.intensity;
    for (const mesh of batches.values()) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  /** 无入参，释放独立材质和实例，不销毁棋盘复用的几何体。 */
  function dispose(): void {
    release(stage);
    light.removeFromParent();
    glass.dispose();
    geometries.band.dispose();
    pool.dispose();
    luminous.dispose();
  }
  return { stage, light, add, beam, begin, end, dispose };
}
