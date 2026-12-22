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

/* ---------- Âm thanh môi trường riêng từng concept quán ----------
 * Sinh trực tiếp bằng WebAudio: lớp nền lọc nhiễu (sóng/gió/phố) +
 * sự kiện nhỏ định kỳ (dế, chuông gió, hải âu, ếch, còi xa, ly tách).
 * Chỉ chạy khi AudioContext đã mở bằng cử chỉ người dùng và sfx đang bật. */
let ambienceTimer: number | null = null;
let ambienceNodes: { src: AudioBufferSourceNode; gain: GainNode; lfo: OscillatorNode } | null = null;
let ambienceStyle: string | null = null;

const AMBIENCE: Record<string, { noiseFreq: number; noiseGain: number; lfoHz: number; eventMs: number }> = {
  "hem-saigon": { noiseFreq: 520, noiseGain: 0.012, lfoHz: 0.13, eventMs: 5200 },
  "goc-nga-tu": { noiseFreq: 700, noiseGain: 0.02, lfoHz: 0.21, eventMs: 4200 },
  "ven-song": { noiseFreq: 420, noiseGain: 0.026, lfoHz: 0.16, eventMs: 3600 },
  "pho-co-hoi-an": { noiseFreq: 900, noiseGain: 0.008, lfoHz: 0.1, eventMs: 4600 },
  "san-vuon": { noiseFreq: 1100, noiseGain: 0.009, lfoHz: 0.08, eventMs: 2400 },
  "rooftop": { noiseFreq: 640, noiseGain: 0.018, lfoHz: 0.11, eventMs: 5600 },
  "oc-ven-bien": { noiseFreq: 380, noiseGain: 0.034, lfoHz: 0.09, eventMs: 4800 },
  "nha-hang-gia-dinh": { noiseFreq: 1000, noiseGain: 0.006, lfoHz: 0.07, eventMs: 5200 },
  "cho-dem": { noiseFreq: 760, noiseGain: 0.018, lfoHz: 0.2, eventMs: 3800 },
  "ben-xe": { noiseFreq: 620, noiseGain: 0.02, lfoHz: 0.17, eventMs: 4400 },
  "ga-tau": { noiseFreq: 480, noiseGain: 0.016, lfoHz: 0.1, eventMs: 7000 },
  "cang-ca": { noiseFreq: 420, noiseGain: 0.024, lfoHz: 0.15, eventMs: 4200 },
  "dao-nho": { noiseFreq: 380, noiseGain: 0.03, lfoHz: 0.09, eventMs: 5200 },
  "da-lat-suong": { noiseFreq: 900, noiseGain: 0.01, lfoHz: 0.08, eventMs: 5600 },
  "thung-lung-hoa": { noiseFreq: 1050, noiseGain: 0.009, lfoHz: 0.08, eventMs: 3000 },
  "ruong-bac-thang": { noiseFreq: 520, noiseGain: 0.014, lfoHz: 0.12, eventMs: 3600 },
  "vuon-dua": { noiseFreq: 560, noiseGain: 0.016, lfoHz: 0.13, eventMs: 4200 },
  "nha-san-tay-bac": { noiseFreq: 680, noiseGain: 0.01, lfoHz: 0.09, eventMs: 5200 },
  "pho-di-bo": { noiseFreq: 820, noiseGain: 0.016, lfoHz: 0.18, eventMs: 4000 },
  "khu-cong-nghiep": { noiseFreq: 580, noiseGain: 0.02, lfoHz: 0.16, eventMs: 4600 },
  "truong-dai-hoc": { noiseFreq: 860, noiseGain: 0.012, lfoHz: 0.14, eventMs: 4800 },
  "san-van-dong": { noiseFreq: 720, noiseGain: 0.022, lfoHz: 0.2, eventMs: 3600 },
  "nha-kho-container": { noiseFreq: 500, noiseGain: 0.016, lfoHz: 0.11, eventMs: 5400 },
  "xuong-bia-thu-cong": { noiseFreq: 640, noiseGain: 0.011, lfoHz: 0.09, eventMs: 5000 },
  "ham-ruou": { noiseFreq: 340, noiseGain: 0.007, lfoHz: 0.06, eventMs: 6200 },
  "pho-bar-neon": { noiseFreq: 780, noiseGain: 0.017, lfoHz: 0.19, eventMs: 4200 },
  "chung-cu-cu": { noiseFreq: 660, noiseGain: 0.013, lfoHz: 0.12, eventMs: 5000 },
  "ho-sen": { noiseFreq: 460, noiseGain: 0.018, lfoHz: 0.11, eventMs: 3800 },
  "thac-nuoc": { noiseFreq: 300, noiseGain: 0.04, lfoHz: 0.07, eventMs: 6000 },
  "hang-da": { noiseFreq: 320, noiseGain: 0.009, lfoHz: 0.06, eventMs: 5600 },
  "rung-thong": { noiseFreq: 980, noiseGain: 0.01, lfoHz: 0.08, eventMs: 3200 },
  "lang-gom": { noiseFreq: 700, noiseGain: 0.01, lfoHz: 0.09, eventMs: 5400 },
  "cau-cang-song": { noiseFreq: 400, noiseGain: 0.026, lfoHz: 0.1, eventMs: 5800 },
};

