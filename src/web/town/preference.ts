import { ref } from 'vue';

/** 无入参，返回当前页面的棋盘模式与持久化入口。渲染失败时仅回退当前页面。 */
export function useBoardView() {
  const town = ref(localStorage.getItem('dfw:board-view') !== 'flat');

  /** 输入是否启用立体地图，记住本机偏好，无返回值。 */
  function setTown(active: boolean): void {
    town.value = active;
    localStorage.setItem('dfw:board-view', active ? 'town' : 'flat');
  }
  return { town, setTown };
}
