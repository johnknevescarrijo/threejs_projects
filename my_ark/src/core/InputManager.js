/**
 * InputManager - Handles keyboard inputs, mouse movements and Pointer Lock.
 * Supports both locked pointer and free drag-to-look fallback for environments where
 * Pointer Lock is restricted by localhost / iframe policies.
 */

export class InputManager {
  constructor(domElement) {
    this.domElement = domElement || document.body;
    this.canvasElement = null;
    this.keys = {};
    this.justPressed = {};
    this.mouseButtons = {};
    this.mouseJustPressed = {};
    
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.lastMouseX = 0;
    this.lastMouseY = 0;
    this.hasLastMouse = false;
    this.isDragging = false;

    this.isPointerLocked = false;
    this.sensitivity = 0.0022;

    this.onLockChangeCallbacks = [];
    this.onKeyPressCallbacks = {};

    this.setupListeners();
  }

  setCanvas(canvas) {
    this.canvasElement = canvas;
  }

  setupListeners() {
    // Keyboard listeners
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (!this.keys[code]) {
        this.justPressed[code] = true;
        if (this.onKeyPressCallbacks[code]) {
          this.onKeyPressCallbacks[code].forEach(cb => cb(e));
        }
      }
      this.keys[code] = true;

      // Toggle pointer lock with [L]
      if (code === 'KeyL') {
        this.toggleLock();
      }

      // Prevent default browser scrolling on Space and tab navigation
      if (['Space', 'Tab', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'].includes(code)) {
        e.preventDefault();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });

    // Mouse button listeners - works even if pointer lock is not active!
    window.addEventListener('mousedown', (e) => {
      // Ignore if clicking on interactive UI modals
      if (e.target.closest('#inventory-modal') || e.target.closest('#help-modal') || e.target.closest('#start-overlay') || e.target.closest('button')) {
        return;
      }

      this.isDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.hasLastMouse = true;

      if (!this.mouseButtons[e.button]) {
        this.mouseJustPressed[e.button] = true;
      }
      this.mouseButtons[e.button] = true;

      // Try to request pointer lock on left click if not locked
      if (!this.isPointerLocked && e.button === 0 && !e.target.closest('.ui-interactive')) {
        this.requestLock();
      }
    });

    window.addEventListener('mouseup', (e) => {
      this.mouseButtons[e.button] = false;
      if (!this.mouseButtons[0] && !this.mouseButtons[2]) {
        this.isDragging = false;
      }
    });

    // Mouse move - seamlessly works with Pointer Lock OR free movement/drag
    window.addEventListener('mousemove', (e) => {
      if (this.isPointerLocked) {
        // True Pointer Lock movement
        this.mouseDeltaX += e.movementX || 0;
        this.mouseDeltaY += e.movementY || 0;
      } else {
        // Fallback: If dragging or moving across canvas when not locked
        if (this.hasLastMouse) {
          const dx = e.movementX !== undefined && Math.abs(e.movementX) < 120 ? e.movementX : (e.clientX - this.lastMouseX);
          const dy = e.movementY !== undefined && Math.abs(e.movementY) < 120 ? e.movementY : (e.clientY - this.lastMouseY);
          
          // If dragging with mouse button held or over canvas
          if (this.isDragging) {
            this.mouseDeltaX += dx;
            this.mouseDeltaY += dy;
          }
        }
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.hasLastMouse = true;
      }
    });

    // Pointer Lock state changes
    const onPointerLockChange = () => {
      this.isPointerLocked = !!document.pointerLockElement;
      this.onLockChangeCallbacks.forEach(cb => cb(this.isPointerLocked));
    };

    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('mozpointerlockchange', onPointerLockChange);
    document.addEventListener('webkitpointerlockchange', onPointerLockChange);

    document.addEventListener('pointerlockerror', (err) => {
      console.warn('Pointer lock could not be acquired (falling back to drag-to-look mode):', err);
      this.isPointerLocked = false;
    });
  }

  requestLock() {
    try {
      const target = this.canvasElement || document.querySelector('canvas') || this.domElement;
      if (!target || !target.requestPointerLock) return;

      const promise = target.requestPointerLock();
      if (promise && promise.catch) {
        promise.catch((err) => {
          // Graceful fallback: user can still play by dragging mouse
          console.warn('Pointer lock request ignored or rejected by browser:', err.message || err);
        });
      }
    } catch (e) {
      console.warn('Pointer lock request failed:', e);
    }
  }

  exitLock() {
    try {
      if (document.exitPointerLock) {
        document.exitPointerLock();
      }
    } catch (e) {
      console.warn('Exit pointer lock error:', e);
    }
  }

  toggleLock() {
    if (this.isPointerLocked) {
      this.exitLock();
    } else {
      this.requestLock();
    }
  }

  onLockChange(callback) {
    this.onLockChangeCallbacks.push(callback);
  }

  onKeyPress(code, callback) {
    if (!this.onKeyPressCallbacks[code]) {
      this.onKeyPressCallbacks[code] = [];
    }
    this.onKeyPressCallbacks[code].push(callback);
  }

  isKeyDown(code) {
    return !!this.keys[code];
  }

  wasKeyJustPressed(code) {
    return !!this.justPressed[code];
  }

  isMouseDown(button = 0) {
    return !!this.mouseButtons[button];
  }

  wasMouseJustPressed(button = 0) {
    return !!this.mouseJustPressed[button];
  }

  getMovementVector() {
    let forward = 0;
    let right = 0;

    if (this.keys['KeyW'] || this.keys['ArrowUp']) forward += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) forward -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) right += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) right -= 1;

    return { forward, right };
  }

  getLookDelta() {
    const delta = {
      x: this.mouseDeltaX * this.sensitivity,
      y: this.mouseDeltaY * this.sensitivity
    };
    return delta;
  }

  // Clear single-frame states at end of frame
  update() {
    this.justPressed = {};
    this.mouseJustPressed = {};
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
  }
}

