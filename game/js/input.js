// Keyboard + mouse + touch (configurable tilt/joystick walk & left/right layout swap).
export class Input {
  constructor(canvas, cb) {
    this.canvas = canvas;
    this.cb = cb; // { onWire(i, down), onHonk(), onPause(), onReset(), onToast?(msg), active() }
    this.keys = new Set();
    this.lookX = 0; this.lookY = 0;
    this.stick = { x: 0, y: 0 };
    this.touchJump = false; this.touchReel = false;
    this.locked = false;
    this.lockFailed = false;
    this.touchMode = false;
    this.moveMode = 'stick'; // 'stick' (stick walks, drag aims) | 'tilt' (tilt walks, stick/drag aims)
    this.swapTouch = false; // false = stick left + buttons right; true = buttons left + stick right
    this.wireDown = [false, false];
    this.honkDown = false;
    this.touches = new Map();

    // Phone tilt-to-move state (forward/backward via gimbal-lock-free DeviceOrientation pitch)
    this.tiltEnabled = false;
    this.tiltSupported = typeof window.DeviceOrientationEvent !== 'undefined';
    this.tiltPermNeeded = this.tiltSupported && typeof window.DeviceOrientationEvent.requestPermission === 'function';
    this.tiltHasReading = false;
    this.tiltRawDeg = null;
    this.tiltNeutral = null;
    this.tiltMove = 0; // [-1, +1]: +1 = tilt forward (walk forward), -1 = tilt backward (walk back)
    this.invertTilt = false;

    this.btns = {
      wireL: document.getElementById('tWireL'),
      wireR: document.getElementById('tWireR'),
      jump: document.getElementById('tJump'),
      reel: document.getElementById('tReel'),
      honk: document.getElementById('tHonk'),
      tilt: document.getElementById('tTilt'),
    };
    this.tiltDot = document.getElementById('tTiltDot');
    this.tiltLabel = document.getElementById('tTiltLabel');
    this.stickBase = document.getElementById('stickBase');
    this.stickKnob = document.getElementById('stickKnob');
    this.stickLabel = this.stickBase ? this.stickBase.querySelector('.stick-label') : null;

    window.addEventListener('keydown', e => this.keyDown(e));
    window.addEventListener('keyup', e => this.keyUp(e));
    window.addEventListener('blur', () => { this.keys.clear(); this.setWire(0, false); this.setWire(1, false); this.setHonk(false); });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('contextmenu', e => { if (this.cb.active()) e.preventDefault(); });

    canvas.addEventListener('mousedown', e => this.mouseDown(e));
    window.addEventListener('mouseup', e => this.mouseUp(e));
    window.addEventListener('mousemove', e => this.mouseMove(e));
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) { this.setWire(0, false); this.setWire(1, false); }
      if (this.cb.onLockChange) this.cb.onLockChange(this.locked);
    });
    document.addEventListener('pointerlockerror', () => { this.lockFailed = true; });

    window.addEventListener('touchstart', e => this.touchStart(e), { passive: false });
    window.addEventListener('touchmove', e => this.touchMove(e), { passive: false });
    window.addEventListener('touchend', e => this.touchEnd(e), { passive: false });
    window.addEventListener('touchcancel', e => this.touchEnd(e), { passive: false });

    // Re-zero tilt neutral smoothly if user rotates phone between portrait & landscape
    this._onOrient = e => this.handleOrientation(e);
    window.addEventListener('orientationchange', () => { this.tiltNeutral = null; this.tiltMove = 0; this.updateTiltUI(); });
    if (screen.orientation && screen.orientation.addEventListener) {
      screen.orientation.addEventListener('change', () => { this.tiltNeutral = null; this.tiltMove = 0; this.updateTiltUI(); });
    }
    // On Android / non-permission-gated browsers, start listening right away!
    if (this.tiltSupported && !this.tiltPermNeeded) {
      this.attachTiltListener();
    }
  }

  attachTiltListener() {
    if (this.tiltEnabled) return;
    this.tiltEnabled = true;
    window.addEventListener('deviceorientation', this._onOrient, true);
    this.updateTiltUI();
  }

  // Call inside a user gesture (Play tap / Tilt pill tap) to unlock iOS Safari motion sensors
  async enableTilt(recenter = false) {
    if (!this.tiltSupported) return false;
    if (this.tiltPermNeeded && !this.tiltEnabled) {
      try {
        const res = await window.DeviceOrientationEvent.requestPermission();
        if (res === 'granted') {
          this.attachTiltListener();
          this.recenterTilt();
          if (this.touchMode && this.cb.onToast) this.cb.onToast('Tilt movement enabled! Tilt phone forward to walk', 2200);
          return true;
        }
        if (this.touchMode && this.cb.onToast) this.cb.onToast('Motion access denied — allow Motion & Orientation to tilt-walk', 2600);
        return false;
      } catch (e) {
        return false;
      }
    }
    this.attachTiltListener();
    if (recenter) this.recenterTilt();
    return true;
  }

  recenterTilt() {
    if (this.tiltRawDeg !== null) this.tiltNeutral = this.tiltRawDeg;
    else this.tiltNeutral = null;
    this.tiltMove = 0;
    this.updateTiltUI();
  }

  getScreenAngle() {
    if (screen.orientation && typeof screen.orientation.angle === 'number') return ((screen.orientation.angle % 360) + 360) % 360;
    if (typeof window.orientation === 'number') return ((window.orientation % 360) + 360) % 360;
    return window.innerWidth > window.innerHeight ? 90 : 0;
  }

  handleOrientation(e) {
    if (typeof e.beta !== 'number' || typeof e.gamma !== 'number') return;
    // Convert W3C DeviceOrientation (beta, gamma) into world-up in device frame (gimbal-lock-free!)
    const b = e.beta * Math.PI / 180;
    const g = e.gamma * Math.PI / 180;
    const upX = -Math.sin(g) * Math.cos(b);
    const upY = Math.sin(b);
    const upZ = Math.cos(b) * Math.cos(g);

    // Pick screen-top component based on portrait/landscape screen rotation:
    // 0° (portrait): top = +Y; 90° (CCW landscape-primary): top = +X;
    // 180° (upside-down): top = -Y; 270° (CW landscape-secondary): top = -X.
    const ang = this.getScreenAngle();
    let screenTop = upY;
    if (ang === 90) screenTop = upX;
    else if (ang === 270) screenTop = -upX;
    else if (ang === 180) screenTop = -upY;

    // Continuous forward/backward screen pitch in degrees:
    // Tilting top of screen FORWARD (away from you) decreases tiltDeg; tilting BACKWARD (toward you) increases tiltDeg.
    const tiltDeg = Math.atan2(screenTop, upZ) * (180 / Math.PI);
    this.tiltRawDeg = tiltDeg;
    this.tiltHasReading = true;
    if (this.tiltNeutral === null) this.tiltNeutral = tiltDeg;

    // Shortest signed angular difference (handles wrap around ±180 cleanly)
    let delta = this.tiltNeutral - tiltDeg;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    if (this.invertTilt) delta = -delta;

    // Comfortable deadzone (±5.5°) ramping smoothly to full speed at ±21° tilt
    const DEAD = 5.5, SPAN = 15.5;
    let target = 0;
    if (Math.abs(delta) > DEAD) {
      target = Math.sign(delta) * Math.min(1, (Math.abs(delta) - DEAD) / SPAN);
    }
    this.tiltMove += (target - this.tiltMove) * 0.32;
    if (Math.abs(this.tiltMove) < 0.015 && target === 0) this.tiltMove = 0;
    this.updateTiltUI();
  }

  updateTiltUI() {
    if (!this.btns.tilt) return;
    if (this.tiltDot) {
      // Positive tiltMove = walk forward -> move indicator dot UP
      this.tiltDot.style.transform = `translateY(${(-this.tiltMove * 13).toFixed(1)}px)`;
    }
    if (this.tiltLabel) {
      if (this.tiltPermNeeded && !this.tiltEnabled) this.tiltLabel.textContent = 'TAP TILT';
      else this.tiltLabel.textContent = 'TILT';
    }
    this.btns.tilt.classList.toggle('active', Math.abs(this.tiltMove) > 0.08);
    this.btns.tilt.classList.toggle('needs-perm', this.tiltPermNeeded && !this.tiltEnabled);
  }

  setWire(i, down) {
    if (this.wireDown[i] === down) return;
    this.wireDown[i] = down;
    this.cb.onWire(i, down);
  }

  setHonk(down) {
    if (this.honkDown === down) return;
    this.honkDown = down;
    if (this.cb.onHonk) this.cb.onHonk(down);
  }

  keyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT')) return;
    const k = e.code;
    if (!this.cb.active()) return;
    if (k === 'Escape') { this.cb.onPause(); return; }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(k)) e.preventDefault();
    if (e.repeat) return;
    this.keys.add(k);
    if (k === 'KeyQ' || k === 'KeyJ') this.setWire(0, true);
    if (k === 'KeyE' || k === 'KeyK') this.setWire(1, true);
    if (k === 'KeyH') this.setHonk(true);
    if (k === 'KeyR' && this.cb.onReset) this.cb.onReset();
  }
  keyUp(e) {
    const k = e.code;
    this.keys.delete(k);
    if (k === 'KeyQ' || k === 'KeyJ') this.setWire(0, false);
    if (k === 'KeyE' || k === 'KeyK') this.setWire(1, false);
    if (k === 'KeyH') this.setHonk(false);
  }

  requestLock() {
    if (this.touchMode) return;
    try {
      const r = this.canvas.requestPointerLock({ unadjustedMovement: true });
      if (r && r.catch) r.catch(() => {
        try {
          const r2 = this.canvas.requestPointerLock();
          if (r2 && r2.catch) r2.catch(() => { this.lockFailed = true; });
        } catch (e) { this.lockFailed = true; }
      });
    } catch (e) {
      try {
        const r2 = this.canvas.requestPointerLock();
        if (r2 && r2.catch) r2.catch(() => { this.lockFailed = true; });
      } catch (e2) { this.lockFailed = true; }
    }
  }

  mouseDown(e) {
    if (!this.cb.active() || this.touchMode) return;
    if (!this.locked && !this.lockFailed) { this.requestLock(); return; }
    if (e.button === 0) this.setWire(0, true);
    if (e.button === 2) this.setWire(1, true);
    e.preventDefault();
  }
  mouseUp(e) {
    if (this.touchMode) return;
    if (e.button === 0) this.setWire(0, false);
    if (e.button === 2) this.setWire(1, false);
  }
  mouseMove(e) {
    if (this.touchMode || !this.cb.active()) return;
    if (this.locked || (this.lockFailed && e.buttons)) {
      this.lookX += e.movementX || 0; this.lookY += e.movementY || 0;
    }
  }

  setTouchConfig({ moveMode, swapTouch } = {}) {
    if (moveMode === 'tilt' || moveMode === 'stick') this.moveMode = moveMode;
    if (typeof swapTouch === 'boolean') this.swapTouch = swapTouch;
    const touchEl = document.getElementById('touch');
    if (touchEl) {
      touchEl.classList.toggle('move-stick', this.moveMode === 'stick');
      touchEl.classList.toggle('swap-sides', this.swapTouch);
    }
    if (this.stickLabel) {
      this.stickLabel.textContent = this.moveMode === 'stick' ? 'MOVE' : 'LOOK';
    }
    if (this.moveMode === 'stick') {
      this.tiltMove = 0;
    }
    this.resetStickVisual();
    this.updateTiltUI();
  }

  resetStickVisual() {
    this.stick.x = 0;
    this.stick.y = 0;
    if (this.stickKnob) this.stickKnob.style.transform = '';
    if (this.stickBase) {
      this.stickBase.classList.remove('active');
      this.stickBase.style.left = '';
      this.stickBase.style.right = '';
      this.stickBase.style.top = '';
      this.stickBase.style.bottom = '';
    }
  }

  consumeLook(dt = 0) {
    let lx = this.lookX, ly = this.lookY;
    this.lookX = 0; this.lookY = 0;
    // In tilt-walk mode, the mobile joystick controls looking around smoothly (deadzone + precision curve).
    // In joystick-walk mode, the joystick walks and dragging the screen aims!
    if (this.touchMode && this.moveMode === 'tilt' && dt > 0) {
      const mag = Math.hypot(this.stick.x, this.stick.y);
      const DEAD = 0.08;
      if (mag > DEAD) {
        const norm = Math.min(1, (mag - DEAD) / (1 - DEAD));
        const curved = Math.pow(norm, 1.45);
        const sx = (this.stick.x / mag) * curved;
        const sy = (this.stick.y / mag) * curved;
        lx += sx * 1140 * dt;
        ly += -sy * 820 * dt; // pushing stick UP (+sy) looks UP (-ly)
      }
    }
    return [lx, ly];
  }

  get move() {
    let x = 0, y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.touchMode) {
      if (this.moveMode === 'stick') {
        x += this.stick.x;
        y += this.stick.y;
      } else {
        y += this.tiltMove;
      }
    }
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }
  get jump() { return this.keys.has('Space') || this.touchJump; }
  get reel() { return this.keys.has('Space') || this.touchReel; }
  get slack() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); }

  // ---------------- touch ----------------
  hit(el, x, y) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const pad = 10;
    return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
  }
  touchStart(e) {
    if (!this.touchMode || !this.cb.active()) return;
    const tg = e.target;
    if (tg && tg.closest && tg.closest('button, input, #results')) return;
    e.preventDefault();
    for (const t of e.changedTouches) {
      const x = t.clientX, y = t.clientY;
      let role = null;
      const inStickZone = y > window.innerHeight * 0.30 && (
        this.swapTouch ? x > window.innerWidth * 0.55 : x < window.innerWidth * 0.45
      );
      if (this.hit(this.btns.wireL, x, y)) { role = 'wireL'; this.setWire(0, true); this.btns.wireL.classList.add('on'); }
      else if (this.hit(this.btns.wireR, x, y)) { role = 'wireR'; this.setWire(1, true); this.btns.wireR.classList.add('on'); }
      else if (this.hit(this.btns.jump, x, y)) { role = 'jump'; this.touchJump = true; this.btns.jump.classList.add('on'); }
      else if (this.hit(this.btns.reel, x, y)) { role = 'reel'; this.touchReel = true; this.btns.reel.classList.add('on'); }
      else if (this.hit(this.btns.honk, x, y)) { role = 'honk'; this.setHonk(true); this.btns.honk.classList.add('on'); }
      else if (this.moveMode === 'tilt' && this.hit(this.btns.tilt, x, y)) {
        role = 'tilt';
        this.btns.tilt.classList.add('on');
        if (this.tiltPermNeeded && !this.tiltEnabled) {
          this.enableTilt(true);
        } else {
          this.recenterTilt();
          if (this.cb.onToast) this.cb.onToast('Tilt zeroed — tilt forward/back to walk!', 1600);
        }
      }
      else if ((this.hit(this.stickBase, x, y) || inStickZone) && ![...this.touches.values()].some(v => v.role === 'stick')) {
        role = 'stick';
        this.stickBase.style.left = x + 'px';
        this.stickBase.style.right = 'auto';
        this.stickBase.style.top = y + 'px';
        this.stickBase.style.bottom = 'auto';
        this.stickBase.classList.add('active');
      } else role = 'look';
      this.touches.set(t.identifier, { role, x0: x, y0: y, x, y });
    }
  }
  touchMove(e) {
    if (!this.touchMode) return;
    if (this.touches.size) e.preventDefault();
    for (const t of e.changedTouches) {
      const s = this.touches.get(t.identifier);
      if (!s) continue;
      const dx = t.clientX - s.x, dy = t.clientY - s.y;
      s.x = t.clientX; s.y = t.clientY;
      if (s.role === 'stick') {
        let vx = s.x - s.x0, vy = s.y - s.y0;
        const l = Math.hypot(vx, vy), R = 52;
        if (l > R) { vx *= R / l; vy *= R / l; }
        this.stickKnob.style.transform = `translate(${vx}px, ${vy}px)`;
        this.stick.x = vx / R; this.stick.y = -vy / R;
      } else if (s.role === 'look' || s.role === 'wireL' || s.role === 'wireR' || s.role === 'reel') {
        this.lookX += dx * 1.65; this.lookY += dy * 1.65;
      }
    }
  }
  touchEnd(e) {
    for (const t of e.changedTouches) {
      const s = this.touches.get(t.identifier);
      if (!s) continue;
      this.touches.delete(t.identifier);
      if (s.role === 'wireL') { this.setWire(0, false); this.btns.wireL.classList.remove('on'); }
      if (s.role === 'wireR') { this.setWire(1, false); this.btns.wireR.classList.remove('on'); }
      if (s.role === 'jump') { this.touchJump = false; this.btns.jump.classList.remove('on'); }
      if (s.role === 'reel') { this.touchReel = false; this.btns.reel.classList.remove('on'); }
      if (s.role === 'honk') { this.setHonk(false); this.btns.honk.classList.remove('on'); }
      if (s.role === 'tilt' && this.btns.tilt) this.btns.tilt.classList.remove('on');
      if (s.role === 'stick') {
        this.resetStickVisual();
      }
    }
  }

  resetAll() {
    this.keys.clear(); this.touches.clear();
    this.resetStickVisual();
    this.touchJump = this.touchReel = false;
    this.setWire(0, false); this.setWire(1, false);
    this.setHonk(false);
    Object.values(this.btns).forEach(b => b && b.classList.remove('on'));
  }
}
