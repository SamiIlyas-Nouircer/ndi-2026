// Role: keyboard + touch input (T-11)

// T-11: clean keyboard and touch state API.
export class Input {
  target: Window;
  down = new Set<string>();
  pressed = new Set<string>();
  released = new Set<string>();
  handledKeys: Set<string>;
  onKeyDown: (event: KeyboardEvent) => void;
  onKeyUp: (event: KeyboardEvent) => void;

  constructor(target: Window = window) {
    this.target = target;
    this.handledKeys = new Set([
      'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
      'Space', 'KeyA', 'KeyD', 'KeyR', 'KeyP', 'KeyS', 'Escape', 'KeyW', 'F2'
    ]);

    this.onKeyDown = (event) => {
      if (this.handledKeys.has(event.code)) event.preventDefault();
      this.press(event.code);
    };
    this.onKeyUp = (event) => {
      this.release(event.code);
      if (['ArrowUp','Space','KeyW'].includes(event.code)) this.released.add(event.code);
    };

    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
  }

  press(code: string) {
    if (!this.down.has(code)) this.pressed.add(code);
    this.down.add(code);
  }

  release(code: string) {
    this.down.delete(code);
  }

  isDown(...codes: string[]) { return codes.some((code) => this.down.has(code)); }
  wasPressed(...codes: string[]) { return codes.some((code) => this.pressed.has(code)); }
  wasReleased(...codes: string[]) { return codes.some((code) => this.released.has(code)); }

  endFrame() {
    this.pressed.clear();
    this.released.clear();
  }

  destroy() {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
  }
}
