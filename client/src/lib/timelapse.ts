// Timelapse and replay: dated photos of one or more poses, over any range, as a smooth reel.
//
// plan → frames (one per photo day, the newest photo of each pose that day), fitted to a length the
// reader picks (15, 30, 60 s, or a fixed time per frame). Frames are drawn body-aligned when the
// photo has landmarks, so the change on screen is the body, not the camera. Exports MP4 (WebM where
// the browser can't make MP4) and GIF, all on the device, with progress and Cancel.
import type { Landmark } from './types';
import { LM } from './geometry';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';

export interface Alignment {
  shoulderMid: { x: number; y: number };
  hipMid: { x: number; y: number };
}

/** One panel's source: a photo with its own alignment. */
export interface Panel {
  img: HTMLImageElement;
  alignment: Alignment | null;
}

export interface ReelFrame {
  date: string; // local YYYY-MM-DD
  panels: (Panel | null)[]; // one per chosen pose; null = no photo of that pose that day
  lines: string[]; // overlay text, already formatted for the reader (date, day count, weight...)
}

export interface DrawOpts {
  align: boolean;
  bg: string;
  text: string;
  accent: string;
  font: string;
  labels?: string[]; // one per panel (pose names), shown small at the top of each
}

/** Compute alignment anchors (in image pixels) from normalized landmarks. */
export function alignmentFromLandmarks(landmarks: Landmark[], imgW: number, imgH: number): Alignment | null {
  const need = [LM.lShoulder, LM.rShoulder, LM.lHip, LM.rHip];
  if (need.some((i) => !landmarks[i] || (landmarks[i].visibility ?? 1) < 0.3)) return null;
  const px = (i: number) => ({ x: landmarks[i].x * imgW, y: landmarks[i].y * imgH });
  const lSh = px(LM.lShoulder), rSh = px(LM.rShoulder);
  const lHip = px(LM.lHip), rHip = px(LM.rHip);
  return {
    shoulderMid: { x: (lSh.x + rSh.x) / 2, y: (lSh.y + rSh.y) / 2 },
    hipMid: { x: (lHip.x + rHip.x) / 2, y: (lHip.y + rHip.y) / 2 },
  };
}

// ---- planning (pure: tested) ------------------------------------------------------------------------

export interface PhotoRef { id: number; date: string; pose: string | null; created_at?: string }

/**
 * Group photos into days: for each day in [from, to] that has a photo of at least one chosen pose,
 * the newest photo of each pose. Days come out oldest first.
 */
export function planDays<T extends PhotoRef>(photos: T[], poses: string[], from?: string, to?: string): { date: string; picks: (T | null)[] }[] {
  const byDay = new Map<string, Map<string, T>>();
  for (const p of photos) {
    if (!p.pose || !poses.includes(p.pose)) continue;
    if ((from && p.date < from) || (to && p.date > to)) continue;
    const day = byDay.get(p.date) ?? new Map<string, T>();
    const had = day.get(p.pose);
    if (!had || (p.created_at ?? '') > (had.created_at ?? '') || ((p.created_at ?? '') === (had.created_at ?? '') && p.id > had.id)) day.set(p.pose, p);
    byDay.set(p.date, day);
  }
  return [...byDay.keys()].sort().map((date) => ({ date, picks: poses.map((id) => byDay.get(date)!.get(id) ?? null) }));
}

export const MIN_HOLD_MS = 120; // faster than this and a frame is gone before it registers
export const MAX_HOLD_MS = 2500;
export const END_HOLD_MS = 1500; // the last frame stays a moment: it is the point of the reel

/**
 * Fit n frames into a target length. Too many frames for the length keeps an even spread
 * (first and last always kept); the hold per frame follows from the rest.
 */
export function fitToLength(n: number, targetMs: number): { keep: number[]; holdMs: number } {
  if (n <= 0) return { keep: [], holdMs: 0 };
  const body = Math.max(targetMs - END_HOLD_MS, MIN_HOLD_MS);
  const maxFrames = Math.max(1, Math.floor(body / MIN_HOLD_MS));
  let keep = [...Array(n).keys()];
  if (n > maxFrames) {
    const step = (n - 1) / (maxFrames - 1 || 1);
    keep = [...new Set(Array.from({ length: maxFrames }, (_, i) => Math.round(i * step)))];
  }
  const holdMs = Math.min(MAX_HOLD_MS, Math.max(MIN_HOLD_MS, Math.floor(body / keep.length)));
  return { keep, holdMs };
}

