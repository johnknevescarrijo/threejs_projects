import * as THREE from 'three';
import { createCelMaterial } from '../shaders/CelShading.js';

/**
 * ViewModel - First-person stylized comic arms and tools attached to camera with punchy responsive animations
 */

export class ViewModel {
  constructor(camera) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.camera.add(this.root);

    // Position viewmodel relative to first-person camera
    this.root.position.set(0, -0.34, -0.48);

    this.tools = {};
    this.activeToolKey = 'fists';
    this.currentToolMesh = null;

    // Animation States
    this.isAttacking = false;
    this.attackProgress = 0;
    this.attackType = 'swing'; // 'swing', 'thrust', 'punch'
    this.punchHand = 0; // 0 = right, 1 = left

    this.idleTime = 0;
    this.swayX = 0;
    this.swayY = 0;

    this.initArmAndTools();
    this.setTool('axe');
  }

  initArmAndTools() {
    // Comic Materials
    const skinMat = createCelMaterial({ color: 0xc8986c, hero: true });
    const wrapMat = createCelMaterial({ color: 0x664426, hero: true }); // Leather wrist wrap
    const woodMat = createCelMaterial({ color: 0x6e431f, hero: true });
    const stoneMat = createCelMaterial({ color: 0x626c78, hero: true });
    const flintMat = createCelMaterial({ color: 0x222a33, hero: true });
    const ropeMat = createCelMaterial({ color: 0xa89066, hero: true });
    const flameMat = createCelMaterial({ color: 0xff6600, emissive: 0xff3b00, hero: true });
    const emberMat = createCelMaterial({ color: 0xffcc00, emissive: 0xff9900, hero: true });

    // Helper: Build stylized humanoid arm with leather wrist wrap and curled fingers
    const buildArm = (isLeft) => {
      const armGroup = new THREE.Group();
      const xSign = isLeft ? -1 : 1;

      // Forearm
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.52, 7), skinMat);
      forearm.position.set(xSign * 0.26, -0.16, 0.08);
      forearm.rotation.set(Math.PI / 3.4, 0, -xSign * Math.PI / 10);
      armGroup.add(forearm);

      // Leather wrist wrap
      const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.14, 7), wrapMat);
      wrap.position.set(0, 0.14, 0);
      forearm.add(wrap);

      // Hand palm & thumb
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.11), skinMat);
      palm.position.set(0, 0.28, 0);
      forearm.add(palm);

      // Curled fingers
      const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.06, 0.06), skinMat);
      fingers.position.set(0, 0.03, 0.06);
      palm.add(fingers);

      return { armGroup, forearm, palm };
    };

    // 1. Bare Fists (Left and Right arms for boxing combos)
    const fistGroup = new THREE.Group();
    const rData = buildArm(false);
    const lData = buildArm(true);
    fistGroup.add(rData.armGroup, lData.armGroup);
    fistGroup.userData.rForearm = rData.forearm;
    fistGroup.userData.lForearm = lData.forearm;
    this.tools['fists'] = fistGroup;

    // Helper to create basic arm holding a tool
    const createHoldingArm = () => {
      const data = buildArm(false);
      return { armGroup: data.armGroup, hand: data.palm };
    };

    // 2. Stone Axe
    const axeGroup = new THREE.Group();
    const axeArmData = createHoldingArm();
    axeGroup.add(axeArmData.armGroup);

    const axeTool = new THREE.Group();
    axeTool.position.set(0, 0.04, 0.04);
    axeTool.rotation.set(-Math.PI / 4, 0, 0);

    // Carved wood handle
    const aHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.72, 6), woodMat);
    axeTool.add(aHandle);

    // Chiseled Flint / Granite Blade
    const aBlade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.26), stoneMat);
    aBlade.position.set(0, 0.28, 0.08);
    axeTool.add(aBlade);

    // Fiber rope wrapping
    const aRope = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.1, 6), ropeMat);
    aRope.position.set(0, 0.27, 0);
    axeTool.add(aRope);

    axeArmData.hand.add(axeTool);
    this.tools['axe'] = axeGroup;

    // 3. Stone Pickaxe
    const pickGroup = new THREE.Group();
    const pickArmData = createHoldingArm();
    pickGroup.add(pickArmData.armGroup);

    const pickTool = new THREE.Group();
    pickTool.position.set(0, 0.04, 0.04);
    pickTool.rotation.set(-Math.PI / 4, 0, 0);

    const pHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.72, 6), woodMat);
    pickTool.add(pHandle);

    // Dual-pointed sharp flint pick head
    const pHead = new THREE.Group();
    pHead.position.set(0, 0.3, 0);
    
    const p1 = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 4), flintMat);
    p1.rotation.z = Math.PI / 2;
    p1.position.x = 0.14;
    const p2 = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.25, 4), flintMat);
    p2.rotation.z = -Math.PI / 2;
    p2.position.x = -0.12;
    pHead.add(p1, p2);
    pickTool.add(pHead);

    pickArmData.hand.add(pickTool);
    this.tools['pickaxe'] = pickGroup;

    // 4. Wooden Spear
    const spearGroup = new THREE.Group();
    const spearArmData = createHoldingArm();
    spearGroup.add(spearArmData.armGroup);

    const spearTool = new THREE.Group();
    spearTool.position.set(0, 0.04, 0.04);
    spearTool.rotation.set(Math.PI / 2.1, 0, 0);

    const sShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 1.5, 6), woodMat);
    spearTool.add(sShaft);

    // Spear tip
    const sTip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.32, 4), flintMat);
    sTip.position.set(0, 0.78, 0);
    spearTool.add(sTip);

    // Feather accent
    const sFeather = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.2), flameMat);
    sFeather.position.set(0.05, 0.65, 0);
    spearTool.add(sFeather);

    spearArmData.hand.add(spearTool);
    this.tools['spear'] = spearGroup;

    // 5. Torch with Stylized Flickering Flame & Dynamic Lighting
    const torchGroup = new THREE.Group();
    const torchArmData = createHoldingArm();
    torchGroup.add(torchArmData.armGroup);

    const torchTool = new THREE.Group();
    torchTool.position.set(0, 0.04, 0.04);
    torchTool.rotation.set(-Math.PI / 6, 0, 0);

    const tStick = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.034, 0.65, 6), woodMat);
    torchTool.add(tStick);

    const tCloth = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.04, 0.16, 6), ropeMat);
    tCloth.position.set(0, 0.28, 0);
    torchTool.add(tCloth);

    // Stylized Cel Flame Mesh
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.28, 5), flameMat);
    flame.position.set(0, 0.46, 0);
    torchTool.add(flame);
    torchGroup.userData.flame = flame;

    // Torch Dynamic Point Light for authentic nighttime exploration
    const torchLight = new THREE.PointLight(0xffa726, 3.2, 22, 1.4);
    torchLight.position.set(0, 0.52, 0);
    torchTool.add(torchLight);

    torchArmData.hand.add(torchTool);
    this.tools['torch'] = torchGroup;

    // 6. Building Placer / Mallet
    const hammerGroup = new THREE.Group();
    const hammerArmData = createHoldingArm();
    hammerGroup.add(hammerArmData.armGroup);

    const hammerTool = new THREE.Group();
    hammerTool.position.set(0, 0.04, 0.04);
    hammerTool.rotation.set(-Math.PI / 4, 0, 0);

    const hShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.55, 6), woodMat);
    hammerTool.add(hShaft);

    const hHead = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.22), woodMat);
    hHead.position.set(0, 0.25, 0);
    hammerTool.add(hHead);

    hammerArmData.hand.add(hammerTool);
    this.tools['building'] = hammerGroup;

    // Add all tools to root, initially hidden
    for (const [key, group] of Object.entries(this.tools)) {
      group.visible = false;
      this.root.add(group);
    }
  }

  setTool(toolKey) {
    const key = this.tools[toolKey] ? toolKey : 'fists';
    if (this.currentToolMesh) {
      this.currentToolMesh.visible = false;
    }
    this.activeToolKey = key;
    this.currentToolMesh = this.tools[key];
    if (this.currentToolMesh) {
      this.currentToolMesh.visible = true;
    }

    if (key === 'spear') this.attackType = 'thrust';
    else if (key === 'fists') this.attackType = 'punch';
    else this.attackType = 'swing';
  }

  triggerAttack() {
    if (this.isAttacking) return;
    this.isAttacking = true;
    this.attackProgress = 0;
    if (this.activeToolKey === 'fists') {
      this.punchHand = (this.punchHand + 1) % 2;
    }
  }

  update(delta, isMoving = false, isSprinting = false, mouseDelta = { x: 0, y: 0 }) {
    this.idleTime += delta * (isMoving ? (isSprinting ? 9.5 : 5.5) : 2.0);

    // 1. Idle & Movement Sway
    const bobAmountX = isMoving ? (isSprinting ? 0.045 : 0.02) : 0.005;
    const bobAmountY = isMoving ? (isSprinting ? 0.065 : 0.03) : 0.008;
    const swayX = Math.sin(this.idleTime) * bobAmountX;
    const swayY = Math.cos(this.idleTime * 2.0) * bobAmountY;

    // Mouse look inertia sway
    this.swayX = THREE.MathUtils.lerp(this.swayX, -mouseDelta.x * 0.09, delta * 12);
    this.swayY = THREE.MathUtils.lerp(this.swayY, mouseDelta.y * 0.09, delta * 12);

    this.root.position.set(this.swayX + swayX, -0.34 + this.swayY + swayY, -0.48);

    // 2. Attack Animations
    if (this.isAttacking && this.currentToolMesh) {
      this.attackProgress += delta * (this.attackType === 'thrust' ? 7.5 : (this.attackType === 'punch' ? 8.5 : 6.0));
      const phase = Math.sin(this.attackProgress * Math.PI);

      if (this.attackType === 'swing') {
        // High arc chopping swing down-left
        this.currentToolMesh.rotation.x = -phase * 0.95;
        this.currentToolMesh.rotation.z = -phase * 0.65;
        this.currentToolMesh.position.z = phase * 0.16;
      } else if (this.attackType === 'thrust') {
        // High-velocity forward spear thrust
        this.currentToolMesh.position.z = phase * 0.42;
        this.currentToolMesh.rotation.x = phase * 0.12;
      } else if (this.attackType === 'punch') {
        // Alternating boxing punches
        const rForearm = this.currentToolMesh.userData.rForearm;
        const lForearm = this.currentToolMesh.userData.lForearm;
        if (this.punchHand === 0 && rForearm) {
          rForearm.position.z = 0.08 + phase * 0.35;
          rForearm.position.x = 0.26 - phase * 0.16;
        } else if (lForearm) {
          lForearm.position.z = 0.08 + phase * 0.35;
          lForearm.position.x = -0.26 + phase * 0.16;
        }
      }

      if (this.attackProgress >= 1.0) {
        this.isAttacking = false;
        this.attackProgress = 0;
        this.currentToolMesh.rotation.set(0, 0, 0);
        this.currentToolMesh.position.set(0, 0, 0);
        if (this.currentToolMesh.userData.rForearm) this.currentToolMesh.userData.rForearm.position.set(0.26, -0.16, 0.08);
        if (this.currentToolMesh.userData.lForearm) this.currentToolMesh.userData.lForearm.position.set(-0.26, -0.16, 0.08);
      }
    }

    // 3. Torch Flame dynamic flickering
    if (this.activeToolKey === 'torch' && this.tools['torch'].userData.flame) {
      const flame = this.tools['torch'].userData.flame;
      flame.scale.y = 1.0 + Math.sin(this.idleTime * 18.0) * 0.18;
      flame.scale.x = 1.0 + Math.cos(this.idleTime * 14.0) * 0.14;
    }
  }
}

