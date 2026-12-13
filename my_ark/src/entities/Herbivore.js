import * as THREE from 'three';
import { Dinosaur } from './Dinosaur.js';
import { createCelMaterial } from '../shaders/CelShading.js';

/**
 * Herbivore (Parasaurolophus) - Massive noble herbivore, glowing neon crest, tamable, rideable mount
 */

export class Herbivore extends Dinosaur {
  constructor(scene, terrain, particleSystem, audioManager, options = {}) {
    super(scene, terrain, particleSystem, audioManager, {
      name: options.name || 'Parasauro',
      species: 'herbivore',
      hp: 380,
      damage: 15,
      speed: 3.2,
      runSpeed: 8.2,
      isTamable: true,
      ...options
    });

    this.grazeTimer = 0;
    this.saddleMesh = null;
  }

  buildModel() {
    this.baseBodyY = 1.65;

    // Materials - Forest Moss Jade skin + Radiant Neon Green/Yellow Crest
    const skinMat = createCelMaterial({ color: 0x32674e, hero: true });
    const underbellyMat = createCelMaterial({ color: 0x8a9b6a, hero: true });
    const crestMat = createCelMaterial({ color: 0x22c55e, emissive: 0x16a34a, hero: true }); // Radiant Neon Emerald
    const crestStripeMat = createCelMaterial({ color: 0xfacc15, emissive: 0xeab308, hero: true }); // Radiant Neon Gold
    const eyeMat = createCelMaterial({ color: 0x0f172a, hero: true });
    const saddleMat = createCelMaterial({ color: 0x78350f, hero: true });
    const blanketMat = createCelMaterial({ color: 0xb45309, hero: true });

    // 1. Massive Torso / Body (Sculpted arched barrel ribcage)
    this.limbs.body = new THREE.Group();
    this.limbs.body.position.set(0, this.baseBodyY, 0);
    this.group.add(this.limbs.body);

    // Main barrel chest
    const chestGeom = new THREE.CylinderGeometry(1.05, 1.25, 2.2, 8);
    chestGeom.rotateX(Math.PI / 2.1);
    const chest = new THREE.Mesh(chestGeom, skinMat);
    chest.position.set(0, 0.1, 0.4);
    chest.castShadow = true;
    this.limbs.body.add(chest);

    // Pelvis & rear flanks
    const hipGeom = new THREE.CylinderGeometry(1.15, 1.3, 1.8, 8);
    hipGeom.rotateX(Math.PI / 2);
    const hip = new THREE.Mesh(hipGeom, skinMat);
    hip.position.set(0, 0.15, -0.9);
    this.limbs.body.add(hip);

    // Soft underbelly
    const bellyGeom = new THREE.CylinderGeometry(0.85, 1.05, 2.6, 6);
    bellyGeom.rotateX(Math.PI / 2.1);
    const belly = new THREE.Mesh(bellyGeom, underbellyMat);
    belly.position.set(0, -0.28, -0.1);
    this.limbs.body.add(belly);

    // Dorsal spine ridge
    const ridgeGeom = new THREE.BoxGeometry(0.18, 0.28, 3.2);
    const ridge = new THREE.Mesh(ridgeGeom, crestMat);
    ridge.position.set(0, 1.18, -0.2);
    this.limbs.body.add(ridge);

    // 2. Leather Riding Saddle & Tribal Blanket (Visible when tamed)
    this.saddleMesh = new THREE.Group();
    this.saddleMesh.position.set(0, 0.95, 0.2);

    const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 1.4), blanketMat);
    this.saddleMesh.add(blanket);

    const saddleSeat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.35, 1.0), saddleMat);
    saddleSeat.position.y = 0.2;
    this.saddleMesh.add(saddleSeat);

    // Cantle & pommel
    const pommel = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 0.2), saddleMat);
    pommel.position.set(0, 0.4, 0.45);
    const cantle = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.35, 0.2), saddleMat);
    cantle.position.set(0, 0.42, -0.45);
    this.saddleMesh.add(pommel, cantle);

    this.saddleMesh.visible = false;
    this.limbs.body.add(this.saddleMesh);

    // 3. Arched Neck & Majestic Cranial Crest Head
    this.limbs.neck = new THREE.Group();
    this.limbs.neck.position.set(0, 0.4, 1.4);
    this.limbs.body.add(this.limbs.neck);

    // Lower muscular neck
    const neck1Geom = new THREE.CylinderGeometry(0.55, 0.85, 1.3, 7);
    neck1Geom.rotateX(Math.PI / 3.2);
    const neck1 = new THREE.Mesh(neck1Geom, skinMat);
    neck1.position.set(0, 0.45, 0.3);
    this.limbs.neck.add(neck1);

    // Head
    this.limbs.head = new THREE.Group();
    this.limbs.head.position.set(0, 1.1, 0.8);
    this.limbs.neck.add(this.limbs.head);

    // Cranium
    const craniumGeom = new THREE.BoxGeometry(0.65, 0.58, 0.9);
    const cranium = new THREE.Mesh(craniumGeom, skinMat);
    this.limbs.head.add(cranium);

    // Duckbill Snout
    const beakGeom = new THREE.BoxGeometry(0.58, 0.35, 0.85);
    beakGeom.translate(0, -0.08, 0.55);
    const beak = new THREE.Mesh(beakGeom, underbellyMat);
    this.limbs.head.add(beak);

    // Chewing Lower Jaw
    this.limbs.jaw = new THREE.Group();
    this.limbs.jaw.position.set(0, -0.15, 0.1);
    this.limbs.head.add(this.limbs.jaw);

    const jawGeom = new THREE.BoxGeometry(0.5, 0.22, 0.8);
    jawGeom.translate(0, -0.05, 0.4);
    const jawMesh = new THREE.Mesh(jawGeom, underbellyMat);
    this.limbs.jaw.add(jawMesh);

    // Gentle Eyes
    const eyeGeom = new THREE.SphereGeometry(0.1, 6, 6);
    const leftEye = new THREE.Mesh(eyeGeom, eyeMat);
    leftEye.position.set(0.35, 0.15, 0.15);
    const rightEye = new THREE.Mesh(eyeGeom, eyeMat);
    rightEye.position.set(-0.35, 0.15, 0.15);
    this.limbs.head.add(leftEye, rightEye);

    // Magnificent Curved Parasaur Crest (Sweeping backwards like a trombone horn)
    const crestGroup = new THREE.Group();
    crestGroup.position.set(0, 0.25, -0.15);

    // Crest base arch
    const c1Geom = new THREE.CylinderGeometry(0.24, 0.34, 1.5, 7);
    c1Geom.rotateX(-Math.PI / 2.8);
    const c1 = new THREE.Mesh(c1Geom, crestMat);
    c1.position.set(0, 0.55, -0.6);
    crestGroup.add(c1);

    // Crest neon stripes
    for (let cs = 0; cs < 3; cs++) {
      const stripeGeom = new THREE.CylinderGeometry(0.26, 0.3, 0.12, 7);
      stripeGeom.rotateX(-Math.PI / 2.8);
      const stripe = new THREE.Mesh(stripeGeom, crestStripeMat);
      stripe.position.set(0, 0.35 + cs * 0.35, -0.4 - cs * 0.35);
      crestGroup.add(stripe);
    }

    // Crest tapered horn tip
    const c2Geom = new THREE.ConeGeometry(0.22, 1.4, 6);
    c2Geom.rotateX(-Math.PI / 2.5);
    const c2 = new THREE.Mesh(c2Geom, crestStripeMat);
    c2.position.set(0, 1.25, -1.6);
    crestGroup.add(c2);

    this.limbs.head.add(crestGroup);

    // 4. Broad S-Swinging Tail
    this.limbs.tail = new THREE.Group();
    this.limbs.tail.position.set(0, 0.25, -1.7);
    this.limbs.body.add(this.limbs.tail);

    const t1Geom = new THREE.CylinderGeometry(0.65, 1.05, 1.6, 7);
    t1Geom.rotateX(-Math.PI / 2);
    t1Geom.translate(0, 0, -0.8);
    const t1 = new THREE.Mesh(t1Geom, skinMat);
    this.limbs.tail.add(t1);

    this.limbs.tailMid = new THREE.Group();
    this.limbs.tailMid.position.set(0, 0, -1.6);
    this.limbs.tail.add(this.limbs.tailMid);

    const t2Geom = new THREE.CylinderGeometry(0.4, 0.65, 1.6, 6);
    t2Geom.rotateX(-Math.PI / 2);
    t2Geom.translate(0, 0, -0.8);
    const t2 = new THREE.Mesh(t2Geom, skinMat);
    this.limbs.tailMid.add(t2);

    this.limbs.tailTip = new THREE.Group();
    this.limbs.tailTip.position.set(0, 0, -1.6);
    this.limbs.tailMid.add(this.limbs.tailTip);

    const t3Geom = new THREE.ConeGeometry(0.4, 1.8, 5);
    t3Geom.rotateX(-Math.PI / 2);
    t3Geom.translate(0, 0, -0.9);
    const t3 = new THREE.Mesh(t3Geom, underbellyMat);
    this.limbs.tailTip.add(t3);

    // 5. Quadrupedal Sturdy Pillar Legs
    const createHindLeg = (isLeft) => {
      const legGroup = new THREE.Group();
      const xOff = isLeft ? 0.95 : -0.95;
      legGroup.position.set(xOff, 0.1, -0.7);

      // Thigh
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.28, 1.2, 7), skinMat);
      thigh.position.set(0, -0.45, 0);
      legGroup.add(thigh);

      // Shin
      const shinGroup = new THREE.Group();
      shinGroup.position.set(0, -0.95, -0.05);
      legGroup.add(shinGroup);

      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.2, 1.1, 6), skinMat);
      shin.position.set(0, -0.45, 0);
      shinGroup.add(shin);

      // Hoofed foot pad
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.65), underbellyMat);
      foot.position.set(0, -0.95, 0.1);
      shinGroup.add(foot);

      return { legGroup, shinGroup };
    };

    const leftHind = createHindLeg(true);
    const rightHind = createHindLeg(false);

    this.limbs.leftLeg = leftHind.legGroup;
    this.limbs.leftShin = leftHind.shinGroup;
    this.limbs.rightLeg = rightHind.legGroup;
    this.limbs.rightShin = rightHind.shinGroup;
    this.limbs.body.add(this.limbs.leftLeg, this.limbs.rightLeg);

    // Forelegs / Arms
    const createForeLeg = (isLeft) => {
      const armGroup = new THREE.Group();
      const xOff = isLeft ? 0.8 : -0.8;
      armGroup.position.set(xOff, -0.15, 0.9);

      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 1.2, 6), skinMat);
      arm.position.set(0, -0.5, 0);
      armGroup.add(arm);

      const paw = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.45), underbellyMat);
      paw.position.set(0, -1.15, 0.08);
      armGroup.add(paw);

      return armGroup;
    };

    this.limbs.leftArm = createForeLeg(true);
    this.limbs.rightArm = createForeLeg(false);
    this.limbs.body.add(this.limbs.leftArm, this.limbs.rightArm);
  }

  feedBerry(amount = 25) {
    const success = super.feedBerry(amount);
    if (this.isTamed && this.saddleMesh) {
      this.saddleMesh.visible = true;
    }
    return success;
  }

  updateAI(delta, player) {
    if (!player) return;

    const playerPos = player.position;
    const myPos = this.group.position;
    const distToPlayer = myPos.distanceTo(playerPos);

    if (this.isTamed) {
      // Tamed Loyal Follower AI
      this.state = 'TAMED_FOLLOW';
      this.currentSpeed = distToPlayer > 8.0 ? this.runSpeed : this.speed;

      if (distToPlayer > 4.5) {
        this.isMoving = true;
        const targetAngle = Math.atan2(playerPos.x - myPos.x, playerPos.z - myPos.z);
        this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, targetAngle, delta * 3.2);

        const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y);
        myPos.addScaledVector(forward, this.currentSpeed * delta);
      } else {
        this.isMoving = false;
      }
      return;
    }

    // Wild AI
    switch (this.state) {
      case 'WANDER': {
        this.isMoving = true;
        this.currentSpeed = this.speed * 0.7;

        if (this.stateTimer <= 0) {
          // Pause to graze peacefully
          if (Math.random() < 0.45) {
            this.state = 'GRAZE';
            this.stateTimer = 5.0;
            this.audio.playHerbivoreBellow();
          } else {
            this.targetAngle = Math.random() * Math.PI * 2;
            this.stateTimer = 6.0 + Math.random() * 6.0;
          }
        }

        this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, this.targetAngle || 0, delta * 1.5);
        const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y);
        myPos.addScaledVector(forward, this.currentSpeed * delta);
        break;
      }

      case 'GRAZE': {
        this.isMoving = false;
        // Stoop head down to chew savanna grass
        if (this.limbs.neck) {
          this.limbs.neck.rotation.x = Math.sin(this.stateTimer * 2.5) * 0.2 + 0.45;
        }
        if (this.limbs.jaw) {
          this.limbs.jaw.rotation.x = Math.abs(Math.sin(this.stateTimer * 6.0)) * 0.25;
        }

        if (this.stateTimer <= 0) {
          this.state = 'WANDER';
          this.stateTimer = 6.0;
          if (this.limbs.neck) this.limbs.neck.rotation.x = 0;
          if (this.limbs.jaw) this.limbs.jaw.rotation.x = 0;
        }
        break;
      }

      case 'FLEE': {
        this.isMoving = true;
        this.currentSpeed = this.runSpeed;

        // Flee away in panic
        const awayAngle = Math.atan2(myPos.x - playerPos.x, myPos.z - playerPos.z);
        this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, awayAngle, delta * 4.0);

        const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y);
        myPos.addScaledVector(forward, this.currentSpeed * delta);

        if (this.stateTimer <= 0) {
          this.state = 'WANDER';
          this.stateTimer = 6.0;
        }
        break;
      }
    }
  }
}

