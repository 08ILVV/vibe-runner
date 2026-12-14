/**
 * audio.ts — Web Audio: synthesized SFX + festive chiptune music loop (no asset files).
 * Music: 8-bar loop, I–V–vi–IV in C with a bell arpeggio — original melody, no licensing issues.
 * Mute is remembered in localStorage.
 */

export type SfxId = "lane" | "jump" | "mac" | "crash" | "ui" | "start" | "gameover" | "pause" | "power" | "shield";

const MUTE_KEY = "vibeRunner.muted";

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}
function writeMuted(v: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, v ? "1" : "0");
  } catch {
    /* in-memory flag still works */
  }
}

const NOTE = (semi: number) => 440 * Math.pow(2, (semi - 9) / 12); // semi = semitones from C4 (C4 = 0)

// I–V–vi–IV, one chord per bar, 4 bars. Values are semitone offsets from C4 for the chord root.
const CHORDS = [0, 7, 9, 5];
// Bass pattern (semitone offsets from chord root, per 8th note; null = rest)
const BASS_PAT = [0, null, 0, null, 7, null, 0, null];
// Bell arpeggio pattern (semitone offsets from chord root, per 8th note; null = rest)
const ARP_PAT = [0, 4, 7, 12, 7, 4, 16, 12];
// Lead melody over the loop — 32 eighth notes, semitones from C4, null = rest (cheerful original tune)
const MELODY: (number | null)[] = [
  12, null, 9, 12, 14, null, 12, 9,
  7, null, 5, 7, 9, null, 7, 5,
  4, null, 2, 4, 5, null, 4, 2,
  0, null, 4, 7, 12, null, null, null,
];

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private disposed = false;
  muted = false;

  // music scheduler state
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private nextNoteTime = 0;
  private step = 0; // eighth-note index
  private readonly bpm = 126;

  private readonly unlock = () => {
    this.ensureCtx();
    this.detachUnlock();
  };

  constructor() {
    this.muted = readMuted();
    window.addEventListener("pointerdown", this.unlock);
    window.addEventListener("keydown", this.unlock);
  }

  private detachUnlock(): void {
    window.removeEventListener("pointerdown", this.unlock);
    window.removeEventListener("keydown", this.unlock);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.detachUnlock();
    this.stopMusic();
    this.master?.disconnect();
    this.master = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== "closed") void ctx.close();
  }

  private ensureCtx(): AudioContext | null {
    if (this.disposed) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.5;
        this.master.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    writeMuted(this.muted);
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  /** One enveloped oscillator blip. */
  private blip(type: OscillatorType, freq: number, dur: number, gain: number, when = 0, slideTo?: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = when || ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(env).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  sfx(id: SfxId): void {
    if (this.disposed || this.muted) return;
    if (!this.ensureCtx()) return;
    const t = this.ctx!.currentTime;
    switch (id) {
      case "lane":
        this.blip("triangle", 320, 0.09, 0.18, t, 420);
        break;
      case "jump":
        this.blip("square", 240, 0.18, 0.14, t, 640);
        break;
      case "mac": // two-note "coin" chime, pitch rises with combo implicitly via caller timing
        this.blip("sine", 1046, 0.09, 0.2, t);
        this.blip("sine", 1568, 0.14, 0.16, t + 0.07);
        break;
      case "crash":
        this.blip("sawtooth", 180, 0.35, 0.35, t, 40);
        this.blip("square", 90, 0.4, 0.25, t, 30);
        break;
      case "ui":
        this.blip("sine", 660, 0.06, 0.15, t, 880);
        break;
      case "start":
        this.blip("triangle", 523, 0.1, 0.2, t);
        this.blip("triangle", 784, 0.12, 0.2, t + 0.09);
        this.blip("triangle", 1046, 0.18, 0.22, t + 0.18);
        break;
      case "gameover":
        this.blip("sawtooth", 330, 0.25, 0.22, t, 165);
        this.blip("sawtooth", 220, 0.5, 0.22, t + 0.22, 82);
        break;
      case "pause":
        this.blip("sine", 440, 0.08, 0.15, t, 330);
        break;
      case "power": // rising 4-note arpeggio — boost picked up
        this.blip("triangle", 523, 0.08, 0.2, t);
        this.blip("triangle", 784, 0.08, 0.2, t + 0.07);
        this.blip("triangle", 1046, 0.08, 0.2, t + 0.14);
        this.blip("triangle", 1568, 0.16, 0.22, t + 0.21);
        break;
      case "shield": // descending zap — shield absorbed a hit
        this.blip("sawtooth", 900, 0.2, 0.28, t, 120);
        this.blip("square", 450, 0.25, 0.18, t, 80);
        break;
    }
  }

  startMusic(): void {
    if (this.disposed || this.musicTimer) return;
    if (!this.ensureCtx()) return;
    this.nextNoteTime = this.ctx!.currentTime + 0.1;
    this.step = 0;
    this.musicTimer = setInterval(() => this.scheduleMusic(), 90);
  }

  stopMusic(): void {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
  }

  /** Lookahead scheduler: keeps ~0.25s of notes queued. */
  private scheduleMusic(): void {
    const ctx = this.ctx;
    if (!ctx || this.disposed || !this.musicTimer) return;
    const eighth = 60 / this.bpm / 2;
    while (this.nextNoteTime < ctx.currentTime + 0.25) {
      const s = this.step % 32;
      const bar = Math.floor(s / 8);
      const chordRoot = CHORDS[bar % 4];
      const inBar = s % 8;

      const bass = BASS_PAT[inBar];
      if (bass !== null) this.blip("triangle", NOTE(chordRoot + bass - 24), 0.22, 0.16, this.nextNoteTime);

      const arp = ARP_PAT[inBar];
      if (arp !== null) this.blip("sine", NOTE(chordRoot + arp + 12), 0.3, 0.055, this.nextNoteTime);

      const mel = MELODY[s];
      if (mel !== null) this.blip("square", NOTE(mel + 12), 0.22, 0.05, this.nextNoteTime);

      // festive hats: tiny noise-like blips on off-beats
      if (inBar % 2 === 1) this.blip("sine", 6000, 0.03, 0.02, this.nextNoteTime);

      this.nextNoteTime += eighth;
      this.step++;
    }
  }
}
