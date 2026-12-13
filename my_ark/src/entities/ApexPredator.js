import * as THREE from 'three';
import { Dinosaur } from './Dinosaur.js';
import { createCelMaterial } from '../shaders/CelShading.js';

/**
 * ApexPredator (Tyrannosaurus Rex) - Colossal titan with radiant neon electric purple spines & cyan eyes
 */

export class ApexPredator extends Dinosaur {
  constructor(scene, terrain, particleSystem, audioManager, options = {}) {
    super(scene, terrain, particleSystem, audioManager, {
      name: options.name || 'T-Rex Ápice',
      species: 'apex',
      hp: 900,
      damage: 48,
      speed: 4.0,
      runSpeed: 9.2,
      isTamable: false,
      ...options
    });

    this.detectionRadius = 42.0;
    this.attackRange = 4.8;
    this.stompTimer = 0;
  }

  buildModel() {
    this.baseBodyY = 2.85;

    // Materials - Midnight Basalt Slate skin + Radiant Neon Electric Purple spines & Cyan eyes
    const skinMat = createCelMaterial({ color: 0x161a24, hero: true });
    const underbellyMat = createCelMaterial({ color: 0x333b4d, hero: true });
    const spineMat = createCelMaterial({ color: 0xc084fc, emissive: 0x9333ea, hero: true }); // Radiant Electric Purple
    const eyeMat = createCelMaterial({ color: 0x38bdf8, emissive: 0x00f0ff, hero: true });   // Piercing Electric Cyan
    const toothMat = createCelMaterial({ color: 0xffffff, hero: true });
    const clawMat = createCelMaterial({ color: 0x090b10, hero: true });

    // 1. Colossal Torso / Body (Heavy barrel chest + massive pelvis)
    this.limbs.body = new THREE.Group();
    this.limbs.body.position.set(0, this.baseBodyY, 0);
    this.group.add(this.limbs.body);

    // Deep barrel ribcage
    const chestGeom = new THREE.CylinderGeometry(1.5, 1.85, 2.6, 8);
    chestGeom.rotateX(Math.PI / 2.1);
    const chest = new THREE.Mesh(chestGeom, skinMat);
    chest.position.set(0, 0.2, 0.6);
    chest.castShadow = true;
    this.limbs.body.add(chest);

    // Pelvic block & flanks
    const hipGeom = new THREE.CylinderGeometry(1.65, 1.9, 2.4, 8);
    hipGeom.rotateX(Math.PI / 2);
    const hip = new THREE.Mesh(hipGeom, skinMat);
    hip.position.set(0, 0.3, -1.2);
    this.limbs.body.add(hip);

    // Pale armored underbelly
    const bellyGeom = new THREE.CylinderGeometry(1.2, 1.5, 3.2, 6);
    bellyGeom.rotateX(Math.PI / 2.1);
    const belly = new THREE.Mesh(bellyGeom, underbellyMat);
    belly.position.set(0, -0.4, -0.2);
    this.limbs.body.add(belly);

    // Jagged Neon Electric Purple Dorsal Spines along back
    for (let s = 0; s < 7; s++) {
      const h = 1.3 - s * 0.12;
      const spineGeom = new THREE.ConeGeometry(0.32, h, 4);
      spineGeom.rotateX(-Math.PI / 7);
      const spine = new THREE.Mesh(spineGeom, spineMat);
      spine.position.set(0, 1.7 - s * 0.05, 1.4 - s * 0.65);
      this.limbs.body.add(spine);
    }

    // 2. Heavy Muscular Neck & Colossal Jaws
    this.limbs.neck = new THREE.Group();
    this.limbs.neck.position.set(0, 0.8, 1.8);
    this.limbs.body.add(this.limbs.neck);

    const neckGeom = new THREE.CylinderGeometry(1.1, 1.6, 2.0, 7);
    neckGeom.rotateX(Math.PI / 3.4);
    const neck = new THREE.Mesh(neckGeom, skinMat);
    neck.position.set(0, 0.8, 0.5);
    this.limbs.neck.add(neck);

    // Colossal Head
    this.limbs.head = new THREE.Group();
    this.limbs.head.position.set(0, 1.8, 1.3);
    this.limbs.neck.add(this.limbs.head);

    // Cranium with Heavy Brow Ridges
    const craniumGeom = new THREE.BoxGeometry(1.5, 1.35, 1.8);
    const cranium = new THREE.Mesh(craniumGeom, skinMat);
    this.limbs.head.add(cranium);

    // Prominent Brow Ridges
    const browGeom = new THREE.BoxGeometry(0.4, 0.3, 0.8);
    const browL = new THREE.Mesh(browGeom, spineMat);
    browL.position.set(0.65, 0.6, 0.2);
    const browR = new THREE.Mesh(browGeom, spineMat);
    browR.position.set(-0.65, 0.6, 0.2);
    this.limbs.head.add(browL, browR);

    // Massive Upper Snout
    const snoutGeom = new THREE.BoxGeometry(1.2, 1.1, 1.9);
    snoutGeom.translate(0, -0.1, 1.55);
    const snout = new THREE.Mesh(snoutGeom, skinMat);
    this.limbs.head.add(snout);

    // Piercing Glowing Cyan Eyes
    const eyeGeom = new THREE.SphereGeometry(0.18, 6, 6);
    const eyeL = new THREE.Mesh(eyeGeom, eyeMat);
    eyeL.position.set(0.72, 0.35, 0.6);
    const eyeR = new THREE.Mesh(eyeGeom, eyeMat);
    eyeR.position.set(-0.72, 0.35, 0.6);
    this.limbs.head.add(eyeL, eyeR);

    // Gaping Lower Jaw
    this.limbs.jaw = new THREE.Group();
    this.limbs.jaw.position.set(0, -0.55, 0.3);
    this.limbs.head.add(this.limbs.jaw);

    const jawGeom = new THREE.BoxGeometry(1.15, 0.5, 2.5);
    jawGeom.translate(0, 0, 1.15);
    const jawMesh = new THREE.Mesh(jawGeom, underbellyMat);
    this.limbs.jaw.add(jawMesh);

    // Terrifying Rows of Banana-sized Teeth
    for (let t = 0; t < 10; t++) {
      const toothGeom = new THREE.ConeGeometry(0.08, 0.38, 4);
      // Upper teeth
      const uTooth = new THREE.Mesh(toothGeom, toothMat);
      uTooth.rotation.x = Math.PI;
      uTooth.position.set(t % 2 === 0 ? 0.52 : -0.52, -0.45, 0.8 + (t >> 1) * 0.45);
      this.limbs.head.add(uTooth);

      // Lower teeth
      const lTooth = new THREE.Mesh(toothGeom, toothMat);
      lTooth.position.set(t % 2 === 0 ? 0.46 : -0.46, 0.28, 0.7 + (t >> 1) * 0.45);
      this.limbs.jaw.add(lTooth);
    }

    // 3. Colossal Counterbalancing Muscular Tail
    this.limbs.tail = new THREE.Group();
    this.limbs.tail.position.set(0, 0.4, -2.4);
    this.limbs.body.add(this.limbs.tail);

    const t1Geom = new THREE.CylinderGeometry(1.0, 1.6, 2.6, 7);
    t1Geom.rotateX(-Math.PI / 2);
    t1Geom.translate(0, 0, -1.3);
    const t1 = new THREE.Mesh(t1Geom, skinMat);
    this.limbs.tail.add(t1);

    this.limbs.tailMid = new THREE.Group();
    this.limbs.tailMid.position.set(0, 0, -2.6);
    this.limbs.tail.add(this.limbs.tailMid);

    const t2Geom = new THREE.CylinderGeometry(0.65, 1.0, 2.6, 6);
    t2Geom.rotateX(-Math.PI / 2);
    t2Geom.translate(0, 0, -1.3);
    const t2 = new THREE.Mesh(t2Geom, skinMat);
    this.limbs.tailMid.add(t2);

    this.limbs.tailTip = new THREE.Group();
    this.limbs.tailTip.position.set(0, 0, -2.6);
    this.limbs.tailMid.add(this.limbs.tailTip);

    const t3Geom = new THREE.ConeGeometry(0.65, 3.2, 5);
    t3Geom.rotateX(-Math.PI / 2);
    t3Geom.translate(0, 0, -1.6);
    const t3 = new THREE.Mesh(t3Geom, spineMat); // Neon tipped tail
    this.limbs.tailTip.add(t3);

    // 4. Mighty Muscular Pillar Legs
    const createPillarLeg = (isLeft) => {
      const legGroup = new THREE.Group();
      const xOff = isLeft ? 1.45 : -1.45;
      legGroup.position.set(xOff, 0.2, -0.8);

      // Heavy Muscular Thigh
      const thighGeom = new THREE.CylinderGeometry(0.85, 0.55, 2.2, 7);
      const thigh = new THREE.Mesh(thighGeom, skinMat);
      thigh.position.set(0, -0.9, 0);
      thigh.rotation.x = -Math.PI / 7;
      legGroup.add(thigh);

      // Shin / Crus
      const shinGroup = new THREE.Group();
      shinGroup.position.set(0, -1.9, -0.2);
      legGroup.add(shinGroup);

      const shinGeom = new THREE.CylinderGeometry(0.48, 0.35, 2.1, 6);
      const shin = new THREE.Mesh(shinGeom, skinMat);
      shin.position.set(0, -0.85, 0.1);
      shin.rotation.x = Math.PI / 4.8;
      shinGroup.add(shin);

      // Massive 3-Toed Stomping Talons
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, 1.5), clawMat);
      foot.position.set(0, -1.85, 0.35);
      shinGroup.add(foot);

