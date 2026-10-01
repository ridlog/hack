import type { MomentT, SentenceT } from "./api";

export interface TokenGroup {
  token: string;
  count: number;
  start: number;
}

export interface OpenerChip {
  token: string;
  time: number;
}

export function pct(count: number, total: number): number {
  return total > 0 ? Math.round((count / total) * 100) : 0;
}

/** 与后端 normalize_token 对齐：剥掉尾部标点并小写。 */
function normToken(s: string): string {
  return s.trim().toLowerCase().replace(/[.,!?;:'"“”’（）()、。，！？；：…]+$/g, "");
}

/** 按词形聚合事件（大小写/标点归一），按次数降序。 */
export function groupByToken(moments: MomentT[], types: string[]): TokenGroup[] {
  const map = new Map<string, TokenGroup>();
  for (const moment of moments) {
    if (!types.includes(moment.type)) continue;
    const token = normToken(moment.detail);
    if (!token) continue;
    const current = map.get(token);
    if (current) {
      current.count += 1;
      current.start = Math.min(current.start, moment.start);
    } else {
      map.set(token, { token, count: 1, start: moment.start });
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.start - b.start);
}

/** 从 top_openers 找出每个句首词出现的具体时间点（做回放 chips）。 */
export function openerChips(sentences: SentenceT[], topOpeners: Record<string, number>): OpenerChip[] {
  const chips: OpenerChip[] = [];
  if (!Object.keys(topOpeners).length) return chips;
  for (const sentence of sentences) {
    const raw = sentence.words[0]?.text?.trim() ?? "";
    if (topOpeners[normToken(raw)]) {
      chips.push({ token: raw.replace(/[,，]$/, ""), time: sentence.start });
    }
  }
  return chips;
}