// ---- drawing -----------------------------------------------------------------------------------------

function drawPanel(ctx: CanvasRenderingContext2D, panel: Panel, x: number, y: number, w: number, h: number, align: boolean) {
  const img = panel.img;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (align && panel.alignment) {
    const a = panel.alignment;
    const torsoPx = Math.hypot(a.shoulderMid.x - a.hipMid.x, a.shoulderMid.y - a.hipMid.y) || ih * 0.25;
    const scale = (h * 0.3) / torsoPx; // every photo drawn to the same torso height
    const cx = (a.shoulderMid.x + a.hipMid.x) / 2, cy = (a.shoulderMid.y + a.hipMid.y) / 2;
    ctx.translate(x + w / 2, y + h * 0.46);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
    ctx.drawImage(img, 0, 0, iw, ih);
  } else {
    const scale = Math.min(w / iw, h / ih);
    ctx.drawImage(img, x + (w - iw * scale) / 2, y + (h - ih * scale) / 2, iw * scale, ih * scale);
  }
  ctx.restore();
}

/** Draw one frame: the panels side by side, the overlay lines, and a progress bar along the bottom. */
export function drawReel(ctx: CanvasRenderingContext2D, frame: ReelFrame, W: number, H: number, o: DrawOpts, progress = 0) {
  ctx.save();
  ctx.fillStyle = o.bg;
  ctx.fillRect(0, 0, W, H);
  const n = Math.max(frame.panels.length, 1);
  const pw = W / n;
  const bar = Math.round(H * 0.11);
  frame.panels.forEach((p, i) => {
    if (p) drawPanel(ctx, p, i * pw, 0, pw, H - bar, o.align);
    else {
      ctx.fillStyle = o.text;
      ctx.globalAlpha = 0.35;
      ctx.font = `${Math.round(H * 0.022)}px ${o.font}`;
      ctx.textAlign = 'center';
      ctx.fillText('·', i * pw + pw / 2, (H - bar) / 2);
      ctx.globalAlpha = 1;
      ctx.textAlign = 'start';
    }
    const label = o.labels?.[i];
    if (label && n > 1) {
      ctx.font = `600 ${Math.round(H * 0.02)}px ${o.font}`;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      const tw = ctx.measureText(label).width;
      ctx.fillRect(i * pw + 10, 10, tw + 16, Math.round(H * 0.034));
      ctx.fillStyle = '#fff';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, i * pw + 18, 10 + Math.round(H * 0.017));
    }
  });
  // the caption bar
  ctx.fillStyle = o.bg;
  ctx.fillRect(0, H - bar, W, bar);
  ctx.textBaseline = 'middle';
  const [first, ...rest] = frame.lines;
  ctx.fillStyle = o.text;
  ctx.font = `700 ${Math.round(bar * 0.3)}px ${o.font}`;
  if (first) ctx.fillText(first, W * 0.04, H - bar * 0.62);
  ctx.globalAlpha = 0.75;
  ctx.font = `${Math.round(bar * 0.22)}px ${o.font}`;
  if (rest.length) ctx.fillText(rest.join('   '), W * 0.04, H - bar * 0.26);
  ctx.globalAlpha = 1;
  ctx.fillStyle = o.accent;
  ctx.fillRect(0, H - 6, W * Math.min(1, Math.max(0, progress)), 6);
  ctx.restore();
}

/** A crossfade between two frames, t from 0 (a) to 1 (b). */
export function drawBlend(ctx: CanvasRenderingContext2D, a: ReelFrame, b: ReelFrame, t: number, W: number, H: number, o: DrawOpts, progress: number) {
  drawReel(ctx, a, W, H, o, progress);
  if (t <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, t);
  drawReel(ctx, b, W, H, o, progress);
  ctx.restore();
}

// ---- timing shared by preview and export ---------------------------------------------------------------

export interface Timing { holdMs: number; fadeMs: number }

