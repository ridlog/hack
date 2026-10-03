export interface WordT {
  text: string;
  start: number;
  end: number;
}

export interface SentenceT {
  index: number;
  start: number;
  end: number;
  text: string;
  words: WordT[];
}

export interface MomentT {
  type: "filler" | "elongation" | "weak" | "pause" | "repeat" | "opener" | "crutch";
  start: number;
  end: number;
  duration: number | null;
  detail: string;
  sentence_index: number | null;
  word_indexes: number[] | null;
}

export interface StatsT {
  duration_s: number;
  word_count: number;
  sentence_count: number;
  net_wpm: number;
  gross_wpm: number;
  filler_count: number;
  weak_filler_count: number;
  pause_count: number;
  pause_total_s: number;
  repeat_count: number;
  top_crutch: Record<string, number>;
  top_openers: Record<string, number>;
}

export interface RatePointT {
  t: number;
  wpm: number;
}

export type ScenarioT = "interview" | "speech";

export interface PitchPointT {
  t: number;
  hz: number;
}

export interface ProsodyT {
  mean_hz: number;
  std_st: number;
  range_st: number;
  voiced_ratio: number;
  monotone: boolean | null;
}

export interface GazeSummaryT {
  note_ratio: number;
  zones: Record<string, number>;
  coverage: number;
  fixed_ratio: number;
  smile_mean: number;
  samples: number;
}

export interface GazePointT {
  t: number;
  pitch: number;
  yaw: number;
  smile: number;
  face: boolean;
}

export interface StrengthCardT {
  quote_en: string | null;
  quote_time: number | null;
  why_zh: string;
}

export interface GrowthCardT {
  quote_en: string;
  quote_time: number | null;
  why_zh: string;
  fix_en: string | null;
  fix_zh: string | null;
}

export interface CoachT {
  source: "llm" | "heuristic";
  summary_zh: string[];
  strengths: StrengthCardT[];
  growth_areas: GrowthCardT[];
  follow_ups: string[];
}

export interface SessionT {
  id: string;
  created_at: string;
  question: string;
  scenario: ScenarioT;
  duration_s: number;
  audio_url: string;
  sentences: SentenceT[];
  moments: MomentT[];
  stats: StatsT;
  rate_series: RatePointT[];
  prosody: ProsodyT;
  pitch_series: PitchPointT[];
  gaze: GazeSummaryT | null;
  gaze_series: GazePointT[];
  coach: CoachT;
  coach_pending: boolean;
  asr_model: string;
}

export async function submitAudio(
  blob: Blob,
  question: string,
  scenario: ScenarioT,
  gazeSeries?: { t: number; pitch: number; yaw: number; smile: number; face: boolean }[],
  signal?: AbortSignal,
): Promise<SessionT> {
  const form = new FormData();
  form.append("audio", blob, "recording.wav");
  form.append("question", question);
  form.append("scenario", scenario);
  if (gazeSeries && gazeSeries.length >= 20) {
    form.append("gaze", JSON.stringify(gazeSeries));
  }
  const resp = await fetch("/api/sessions", { method: "POST", body: form, signal });
  if (!resp.ok) throw new Error(`上传失败 (${resp.status})`);
  return resp.json();
}

export async function fetchSession(id: string, signal?: AbortSignal): Promise<SessionT> {
  const resp = await fetch(`/api/sessions/${id}`, { signal });
  if (!resp.ok) throw new Error(`加载失败 (${resp.status})`);
  return resp.json();
}

export interface AuthState {
  beta_required: boolean;
  authed: boolean;
}

export async function authMe(signal?: AbortSignal): Promise<AuthState> {
  const resp = await fetch("/api/auth/me", { signal });
  if (!resp.ok) throw new Error(`状态检查失败 (${resp.status})`);
  return resp.json();
}

export async function login(username: string, password: string): Promise<void> {
  const resp = await fetch("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!resp.ok) {
    const detail = await resp.json().then((d) => d?.detail).catch(() => null);
    throw new Error(detail ?? (resp.status === 401 ? "账号或密码错误" : `登录失败 (${resp.status})`));
  }
}
