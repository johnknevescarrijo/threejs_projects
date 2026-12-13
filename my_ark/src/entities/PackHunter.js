import * as THREE from 'three';
import { Dinosaur } from './Dinosaur.js';
import { createCelMaterial } from '../shaders/CelShading.js';

/**
 * PackHunter (Velociraptor) - Sleek, swift, lethal pack hunter with radiant neon red/orange flame stripes
 */

export class PackHunter extends Dinosaur {
  constructor(scene, terrain, particleSystem, audioManager, options = {}) {
    super(scene, terrain, particleSystem, audioManager, {
      name: options.name || 'Raptor',
      species: 'pack_hunter',
      hp: 140,
      damage: 20,
      speed: 4.8,
      runSpeed: 9.8,
      isTamable: false,
      ...options
    });

    this.detectionRadius = 26.0;
    this.attackRange = 2.6;
    this.flankAngle = (Math.random() - 0.5) * 1.2; // Angle offset for pack flanking
    this.leapCooldown = 0;
  }

  buildModel() {
    this.baseBodyY = 1.15;

    // Materials - Dark Obsidian Slate body + Radiant Neon Red/Orange glowing markings
    const skinMat = createCelMaterial({ color: 0x1f232b, hero: true });
    const bellyMat = createCelMaterial({ color: 0x484e5c, hero: true });
    const accentMat = createCelMaterial({ color: 0xff3b00, emissive: 0xff2600, hero: true }); // Radiant Neon Flame
    const eyeMat = createCelMaterial({ color: 0xff4d00, emissive: 0xff3300, hero: true });
    const clawMat = createCelMaterial({ color: 0x0a0c10, hero: true });
    const toothMat = createCelMaterial({ color: 0xf8fafc, hero: true });

    // 1. Torso / Body (Sculpted ribcage + tapered athletic waist)
    this.limbs.body = new THREE.Group();
    this.limbs.body.position.set(0, this.baseBodyY, 0);
    this.group.add(this.limbs.body);

    // Ribcage & chest
    const chestGeom = new THREE.CylinderGeometry(0.38, 0.48, 1.1, 7);
    chestGeom.rotateX(Math.PI / 2.2);
    const chest = new THREE.Mesh(chestGeom, skinMat);
    chest.position.set(0, 0, 0.2);
    chest.castShadow = true;
    this.limbs.body.add(chest);

    // Pale Underbelly
    const bellyGeom = new THREE.CylinderGeometry(0.28, 0.38, 1.0, 5);
    bellyGeom.rotateX(Math.PI / 2.2);
    const belly = new THREE.Mesh(bellyGeom, bellyMat);
    belly.position.set(0, -0.12, 0.2);
    this.limbs.body.add(belly);

    // Tapered hips / pelvis
    const hipGeom = new THREE.CylinderGeometry(0.32, 0.42, 0.9, 6);
    hipGeom.rotateX(Math.PI / 2);
    const hip = new THREE.Mesh(hipGeom, skinMat);
    hip.position.set(0, 0.05, -0.5);
    this.limbs.body.add(hip);

    // Neon Flame Tiger Stripes down spine
    for (let s = 0; s < 5; s++) {
      const w = 0.42 - s * 0.05;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.1), accentMat);
      stripe.position.set(0, 0.34, 0.5 - s * 0.26);
      this.limbs.body.add(stripe);
    }

    // 2. S-Curved Neck & Articulated Predatory Head
    this.limbs.neck = new THREE.Group();
    this.limbs.neck.position.set(0, 0.22, 0.7);
    this.limbs.body.add(this.limbs.neck);

    // Lower Neck
    const neck1Geom = new THREE.CylinderGeometry(0.2, 0.28, 0.65, 6);
    neck1Geom.rotateX(Math.PI / 3.2);
    const neck1 = new THREE.Mesh(neck1Geom, skinMat);
    neck1.position.set(0, 0.22, 0.18);
    this.limbs.neck.add(neck1);

    // Head Group
    this.limbs.head = new THREE.Group();
    this.limbs.head.position.set(0, 0.52, 0.45);
    this.limbs.neck.add(this.limbs.head);

    // Sculpted Skull / Cranium
    const craniumGeom = new THREE.BoxGeometry(0.36, 0.32, 0.6);
    const cranium = new THREE.Mesh(craniumGeom, skinMat);
    cranium.position.set(0, 0.08, 0);
    this.limbs.head.add(cranium);

    // Snout / Muzzle
    const snoutGeom = new THREE.BoxGeometry(0.26, 0.24, 0.55);
    const snout = new THREE.Mesh(snoutGeom, skinMat);
    snout.position.set(0, 0.02, 0.45);
    this.limbs.head.add(snout);

    // Forehead / Crest Markings
    const crestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.6), accentMat);
    crestStripe.position.set(0, 0.22, 0.2);
    this.limbs.head.add(crestStripe);

    // Glowing Neon Slit Eyes
    const eyeGeom = new THREE.BoxGeometry(0.08, 0.12, 0.12);
    const leftEye = new THREE.Mesh(eyeGeom, eyeMat);
    leftEye.position.set(0.18, 0.1, 0.1);
    const rightEye = new THREE.Mesh(eyeGeom, eyeMat);
    rightEye.position.set(-0.18, 0.1, 0.1);
    this.limbs.head.add(leftEye, rightEye);

    // Snapping Lower Jaw with Razor Teeth
    this.limbs.jaw = new THREE.Group();
    this.limbs.jaw.position.set(0, -0.1, 0.05);
    this.limbs.head.add(this.limbs.jaw);

    const jawGeom = new THREE.BoxGeometry(0.22, 0.12, 0.85);
    jawGeom.translate(0, 0, 0.35);
    const jawMesh = new THREE.Mesh(jawGeom, bellyMat);
    this.limbs.jaw.add(jawMesh);

    // Razor Teeth
    for (let t = 0; t < 6; t++) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.08, 4), toothMat);
      tooth.rotation.x = Math.PI;
      tooth.position.set(t % 2 === 0 ? 0.09 : -0.09, -0.02, 0.2 + (t >> 1) * 0.2);
      this.limbs.head.add(tooth);
    }

    // 3. Multi-Segment Counterbalance Tail with Feather Fan
    this.limbs.tail = new THREE.Group();
    this.limbs.tail.position.set(0, 0.12, -0.9);
    this.limbs.body.add(this.limbs.tail);

    const t1Geom = new THREE.CylinderGeometry(0.18, 0.28, 1.1, 6);
    t1Geom.rotateX(-Math.PI / 2);
    t1Geom.translate(0, 0, -0.55);
    const t1 = new THREE.Mesh(t1Geom, skinMat);
    this.limbs.tail.add(t1);

    this.limbs.tailMid = new THREE.Group();
    this.limbs.tailMid.position.set(0, 0, -1.1);
    this.limbs.tail.add(this.limbs.tailMid);

    const t2Geom = new THREE.CylinderGeometry(0.1, 0.18, 1.1, 5);
    t2Geom.rotateX(-Math.PI / 2);
    t2Geom.translate(0, 0, -0.55);
    const t2 = new THREE.Mesh(t2Geom, skinMat);
    this.limbs.tailMid.add(t2);

    this.limbs.tailTip = new THREE.Group();
    this.limbs.tailTip.position.set(0, 0, -1.1);
    this.limbs.tailMid.add(this.limbs.tailTip);

    const t3Geom = new THREE.ConeGeometry(0.1, 1.0, 4);
    t3Geom.rotateX(-Math.PI / 2);
    t3Geom.translate(0, 0, -0.5);
    const t3 = new THREE.Mesh(t3Geom, accentMat); // Neon tipped tail
    this.limbs.tailTip.add(t3);

    // Quill / Feather Fan on Tail Tip
    const fanGeom = new THREE.BoxGeometry(0.45, 0.03, 0.7);
    fanGeom.translate(0, 0, -0.5);
    const featherFan = new THREE.Mesh(fanGeom, accentMat);
    this.limbs.tailTip.add(featherFan);

    // 4. Agile Digitigrade Raptor Legs with Iconic Curved Sickle Claws
    const createRaptorLeg = (isLeft) => {
      const legGroup = new THREE.Group();
      const xOff = isLeft ? 0.38 : -0.38;
      legGroup.position.set(xOff, 0.05, -0.4);

      // Muscular Thigh
      const thighGeom = new THREE.CylinderGeometry(0.18, 0.12, 0.75, 6);
      const thigh = new THREE.Mesh(thighGeom, skinMat);
      thigh.position.set(0, -0.28, 0);
      thigh.rotation.x = -Math.PI / 5.5;
      legGroup.add(thigh);

      // Backward-Angled Shin / Crus
      const shinGroup = new THREE.Group();
      shinGroup.position.set(0, -0.6, -0.15);
      legGroup.add(shinGroup);

      const shinGeom = new THREE.CylinderGeometry(0.1, 0.07, 0.8, 5);
      const shin = new THREE.Mesh(shinGeom, skinMat);
      shin.position.set(0, -0.35, 0.1);
      shin.rotation.x = Math.PI / 3.8;
      shinGroup.add(shin);

      // Foot & Claws
      const footGroup = new THREE.Group();
      footGroup.position.set(0, -0.75, 0.28);
      shinGroup.add(footGroup);

      // Main foot pad
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.35), clawMat);
      foot.position.set(0, -0.04, 0.08);
      footGroup.add(foot);

      // Iconic Curved Killer Sickle Claw (raised menacingly on inner toe)
      const sickleGeom = new THREE.TorusGeometry(0.14, 0.035, 4, 8, Math.PI / 1.5);
      const sickle = new THREE.Mesh(sickleGeom, accentMat); // Glowing sickle blade!
      sickle.rotation.y = isLeft ? -Math.PI / 5 : Math.PI / 5;
      sickle.position.set(isLeft ? -0.08 : 0.08, 0.07, 0.14);
      footGroup.add(sickle);

      return { legGroup, shinGroup };
    };

    const leftLegData = createRaptorLeg(true);
    const rightLegData = createRaptorLeg(false);

    this.limbs.leftLeg = leftLegData.legGroup;
    this.limbs.leftShin = leftLegData.shinGroup;
    this.limbs.rightLeg = rightLegData.legGroup;
    this.limbs.rightShin = rightLegData.shinGroup;

    this.limbs.body.add(this.limbs.leftLeg, this.limbs.rightLeg);

    // 5. Feathered Grasping Arms
    const createArm = (isLeft) => {
      const armGroup = new THREE.Group();
      const xOff = isLeft ? 0.34 : -0.34;
      armGroup.position.set(xOff, -0.1, 0.45);

      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.5, 5), skinMat);
      arm.rotation.x = Math.PI / 2.8;
      arm.position.set(0, -0.12, 0.12);
      armGroup.add(arm);

      // 3 Claws
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.18), clawMat);
      hand.position.set(0, -0.28, 0.28);
      armGroup.add(hand);

      // Wing feathers
      const wingFeather = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.35), accentMat);
      wingFeather.position.set(isLeft ? 0.08 : -0.08, -0.18, 0.1);
      armGroup.add(wingFeather);

      return armGroup;
    };

    this.limbs.leftArm = createArm(true);
    this.limbs.rightArm = createArm(false);
    this.limbs.body.add(this.limbs.leftArm, this.limbs.rightArm);
  }

  updateAI(delta, player) {
    if (!player) return;

    const playerPos = player.position;
    const myPos = this.group.position;
    const distToPlayer = myPos.distanceTo(playerPos);

    this.leapCooldown -= delta;

    switch (this.state) {
      case 'WANDER': {
        this.isMoving = true;
        this.currentSpeed = this.speed * 0.8;

        // Spot player entering pack range
        if (distToPlayer < this.detectionRadius) {
          this.state = 'ALERT';
          this.stateTimer = 0.8;
          this.audio.playRaptorScreech();
        }

        if (this.stateTimer <= 0) {
          this.targetAngle = Math.random() * Math.PI * 2;
          this.stateTimer = 4.0 + Math.random() * 5.0;
        }

        this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, this.targetAngle || 0, delta * 2.0);
        const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y);
        myPos.addScaledVector(forward, this.currentSpeed * delta);
        break;
      }

      case 'ALERT': {
        this.isMoving = false;
        // Turn sharply to face threat and screech
        const targetAngle = Math.atan2(playerPos.x - myPos.x, playerPos.z - myPos.z);
        this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, targetAngle, delta * 8.0);

        if (this.limbs.jaw) this.limbs.jaw.rotation.x = 0.4;

        if (this.stateTimer <= 0) {
          if (this.limbs.jaw) this.limbs.jaw.rotation.x = 0;
          this.state = 'CHASE';
        }
        break;
      }

      case 'CHASE': {
        this.isMoving = true;
        this.currentSpeed = this.runSpeed;

        // Pack Flanking: blend direct angle with flank offset when far, converge when near
        const baseAngle = Math.atan2(playerPos.x - myPos.x, playerPos.z - myPos.z);
        const targetAngle = distToPlayer > 8.0 ? baseAngle + this.flankAngle : baseAngle;
        this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, targetAngle, delta * 5.5);

        const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y);
        myPos.addScaledVector(forward, this.currentSpeed * delta);

        // Vocalize during pack pursuit
        if (this.roarCooldown <= 0) {
          this.audio.playRaptorScreech();
          this.roarCooldown = 5.0 + Math.random() * 4.0;
        }

        // Pounce leap within range
        if (distToPlayer < this.attackRange + 1.5 && this.leapCooldown <= 0) {
          this.state = 'ATTACK';
          this.leapCooldown = 2.5;
        }

        // Lost prey
        if (distToPlayer > this.detectionRadius * 1.9) {
          this.state = 'WANDER';
          this.stateTimer = 4.0;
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
          this.attackCooldown = 1.1;

          // Leap bite and claw slash
          player.takeDamage(this.damage, this);
          this.particles.spawnHitStar(playerPos.clone().add(new THREE.Vector3(0, 1.2, 0)), true);
          this.audio.playHitImpact();
        }

        if (distToPlayer > this.attackRange * 1.4) {
          this.state = 'CHASE';
        }
        break;
      }

      case 'FLEE': {
        this.isMoving = true;
        this.currentSpeed = this.runSpeed;

        const awayAngle = Math.atan2(myPos.x - playerPos.x, myPos.z - playerPos.z);
        this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, awayAngle, delta * 4.5);

        const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y);
        myPos.addScaledVector(forward, this.currentSpeed * delta);

        if (this.stateTimer <= 0) {
          this.state = 'WANDER';
          this.stateTimer = 5.0;
        }
        break;
      }
    }
  }
}

