import { inject, ref, type InjectionKey, type Ref } from 'vue';

/** 同一页面的棋盘、卡面和挂载到 body 的弹窗共享视图。独立的平面放映室沿用原画。 */
export const townView: InjectionKey<Ref<boolean>> = Symbol('townView');

/** 无入参，返回当前页面的棋盘模式与持久化入口。渲染失败时仅回退当前页面。 */
export function useBoardView() {
  const town = inject(townView, () => ref(localStorage.getItem('dfw:board-view') !== 'flat'), true);

  /** 输入是否启用立体地图，记住本机偏好，无返回值。 */
  function setTown(active: boolean): void {
    town.value = active;
    localStorage.setItem('dfw:board-view', active ? 'town' : 'flat');
  }
  return { town, setTown };
}
