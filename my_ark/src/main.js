import * as THREE from 'three';
import { Engine } from './core/Engine.js';
import { InputManager } from './core/InputManager.js';
import { AudioManager } from './core/AudioManager.js';
import { TimeManager } from './core/TimeManager.js';
import { Terrain } from './world/Terrain.js';
import { SkyDome } from './world/SkyDome.js';
import { FloraManager } from './world/FloraManager.js';
import { EntityManager } from './entities/EntityManager.js';
import { ParticleSystem } from './vfx/ParticleSystem.js';
import { Player } from './player/Player.js';
import { Minimap } from './ui/Minimap.js';
import { CraftingSystem } from './player/CraftingSystem.js';
import { InventoryUI } from './ui/InventoryUI.js';
import { NotificationUI } from './ui/NotificationUI.js';
import { HUD } from './ui/HUD.js';

class Game {
  constructor() {
    this.isStarted = false;
    this.isPaused = false;
    this.clock = new THREE.Clock();

    this.init();
  }

  init() {
    const canvasContainer = document.getElementById('canvas-container');

    // 1. Core Systems
    this.engine = new Engine(canvasContainer);
    this.input = new InputManager(canvasContainer);
    this.input.setCanvas(this.engine.renderer.domElement);
    this.audio = new AudioManager();
    this.time = new TimeManager(this.engine.scene);
    this.particles = new ParticleSystem(this.engine.scene);

    // 2. World Generation
    this.terrain = new Terrain(this.engine.scene);
    this.skydome = new SkyDome(this.engine.scene);
    this.flora = new FloraManager(this.engine.scene, this.terrain, this.particles, this.audio);

    // 3. Entity & Dinosaur Population
    this.entities = new EntityManager(this.engine.scene, this.terrain, this.particles, this.audio);

    // 4. UI Systems
    this.notifications = new NotificationUI();
    this.minimap = new Minimap(this.terrain, this.entities);

    // 5. Player
    this.player = new Player(
      this.engine.camera,
      this.engine.scene,
      this.terrain,
      this.flora,
      this.entities,
      this.particles,
      this.audio,
      this.notifications
    );

    // 6. Crafting & Inventory UI
    this.crafting = new CraftingSystem(this.player.inventory, this.audio, this.notifications);
    this.inventoryUI = new InventoryUI(this.player.inventory, this.crafting, this.input);
    this.hud = new HUD(this.player, this.time, this.minimap);

    // 7. Event Handlers & Overlay
    this.setupStartOverlay();
    this.setupHelpModal();

    // Start Game Loop
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  setupStartOverlay() {
    const startOverlay = document.getElementById('start-overlay');
    const startBtn = document.getElementById('start-btn');

    this.startGame = (e) => {
      if (this.isStarted) return;
      if (e) {
        try { e.preventDefault(); e.stopPropagation(); } catch (_) {}
      }
      this.isStarted = true;
      this.audio.init();

      // Dismiss start overlay completely so it cannot intercept clicks
      if (startOverlay) {
        startOverlay.classList.add('hidden');
        startOverlay.style.display = 'none';
        startOverlay.style.pointerEvents = 'none';
      }

      // Attempt pointer lock (if browser allows it), otherwise drag-to-look is active
      this.input.requestLock();

      this.notifications.show('🦕 Sobrevivência Pré-Histórica Iniciada! [W A S D] para mover, [L] para travar/destravar mira.', 'info');
    };

    if (window._pendingStart) {
      this.startGame();
    }

    if (startBtn) {
      startBtn.addEventListener('click', this.startGame);
      startBtn.addEventListener('pointerdown', this.startGame);
    }
    if (startOverlay) {
      startOverlay.addEventListener('click', this.startGame);
    }
    window.addEventListener('keydown', (e) => {
      if (!this.isStarted && (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyW')) {
        this.startGame();
      }
    });

    // Pointer Mode Badge on HUD
    const pointerBadge = document.getElementById('hud-pointer-mode');
    if (pointerBadge) {
      pointerBadge.addEventListener('click', () => {
        this.input.toggleLock();
      });
      this.input.onLockChange((isLocked) => {
        pointerBadge.textContent = isLocked ? '🔒 Mira: Travada [L]' : '🔓 Mira: Livre / Arraste [L]';
        pointerBadge.style.borderColor = isLocked ? '#22c55e' : '#f59e0b';
      });
    }
  }

  setupHelpModal() {
    const helpModal = document.getElementById('help-modal');
    const closeHelp = document.getElementById('close-help-btn');

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyH') {
        if (helpModal) {
          helpModal.classList.toggle('active');
          if (helpModal.classList.contains('active')) {
            this.input.exitLock();
          } else {
            this.input.requestLock();
          }
        }
      }
    });

    if (closeHelp && helpModal) {
      closeHelp.addEventListener('click', () => {
        helpModal.classList.remove('active');
        this.input.requestLock();
      });
    }
  }

  animate() {
    requestAnimationFrame(this.animate);

    const delta = Math.min(this.clock.getDelta(), 0.1);

    if (this.isStarted) {
      // 1. Process Player Input & Physics (Runs as long as modals are closed, independent of pointer lock status)
      const helpModal = document.getElementById('help-modal');
      const isHelpOpen = helpModal && helpModal.classList.contains('active');
      const isInvOpen = this.inventoryUI && this.inventoryUI.isOpen;

      if (!isHelpOpen && !isInvOpen) {
        this.player.handleInput(this.input, delta);
      }
      this.player.update(delta);

      // 2. Update Dinosaurs AI
      this.entities.update(delta, this.player);

      // 3. Update Environment
      this.terrain.update(delta);
      this.flora.update(delta);
      this.time.update(delta, this.player.position);
      this.skydome.update(delta, this.time, this.player.position);
      this.particles.update(delta);

      // 4. Update HUD & UI
      this.hud.update();

      // Reset single-frame inputs
      this.input.update();
    }

    // Render Scene
    this.engine.render();
  }
}

// Safely boot the game immediately or when DOM is ready
function bootGame() {
  if (window.game) return;
  try {
    console.log('Inicializando Sobrevivência Pré-Histórica...');
    window.game = new Game();
    console.log('Jogo inicializado com sucesso!');
  } catch (err) {
    console.error('Erro crítico ao inicializar o jogo:', err);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootGame);
} else {
  // DOM is already ready (standard in ES module scripts)
  bootGame();
}

