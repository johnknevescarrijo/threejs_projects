import * as THREE from 'three';
import { createCelMaterial, attachOutline } from '../shaders/CelShading.js';

/**
 * Dinosaur - Base class for articulated cel-shaded prehistoric creatures
 */

export class Dinosaur {
  constructor(scene, terrain, particleSystem, audioManager, options = {}) {
    this.scene = scene;
    this.terrain = terrain;
    this.particles = particleSystem;
    this.audio = audioManager;

    this.name = options.name || 'Dinosaur';
    this.species = options.species || 'generic';
    this.maxHp = options.hp || 150;
    this.hp = this.maxHp;
    this.damage = options.damage || 15;
    this.speed = options.speed || 3.5;
    this.runSpeed = options.runSpeed || 7.0;
    
    // Taming Status
    this.isTamable = options.isTamable || false;
    this.isTamed = false;
    this.tamingProgress = 0; // 0 to 100%
    this.isRidden = false;

    // AI States: IDLE, WANDER, ALERT, CHASE, ATTACK, FLEE, TAMED_FOLLOW, SLEEP
    this.state = 'WANDER';
    this.stateTimer = 0;
    this.target = null;
    this.packLeader = null;

    // Root Group
    this.group = new THREE.Group();
    this.group.userData.entity = this;
    this.scene.add(this.group);

    // Articulation Bones / Groups for Procedural Animation
    this.limbs = {
      body: null,
      neck: null,
      head: null,
      jaw: null,
      tail: null,
      tailTip: null,
      leftLeg: null,
      rightLeg: null,
      leftArm: null,
      rightArm: null
    };

    // Animation time accumulator
    this.animTime = Math.random() * 10;
    this.isMoving = false;
    this.currentSpeed = 0;
    this.attackCooldown = 0;
    this.roarCooldown = 0;
    this.isAttacking = false;
    this.attackAnimProgress = 0;

    // Build the specific mesh
    this.buildModel();
  }

  buildModel() {
    // Overridden by subclass
  }

  // Common limb articulation animation
  animateLimbs(delta) {
    if (this.state === 'DEAD') {
      return;
    }

    if (this.hitStun > 0) {
      this.hitStun -= delta;
      if (this.limbs.body) {
        this.limbs.body.rotation.x = -0.2;
      }
      return;
    }

    this.animTime += delta * (this.isMoving ? (this.state === 'CHASE' || this.state === 'FLEE' ? 12 : 6) : 2.5);

    const isRunning = this.state === 'CHASE' || this.state === 'FLEE' || (this.isRidden && this.currentSpeed > this.speed * 1.2);
    const gaitSpeed = isRunning ? 9.5 : 5.0;
    const strideAmount = isRunning ? 0.6 : 0.32;

    // 1. Walking / Running Leg Swing with knee flexion
    if (this.isMoving && this.limbs.leftLeg && this.limbs.rightLeg) {
      const legCycle = Math.sin(this.animTime * gaitSpeed);
      this.limbs.leftLeg.rotation.x = legCycle * strideAmount;
      this.limbs.rightLeg.rotation.x = -legCycle * strideAmount;

      // Knee / shin counter-flexion
      if (this.limbs.leftShin && this.limbs.rightShin) {
        this.limbs.leftShin.rotation.x = Math.max(0, -legCycle * 0.45);
        this.limbs.rightShin.rotation.x = Math.max(0, legCycle * 0.45);
      }

      // Arm counter swing
      if (this.limbs.leftArm && this.limbs.rightArm) {
        this.limbs.leftArm.rotation.x = -legCycle * strideAmount * 0.7;
        this.limbs.rightArm.rotation.x = legCycle * strideAmount * 0.7;
      }

      // Body vertical gait bounce
      if (this.limbs.body) {
        this.limbs.body.position.y = (this.baseBodyY || 1.2) + Math.abs(Math.sin(this.animTime * gaitSpeed)) * (isRunning ? 0.18 : 0.08);
        this.limbs.body.rotation.z = Math.sin(this.animTime * gaitSpeed * 0.5) * (isRunning ? 0.06 : 0.03);
      }
    } else {
      // Idle Breathing
      const breath = Math.sin(this.animTime * 2.0) * 0.04;
      if (this.limbs.leftLeg) this.limbs.leftLeg.rotation.x = 0;
      if (this.limbs.rightLeg) this.limbs.rightLeg.rotation.x = 0;
      if (this.limbs.leftShin) this.limbs.leftShin.rotation.x = 0;
      if (this.limbs.rightShin) this.limbs.rightShin.rotation.x = 0;
      if (this.limbs.body) {
        this.limbs.body.position.y = (this.baseBodyY || 1.2) + breath;
        this.limbs.body.rotation.z = 0;
        this.limbs.body.rotation.x = 0;
      }
    }

    // 2. Multi-segment Tail Counter-Balance Sway (fluid S-curve)
    if (this.limbs.tail) {
      const tailSway = Math.sin(this.animTime * (this.isMoving ? 4.0 : 1.5)) * (this.isMoving ? 0.22 : 0.08);
      this.limbs.tail.rotation.y = tailSway;
      if (this.limbs.tailMid) {
        this.limbs.tailMid.rotation.y = Math.sin(this.animTime * (this.isMoving ? 4.0 : 1.5) - 0.4) * 0.25;
      }
      if (this.limbs.tailTip) {
        this.limbs.tailTip.rotation.y = Math.sin(this.animTime * (this.isMoving ? 4.0 : 1.5) - 0.8) * 0.35;
      }
    }

    // 3. Head & Neck look / glance
    if (this.limbs.head && !this.isAttacking) {
      const headSway = Math.sin(this.animTime * 1.8) * 0.06;
      this.limbs.head.rotation.y = headSway;
    }

    // 4. Attack Lunge Animation
    if (this.isAttacking) {
      this.attackAnimProgress += delta * 6.0;
      const attackPhase = Math.sin(this.attackAnimProgress * Math.PI);
      
      if (this.limbs.neck) this.limbs.neck.rotation.x = -attackPhase * 0.4;
      if (this.limbs.head) this.limbs.head.rotation.x = attackPhase * 0.6;
      if (this.limbs.jaw) this.limbs.jaw.rotation.x = attackPhase * 0.75;

      if (this.attackAnimProgress >= 1.0) {
        this.isAttacking = false;
        this.attackAnimProgress = 0;
        if (this.limbs.jaw) this.limbs.jaw.rotation.x = 0;
      }
    }
  }

