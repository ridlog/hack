import type { MomentT } from "./api";

export interface Tick {
  percent: number;
  moment: MomentT;
}

/** 事件映射为时间轴刻度；位置相近的合并，保留时长更长的一个。 */
export function layoutTicks(moments: MomentT[], duration: number, clusterGap = 1.5): Tick[] {
  if (duration <= 0) return [];
  const sorted = [...moments]
    .map((m) => ({ percent: (m.start / duration) * 100, moment: m }))
    .sort((a, b) => a.percent - b.percent);

  const ticks: Tick[] = [];
  for (const item of sorted) {
    const last = ticks[ticks.length - 1];
    if (last && item.percent - last.percent < clusterGap) {
      const lastDur = last.moment.duration ?? 0;
      const curDur = item.moment.duration ?? 0;
      if (curDur > lastDur) ticks[ticks.length - 1] = item;
    } else {
      ticks.push(item);
    }
  }
  return ticks;
}
