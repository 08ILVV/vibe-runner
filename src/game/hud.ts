/**
 * hud.ts — DOM overlay: title screen, code-controls intro panel, pause, game over,
 * live score HUD and the "executed code" toasts. Imperative DOM inside #ui-overlay;
 * React never re-renders during gameplay.
 */

export type Screen = "none" | "title" | "intro" | "paused" | "gameover";

export interface SkinInfo {
  id: string;
  price: number;
  unlocked: boolean;
  current: boolean;
  macs: number;
}

export interface RunStats {
  score: number;
  macs: number;
  best: number;
  distance: number;
  isNewBest: boolean;
  skins?: SkinInfo[];
}

const CONTROL_LINES: { key: string; code: string; comment: string; keys: string[] }[] = [
  { key: "A", code: "if (key === 'a')", keys: ["KeyA", "ArrowLeft"], comment: "влево" },
  { key: "D", code: "if (key === 'd')", keys: ["KeyD", "ArrowRight"], comment: "вправо" },
  { key: "SPACE", code: "if (key === ' ')", keys: ["Space"], comment: "прыжок" },
];

export class Hud {
  private root: HTMLElement;
  private scoreEl!: HTMLElement;
  private macsEl!: HTMLElement;
  private bestEl!: HTMLElement;
  private powersEl!: HTMLElement;
  private screenEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private powerBannerEl!: HTMLElement;
  private powerBannerTimer: ReturnType<typeof setTimeout> | null = null;
  private introEl: HTMLElement | null = null;
  private introLines: HTMLElement[] = [];
  private pressedControls = new Set<string>();
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private lastHudKey = "";
  private lastPowersHtml = "";

  constructor(private onAction: (action: "start" | "resume" | "restart" | "menu" | "mute") => void) {
    const overlay = document.getElementById("ui-overlay");
    if (!overlay) throw new Error("#ui-overlay not found");
    this.root = overlay;
    this.root.innerHTML = "";

    // live HUD (top-left, code style)
    const hud = document.createElement("div");
    hud.className = "vr-hud";
    hud.innerHTML = `
      <div class="vr-hud-line"><span class="vr-kw">score</span><span class="vr-op"> = </span><span class="vr-num" id="vr-score">0</span></div>
      <div class="vr-hud-line"><span class="vr-var">macbooks</span><span class="vr-op"> = </span><span class="vr-num vr-gold" id="vr-macs">0</span></div>
      <div class="vr-hud-line vr-hud-best"><span class="vr-cmt">// best: </span><span class="vr-num" id="vr-best">0</span></div>`;
    this.root.appendChild(hud);
    this.scoreEl = hud.querySelector("#vr-score") as HTMLElement;
    this.macsEl = hud.querySelector("#vr-macs") as HTMLElement;
    this.bestEl = hud.querySelector("#vr-best") as HTMLElement;

    // active power-up status (under the score HUD)
    const powers = document.createElement("div");
    powers.className = "vr-powers";
    this.root.appendChild(powers);
    this.powersEl = powers;

    // mute button (clickable, keyboard M also works)
    const mute = document.createElement("button");
    mute.className = "vr-mute";
    mute.id = "vr-mute";
    mute.textContent = "M: sound(on)";
    mute.addEventListener("click", () => this.onAction("mute"));
    this.root.appendChild(mute);

    // executed-code toast
    this.toastEl = document.createElement("div");
    this.toastEl.className = "vr-toast";
    this.root.appendChild(this.toastEl);

    // top-center power-up pickup banner (larger + longer than the bottom toast)
    this.powerBannerEl = document.createElement("div");
    this.powerBannerEl.className = "vr-power-banner";
    this.root.appendChild(this.powerBannerEl);

    // full-screen state layer
    this.screenEl = document.createElement("div");
    this.screenEl.className = "vr-screen";
    this.root.appendChild(this.screenEl);
  }

  setMuteLabel(muted: boolean): void {
    const btn = document.getElementById("vr-mute");
    if (btn) btn.textContent = muted ? "M: sound(off)" : "M: sound(on)";
  }

  get introVisible(): boolean {
    return this.introEl !== null;
  }

  allControlsPressed(): boolean {
    return CONTROL_LINES.every((l) => l.keys.some((k) => this.pressedControls.has(k)));
  }

  /** Re-apply pressed-state classes (used when re-showing the intro after pause). */
  syncIntroMarks(): void {
    CONTROL_LINES.forEach((line, i) => {
      if (line.keys.some((k) => this.pressedControls.has(k)) && this.introLines[i]) {
        this.introLines[i].classList.add("vr-ctrl-done");
      }
    });
  }

  setHud(score: number, macs: number, best: number): void {
    const key = `${score}|${macs}|${best}`;
    if (key === this.lastHudKey) return;
    this.lastHudKey = key;
    this.scoreEl.textContent = String(score);
    this.macsEl.textContent = String(macs);
    this.bestEl.textContent = String(best);
  }

