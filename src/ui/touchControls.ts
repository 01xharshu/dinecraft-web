export interface TouchCallbacks {
  onPlace: () => void;
  onAttack: () => void;
  onCycleWeapon: () => void;
  onCarToggle: () => void;
  onCameraCycle: () => void;
  onOpenShop: () => void;
  onPause: () => void;
  onLookDelta: (dx: number, dy: number) => void;
}

export class TouchControls {
  private root: HTMLElement;
  private stickZone: HTMLElement;
  private stickKnob: HTMLElement;
  private lookZone: HTMLElement;
  private carBtn: HTMLButtonElement;
  private shopBtn: HTMLButtonElement;
  private jumpBtn: HTMLButtonElement;
  private mineBtn: HTMLButtonElement;
  private attackBtn: HTMLButtonElement;

  public joyX = 0; // -1..1 (strafe / steer)
  public joyY = 0; // -1..1 (forward / backward, +1 = forward)
  public jumpHeld = false;
  public mineHeld = false;
  public attackHeld = false;
  public enabled = false;

  private joyPointerId: number | null = null;
  private joyOrigin: [number, number] = [0, 0];
  private lookPointerId: number | null = null;
  private lookLast: [number, number] = [0, 0];

  constructor(parent: HTMLElement, private cb: TouchCallbacks) {
    this.root = document.createElement('div');
    this.root.id = 'touch-controls';
    this.root.className = 'touch-layer hidden';

    this.root.innerHTML = `
      <div class="touch-look-zone" id="tc-look"></div>
      <div class="touch-top-actions">
        <button class="mc-btn mc-btn-gold tc-pill" id="tc-shop">🛒 SHOP</button>
        <button class="mc-btn tc-pill" id="tc-wpn">⚔ WPN</button>
        <button class="mc-btn tc-pill" id="tc-cam">📷 CAM</button>
        <button class="mc-btn tc-pill" id="tc-pause">⏸ PAUSE</button>
      </div>
      <div class="touch-stick-base" id="tc-stick">
        <div class="touch-stick-knob" id="tc-knob"></div>
      </div>
      <div class="touch-action-pad">
        <button class="mc-btn mc-btn-cyan tc-btn hidden" id="tc-car">🚗 CAR</button>
        <button class="mc-btn mc-btn-gold tc-btn" id="tc-attack">⚔ FIRE</button>
        <button class="mc-btn mc-btn-danger tc-btn tc-mine" id="tc-mine">⛏ MINE</button>
        <button class="mc-btn mc-btn-primary tc-btn" id="tc-place">🧱 PLACE</button>
        <button class="mc-btn tc-btn tc-jump" id="tc-jump">⬆ JUMP</button>
      </div>
    `;

    parent.appendChild(this.root);

    this.stickZone = this.root.querySelector('#tc-stick')!;
    this.stickKnob = this.root.querySelector('#tc-knob')!;
    this.lookZone = this.root.querySelector('#tc-look')!;
    this.carBtn = this.root.querySelector('#tc-car')!;
    this.shopBtn = this.root.querySelector('#tc-shop')!;
    this.jumpBtn = this.root.querySelector('#tc-jump')!;
    this.mineBtn = this.root.querySelector('#tc-mine')!;
    this.attackBtn = this.root.querySelector('#tc-attack')!;

    this.setupEvents();
  }

  setVisible(visible: boolean): void {
    this.enabled = visible;
    this.root.classList.toggle('hidden', !visible);
    if (!visible) {
      this.resetAll();
    }
  }

  updateContext(canCar: boolean, inCar: boolean, nearSeller = false): void {
    this.carBtn.classList.toggle('hidden', !canCar && !inCar);
    this.carBtn.textContent = inCar ? '🚪 EXIT' : '🚗 DRIVE';
    this.jumpBtn.textContent = inCar ? '🛑 BRAKE' : '⬆ JUMP';
    this.shopBtn.textContent = nearSeller ? '🛍️ SELLER' : '🛒 SHOP';
  }

  private resetAll(): void {
    this.joyX = 0;
    this.joyY = 0;
    this.jumpHeld = false;
    this.mineHeld = false;
    this.attackHeld = false;
    this.joyPointerId = null;
    this.lookPointerId = null;
    this.stickKnob.style.transform = 'translate(-50%, -50%)';
  }

  private setupEvents(): void {
    const maxRadius = 42;

    this.stickZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.stickZone.setPointerCapture(e.pointerId);
      const rect = this.stickZone.getBoundingClientRect();
      this.joyPointerId = e.pointerId;
      this.joyOrigin = [rect.left + rect.width / 2, rect.top + rect.height / 2];
      this.updateStick(e.clientX, e.clientY, maxRadius);
    });

    this.stickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      this.updateStick(e.clientX, e.clientY, maxRadius);
    });

    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      this.joyX = 0;
      this.joyY = 0;
      this.stickKnob.style.transform = 'translate(-50%, -50%)';
    };
    this.stickZone.addEventListener('pointerup', endStick);
    this.stickZone.addEventListener('pointercancel', endStick);

    // Right-side Look Zone
    this.lookZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.lookZone.setPointerCapture(e.pointerId);
      this.lookPointerId = e.pointerId;
      this.lookLast = [e.clientX, e.clientY];
    });

    this.lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointerId) return;
      e.preventDefault();
      const dx = e.clientX - this.lookLast[0];
      const dy = e.clientY - this.lookLast[1];
      this.lookLast = [e.clientX, e.clientY];
      this.cb.onLookDelta(dx, dy);
    });

    const endLook = (e: PointerEvent) => {
      if (e.pointerId !== this.lookPointerId) return;
      this.lookPointerId = null;
    };
    this.lookZone.addEventListener('pointerup', endLook);
    this.lookZone.addEventListener('pointercancel', endLook);

    // Holdable Mine button
    this.mineBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.mineHeld = true;
    });
    const endMine = () => {
      this.mineHeld = false;
    };
    this.mineBtn.addEventListener('pointerup', endMine);
    this.mineBtn.addEventListener('pointercancel', endMine);
    this.mineBtn.addEventListener('pointerleave', endMine);

    // Holdable Jump / Brake button
    this.jumpBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.jumpHeld = true;
    });
    const endJump = () => {
      this.jumpHeld = false;
    };
    this.jumpBtn.addEventListener('pointerup', endJump);
    this.jumpBtn.addEventListener('pointercancel', endJump);
    this.jumpBtn.addEventListener('pointerleave', endJump);

    // Holdable Attack / Fire button
    this.attackBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.attackHeld = true;
      this.cb.onAttack();
    });
    const endAttack = () => {
      this.attackHeld = false;
    };
    this.attackBtn.addEventListener('pointerup', endAttack);
    this.attackBtn.addEventListener('pointercancel', endAttack);
    this.attackBtn.addEventListener('pointerleave', endAttack);

    // Tap action buttons
    this.root.querySelector('#tc-place')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cb.onPlace();
    });
    this.root.querySelector('#tc-wpn')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cb.onCycleWeapon();
    });
    this.carBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cb.onCarToggle();
    });
    this.root.querySelector('#tc-cam')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cb.onCameraCycle();
    });
    this.root.querySelector('#tc-shop')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cb.onOpenShop();
    });
    this.root.querySelector('#tc-pause')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cb.onPause();
    });
  }

  private updateStick(cx: number, cy: number, maxR: number): void {
    let dx = cx - this.joyOrigin[0];
    let dy = cy - this.joyOrigin[1];
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    this.joyX = dx / maxR;
    this.joyY = -dy / maxR; // up on screen = +1 forward
    this.stickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  }
}
