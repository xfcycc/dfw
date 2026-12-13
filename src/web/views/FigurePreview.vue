<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { DirectionalLight, HemisphereLight, OrthographicCamera, PCFSoftShadowMap, Scene, WebGLRenderer } from 'three';
import { COLORS } from '../../shared/rules';
import { plastic } from '../town/bricks';
import { primitives, release } from '../town/models';
import { mascot } from '../town/figures';
import { FIGURES } from '../town/figurePool';

const angles = ['正面', '侧面', '背面', '棋盘'];
const turns = [0, -1.23, Math.PI, -.22];
const angle = ref(0), current = ref(0);
const gallery = ref<HTMLElement>(), dialog = ref<HTMLDialogElement>(), large = ref<HTMLCanvasElement>();
const span = 1.444;
const scene = new Scene(), camera = new OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, .1, 20);
const shapes = primitives(), material = plastic();
const renderer = new WebGLRenderer({ alpha: true, antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;
const sun = new DirectionalLight('#fff2dc', 2.25);
sun.position.set(-4, 7, 5);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -1, right: 1, top: 1.4, bottom: -.6, far: 14 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.bias = -.00022;
sun.shadow.normalBias = .004;
sun.shadow.intensity = .48;
const rim = new DirectionalLight('#c8eaff', .59);
rim.position.set(2, 3, -6);
scene.add(new HemisphereLight('#f7fdff', '#f6ceb9', 1.64), sun, rim);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let frame = 0, spin = 0, yaw = 0, start = 0, origin = 0, greeting = 0;
let subject: ReturnType<typeof mascot> | undefined;

/** 输入图鉴序号，返回与大厅或棋盘使用同一套装配逻辑的模型。 */
function figure(index: number) {
  return mascot(COLORS[index], FIGURES[index].id, shapes, material, angle.value === 3 ? 'free' : 'showcase');
}

/** 输入人偶、展示角度与目标画布，单个渲染器分批输出底图，无返回值。 */
function render(pawn: ReturnType<typeof mascot>, turn: number, canvas: HTMLCanvasElement): void {
  const w = canvas.width;
  if (renderer.domElement.width !== w) renderer.setSize(w, w, false);
  // 并排时共用落脚线，放大旋转时以单个公仔居中。
  const y = canvas === large.value ? pawn.height * .49 : angle.value === 3 ? .659 : .642;
  const pitch = angle.value === 3 ? .801 : .184;
  canvas.style.setProperty('--floor', (50 + 100 * y * Math.cos(pitch) / span) + '%');
  camera.position.set(0, y + 6 * Math.sin(pitch), 6 * Math.cos(pitch));
  camera.lookAt(0, y, 0);
  pawn.model.rotation.y = turn;
  scene.add(pawn.model);
  renderer.render(scene, camera);
  pawn.model.removeFromParent();
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, w);
  ctx.drawImage(renderer.domElement, 0, 0);
}

/** 输入视角编号，按帧逐格刷新图鉴，切换视角时取消上一轮的余项，无返回值。 */
function redraw(view: number): void {
  angle.value = view;
  const canvases = [...gallery.value!.querySelectorAll('canvas')];
  // 停留在图鉴底部切换视角时，先画屏幕上的人偶。
  const first = Math.max(0, canvases.findIndex(c => c.getBoundingClientRect().bottom > 0));
  let i = 0;
  cancelAnimationFrame(frame);
  /** 无入参，绘制一批人偶并立即释放实例，静置时不占用动画帧，无返回值。 */
  function batch(): void {
    const begin = performance.now();
    do {
      const index = (first + i++) % canvases.length;
      const pawn = figure(index);
      render(pawn, turns[view], canvases[index]);
      release(pawn.model);
    } while (i < canvases.length && performance.now() - begin < 9);
    if (i < canvases.length) frame = requestAnimationFrame(batch);
  }
  batch();
}

/** 输入人偶序号，放大当前造型，前后翻页时保留查看方向，无返回值。 */
function show(index: number): void {
  if (!dialog.value!.open) {
    dialog.value!.showModal();
    yaw = turns[angle.value];
  }
  current.value = (index + FIGURES.length) % FIGURES.length;
  clearFigure();
  subject = figure(current.value);
  render(subject, yaw, large.value!);
}

/** 输入当前时间，按需绘制旋转和招手。动作结束后停帧，无返回值。 */
function paint(now: number): void {
  spin = 0;
  if (!subject) return;
  const u = greeting ? Math.max(0, (now - greeting) / 910) : 1;
  if (u < 1) {
    const wave = Math.sin(Math.PI * u) * (.92 - .12 * Math.cos(6 * Math.PI * u));
    subject.animate(now, 0, wave);
    subject.squint(Math.sin(Math.PI * u) ** 6);
    spin = requestAnimationFrame(paint);
  } else {
    greeting = 0;
    subject.animate();
  }
  render(subject, yaw, large.value!);
}

/** 无入参，点按或键盘触发一次招手，减少动态效果时保持静止，无返回值。 */
function greet(): void {
  if (reduced.matches) return;
  greeting = performance.now();
  if (!spin) spin = requestAnimationFrame(paint);
}

/** 输入指针事件，以画布宽度换算转角，轻点和拖动分开响应，无返回值。 */
function rotate(e: PointerEvent): void {
  const canvas = large.value!;
  if (e.type === 'pointerdown') {
    canvas.setPointerCapture(e.pointerId);
    start = e.clientX;
    origin = yaw;
  } else if (canvas.hasPointerCapture(e.pointerId) && subject) {
    const shift = e.clientX - start;
    if (e.type === 'pointerup' && Math.abs(shift) < 5) greet();
    yaw = origin + shift / canvas.clientWidth * Math.PI * 2;
    if (!spin) spin = requestAnimationFrame(paint);
  }
}

/** 无入参，关闭或切换放大人偶时释放当前实例和未完成的拖动帧，无返回值。 */
function clearFigure(): void {
  cancelAnimationFrame(spin);
  spin = greeting = 0;
  if (subject) release(subject.model);
  subject = undefined;
}

onMounted(() => redraw(0));
onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  clearFigure();
  Object.values(shapes).forEach(s => s.dispose());
  material.dispose();
  sun.shadow.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
});
</script>

