export class MobileControls {
  /**
   * @param {import('../player/PlayerController.js').PlayerController} player
   * @param {HTMLElement} canvasEl
   * @param {object} callbacks
   */
  constructor(player, canvasEl, callbacks) {
    this.player = player;
    this.canvasEl = canvasEl;
    this.callbacks = callbacks;

    this.root = document.getElementById('mobile-controls');
    this.footLeft = document.getElementById('mobile-foot-left');
    this.footRight = document.getElementById('mobile-foot-right');
    this.driveLeft = document.getElementById('mobile-drive-left');
    this.driveRight = document.getElementById('mobile-drive-right');
    this.btnEnterCar = document.getElementById('btn-enter-car');

    const hasTouch =
      'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const isCoarse = window.matchMedia('(pointer: coarse)').matches;
    this.isTouchDevice = isCoarse || (hasTouch && window.innerWidth <= 1024);

    if (!this.isTouchDevice) {
      return;
    }

    this.root.classList.remove('hidden');
    this.initJoystick();
    this.initButtons();
    this.initCameraSwipe();
  }

  initJoystick() {
    const pad = document.getElementById('touch-joystick');
    const knob = document.getElementById('joystick-knob');
    const maxRadius = 38;
    let activeTouchId = null;

    const updateFromTouch = (touch) => {
      const rect = pad.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = touch.clientX - cx;
      let dy = touch.clientY - cy;
      const dist = Math.hypot(dx, dy);

      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }

      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;

      const nx = dx / maxRadius;
      const ny = dy / maxRadius;
      this.player.keys.forward = ny < -0.25;
      this.player.keys.backward = ny > 0.25;
      this.player.keys.left = nx < -0.25;
      this.player.keys.right = nx > 0.25;
    };

    const reset = () => {
      activeTouchId = null;
      knob.style.transform = 'translate(-50%, -50%)';
      this.player.keys.forward = false;
      this.player.keys.backward = false;
      this.player.keys.left = false;
      this.player.keys.right = false;
    };

    pad.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        if (activeTouchId === null && e.changedTouches.length > 0) {
          activeTouchId = e.changedTouches[0].identifier;
          updateFromTouch(e.changedTouches[0]);
        }
      },
      { passive: false }
    );

    pad.addEventListener(
      'touchmove',
      (e) => {
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (t.identifier === activeTouchId) {
            updateFromTouch(t);
            break;
          }
        }
      },
      { passive: false }
    );

    const onEnd = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === activeTouchId) {
          reset();
          break;
        }
      }
    };
    pad.addEventListener('touchend', onEnd);
    pad.addEventListener('touchcancel', onEnd);
  }

  bindHold(id, onStart, onEnd) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        el.classList.add('active');
        onStart();
      },
      { passive: false }
    );
    const end = (e) => {
      e.preventDefault();
      el.classList.remove('active');
      onEnd();
    };
    el.addEventListener('touchend', end, { passive: false });
    el.addEventListener('touchcancel', end, { passive: false });
  }

  bindTap(id, onTap) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        el.classList.add('active');
        onTap();
      },
      { passive: false }
    );
    const end = () => el.classList.remove('active');
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
  }

  initButtons() {
    // On-foot buttons
    this.bindHold(
      'btn-sprint',
      () => {
        this.player.keys.sprint = true;
      },
      () => {
        this.player.keys.sprint = false;
      }
    );
    this.bindHold(
      'btn-jump',
      () => {
        this.player.keys.jump = true;
      },
      () => {
        this.player.keys.jump = false;
      }
    );
    this.bindHold(
      'btn-aim',
      () => {
        if (this.player.weapon === 'pistol') this.player.isAiming = true;
      },
      () => {
        this.player.isAiming = false;
      }
    );
    this.bindTap('btn-fire', () => this.callbacks.onFire?.());
    this.bindTap('btn-drive-fire', () => this.callbacks.onFire?.());
    this.bindTap('btn-weapon-swap', () => this.callbacks.onSwapWeapon?.());
    this.bindTap('btn-enter-car', () => this.callbacks.onToggleVehicle?.());

    // Driving buttons
    this.bindHold(
      'btn-steer-left',
      () => {
        this.player.keys.left = true;
      },
      () => {
        this.player.keys.left = false;
      }
    );
    this.bindHold(
      'btn-steer-right',
      () => {
        this.player.keys.right = true;
      },
      () => {
        this.player.keys.right = false;
      }
    );
    this.bindHold(
      'btn-gas',
      () => {
        this.player.keys.forward = true;
      },
      () => {
        this.player.keys.forward = false;
      }
    );
    this.bindHold(
      'btn-brake',
      () => {
        this.player.keys.backward = true;
      },
      () => {
        this.player.keys.backward = false;
      }
    );
    this.bindHold(
      'btn-drift',
      () => {
        this.player.keys.jump = true;
      },
      () => {
        this.player.keys.jump = false;
      }
    );
    this.bindHold(
      'btn-horn',
      () => this.callbacks.onHorn?.(true),
      () => this.callbacks.onHorn?.(false)
    );
    this.bindTap('btn-radio', () => this.callbacks.onRadio?.());
    this.bindTap('btn-exit-car', () => this.callbacks.onToggleVehicle?.());
  }

  initCameraSwipe() {
    let camTouchId = null;
    let lastX = 0;
    let lastY = 0;

    this.canvasEl.addEventListener(
      'touchstart',
      (e) => {
        if (camTouchId === null && e.changedTouches.length > 0) {
          const t = e.changedTouches[0];
          camTouchId = t.identifier;
          lastX = t.clientX;
          lastY = t.clientY;
        }
      },
      { passive: true }
    );

    this.canvasEl.addEventListener(
      'touchmove',
      (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === camTouchId) {
            const dx = t.clientX - lastX;
            const dy = t.clientY - lastY;
            lastX = t.clientX;
            lastY = t.clientY;

            this.player.lastMouseMoveTime = performance.now();
            this.player.cameraYaw -= dx * 0.0055;
            this.player.cameraPitch = Math.max(
              -0.18,
              Math.min(1.15, this.player.cameraPitch + dy * 0.0045)
            );
            break;
          }
        }
      },
      { passive: true }
    );

    const endSwipe = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === camTouchId) {
          camTouchId = null;
          break;
        }
      }
    };
    this.canvasEl.addEventListener('touchend', endSwipe);
    this.canvasEl.addEventListener('touchcancel', endSwipe);
  }

  setMode(isDriving, nearCar) {
    if (!this.isTouchDevice) return;
    this.footLeft.classList.toggle('hidden', isDriving);
    this.footRight.classList.toggle('hidden', isDriving);
    this.driveLeft.classList.toggle('hidden', !isDriving);
    this.driveRight.classList.toggle('hidden', !isDriving);
    if (!isDriving) {
      this.btnEnterCar.classList.toggle('m-btn-accent', Boolean(nearCar));
    }
  }
}