function ambienceEvent(styleId: string) {
  if (!ctx || !master || !sfxOn || ctx.state !== "running") return;
  const t = ctx.currentTime + 0.03;
  switch (styleId) {
    case "san-vuon": case "thung-lung-hoa": case "rung-thong": case "da-lat-suong": // dế đêm: chuỗi chirp cao
      for (let i = 0; i < 5; i++) note(4200 + Math.random() * 500, t + i * 0.09, 0.05, 0.008, "sine");
      break;
    case "ven-song": case "ho-sen": case "ruong-bac-thang": case "vuon-dua": // ếch + nước vỗ
      note(210, t, 0.16, 0.02, "sine"); note(185, t + 0.22, 0.18, 0.016, "sine");
      noiseBurst(t + 0.1, 0.5, 0.012, 500);
      break;
    case "oc-ven-bien": case "dao-nho": case "cang-ca": case "cau-cang-song": // hải âu/còi tàu xa
      note(1350, t, 0.22, 0.012, "sine"); note(1150, t + 0.26, 0.3, 0.01, "sine");
      break;
    case "pho-co-hoi-an": case "nha-san-tay-bac": case "lang-gom": // chuông gió
      [1568, 2093, 2637].forEach((f, i) => note(f, t + i * 0.13, 0.7, 0.01, "sine"));
      break;
    case "goc-nga-tu": case "ben-xe": case "ga-tau": case "khu-cong-nghiep": case "san-van-dong": // còi xe/tàu xa
      note(392, t, 0.28, 0.014, "triangle"); note(392, t + 0.36, 0.2, 0.011, "triangle");
      break;
    case "hem-saigon": case "cho-dem": case "chung-cu-cu": case "truong-dai-hoc": // xe máy/đám đông qua
      noiseBurst(t, 0.9, 0.02, 900); note(140, t, 0.8, 0.012, "sawtooth");
      break;
    case "rooftop": case "pho-bar-neon": case "pho-di-bo": case "xuong-bia-thu-cong": // gió + nốt lounge
      noiseBurst(t, 1.1, 0.014, 700); note(659, t + 0.2, 1.1, 0.012, "triangle");
      break;
    default: // biệt thự: ly tách khẽ
      note(3200, t, 0.18, 0.009, "sine"); note(2700, t + 0.16, 0.22, 0.007, "sine");
  }
}

export function setConceptAmbience(styleId: string | null) {
  if (styleId === ambienceStyle && (styleId === null || ambienceTimer !== null)) return;
  ambienceStyle = styleId;
  if (ambienceTimer !== null) { window.clearInterval(ambienceTimer); ambienceTimer = null; }
  if (ambienceNodes) {
    try { ambienceNodes.src.stop(); ambienceNodes.lfo.stop(); } catch { /* đã dừng */ }
    ambienceNodes.gain.disconnect();
    ambienceNodes = null;
  }
  if (!styleId || !sfxOn) return;
  const c = ensure();
  if (!c || !master) return;
  const spec = AMBIENCE[styleId] ?? AMBIENCE["hem-saigon"]!;
  const len = c.sampleRate * 2;
  const buffer = c.createBuffer(1, len, c.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.04 * white) / 1.04; // nhiễu nâu mềm
    data[i] = last * 3.2;
  }
  const src = c.createBufferSource();
  src.buffer = buffer; src.loop = true;
  const filter = c.createBiquadFilter();
  filter.type = "bandpass"; filter.frequency.value = spec.noiseFreq; filter.Q.value = 0.55;
  const gain = c.createGain();
  gain.gain.value = spec.noiseGain;
  const lfo = c.createOscillator();
  lfo.frequency.value = spec.lfoHz;
  const lfoGain = c.createGain();
  lfoGain.gain.value = spec.noiseGain * 0.55;
  lfo.connect(lfoGain).connect(gain.gain);
  src.connect(filter).connect(gain).connect(master);
  src.start(); lfo.start();
  ambienceNodes = { src, gain, lfo };
  ambienceEvent(styleId);
  ambienceTimer = window.setInterval(() => ambienceEvent(styleId), spec.eventMs);
}
