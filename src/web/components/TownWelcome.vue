<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { TownSeat } from '../town/figurePool';
import type { createWelcome } from '../town/welcome';

const props = defineProps<{ seats?: TownSeat[]; meId?: string; paused?: boolean }>();
const emit = defineEmits<{ unavailable: [] }>();
const canvas = ref<HTMLCanvasElement>();
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let stage: ReturnType<typeof createWelcome> | undefined;
let size: ResizeObserver | undefined, visibility: IntersectionObserver | undefined;
let frame = 0, last = 0, disposed = false;

/** 输入帧时间，只在画面可见且允许动态效果时继续请求绘制，无返回值。 */
function draw(now: number): void {
  if (!stage || document.hidden) return;
  if (stage.sample(now) || now - last >= 1000 / 30 - 1 || !last) {
    stage.draw(now, motion.matches);
    last = now;
  }
  if (!props.paused && !motion.matches) frame = requestAnimationFrame(draw);
}

/** 无入参，重绘一次，切回页面或收起弹窗后恢复动画，无返回值。 */
function refresh(): void {
  cancelAnimationFrame(frame);
  last = 0;
  // 滚动头像列表时，固定在窗口的舞台可能收到过期的离屏通知。
  // 只在刷新时读取实际位置，手机向下滚出预览区仍会停帧。
  const bounds = canvas.value?.getBoundingClientRect();
  if (bounds && bounds.bottom > 0 && bounds.top < innerHeight) draw(performance.now());
}

/** 无入参，按实际画布尺寸恢复构图，无返回值。 */
function resize(): void {
  if (!canvas.value) return;
  stage?.resize(canvas.value.clientWidth, canvas.value.clientHeight);
  refresh();
}

/** 无入参，同步本机视角下的公开席位并刷新角色，无返回值。 */
function seat(): void {
  stage?.seat(props.seats ?? [], props.meId);
  refresh();
}

/** 输入鼠标位置，将视差控制在岛屿附近，无返回值。 */
function look(event: PointerEvent): void {
  if (event.pointerType === 'mouse' && !props.paused && !motion.matches) stage?.look(event.clientX / innerWidth);
}

watch(() => [props.seats, props.meId], seat);
watch(() => props.paused, refresh);
onMounted(async () => {
  try {
    const { createWelcome } = await import('../town/welcome');
    if (disposed || !canvas.value) return;
    stage = createWelcome(canvas.value, !!props.seats);
    stage.seat(props.seats ?? [], props.meId);
    resize();
    size = new ResizeObserver(resize);
    size.observe(canvas.value);
    visibility = new IntersectionObserver(refresh);
    visibility.observe(canvas.value);
    window.addEventListener('pointermove', look);
    document.addEventListener('visibilitychange', refresh);
    motion.addEventListener('change', refresh);
  } catch (error) {
    console.warn('无法加载立体小镇', error);
    if (!disposed) emit('unavailable');
  }
});
onBeforeUnmount(() => {
  disposed = true;
  cancelAnimationFrame(frame);
  size?.disconnect();
  visibility?.disconnect();
  window.removeEventListener('pointermove', look);
  document.removeEventListener('visibilitychange', refresh);
  motion.removeEventListener('change', refresh);
  stage?.dispose();
});
</script>

<template>
  <canvas ref="canvas" class="town-welcome" aria-hidden="true" @webglcontextlost.prevent="!disposed && emit('unavailable')" />
</template>

<style scoped>
.town-welcome {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
  background: linear-gradient(#57baff, #c9f1ff 35%, #fffbd5 54%, #4fc6cb);
}
</style>
