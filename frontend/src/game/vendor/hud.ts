import { ASSET_BASE_URL, SPRITES } from './config';

export class Hud {
  element: HTMLDivElement;
  coolingFlashUntil: number;
  fill: HTMLElement;
  value: HTMLElement;
  progress: HTMLElement;
  score: HTMLElement;
  coolingIcon: HTMLImageElement;
  missIcons: NodeListOf<HTMLElement>;
  collected: HTMLElement;
  high: HTMLElement;
  highValue: number;

  constructor(root: HTMLElement, maxMisses = 3) {
    this.element = document.createElement('div');
    this.element.className = 'pingu-hud';
    this.coolingFlashUntil = 0;
    this.element.innerHTML = `
      <img class="pingu-hud-cooling" alt="Cooling in oasis" hidden>
      <div class="pingu-hud-main">
        <div class="pingu-hud-label">
          <span>HEAT <strong class="pingu-hud-value">0%</strong></span>
          <span>PAGE <strong class="pingu-hud-progress">0%</strong></span>
        </div>
        <div class="pingu-hud-track"><div class="pingu-hud-fill"></div></div>
      </div>
      <div class="pingu-hud-misses" aria-label="Missed platforms">
        <span>MISSES</span>
        <div class="pingu-hud-miss-icons">${Array.from(
          { length: maxMisses },
          () => '<i></i>'
        ).join('')}</div>
      </div>
      <span class="pingu-hud-collected">WATER <strong>0</strong></span>
      <span class="pingu-hud-hi">BEST <strong class="pingu-hud-high">00000</strong></span>
      <strong class="pingu-hud-score">00000 pts</strong>
    `;
    root.appendChild(this.element);
    this.fill = this.element.querySelector<HTMLElement>('.pingu-hud-fill')!;
    this.value = this.element.querySelector<HTMLElement>('.pingu-hud-value')!;
    this.progress = this.element.querySelector<HTMLElement>('.pingu-hud-progress')!;
    this.score = this.element.querySelector<HTMLElement>('.pingu-hud-score')!;
    this.coolingIcon = this.element.querySelector<HTMLImageElement>('.pingu-hud-cooling')!;
    this.coolingIcon.src = `${ASSET_BASE_URL}${SPRITES.cooling}`;
    this.missIcons = this.element.querySelectorAll<HTMLElement>('.pingu-hud-miss-icons i');
    this.collected = this.element.querySelector<HTMLElement>('.pingu-hud-collected strong')!;
    this.high = this.element.querySelector<HTMLElement>('.pingu-hud-high')!;

    let style = document.getElementById('pingu-hud-style');
    if (!style) {
      style = document.createElement('style');
      style.id = 'pingu-hud-style';
      document.head.appendChild(style);
    }
    style.textContent = `
      .pingu-hud{position:absolute;top:16px;right:18px;z-index:2;display:flex!important;align-items:center;gap:12px;max-width:calc(100% - 36px);padding:10px 14px;border:1px solid rgba(38,50,56,.2);border-radius:16px;background:rgba(255,250,240,.9);box-shadow:0 6px 22px rgba(30,40,44,.16);color:#263238;font:700 12px/1.2 ui-monospace,monospace;letter-spacing:.04em}
      .pingu-hud[hidden]{display:none!important}.pingu-hud-cooling{width:32px;height:32px;flex:none}
      .pingu-hud-main{width:min(190px,28vw);min-width:110px}.pingu-hud-label{display:flex;justify-content:space-between;margin-bottom:5px}
      .pingu-hud-misses{display:grid;gap:4px;justify-items:center;white-space:nowrap;color:#52666b;font-size:9px}
      .pingu-hud-miss-icons{display:flex;gap:3px}.pingu-hud-miss-icons i{width:8px;height:8px;border:1px solid #9c6570;border-radius:50%;background:#fff}
      .pingu-hud-miss-icons i.is-filled{background:#d64d48;border-color:#a92d34}
      .pingu-hud-collected{white-space:nowrap;color:#52666b;font-size:9px}.pingu-hud-collected strong{color:#147ca2}
      .pingu-hud-label strong{color:#173b4a}.pingu-hud-track{height:9px;overflow:hidden;border:1px solid rgba(38,50,56,.24);border-radius:99px;background:rgba(38,50,56,.12)}
      .pingu-hud-fill{height:100%;width:0;border-radius:inherit;background:linear-gradient(90deg,#64a875,#f5c451,#e45b36);transition:width .12s linear}
      .pingu-hud-cooling-flash .pingu-hud-track{box-shadow:0 0 0 3px rgba(80,213,255,.55),0 0 14px #55dfff}
      .pingu-hud-hot .pingu-hud-fill{background:#e45b36}.pingu-hud-hi{white-space:nowrap;color:#52666b;font-size:10px}
      .pingu-hud-hi strong{color:#173b4a}.pingu-hud-score{white-space:nowrap;color:#173b4a;font-size:13px}
      @media(max-width:520px){.pingu-hud{right:8px;top:8px;gap:7px;padding:8px}.pingu-hud-cooling{width:24px;height:24px}.pingu-hud-main{width:28vw;min-width:90px}.pingu-hud-hi{font-size:9px}.pingu-hud-score{font-size:10px}.pingu-hud-misses,.pingu-hud-collected{font-size:8px}}
    `;

    try {
      const stored = Number(localStorage.getItem('pingu-page-depth-high') || 0);
      this.highValue = Number.isFinite(stored) ? Math.max(0, stored) : 0;
    } catch {
      this.highValue = 0;
    }
    this.high.textContent = String(this.highValue).padStart(5, '0').slice(-5);
  }

  update(heat: number, score: number, cooling = false, pageProgress = 0, misses = 0, collected = 0) {
    const heatValue = Math.max(0, Math.min(100, heat));
    const progressValue = Math.max(0, Math.min(1, pageProgress));
    this.coolingIcon.hidden = !cooling;
    this.fill.style.width = `${heatValue}%`;
    this.value.textContent = `${Math.round(heatValue)}%`;
    this.progress.textContent = `${Math.round(progressValue * 100)}%`;
    this.score.textContent = `${String(Math.floor(score)).padStart(5, '0').slice(-5)} pts`;
    this.missIcons.forEach((icon, index) => {
      icon.classList.toggle('is-filled', index < misses);
    });
    this.element.querySelector('.pingu-hud-misses')!.setAttribute(
      'aria-label',
      `Missed platforms: ${misses} of ${this.missIcons.length}`
    );
    this.collected.textContent = String(collected);
    this.element.classList.toggle('pingu-hud-hot', heatValue >= 70);
    this.element.classList.toggle(
      'pingu-hud-cooling-flash',
      performance.now() < this.coolingFlashUntil
    );

    const scoreValue = Math.max(0, Math.floor(score));
    if (scoreValue > this.highValue) {
      this.highValue = scoreValue;
      this.high.textContent = String(scoreValue).padStart(5, '0').slice(-5);
      try { localStorage.setItem('pingu-page-depth-high', String(scoreValue)); } catch {}
    }
  }

  flashCooling() {
    this.coolingFlashUntil = performance.now() + 350;
  }

  hide() {
    this.element.hidden = true;
  }

  show() {
    this.element.hidden = false;
  }
}