  /** Active power-up chips with remaining time, e.g. [{label:"разгон", color:"#ffb020", ms:3200}]. */
  setPowers(list: { label: string; color: string; ms: number | null }[]): void {
    if (list.length === 0) {
      if (this.lastPowersHtml !== "") {
        this.lastPowersHtml = "";
        this.powersEl.innerHTML = "";
        this.powersEl.classList.remove("vr-powers-on");
      }
      return;
    }
    const html = list
      .map(
        (p) =>
          `<div class="vr-power-chip" style="border-color:${p.color}"><span class="vr-power-dot" style="background:${p.color}"></span>${p.label}${p.ms !== null ? ` <span class="vr-power-t">${(p.ms / 1000).toFixed(1)}s</span>` : ""}</div>`,
      )
      .join("");
    if (html === this.lastPowersHtml) return; // avoid rebuilding DOM 15x/s when nothing changed
    this.lastPowersHtml = html;
    this.powersEl.innerHTML = html;
    this.powersEl.classList.add("vr-powers-on");
  }

  /** Prominent top-center banner for picking up a power-up MacBook (3s). */
  showPower(label: string, color: string, desc: string): void {
    this.powerBannerEl.innerHTML =
      `<div class="vr-power-banner-code" style="color:${color}">powerup.activate('${label}')</div>` +
      `<div class="vr-power-banner-desc">${desc}</div>`;
    this.powerBannerEl.style.borderColor = color;
    this.powerBannerEl.style.boxShadow = `0 6px 28px rgba(0,0,0,0.55), 0 0 20px ${color}33`;
    this.powerBannerEl.classList.add("vr-power-banner-show");
    if (this.powerBannerTimer) clearTimeout(this.powerBannerTimer);
    this.powerBannerTimer = setTimeout(() => this.powerBannerEl.classList.remove("vr-power-banner-show"), 3000);
  }

  /** Toast for the shield absorbing a crash. */
  showShieldPop(): void {
    this.flash(
      `<span style="color:#35c8ff">shield.absorb()</span><span class="vr-cmt"> // удар поглощён</span>`,
      1600,
    );
  }

  /** Brief toast showing the code line the player just executed. */
  showExecuted(code: string): void {
    this.flash(`<span class="vr-kw">${code}</span><span class="vr-cmt"> // выполнено</span>`, 1100);
  }

  /** Longer toast for a skin unlock moment. */
  showUnlock(id: string, price: number): void {
    this.flash(
      `<span class="vr-fn">skin.unlock</span><span class="vr-op">(</span><span class="vr-str">'${id}'</span><span class="vr-op">)</span> <span class="vr-cmt">// ${price} macbooks — на титульном экране жми S</span>`,
      6000,
    );
  }

  private flash(html: string, ms: number): void {
    this.toastEl.innerHTML = html;
    this.toastEl.classList.add("vr-toast-show");
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove("vr-toast-show"), ms);
  }

  /** Mark a control-line as pressed inside the intro panel. Returns true when all were pressed. */
  markControlPressed(code: string): boolean {
    this.pressedControls.add(code);
    CONTROL_LINES.forEach((line, i) => {
      if (line.keys.includes(code) && this.introLines[i]) this.introLines[i].classList.add("vr-ctrl-done");
    });
    return CONTROL_LINES.every((l) => l.keys.some((k) => this.pressedControls.has(k)));
  }

  resetIntroTracking(): void {
    this.pressedControls.clear();
    this.introLines.forEach((el) => el.classList.remove("vr-ctrl-done"));
  }

  /** The signature intro panel: controls shown as real code. */
  showIntro(): void {
    this.hideIntro();
    const el = document.createElement("div");
    el.className = "vr-intro";
    el.innerHTML = `
      <div class="vr-win-bar"><span class="vr-dot vr-dot-r"></span><span class="vr-dot vr-dot-y"></span><span class="vr-dot vr-dot-g"></span><span class="vr-win-title">controls.js — выполни каждую строку</span></div>
      <pre class="vr-code">${CONTROL_LINES.map(
        (l, i) =>
          `<span class="vr-ctrl-line" data-i="${i}"><span class="vr-kw">${l.code}</span> <span class="vr-fn">player.${l.comment === "влево" ? "moveLeft" : l.comment === "вправо" ? "moveRight" : "jump"}</span><span class="vr-op">()</span> <span class="vr-cmt">// ${l.key} — ${l.comment}</span></span>`,
      ).join("\n")}</pre>`;
    this.root.appendChild(el);
    this.root.classList.add("vr-has-intro"); // raises the toast above the panel (CSS)
    this.introEl = el;
    this.introLines = Array.from(el.querySelectorAll(".vr-ctrl-line")) as HTMLElement[];
  }

  hideIntro(): void {
    this.introEl?.remove();
    this.introEl = null;
    this.introLines = [];
    this.root.classList.remove("vr-has-intro");
  }

  show(screen: Screen, stats?: RunStats): void {
    this.screenEl.className = "vr-screen";
    this.screenEl.innerHTML = "";
    if (screen === "none") {
      this.screenEl.classList.add("vr-hidden");
      return;
    }

    if (screen === "title") {
      this.screenEl.innerHTML = `
        <div class="vr-panel">
          <div class="vr-title-sup">// новогодний вайб-кодинг</div>
          <h1 class="vr-title">VIBE<span> RUNNER</span></h1>
          <pre class="vr-code vr-title-code">const runner = <span class="vr-kw">new</span> <span class="vr-fn">VibeRunner</span><span class="vr-op">()</span>;
