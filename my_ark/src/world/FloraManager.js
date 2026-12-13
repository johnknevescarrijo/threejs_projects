import * as THREE from 'three';
import { createCelMaterial } from '../shaders/CelShading.js';

/**
 * FloraManager - Generates rich cel-shaded harvestable trees, ore boulders, and berry bushes
 */

export class FloraManager {
  constructor(scene, terrain, particleSystem, audioManager) {
    this.scene = scene;
    this.terrain = terrain;
    this.particles = particleSystem;
    this.audio = audioManager;

    this.props = [];
    this.fallingTrees = [];
    this.initProps();
  }

  // --- MESH BUILDERS ---

  // Build a stylized Tropical Palm Tree with Coconuts
  createPalmTree() {
    const group = new THREE.Group();
    group.userData.type = 'tree_palm';
    group.userData.resource = 'wood';
    group.userData.maxHp = 100;
    group.userData.hp = 100;

    const trunkMat = createCelMaterial({ color: 0x935d33, hero: true });
    const leafMat = createCelMaterial({ color: 0x228b3f, hero: true });
    const nutMat = createCelMaterial({ color: 0x543212, hero: true });

    // Segmented Curved Trunk
    const trunkSegments = 5;
    let currY = 0;
    let currCurve = 0;
    for (let s = 0; s < trunkSegments; s++) {
      const segH = 1.35;
      const bottomR = 0.5 - s * 0.05;
      const topR = 0.45 - s * 0.05;
      const segGeom = new THREE.CylinderGeometry(topR, bottomR, segH, 7);
      segGeom.translate(0, segH / 2, 0);
      const seg = new THREE.Mesh(segGeom, trunkMat);
      seg.position.set(currCurve, currY, 0);
      seg.rotation.z = -0.06 * (s + 1);
      seg.castShadow = true;
      group.add(seg);

      currY += segH * 0.95;
      currCurve += 0.22;
    }

    // Cluster of 3 Coconuts
    for (let c = 0; c < 3; c++) {
      const angle = (c / 3) * Math.PI * 2;
      const nut = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), nutMat);
      nut.position.set(currCurve + Math.cos(angle) * 0.35, currY - 0.2, Math.sin(angle) * 0.35);
      group.add(nut);
    }

    // Lush Palm Fronds (2 Tiers of cascading leaves)
    const frondCount = 8;
    for (let i = 0; i < frondCount; i++) {
      const angle = (i / frondCount) * Math.PI * 2;
      const leafGeom = new THREE.ConeGeometry(1.6, 4.4, 5);
      leafGeom.rotateX(Math.PI / 3);
      leafGeom.translate(0, 0, 1.9);
      const leaf = new THREE.Mesh(leafGeom, leafMat);
      leaf.position.set(currCurve, currY, 0);
      leaf.rotation.y = angle;
      leaf.castShadow = true;
      group.add(leaf);
    }

    // Upper crown tuft
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2 + 0.3;
      const leafGeom = new THREE.ConeGeometry(1.2, 3.2, 4);
      leafGeom.rotateX(Math.PI / 4);
      leafGeom.translate(0, 0, 1.4);
      const leaf = new THREE.Mesh(leafGeom, leafMat);
      leaf.position.set(currCurve, currY + 0.3, 0);
      leaf.rotation.y = angle;
      group.add(leaf);
    }

    return group;
  }

  // Build a stylized Savanna Acacia Tree
  createAcaciaTree() {
    const group = new THREE.Group();
    group.userData.type = 'tree_acacia';
    group.userData.resource = 'wood';
    group.userData.maxHp = 100;
    group.userData.hp = 100;

    const trunkMat = createCelMaterial({ color: 0x784920, hero: true });
    const leafMat = createCelMaterial({ color: 0x88a32a, hero: true });

    // Main Trunk with twisted forks
    const trunkGeom = new THREE.CylinderGeometry(0.45, 0.75, 4.2, 7);
    trunkGeom.translate(0, 2.1, 0);
    const trunk = new THREE.Mesh(trunkGeom, trunkMat);
    trunk.castShadow = true;
    group.add(trunk);

    // Fork branches
    const b1Geom = new THREE.CylinderGeometry(0.28, 0.4, 2.4, 5);
    b1Geom.translate(0, 1.2, 0);
    const b1 = new THREE.Mesh(b1Geom, trunkMat);
    b1.position.set(0, 3.8, 0);
    b1.rotation.z = Math.PI / 6;
    group.add(b1);

    const b2Geom = new THREE.CylinderGeometry(0.28, 0.4, 2.4, 5);
    b2Geom.translate(0, 1.2, 0);
    const b2 = new THREE.Mesh(b2Geom, trunkMat);
    b2.position.set(0, 3.8, 0);
    b2.rotation.z = -Math.PI / 6;
    group.add(b2);

    // Broad flat-topped umbrella canopies
    const c1 = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 2.2, 0.9, 8), leafMat);
    c1.position.set(1.4, 5.2, 0);
    c1.castShadow = true;
    group.add(c1);

    const c2 = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 2.2, 0.9, 8), leafMat);
    c2.position.set(-1.4, 5.2, 0);
    c2.castShadow = true;
    group.add(c2);

    const cTop = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 3.5, 0.7, 7), leafMat);
    cTop.position.set(0, 6.0, 0);
    group.add(cTop);

    return group;
  }

  // Build a stylized Highland Pine Tree
  createPineTree() {
    const group = new THREE.Group();
    group.userData.type = 'tree_pine';
    group.userData.resource = 'wood';
    group.userData.maxHp = 100;
    group.userData.hp = 100;

    const trunkMat = createCelMaterial({ color: 0x4f3622, hero: true });
    const leafMat = createCelMaterial({ color: 0x1f4738, hero: true });

    const trunkGeom = new THREE.CylinderGeometry(0.32, 0.55, 6.0, 7);
    trunkGeom.translate(0, 3.0, 0);
    const trunk = new THREE.Mesh(trunkGeom, trunkMat);
    group.add(trunk);

    // 4 Conical Tiers of needles
    const tiers = [
      { r: 3.2, h: 2.6, y: 3.5 },
      { r: 2.6, h: 2.4, y: 5.0 },
      { r: 1.9, h: 2.2, y: 6.5 },
      { r: 1.1, h: 1.8, y: 7.8 }
    ];

    tiers.forEach(tier => {
      const coneGeom = new THREE.ConeGeometry(tier.r, tier.h, 7);
      coneGeom.translate(0, tier.y, 0);
      const cone = new THREE.Mesh(coneGeom, leafMat);
      cone.castShadow = true;
      group.add(cone);
    });

    return group;
  }

  // Build a stylized Faceted Boulder / Ore Node
  createRock(isOre = false) {
    const group = new THREE.Group();
    group.userData.type = 'rock';
    group.userData.resource = 'stone';
    group.userData.maxHp = 120;
    group.userData.hp = 120;

    const rockColor = isOre ? 0x4b5563 : 0x6e7682;
    const rockMat = createCelMaterial({ color: rockColor, hero: true });
    const rockGeom = new THREE.DodecahedronGeometry(1.6, 0);
    
    // Deform vertices for natural faceted boulder look
    const pos = rockGeom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      pos.setXYZ(i, vx * (0.8 + Math.random() * 0.4), vy * (0.65 + Math.random() * 0.3), vz * (0.8 + Math.random() * 0.4));
    }
    rockGeom.computeVertexNormals();

    const rock = new THREE.Mesh(rockGeom, rockMat);
    rock.position.y = 1.0;
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);

    // Sparkling Metal / Flint Crystal Veins if ore node
    if (isOre) {
      const crystalMat = createCelMaterial({ color: 0x38bdf8, emissive: 0x0284c7, hero: true });
      for (let cr = 0; cr < 4; cr++) {
        const cMesh = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.7, 4), crystalMat);
        const theta = (cr / 4) * Math.PI * 2;
        cMesh.position.set(Math.cos(theta) * 1.1, 1.1 + Math.sin(theta) * 0.3, Math.sin(theta) * 1.1);
        cMesh.rotation.set(Math.random() * 0.5, theta, Math.random() * 0.5);
        group.add(cMesh);
      }
    }

    return group;
  }

  // Build a stylized Berry Bush
  createBush() {
    const group = new THREE.Group();
    group.userData.type = 'bush';
    group.userData.resource = 'fiber';
    group.userData.maxHp = 40;
    group.userData.hp = 40;

    const bushMat = createCelMaterial({ color: 0x3aa64b, hero: true });
    const berryMat1 = createCelMaterial({ color: 0xef4444, emissive: 0xdc2626, hero: true }); // Amarberry (Red)
    const berryMat2 = createCelMaterial({ color: 0xa855f7, emissive: 0x9333ea, hero: true }); // Mejoberry (Purple)

    // Foliage clusters
    const clusterGeom = new THREE.IcosahedronGeometry(1.15, 1);
    const m1 = new THREE.Mesh(clusterGeom, bushMat);
    m1.position.set(0, 0.9, 0);
    m1.scale.set(1.4, 0.9, 1.2);
    m1.castShadow = true;
    group.add(m1);

    // Ripe Berries
    for (let b = 0; b < 10; b++) {
      const bGeom = new THREE.SphereGeometry(0.18, 5, 5);
      const bMesh = new THREE.Mesh(bGeom, b % 2 === 0 ? berryMat1 : berryMat2);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.5;
      bMesh.position.set(
        Math.sin(theta) * 1.15,
        0.8 + Math.cos(phi) * 0.55,
        Math.cos(theta) * 1.15
      );
      group.add(bMesh);
    }

    return group;
  }

  // Populate Island with organic flora
  initProps() {
    const propCount = 190;
    const islandRadius = 125;

    for (let i = 0; i < propCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.pow(Math.random(), 0.7) * islandRadius;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const y = this.terrain.getHeight(x, z);

      if (y < 1.0) continue; // Don't spawn submerged under water

      const biome = this.terrain.biomeManager.getBiomeAt(x, z, y);
      let prop = null;
      const roll = Math.random();

      if (biome.id === 'coast') {
        if (roll < 0.5) prop = this.createPalmTree();
        else if (roll < 0.78) prop = this.createBush();
        else prop = this.createRock(false);
      } else if (biome.id === 'jungle') {
        if (roll < 0.55) prop = this.createPalmTree();
        else if (roll < 0.82) prop = this.createBush();
        else prop = this.createRock(false);
      } else if (biome.id === 'plains') {
        if (roll < 0.38) prop = this.createAcaciaTree();
        else if (roll < 0.72) prop = this.createBush();
        else prop = this.createRock(false);
      } else {
        // Highlands
        if (roll < 0.38) prop = this.createPineTree();
        else if (roll < 0.85) prop = this.createRock(roll > 0.65); // Ore nodes in highlands!
        else prop = this.createBush();
      }

      if (prop) {
        prop.position.set(x, y, z);
        prop.rotation.y = Math.random() * Math.PI * 2;
        const scale = 0.85 + Math.random() * 0.35;
        prop.scale.set(scale, scale, scale);

        prop.userData.initialScale = scale;
        prop.userData.wobble = 0;
        prop.userData.respawnTimer = 0;
        prop.userData.isAlive = true;

        this.scene.add(prop);
        this.props.push(prop);
      }
    }
  }

  // Interactive Harvesting hit
  hitProp(prop, toolType = 'fists', hitDirection = null) {
    if (!prop || !prop.userData.isAlive) return null;

    let damage = 20;
    const type = prop.userData.type;
    let yieldData = {};

    if (type.startsWith('tree')) {
      if (toolType === 'axe') {
        damage = 35;
        yieldData = { wood: 14 + Math.floor(Math.random() * 6), thatch: 4 };
      } else if (toolType === 'pickaxe') {
        damage = 30;
        yieldData = { wood: 4, thatch: 14 + Math.floor(Math.random() * 6) };
      } else {
        damage = 15;
        yieldData = { wood: 2, thatch: 3 };
      }
      this.audio.playChop();
      this.particles.spawnWoodChips(prop.position.clone().add(new THREE.Vector3(0, 2, 0)), 9);
    } else if (type === 'rock') {
      if (toolType === 'pickaxe') {
        damage = 35;
        yieldData = { stone: 15 + Math.floor(Math.random() * 7), flint: 6 + Math.floor(Math.random() * 4) };
      } else if (toolType === 'axe') {
        damage = 25;
        yieldData = { stone: 6, flint: 2 };
      } else {
        damage = 10;
        yieldData = { stone: 2 };
      }
      this.audio.playMine();
      this.particles.spawnStoneDebris(prop.position.clone().add(new THREE.Vector3(0, 1, 0)), 10);
    } else if (type === 'bush') {
      damage = 40;
      yieldData = {
        fiber: 9 + Math.floor(Math.random() * 6),
        berry_red: 2 + Math.floor(Math.random() * 3),
        berry_purple: 3 + Math.floor(Math.random() * 3)
      };
      this.audio.playHarvestBush();
      this.particles.spawnFoliage(prop.position.clone().add(new THREE.Vector3(0, 0.8, 0)), 12);
    }

    prop.userData.hp -= damage;
    prop.userData.wobble = 0.4; // Trigger wobble

    if (prop.userData.hp <= 0) {
      // Tree Felling Animation / Destroy
      prop.userData.isAlive = false;
      prop.userData.respawnTimer = 60.0;

      if (type.startsWith('tree')) {
        // Topple tree falling animation
        this.fallingTrees.push({
          mesh: prop,
          fallDir: hitDirection || new THREE.Vector3(1, 0, 0),
          fallProgress: 0,
          initialRot: prop.rotation.clone()
        });
      } else {
        prop.visible = false;
      }
    }

    return yieldData;
  }

  // Quick harvest bush with [E]
  harvestBushDirect(prop) {
    if (!prop || prop.userData.type !== 'bush' || !prop.userData.isAlive) return null;
    return this.hitProp(prop, 'fists');
  }

  update(delta) {
    // 1. Animate Prop Wobble on hit
    this.props.forEach(prop => {
      if (prop.userData.wobble > 0) {
        prop.userData.wobble -= delta * 2.8;
        const w = Math.sin(prop.userData.wobble * 24) * prop.userData.wobble * 0.14;
        prop.rotation.z = w;
        if (prop.userData.wobble <= 0) {
          prop.rotation.z = 0;
          prop.userData.wobble = 0;
        }
      }

      // Respawn timer
      if (!prop.userData.isAlive && prop.visible === false) {
        prop.userData.respawnTimer -= delta;
        if (prop.userData.respawnTimer <= 0) {
          prop.userData.isAlive = true;
          prop.userData.hp = prop.userData.maxHp;
          prop.visible = true;
          prop.rotation.set(0, Math.random() * Math.PI * 2, 0);
        }
      }
    });

    // 2. Animate Falling Toppled Trees
    for (let i = this.fallingTrees.length - 1; i >= 0; i--) {
      const f = this.fallingTrees[i];
      f.fallProgress += delta * 1.8;
      const angle = THREE.MathUtils.lerp(0, Math.PI / 2.1, f.fallProgress);
      f.mesh.rotation.z = angle;

      if (f.fallProgress >= 1.0) {
        // Crash on ground
        this.particles.spawnWoodChips(f.mesh.position, 14);
        this.particles.spawnDustPuff(f.mesh.position, 2.0);
        this.audio.playChop();
        f.mesh.visible = false;
        this.fallingTrees.splice(i, 1);
      }
    }
  }
}