  // Take Damage from player or other dino
  takeDamage(amount, attacker = null) {
    this.hp -= amount;
    this.hitStun = 0.22;
    this.particles.spawnHitStar(this.group.position.clone().add(new THREE.Vector3(0, 1.5, 0)), amount > 25);
    this.audio.playHitImpact();

    if (this.hp <= 0) {
      this.die(attacker);
      return true;
    }

    // AI Reaction to being attacked
    if (!this.isTamed && attacker) {
      if (this.isTamable && this.species !== 'apex') {
        // Herbivore flees
        this.state = 'FLEE';
        this.target = attacker;
        this.stateTimer = 8.0;
      } else {
        // Predator attacks back
        this.state = 'CHASE';
        this.target = attacker;
      }
    }

    return false;
  }

  // Feed / Tame Herbivore
  feedBerry(amount = 25) {
    if (!this.isTamable || this.isTamed) return false;

    this.tamingProgress = Math.min(100, this.tamingProgress + amount);
    this.particles.spawnFoliage(this.group.position.clone().add(new THREE.Vector3(0, 1.5, 0)), 8);
    
    if (this.tamingProgress >= 100) {
      this.isTamed = true;
      this.state = 'TAMED_FOLLOW';
      this.audio.playTameSuccess();
      return true; // Successfully tamed!
    }

    return false;
  }

  die(killer = null) {
    this.state = 'DEAD';
    this.particles.spawnDustPuff(this.group.position, 1.8);
    
    // Give meat & hide to player if killer
    if (killer && killer.inventory) {
      killer.inventory.addItem('raw_meat', this.species === 'apex' ? 8 : (this.species === 'herbivore' ? 5 : 3));
      killer.inventory.addItem('fiber', 6);
      if (killer.notifications) {
        killer.notifications.show(`💀 ${this.name} derrotado! +Carne Crua coletada.`, 'loot');
      }
    }

    // Dramatic topple fall
    let deathTime = 0;
    const initialRotZ = this.group.rotation.z;
    const interval = setInterval(() => {
      deathTime += 0.05;
      this.group.rotation.z = THREE.MathUtils.lerp(initialRotZ, Math.PI / 2.2, Math.min(1.0, deathTime * 2.5));
      if (deathTime >= 1.5) {
        clearInterval(interval);
        this.scene.remove(this.group);
      }
    }, 50);
  }

  // Base update loop
  update(delta, player) {
    if (this.state === 'DEAD') return;

    this.attackCooldown -= delta;
    this.roarCooldown -= delta;
    this.stateTimer -= delta;

    if (!this.isRidden) {
      this.updateAI(delta, player);
    }

    // Ground snapping & slope tilting
    const currentPos = this.group.position;
    const terrainH = this.terrain.getHeight(currentPos.x, currentPos.z);
    currentPos.y = terrainH;

    const normal = this.terrain.getNormal(currentPos.x, currentPos.z);
    // Smooth tilt along slope
    this.group.rotation.x = THREE.MathUtils.lerp(this.group.rotation.x, -normal.z * 0.4, delta * 4.0);
    this.group.rotation.z = THREE.MathUtils.lerp(this.group.rotation.z, normal.x * 0.4, delta * 4.0);

    this.animateLimbs(delta);
  }

  updateAI(delta, player) {
    // Overridden by specific dinosaur species AI
  }
}