/** Where the reel is at time ms: the frame index, the next one, and how far into the fade. */
export function at(ms: number, count: number, t: Timing): { i: number; next: number; fade: number; done: boolean } {
  const total = count * t.holdMs + END_HOLD_MS;
  if (ms >= total || count === 0) return { i: Math.max(count - 1, 0), next: Math.max(count - 1, 0), fade: 0, done: true };
  const i = Math.min(count - 1, Math.floor(ms / t.holdMs));
  const into = ms - i * t.holdMs;
  const fadeStart = t.holdMs - t.fadeMs;
  const fade = i < count - 1 && t.fadeMs > 0 && into > fadeStart ? (into - fadeStart) / t.fadeMs : 0;
  return { i, next: Math.min(i + 1, count - 1), fade, done: false };
}
export const totalMs = (count: number, t: Timing) => count * t.holdMs + END_HOLD_MS;

// ---- export ------------------------------------------------------------------------------------------

const abortError = () => new DOMException('Cancelled', 'AbortError');

function pickMime(): string {
  // MP4 first: phones, Strava and most social apps play it, many reject WebM outright.
  for (const c of ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c)) return c;
  }
  return 'video/webm';
}
export const extForMime = (mime: string) => (mime.includes('mp4') ? 'mp4' : mime.includes('gif') ? 'gif' : 'webm');
export const canRecordVideo = () => typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';

interface ExportOpts {
  width: number;
  height: number;
  timing: Timing;
  draw: DrawOpts;
  signal?: AbortSignal;
  onProgress?: (p: number) => void;
}

/**
 * Video through MediaRecorder: the canvas is recorded as it plays, so this takes as long as the reel.
 * ponytail: real time. WebCodecs plus an MP4 muxer would encode faster than real time; that is the
 * upgrade if minute-long reels feel slow to export.
 */
export async function exportVideo(frames: ReelFrame[], o: ExportOpts): Promise<Blob> {
  if (!canRecordVideo()) throw new Error('This browser cannot record video. Export a GIF instead.');
  const canvas = document.createElement('canvas');
  canvas.width = o.width;
  canvas.height = o.height;
  const ctx = canvas.getContext('2d')!;
  const mimeType = pickMime();
  const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType, videoBitsPerSecond: 8_000_000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => e.data?.size && chunks.push(e.data);
  const done = new Promise<Blob>((resolve) => (recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType.split(';')[0] }))));
  const total = totalMs(frames.length, o.timing);
  drawReel(ctx, frames[0], o.width, o.height, o.draw, 0);
  recorder.start(250);
  const t0 = performance.now();
  await new Promise<void>((resolve, reject) => {
    const tick = () => {
      if (o.signal?.aborted) return reject(abortError());
      const ms = performance.now() - t0;
      const p = at(ms, frames.length, o.timing);
      drawBlend(ctx, frames[p.i], frames[p.next], p.fade, o.width, o.height, o.draw, Math.min(1, ms / total));
      o.onProgress?.(Math.min(1, ms / total));
      if (p.done) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }).catch((e) => {
    recorder.stop();
    throw e;
  });
  recorder.stop();
  return done;
}

/** GIF: drawn frame by frame (no real-time wait), fades as a few in-between frames. */
export async function exportGif(frames: ReelFrame[], o: ExportOpts): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = o.width;
  canvas.height = o.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const gif = GIFEncoder();
  const steps = o.timing.fadeMs >= 160 ? 3 : 0; // in-between frames per fade
  const total = frames.length;
  const add = (delay: number) => {
    const { data } = ctx.getImageData(0, 0, o.width, o.height);
    const palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), o.width, o.height, { palette, delay: Math.max(20, Math.round(delay)) });
  };
  for (let i = 0; i < total; i++) {
    if (o.signal?.aborted) throw abortError();
    const prog = (i + 1) / total;
    const last = i === total - 1;
    drawReel(ctx, frames[i], o.width, o.height, o.draw, prog);
    add(last ? o.timing.holdMs + END_HOLD_MS : o.timing.holdMs - (steps ? o.timing.fadeMs : 0));
    if (!last && steps) {
      for (let s = 1; s <= steps; s++) {
        drawBlend(ctx, frames[i], frames[i + 1], s / (steps + 1), o.width, o.height, o.draw, prog);
        add(o.timing.fadeMs / steps);
      }
    }
    o.onProgress?.(prog);
    await new Promise((r) => setTimeout(r, 0)); // let the page breathe (and Cancel land) between frames
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}