<template>
  <header>
    <h1>海岛公仔图鉴 <small>{{ FIGURES.length }}</small></h1>
    <p>每局随机分配，同局不重复。点开公仔可以旋转、招手。</p>
    <nav aria-label="展示角度">
      <button v-for="(label, i) in angles" :key="label" :aria-pressed="angle === i" @click="redraw(i)">{{ label }}</button>
    </nav>
  </header>
  <main ref="gallery">
    <button v-for="(model, i) in FIGURES" :key="model.id" @click="show(i)">
      <small>{{ String(i + 1).padStart(2, '0') }}</small>
      <canvas width="320" height="320" aria-hidden="true"></canvas>
      <b>{{ model.name }}</b>
    </button>
  </main>
  <dialog ref="dialog" aria-labelledby="name" @close="clearFigure" @keydown.left.prevent="show(current - 1)" @keydown.right.prevent="show(current + 1)">
    <button class="close" aria-label="关闭" @click="dialog?.close()">×</button>
    <canvas ref="large" width="960" height="960" role="button" tabindex="0" aria-label="向公仔打招呼"
      @pointerdown="rotate" @pointermove="rotate" @pointerup="rotate" @keydown.enter.prevent="greet" @keydown.space.prevent="greet"></canvas>
    <footer>
      <button aria-label="上一个" @click="show(current - 1)">‹</button>
      <div aria-live="polite">
        <b id="name">{{ FIGURES[current].name }}</b>
        <small>{{ current + 1 }} / {{ FIGURES.length }} · 拖动旋转<span v-if="!reduced.matches"> · 点按招手</span></small>
      </div>
      <button aria-label="下一个" @click="show(current + 1)">›</button>
    </footer>
  </dialog>
</template>

<style scoped>
:global(body) {
  margin: 0; color: #58321d; font: 16px/1.3 system-ui, sans-serif;
  background: radial-gradient(circle, #ffffff60 2px, transparent 3px) 0 0 / 24px 24px, #8cdcdc;
}
header, nav, footer, h1 { display: flex; align-items: center; gap: 9px; }
header {
  position: sticky; z-index: 2; top: 0; justify-content: space-between; flex-wrap: wrap;
  padding: 13px 3vw 16px; background: #fff3cc; border-bottom: 3px solid; box-shadow: 0 5px #4a7c7255;
}
h1 { margin: 0; font-size: 21px; letter-spacing: .05em; }
h1 small { padding: 2px 9px; background: #ffcc40; border-radius: 8px; font-size: 15px; }
p { margin: 0 auto 0 8px; color: #835932; font-size: 13px; }
button, dialog { color: inherit; border-radius: 14px; background: #fff9e8; border: 2px solid; box-shadow: 0 4px #ae6834; }
button { padding: 6px 14px; font: inherit; font-weight: 800; cursor: pointer; }
button:hover, button:focus-visible { background: #ffed9b; outline-color: #0d838d; }
button[aria-pressed=true], button:active { transform: translateY(3px); box-shadow: 0 1px #ae6834; background: #ffbf33; }
main { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin: 20px auto; width: min(94%, clamp(565px, 150svh - 296px, 1060px)); }
main button { padding: 4px; min-width: 0; position: relative; }
main small { position: absolute; top: 7px; left: 9px; color: #996f4b; font-size: 12px; }
main b { display: block; padding: 5px 0; font-size: 14px; }
canvas { display: block; width: 100%; border-radius: 9px; background: radial-gradient(ellipse 29% 7% at 50% var(--floor, 87%), #77432259, transparent), #ffedc6; }
main button:nth-child(4n+2) canvas { background-color: #c8eae8; }
main button:nth-child(4n+3) canvas { background-color: #f7dce2; }
main button:nth-child(4n) canvas { background-color: #ddedc9; }
dialog { padding: 10px; width: min(85vw, 70dvh, 560px); }
dialog::backdrop { background: #18243899; }
dialog canvas { touch-action: none; cursor: grab; }
dialog canvas:active { cursor: grabbing; }
dialog button { font: bold 24px/1 system-ui; padding: 7px 13px; }
.close { position: absolute; right: 16px; top: 16px; }
footer { justify-content: space-between; text-align: center; padding: 14px 6px 6px; }
footer small { display: block; font-size: 12px; color: #996f4b; margin-top: 5px; }
@media (max-width: 920px) { p { display: none; } }
@media (max-width: 600px) {
  header { justify-content: center; padding: 8px 0 12px; }
  main { grid-template-columns: repeat(2, 1fr); gap: 12px 9px; }
  main small { font-size: 10px; }
  nav button { padding: 5px 12px; font-size: 14px; }
}
</style>
