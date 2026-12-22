// Lo-fi đêm Sài Gòn: nhạc + hiệu ứng sinh trực tiếp bằng WebAudio, không dùng nhạc có bản quyền.
let ctx: AudioContext | null = null;
let musicTimer: number | null = null;
let master: GainNode | null = null;
let musicGain: GainNode | null = null;
let musicVolume = 0.8;
let chordIdx = 0;
export let musicOn = true;
export let sfxOn = true;

function ensure(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    musicGain = ctx.createGain();
    musicGain.gain.value = musicVolume;
    musicGain.connect(master);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

// Am7 – Fmaj7 – Cmaj7 – G6 (Hz)
const CHORDS = [
  [220.0, 261.63, 329.63, 392.0],
  [174.61, 220.0, 261.63, 329.63],
  [196.0, 246.94, 293.66, 392.0],
  [164.81, 196.0, 246.94, 329.63],
];

function note(freq: number, time: number, dur: number, vol: number, type: OscillatorType = "triangle", bus: GainNode | null = null) {
  if (!ctx || !master) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass"; filter.frequency.value = 1400;
  osc.type = type; osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(vol, time + 0.04);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  osc.connect(filter).connect(gain).connect(bus ?? master);
  osc.start(time); osc.stop(time + dur + 0.05);
}

function noiseBurst(time: number, dur: number, vol: number, freq: number, bus: GainNode | null = null) {
  if (!ctx || !master) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const filter = ctx.createBiquadFilter(); filter.type = "bandpass"; filter.frequency.value = freq;
  const gain = ctx.createGain(); gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(bus ?? master);
  src.start(time);
}

function playBar() {
  if (!ctx || ctx.state !== "running") return;
  const t = ctx.currentTime + 0.05;
  const chord = CHORDS[chordIdx % CHORDS.length] ?? CHORDS[0]!;
  chordIdx += 1;
  // hợp âm piano điện rải nhẹ
  chord.forEach((f, i) => note(f, t + i * 0.14, 3.4, 0.055, "triangle", musicGain));
  note((chord[0] ?? 220) / 2, t, 3.6, 0.09, "sine", musicGain); // bass
  // giai điệu lo-fi ngẫu nhiên từ hợp âm
  const melody = chord[Math.floor(Math.random() * chord.length)] ?? 330;
  note(melody * 2, t + 1.1, 1.4, 0.035, "triangle", musicGain);
  if (Math.random() > 0.4) note(melody * 1.5, t + 2.2, 1.1, 0.028, "triangle", musicGain);
  // trống chậm: kick + hat mưa
  note(58, t, 0.22, 0.16, "sine", musicGain);
  note(58, t + 1.8, 0.2, 0.11, "sine", musicGain);
  noiseBurst(t + 0.9, 0.08, 0.02, 6000, musicGain);
  noiseBurst(t + 2.7, 0.08, 0.016, 6000, musicGain);
  noiseBurst(t, 3.6, 0.004, 900, musicGain); // mưa/phố xa
}

export function startMusic() {
  if (!musicOn) return;
  const c = ensure();
  if (!c || musicTimer !== null) return;
  playBar();
  musicTimer = window.setInterval(playBar, 3600);
}

export function stopMusic() {
  if (musicTimer !== null) { window.clearInterval(musicTimer); musicTimer = null; }
}

/** Âm lượng nhạc nền lo-fi trên máy này (0–100), không ảnh hưởng hiệu ứng. */
export function setMusicVolume(volume: number) {
  musicVolume = Math.max(0, Math.min(100, volume)) / 100;
  if (musicGain && ctx) musicGain.gain.setTargetAtTime(musicVolume, ctx.currentTime, 0.05);
}

/** AudioContext có đang chạy thật không (false = trình duyệt đang treo tiếng chờ chạm). */
export function isAudioRunning(): boolean {
  return ctx?.state === "running";
}

/** Gọi trong cử chỉ chạm/bấm của người dùng để mở khóa tiếng ngay lập tức. */
export async function resumeAudio(): Promise<boolean> {
  const c = ensure();
  if (!c) return false;
  try { await c.resume(); } catch { /* vẫn bị chặn, trạng thái trả về bên dưới */ }
  if (c.state === "running" && musicOn && musicTimer !== null) playBar();
  return c.state === "running";
}

export function setMusicOn(on: boolean) {
  musicOn = on;
  if (on) startMusic(); else stopMusic();
}

/* ---------- Karaoke: nhạc đệm gốc phát qua loa kẹo kéo ----------
 * Vòng hợp âm tự sáng tác theo nhịp bài; khi hát, nhạc nền lo-fi tự nhỏ lại
 * (duck) rồi khôi phục khi hát xong. Âm lượng theo giới hạn của chủ quán. */
let karaokeTimer: number | null = null;
let karaokeGain: GainNode | null = null;
let karaokeBeat = 0;
const KARAOKE_CHORDS = [
  [261.63, 329.63, 392.0], [220.0, 261.63, 329.63],
  [174.61, 220.0, 261.63], [196.0, 246.94, 293.66],
];
export function isKaraokePlaying(): boolean { return karaokeTimer !== null; }
export function startKaraokeBacking(tempo = 112, volumeLimit = 80): boolean {
  const c = ensure();
  if (!c || !master) return false;
  stopKaraokeBacking(false);
  if (!karaokeGain) {
    karaokeGain = c.createGain();
    karaokeGain.connect(master);
  }
  karaokeGain.gain.setTargetAtTime(Math.max(0.05, Math.min(1, volumeLimit / 100)) * 0.9, c.currentTime, 0.05);
  // duck nhạc nền bàn/quán trong lúc hát
  if (musicGain) musicGain.gain.setTargetAtTime(musicVolume * 0.18, c.currentTime, 0.1);
  karaokeBeat = 0;
  const beatMs = Math.round(60000 / Math.max(60, Math.min(140, tempo)));
  const playBeat = () => {
    if (!ctx || !karaokeGain || ctx.state !== "running") return;
    const t = ctx.currentTime + 0.04;
    const bar = Math.floor(karaokeBeat / 4) % KARAOKE_CHORDS.length;
    const chord = KARAOKE_CHORDS[bar] ?? KARAOKE_CHORDS[0]!;
    const step = karaokeBeat % 4;
    if (step === 0) {
      chord.forEach((f) => note(f, t, beatMs / 1000 * 3.6, 0.05, "triangle", karaokeGain));
      note((chord[0] ?? 262) / 2, t, beatMs / 1000 * 3.6, 0.1, "sine", karaokeGain);
    }
    // giai điệu đệm chạy theo nhịp để ca sĩ bắt tông
    const mel = chord[step % chord.length] ?? 330;
    note(mel * 2, t, beatMs / 1000 * 0.9, 0.045, "square", karaokeGain);
    note(64, t, 0.16, step % 2 === 0 ? 0.16 : 0.08, "sine", karaokeGain); // kick
    noiseBurst(t + beatMs / 2000, 0.05, 0.018, 7000, karaokeGain); // hat
    if (step === 2) noiseBurst(t, 0.09, 0.05, 1800, karaokeGain); // snare
    karaokeBeat += 1;
  };
  playBeat();
  karaokeTimer = window.setInterval(playBeat, beatMs);
  return c.state === "running";
}
export function stopKaraokeBacking(restoreMusic = true) {
  if (karaokeTimer !== null) { window.clearInterval(karaokeTimer); karaokeTimer = null; }
  if (restoreMusic && musicGain && ctx) {
    musicGain.gain.setTargetAtTime(musicVolume, ctx.currentTime, 0.15);
  }
}
export function setSfxOn(on: boolean) { sfxOn = on; }

let stepAlt = false;
/** Tiếng bước chân nhẹ, đồng bộ lúc chân chạm đất; mặt đường khác gạch/thảm. */
export function footstep(surface: "tile" | "pavement" | "road" | "carpet" = "pavement") {
  if (!sfxOn || !ctx || ctx.state !== "running") return;
  stepAlt = !stepAlt;
  const t = ctx.currentTime + 0.01;
  const freq = surface === "carpet" ? 320 : surface === "road" ? 520 : surface === "tile" ? 900 : 650;
  const vol = surface === "carpet" ? 0.012 : 0.022;
  noiseBurst(t, 0.055, vol * (stepAlt ? 1 : 0.85), freq + (stepAlt ? 60 : -40));
}

export function sfx(kind: "click" | "coin" | "serve" | "error" | "levelup" | "cook" | "bell") {
  if (!sfxOn) return;
  const c = ensure();
  if (!c) return;
  const t = c.currentTime + 0.02;
  if (kind === "click") note(660, t, 0.09, 0.05, "square");
  if (kind === "coin") { note(988, t, 0.12, 0.06, "square"); note(1319, t + 0.09, 0.22, 0.06, "square"); }
  if (kind === "serve") { note(784, t, 0.14, 0.06); note(1047, t + 0.1, 0.2, 0.06); }
  if (kind === "error") note(196, t, 0.25, 0.07, "sawtooth");
  if (kind === "bell") { note(1568, t, 0.35, 0.05); note(2093, t + 0.05, 0.3, 0.03); }
  if (kind === "cook") noiseBurst(t, 0.5, 0.05, 2400);
  if (kind === "levelup") [523, 659, 784, 1047].forEach((f, i) => note(f, t + i * 0.13, 0.4, 0.07, "square"));
}
