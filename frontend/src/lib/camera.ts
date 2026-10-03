/** 摄像头采集层：MediaPipe Face Landmarker 加载 + 关键点→头姿/表情度量 + 时序归一化。
 *  纯函数部分（headMetrics/GazeCollector）有单测；模型加载走动态 import，按需加载。 */

export interface Landmark {
  x: number;
  y: number;
}

export interface HeadSample {
  pitch: number;
  yaw: number;
  smile: number;
  face: boolean;
}

const LM = { eyeL: 33, eyeR: 263, nose: 1, chin: 152, earL: 234, earR: 454 };

/** 关键点 + blendshape → 头姿相对度量（度）与微笑强度。 */
export function headMetrics(landmarks: Landmark[], blend: Map<string, number>): HeadSample {
  const nose = landmarks[LM.nose];
  const eyeMidY = (landmarks[LM.eyeL].y + landmarks[LM.eyeR].y) / 2;
  const chin = landmarks[LM.chin];
  const earSpan = landmarks[LM.earR].x - landmarks[LM.earL].x;

  // 偏航：鼻尖相对两耳中点的水平偏移，映射到 ±45°
  const yawRatio = earSpan > 1e-6 ? (nose.x - (landmarks[LM.earL].x + landmarks[LM.earR].x) / 2) / (earSpan / 2) : 0;
  // 俯仰：鼻尖在"眼线→下巴"区间中的位置（0=眼线，100=下巴），低头时数值变大
  const pitchSpan = chin.y - eyeMidY;
  const pitch = pitchSpan > 1e-6 ? ((nose.y - eyeMidY) / pitchSpan) * 100 : 50;

  const smile = ((blend.get("mouthSmileLeft") ?? 0) + (blend.get("mouthSmileRight") ?? 0)) / 2;
  return { pitch: Math.round(pitch * 10) / 10, yaw: Math.round(yawRatio * 45 * 10) / 10, smile: Math.round(smile * 1000) / 1000, face: true };
}

/** 时序采集器：原始样本 → 个体基线归一 → 4Hz 精简时序（对齐后端 gaze 契约）。 */
export class GazeCollector {
  private raw: { t: number; pitch: number; yaw: number; smile: number; face: boolean }[] = [];
  private start = 0;

  begin(now: number) {
    this.start = now;
  }

  add(pitch: number, yaw: number, smile: number, now?: number) {
    const t = ((now ?? performance.now()) - this.start) / 1000;
    this.raw.push({ t, pitch, yaw, smile, face: true });
  }

  addLost(now?: number) {
    const t = ((now ?? performance.now()) - this.start) / 1000;
    this.raw.push({ t, pitch: 0, yaw: 0, smile: 0, face: false });
  }

  /** 基线 = 前 8 个有效样本的中位数；返回 {t, pitch, yaw, smile, face}[]。 */
  build(maxSamples: number): { t: number; pitch: number; yaw: number; smile: number; face: boolean }[] {
    const valid = this.raw.filter((s) => s.face).slice(0, 8);
    if (!valid.length) return [];
    const med = (arr: number[]) => arr.slice().sort((a, b) => a - b)[Math.floor(arr.length / 2)];
    const pitchBase = med(valid.map((s) => s.pitch));
    const yawBase = med(valid.map((s) => s.yaw));

    const out = this.raw.map((s) => ({
      t: Math.round(s.t * 100) / 100,
      pitch: s.face ? Math.round((s.pitch - pitchBase) * 10) / 10 : 0,
      yaw: s.face ? Math.round((s.yaw - yawBase) * 10) / 10 : 0,
      smile: s.smile,
      face: s.face,
    }));
    if (out.length <= maxSamples) return out;
    const step = out.length / maxSamples;
    return Array.from({ length: maxSamples }, (_, i) => out[Math.floor(i * step)]);
  }
}

/** 懒加载 FaceLandmarker（模型与 wasm 走 CDN，仅开启摄像头时下载）。 */
export async function createFaceLandmarker() {
  const vision = await import("@mediapipe/tasks-vision");
  const fileset = await vision.FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm",
  );
  return vision.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
      delegate: "GPU",
    },
    outputFaceBlendshapes: true,
    runningMode: "VIDEO",
    numFaces: 1,
  });
}

/** 一次检测结果 → 头姿样本；无人脸返回 null。 */
export function detectToSample(result: {
  faceLandmarks: Landmark[][];
  faceBlendshapes: { categories: { categoryName: string; score: number }[] }[];
}): HeadSample | null {
  const lm = result.faceLandmarks?.[0];
  if (!lm || !lm.length) return null;
  const blend = new Map<string, number>();
  for (const c of result.faceBlendshapes?.[0]?.categories ?? []) blend.set(c.categoryName, c.score);
  return headMetrics(lm, blend);
}
