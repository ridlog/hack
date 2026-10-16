import type { SentenceT } from "./api";

export interface OriginalClip {
  ok: true;
  start: number;
  end: number;
  quoteStart: number;
  quoteEnd: number;
}

export interface DisabledOriginalClip {
  ok: false;
  reason: string;
}

export type OriginalClipResult = OriginalClip | DisabledOriginalClip;

export function supportsLocalPractice(env: Pick<Window, "speechSynthesis"> & { MediaRecorder?: typeof MediaRecorder }) {
  return {
    tts: Boolean(env.speechSynthesis),
    recorder: Boolean(env.MediaRecorder),
  };
}

export function pickEnglishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  return voices.find((voice) => voice.localService && voice.lang.toLowerCase().startsWith("en")) ?? null;
}

export function createObjectUrlStore(
  create = URL.createObjectURL.bind(URL),
  revoke = URL.revokeObjectURL.bind(URL),
) {
  const urls = new Set<string>();
  return {
    add(blob: Blob): string {
      const url = create(blob);
      urls.add(url);
      return url;
    },
    clear() {
      for (const url of urls) revoke(url);
      urls.clear();
    },
  };
}

export function buildOriginalClip(sentences: SentenceT[], quote: string, quoteTime: number | null): OriginalClipResult {
  if (quoteTime == null) {
    return { ok: false, reason: "The original clip has no timestamp. Listen to the model and record a take." };
  }

  const quoteTokens = tokenize(quote);
  if (quoteTokens.length === 0) {
    return { ok: false, reason: "The original quote could not be located precisely. Listen to the model and record a take." };
  }

  const words = sentences.flatMap((sentence) => sentence.words).sort((a, b) => a.start - b.start);
  const tokens = words.map((word) => normalizeToken(word.text));
  const matches: OriginalClip[] = [];
  for (let startIndex = findSubsequence(tokens, quoteTokens); startIndex >= 0; startIndex = findSubsequence(tokens, quoteTokens, startIndex + 1)) {
    const first = words[startIndex];
    const last = words[startIndex + quoteTokens.length - 1];
    if (!first || !last) continue;
    matches.push({
      ok: true,
      start: roundTime(Math.max(0, first.start - 0.3)),
      end: roundTime(last.end + 0.3),
      quoteStart: roundTime(first.start),
      quoteEnd: roundTime(last.end),
    });
  }
  const nearest = matches.sort((a, b) => distanceToClip(a, quoteTime) - distanceToClip(b, quoteTime))[0];
  if (nearest) return nearest;

  return { ok: false, reason: "The original quote could not be located precisely. Listen to the model and record a take." };
}

function distanceToClip(clip: OriginalClip, t: number): number {
  if (t >= clip.quoteStart && t <= clip.quoteEnd) return 0;
  return Math.min(Math.abs(clip.quoteStart - t), Math.abs(clip.quoteEnd - t));
}

function findSubsequence(words: string[], quote: string[], from = 0): number {
  for (let i = from; i <= words.length - quote.length; i++) {
    let ok = true;
    for (let j = 0; j < quote.length; j++) {
      if (words[i + j] !== quote[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return i;
  }
  return -1;
}

function tokenize(text: string): string[] {
  return text.split(/\s+/).map(normalizeToken).filter(Boolean);
}

function normalizeToken(text: string): string {
  return text
    .toLowerCase()
    .replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, "")
    .replace(/[’]/g, "'");
}

function roundTime(value: number): number {
  return Math.round(value * 100) / 100;
}
