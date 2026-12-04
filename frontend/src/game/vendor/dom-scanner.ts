import type { Rect } from './physics';

export type RectType = 'goal' | 'spring' | 'step' | 'platform' | 'slab' | 'hazard';
export type ScannedRect = Rect & { type: RectType; tag: string; element: Element };

// Read the page's document geometry without changing or removing host elements.
export class DomScanner {
  rects: ScannedRect[] = [];
  declare platforms: ScannedRect[];
  declare hazards: ScannedRect[];
  declare footerY: number | null;
  declare startPlatform: ScannedRect | null;
  debug: boolean;
  framePending: boolean;
  onRefresh: () => void;

  constructor() {
    this.debug = false;
    this.framePending = false;
    this.onRefresh = () => {
      if (this.framePending) return;
      this.framePending = true;
      requestAnimationFrame(() => {
        this.framePending = false;
        this.scan(window.innerWidth);
      });
    };
    window.addEventListener('resize', this.onRefresh);
  }

  scan(viewportWidth = window.innerWidth) {
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    const result: ScannedRect[] = [];
    const platforms: ScannedRect[] = [];
    const elements = document.querySelectorAll(
      'header,nav,main,section,article,aside,div,p,ul,li,button,form,input,h1,h2,img,a,footer'
    );
    elements.forEach((element) => {
      if (element.closest('.pingu-root') || element.hasAttribute('data-pingu-level-spacer')) return;
      const rect = element.getBoundingClientRect();
      if (rect.width < 48 || rect.height < 10) return;
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden' ||
        style.position === 'fixed' || style.position === 'sticky') return;

      const name = element.tagName.toLowerCase();
      let type: RectType;
      if (name === 'footer') type = 'goal';
      else if (name === 'button') type = 'spring';
      else if (name === 'p' || name === 'li' || name === 'ul') type = 'step';
      else if (['header', 'nav', 'main', 'section', 'article', 'aside', 'div'].includes(name)) type = 'platform';
      else if (['input', 'form', 'h1', 'h2'].includes(name)) type = 'slab';
      else type = 'hazard';

      const x = rect.left + scrollX;
      const y = rect.top + scrollY;
      if (type === 'platform' || type === 'step' || type === 'spring' || type === 'goal') {
        const maxWidth = Math.max(80, Math.min(280, viewportWidth * 0.4));
        const width = name === 'footer' ? Math.min(rect.width, viewportWidth) : Math.min(rect.width, maxWidth);
        const lane = platforms.length % 3;
        const fraction = [0.15, 0.5, 0.85][lane];
        const platformX = name === 'footer' || rect.width <= width
          ? x
          : x + (rect.width - width) * fraction;
        const platform = {
          x: Math.max(0, Math.min(viewportWidth - width, platformX)),
          y,
          width,
          height: 16,
          type,
          tag: name,
          element
        };
        const duplicate = platforms.some((item) =>
          Math.abs(item.y - platform.y) < 18 &&
          item.x < platform.x + platform.width &&
          item.x + item.width > platform.x
        );
        if (!duplicate || type === 'goal') {
          platforms.push(platform);
          result.push(platform);
        }
        return;
      }

      const width = Math.min(64, Math.max(34, rect.width * 0.16));
      const height = Math.min(58, Math.max(30, rect.height * 0.42));
      result.push({
        x: Math.max(0, Math.min(viewportWidth - width, x + (rect.width - width) / 2)),
        y: y + (rect.height - height) / 2,
        width,
        height,
        type,
        tag: name,
        element
      });
    });

    this.rects = result;
    this.platforms = platforms;
    this.hazards = result.filter((rect) => rect.type === 'slab' || rect.type === 'hazard');
    this.footerY = platforms.find((rect) => rect.type === 'goal')?.y ?? null;
    this.startPlatform = platforms.find((rect) => rect.tag === 'header') || platforms[0] || null;
    return this.rects;
  }

  toggleDebug() {
    this.debug = !this.debug;
  }

  drawDebug(context: CanvasRenderingContext2D, cameraY = 0) {
    if (!this.debug) return;
    const colors: Record<string, string> = {
      slab: '#1971c2',
      step: '#f08c00',
      spring: '#d9485f',
      platform: '#6741d9',
      goal: '#12b886',
      hazard: '#a9753a'
    };

    this.rects.forEach((rect) => {
      context.strokeStyle = colors[rect.type] || '#495057';
      context.fillStyle = `${colors[rect.type] || '#495057'}22`;
      context.lineWidth = 2;
      context.fillRect(rect.x, rect.y - cameraY, rect.width, rect.height);
      context.strokeRect(rect.x, rect.y - cameraY, rect.width, rect.height);
    });
  }

  destroy() {
    window.removeEventListener('resize', this.onRefresh);
  }
}
