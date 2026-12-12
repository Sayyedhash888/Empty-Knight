export class Input {
  constructor() {
    this.keys = {};
    // Edge latches: filled by the event handlers and cleared once per frame, so a tap that
    // starts and ends between two frames is still seen.
    this.pressed = {};
    this.released = {};

    this.keyMap = {
      // Directions (WASD movement)
      left: ['ArrowLeft', 'KeyA'],
      right: ['ArrowRight', 'KeyD'],
      up: ['ArrowUp', 'KeyW'],      // W is look up
      down: ['ArrowDown', 'KeyS'],

      // Actions
      jump: ['Space', 'KeyC'],
      dash: ['ShiftLeft', 'ShiftRight', 'KeyX', 'MouseRight'],
      attack: ['KeyZ', 'KeyJ', 'MouseLeft'],
      focus: ['KeyF'],             // Hold still to channel soul into a mask
      spellCast: ['KeyQ'],          // Q = quick cast Vengeful Spirit

      // System
      pause: ['Escape', 'Enter'],
      interact: ['KeyE']            // Read tablets / close dialogue
    };

    this.cheatBuffer = "";
    this.godMode = false;

    // Keyboard Listeners
    window.addEventListener('keydown', (e) => this.handleKeyDown(e));
    window.addEventListener('keyup', (e) => this.handleKeyUp(e));

    // Mouse Click Listeners (Left click attack, Right click dash)
    window.addEventListener('mousedown', (e) => this.handleMouseDown(e));
    window.addEventListener('mouseup', (e) => this.handleMouseUp(e));
    window.addEventListener('contextmenu', (e) => e.preventDefault()); // Disable context menu
  }

  setKey(code, isDown) {
    if (isDown) {
      if (!this.keys[code]) this.pressed[code] = true;
      this.keys[code] = true;
    } else {
      if (this.keys[code]) this.released[code] = true;
      this.keys[code] = false;
    }
  }

  handleKeyDown(e) {
    const keysToPrevent = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
    if (keysToPrevent.includes(e.code)) {
      e.preventDefault();
    }
    if (e.repeat) return;
    this.setKey(e.code, true);

    // Process secret cheat code "godmod"
    if (e.key && e.key.length === 1) {
      this.cheatBuffer += e.key.toLowerCase();
      this.cheatBuffer = this.cheatBuffer.slice(-10);
      if (this.cheatBuffer.endsWith('godmod')) {
        this.godMode = !this.godMode;
        console.log("%c[CHEAT] GOD MODE: " + (this.godMode ? "ENABLED" : "DISABLED"), "color: #2ecc71; font-weight: bold; font-size: 14px;");
        this.cheatBuffer = ""; // Reset buffer
      }
    }
  }

  handleKeyUp(e) {
    this.setKey(e.code, false);
  }

  handleMouseDown(e) {
    // Clicks on menus and buttons must not swing the nail
    if (e.target && e.target.closest && e.target.closest('button, .menu-screen, .dialogue-box')) return;

    if (e.button === 0) {
      this.setKey('MouseLeft', true);
    } else if (e.button === 2) {
      this.setKey('MouseRight', true);
      e.preventDefault();
    }
  }

  handleMouseUp(e) {
    if (e.button === 0) {
      this.setKey('MouseLeft', false);
    } else if (e.button === 2) {
      this.setKey('MouseRight', false);
    }
  }

  update() {
    this.pressed = {};
    this.released = {};
  }

  isDown(action) {
    const codes = this.keyMap[action];
    if (!codes) return false;
    return codes.some(code => this.keys[code]);
  }

  wasPressed(action) {
    const codes = this.keyMap[action];
    if (!codes) return false;
    return codes.some(code => this.pressed[code]);
  }

  wasReleased(action) {
    const codes = this.keyMap[action];
    if (!codes) return false;
    return codes.some(code => this.released[code]);
  }

  reset() {
    this.keys = {};
    this.pressed = {};
    this.released = {};
  }
}
export default Input;