runner.<span class="vr-fn">collect</span><span class="vr-op">(</span><span class="vr-str">'macbooks'</span><span class="vr-op">)</span>; <span class="vr-cmt">// собирай макбуки, избегай багов</span></pre>
          <div class="vr-hint-line"><span class="vr-kw">if</span> <span class="vr-op">(</span>key === <span class="vr-str">'Space'</span><span class="vr-op">)</span> <span class="vr-fn">game.start</span><span class="vr-op">()</span><span class="vr-cmt blink">▌</span></div>
          <button class="vr-play" id="vr-play">▶ Играть</button>
          ${stats && stats.best > 0 ? `<div class="vr-best-line"><span class="vr-cmt">// рекорд: </span><span class="vr-num">${stats.best}</span> · <span class="vr-cmt">макбуков всего: </span><span class="vr-num vr-gold">${stats.macs}</span></div>` : ""}
          <div class="vr-keys-cheat"><span class="vr-cmt">// A — влево · D — вправо · SPACE — прыжок · ESC — пауза · M — звук</span></div>
          <div class="vr-keys-cheat"><span class="vr-cmt">// цветные макбуки — усиления: </span><span style="color:#ffb020">разгон</span><span class="vr-cmt"> · </span><span style="color:#35c8ff">щит</span><span class="vr-cmt"> · </span><span style="color:#b46bff">магнит</span><span class="vr-cmt"> · </span><span style="color:#51ff9e">призрак</span></div>
          ${stats?.skins ? stats.skins.map((s) => s.current
            ? `<div class="vr-keys-cheat"><span class="vr-cmt">// скин: </span><span class="vr-str">'${s.id}'</span><span class="vr-cmt"> — жми S, чтобы сменить</span></div>`
            : s.unlocked
              ? `<div class="vr-keys-cheat"><span class="vr-cmt">// </span><span class="vr-str">'${s.id}'</span><span class="vr-cmt"> — разблокирован, жми S</span></div>`
              : `<div class="vr-keys-cheat"><span class="vr-cmt">// </span><span class="vr-str">'${s.id}'</span><span class="vr-cmt"> // locked: ${s.price} macbooks (${s.macs}/${s.price})</span></div>`
          ).join("") : ""}
        </div>`;
    } else if (screen === "paused") {
      this.screenEl.innerHTML = `
        <div class="vr-panel">
          <h2 class="vr-subtitle">game.<span class="vr-fn">pause</span><span class="vr-op">()</span></h2>
          <div class="vr-hint-line"><span class="vr-kw">if</span> <span class="vr-op">(</span>key === <span class="vr-str">'Escape'</span><span class="vr-op">)</span> <span class="vr-fn">game.resume</span><span class="vr-op">()</span></div>
          <div class="vr-hint-line"><span class="vr-kw">if</span> <span class="vr-op">(</span>key === <span class="vr-str">'R'</span><span class="vr-op">)</span> <span class="vr-fn">game.restart</span><span class="vr-op">()</span></div>
        </div>`;
    } else if (screen === "gameover" && stats) {
      this.screenEl.innerHTML = `
        <div class="vr-panel">
          <div class="vr-title-sup vr-red">// runtime error: player crashed into production</div>
          <h2 class="vr-subtitle"><span class="vr-kw">throw new</span> <span class="vr-fn">GameOver</span><span class="vr-op">()</span></h2>
          <pre class="vr-code vr-go-stats">score      = <span class="vr-num">${stats.score}</span>
macbooks   = <span class="vr-num vr-gold">${stats.macs}</span>
distance   = <span class="vr-num">${stats.distance}m</span>
best       = <span class="vr-num">${stats.best}</span>${stats.isNewBest ? '\n<span class="vr-newbest">// новый рекорд!</span>' : ""}</pre>
          <div class="vr-hint-line"><span class="vr-kw">if</span> <span class="vr-op">(</span>key === <span class="vr-str">'Enter'</span><span class="vr-op">)</span> <span class="vr-fn">game.restart</span><span class="vr-op">()</span><span class="vr-cmt blink">▌</span></div>
          <div class="vr-hint-line"><span class="vr-kw">if</span> <span class="vr-op">(</span>key === <span class="vr-str">'T'</span><span class="vr-op">)</span> <span class="vr-fn">game.toMenu</span><span class="vr-op">()</span></div>
          <button class="vr-play" id="vr-play">↻ Заново</button>
          <button class="vr-play vr-play-ghost" id="vr-menu">⌂ Меню</button>
        </div>`;
    }
    this.screenEl.querySelector("#vr-play")?.addEventListener("click", () =>
      this.onAction(screen === "title" ? "start" : "restart"),
    );
    this.screenEl.querySelector("#vr-menu")?.addEventListener("click", () => this.onAction("menu"));
  }

  dispose(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    if (this.powerBannerTimer) clearTimeout(this.powerBannerTimer);
    this.root.innerHTML = "";
  }
}
