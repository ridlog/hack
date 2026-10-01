import type { MomentT } from "./api";

export type TokenKind = "plain" | "filler" | "weak" | "repeat";

export interface Segment {
  kind: TokenKind;
  text: string;
}

const KIND_BY_TYPE: Record<string, TokenKind> = {
  filler: "filler",
  elongation: "filler",
  weak: "weak",
  crutch: "weak",
  repeat: "repeat",
};

/** 把一句的词按事件类型分组，得到渲染用的连续片段。 */
export function buildTokenSegments(
  words: string[],
  moments: MomentT[],
  sentenceIndex: number,
): Segment[] {
  const kinds = new Array<TokenKind>(words.length).fill("plain");
  for (const m of moments) {
    const kind = KIND_BY_TYPE[m.type];
    if (!kind || !m.word_indexes || m.sentence_index !== sentenceIndex) continue;
    for (let i = m.word_indexes[0]; i <= Math.min(m.word_indexes[1], words.length - 1); i++) {
      if (kinds[i] === "plain") kinds[i] = kind;
    }
  }

  const segments: Segment[] = [];
  let current: Segment | null = null;
  for (let i = 0; i < words.length; i++) {
    if (current && current.kind === kinds[i]) {
      current.text += ` ${words[i]}`;
    } else {
      current = { kind: kinds[i], text: words[i] };
      segments.push(current);
    }
  }
  return segments;
}