      // Front Talons
      for (let cl = 0; cl < 3; cl++) {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.45, 4), clawMat);
        claw.rotation.x = Math.PI / 2;
        claw.position.set(-0.28 + cl * 0.28, -1.85, 1.2);
        shinGroup.add(claw);
      }

      return { legGroup, shinGroup };
    };

    const leftLegData = createPillarLeg(true);
    const rightLegData = createPillarLeg(false);

    this.limbs.leftLeg = leftLegData.legGroup;
    this.limbs.leftShin = leftLegData.shinGroup;
    this.limbs.rightLeg = rightLegData.legGroup;
    this.limbs.rightShin = rightLegData.shinGroup;
    this.limbs.body.add(this.limbs.leftLeg, this.limbs.rightLeg);

    // 5. Iconic Tiny Two-Clawed Arms
    const createTinyArm = (isLeft) => {
      const armGroup = new THREE.Group();
      armGroup.position.set(isLeft ? 0.95 : -0.95, -0.6, 1.6);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.09, 0.8, 5), skinMat);
      arm.rotation.x = Math.PI / 2.3;
      armGroup.add(arm);

      const claw1 = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 4), clawMat);
      claw1.rotation.x = Math.PI / 2;
      claw1.position.set(0.04, -0.35, 0.4);
      const claw2 = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 4), clawMat);
      claw2.rotation.x = Math.PI / 2;
      claw2.position.set(-0.04, -0.35, 0.4);
      armGroup.add(claw1, claw2);

      return armGroup;
    };

    this.limbs.leftArm = createTinyArm(true);
    this.limbs.rightArm = createTinyArm(false);
    this.limbs.body.add(this.limbs.leftArm, this.limbs.rightArm);
  }

  updateAI(delta, player) {
    if (!player) return;

    const playerPos = player.position;
    const myPos = this.group.position;
    const distToPlayer = myPos.distanceTo(playerPos);

    // Footstep stomps kick up dust & trigger camera shock if nearby
    if (this.isMoving) {
      this.stompTimer += delta * (this.currentSpeed > this.speed ? 4.5 : 2.5);
      if (this.stompTimer > 1.0) {
        this.stompTimer = 0;
        this.particles.spawnDustPuff(myPos.clone().add(new THREE.Vector3(0, 0.1, 0)), 1.8);
        if (distToPlayer < 40.0) {
          const shakeMag = (1.0 - distToPlayer / 40.0) * 0.4;
          player.triggerScreenShake(shakeMag, 0.2);
        }
      }
    }

    switch (this.state) {
      case 'WANDER': {
        this.isMoving = true;
        this.currentSpeed = this.speed;

        // Spot player entering territory
        if (distToPlayer < this.detectionRadius) {
          this.state = 'ROAR';
          this.stateTimer = 2.2;
          this.audio.playTRexRoar();
          player.triggerScreenShake(1.5, 0.8);
        }

        if (this.stateTimer <= 0) {
          this.targetAngle = Math.random() * Math.PI * 2;
          this.stateTimer = 7.0 + Math.random() * 6.0;
        }

        this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, this.targetAngle || 0, delta * 1.2);
        const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y);
        myPos.addScaledVector(forward, this.currentSpeed * delta);
        break;
      }

      case 'ROAR': {
        this.isMoving = false;
        // Face player, rear neck back, and gape jaws wide
        const targetAngle = Math.atan2(playerPos.x - myPos.x, playerPos.z - myPos.z);
        this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, targetAngle, delta * 4.0);

        if (this.limbs.jaw) {
          this.limbs.jaw.rotation.x = 0.95;
        }
        if (this.limbs.neck) {
          this.limbs.neck.rotation.x = -0.55;
        }

        // Periodic roar camera tremors
        if (Math.random() < 0.3) {
          player.triggerScreenShake(0.8, 0.2);
        }

        if (this.stateTimer <= 0) {
          if (this.limbs.jaw) this.limbs.jaw.rotation.x = 0;
          if (this.limbs.neck) this.limbs.neck.rotation.x = 0;
          this.state = 'CHASE';
        }
        break;
      }

      case 'CHASE': {
        this.isMoving = true;
        this.currentSpeed = this.runSpeed;

        const targetAngle = Math.atan2(playerPos.x - myPos.x, playerPos.z - myPos.z);
        this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, targetAngle, delta * 3.5);

        const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y);
        myPos.addScaledVector(forward, this.currentSpeed * delta);

        if (distToPlayer < this.attackRange) {
          this.state = 'ATTACK';
        }

        if (distToPlayer > this.detectionRadius * 2.0) {
          this.state = 'WANDER';
          this.stateTimer = 6.0;
        }
        break;
      }

      case 'ATTACK': {
        this.isMoving = false;
        const targetAngle = Math.atan2(playerPos.x - myPos.x, playerPos.z - myPos.z);
        this.group.rotation.y = targetAngle;

        if (this.attackCooldown <= 0) {
          this.isAttacking = true;
          this.attackAnimProgress = 0;
          this.attackCooldown = 1.6;

          // Devastating crushing bite
          player.takeDamage(this.damage, this);
          player.triggerScreenShake(1.2, 0.4);
          this.particles.spawnHitStar(playerPos.clone().add(new THREE.Vector3(0, 1.5, 0)), true);
          this.audio.playHitImpact();
        }

        if (distToPlayer > this.attackRange * 1.3) {
          this.state = 'CHASE';
        }
        break;
      }
    }
  }
}

