import * as THREE from 'three';

export class DustMap {
  constructor(scene) {
    this.scene = scene;
    this.colliders = []; // THREE.Box3 bounding boxes for player/bot movement collision
    this.raycastMeshes = []; // Meshes for bullet raycasting
    this.waypoints = []; // Waypoint positions for Bot AI

    this._createProceduralTextures();
    this._buildLighting();
    this._buildSky();
    this._buildMapGeometry();
    this._setupWaypoints();
  }

  _createProceduralTextures() {
    // 1. High-Detail Sandstone ground texture & bump map
    const gSize = 1024;
    const groundCanvas = document.createElement('canvas');
    groundCanvas.width = gSize;
    groundCanvas.height = gSize;
    const gCtx = groundCanvas.getContext('2d');
    
    // Base sand/stone tone
    gCtx.fillStyle = '#d6b485';
    gCtx.fillRect(0, 0, gSize, gSize);

    // Stone tile pavers pattern
    const tileSize = 128;
    for (let x = 0; x < gSize; x += tileSize) {
      for (let y = 0; y < gSize; y += tileSize) {
        const shadeVariation = (Math.sin(x * 12.3 + y * 45.7) * 0.5 + 0.5) * 15 - 7;
        const baseR = 214 + shadeVariation;
        const baseG = 180 + shadeVariation;
        const baseB = 133 + shadeVariation;
        gCtx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
        gCtx.fillRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
      }
    }

    // Tile seams / mortar groove
    gCtx.strokeStyle = 'rgba(75, 55, 35, 0.45)';
    gCtx.lineWidth = 4;
    for (let x = 0; x <= gSize; x += tileSize) {
      gCtx.beginPath();
      gCtx.moveTo(x, 0);
      gCtx.lineTo(x, gSize);
      gCtx.stroke();
    }
    for (let y = 0; y <= gSize; y += tileSize) {
      gCtx.beginPath();
      gCtx.moveTo(0, y);
      gCtx.lineTo(gSize, y);
      gCtx.stroke();
    }

    // Fine sand grain and weathering speckles
    for (let i = 0; i < 25000; i++) {
      const isDark = Math.random() > 0.5;
      gCtx.fillStyle = isDark ? 'rgba(60, 45, 25, 0.06)' : 'rgba(255, 245, 220, 0.08)';
      const rx = Math.random() * gSize;
      const ry = Math.random() * gSize;
      gCtx.fillRect(rx, ry, 2 + Math.random() * 3, 2 + Math.random() * 3);
    }

    this.groundTexture = new THREE.CanvasTexture(groundCanvas);
    this.groundTexture.wrapS = THREE.RepeatWrapping;
    this.groundTexture.wrapT = THREE.RepeatWrapping;
    this.groundTexture.repeat.set(12, 12);

    // Bump map for ground
    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = 512;
    bumpCanvas.height = 512;
    const bCtx = bumpCanvas.getContext('2d');
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, 512, 512);
    bCtx.strokeStyle = '#303030';
    bCtx.lineWidth = 6;
    for (let x = 0; x <= 512; x += 64) {
      bCtx.beginPath(); bCtx.moveTo(x, 0); bCtx.lineTo(x, 512); bCtx.stroke();
    }
    for (let y = 0; y <= 512; y += 64) {
      bCtx.beginPath(); bCtx.moveTo(0, y); bCtx.lineTo(512, y); bCtx.stroke();
    }
    for (let i = 0; i < 6000; i++) {
      bCtx.fillStyle = Math.random() > 0.5 ? '#999999' : '#666666';
      bCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
    this.groundBumpMap = new THREE.CanvasTexture(bumpCanvas);
    this.groundBumpMap.wrapS = THREE.RepeatWrapping;
    this.groundBumpMap.wrapT = THREE.RepeatWrapping;
    this.groundBumpMap.repeat.set(12, 12);

    // 2. High-Detail Sandstone Brick Wall texture
    const wallCanvas = document.createElement('canvas');
    wallCanvas.width = 1024;
    wallCanvas.height = 1024;
    const wCtx = wallCanvas.getContext('2d');
    wCtx.fillStyle = '#c9a575';
    wCtx.fillRect(0, 0, 1024, 1024);

    const bH = 64;
    const bW = 128;
    for (let y = 0; y < 1024; y += bH) {
      const row = Math.floor(y / bH);
      const isOffset = row % 2 !== 0;
      const startX = isOffset ? -bW / 2 : 0;

      for (let x = startX; x < 1024 + bW; x += bW) {
        const rand = (Math.sin(x * 9.1 + y * 7.7) * 0.5 + 0.5) * 16 - 8;
        wCtx.fillStyle = `rgb(${201 + rand}, ${165 + rand}, ${117 + rand})`;
        wCtx.fillRect(x + 2, y + 2, bW - 4, bH - 4);
      }
    }

    // Mortar lines
    wCtx.strokeStyle = 'rgba(60, 42, 22, 0.5)';
    wCtx.lineWidth = 5;
    for (let y = 0; y <= 1024; y += bH) {
      wCtx.beginPath(); wCtx.moveTo(0, y); wCtx.lineTo(1024, y); wCtx.stroke();
      const isOffset = Math.floor(y / bH) % 2 !== 0;
      const startX = isOffset ? bW / 2 : 0;
      for (let x = startX; x <= 1024; x += bW) {
        wCtx.beginPath(); wCtx.moveTo(x, y); wCtx.lineTo(x, y + bH); wCtx.stroke();
      }
    }

    // Weathering stains and desert grime
    for (let i = 0; i < 15000; i++) {
      wCtx.fillStyle = Math.random() > 0.5 ? 'rgba(50, 30, 15, 0.05)' : 'rgba(255, 255, 255, 0.05)';
      wCtx.fillRect(Math.random() * 1024, Math.random() * 1024, 3, 3);
    }

    this.wallTexture = new THREE.CanvasTexture(wallCanvas);
    this.wallTexture.wrapS = THREE.RepeatWrapping;
    this.wallTexture.wrapT = THREE.RepeatWrapping;

    // 3. Wooden Crate texture (Wood grain + CS:GO metal brackets)
    const crateCanvas = document.createElement('canvas');
    crateCanvas.width = 512;
    crateCanvas.height = 512;
    const cCtx = crateCanvas.getContext('2d');
    
    // Warm rich cedar wood tone
    cCtx.fillStyle = '#9e6d42';
    cCtx.fillRect(0, 0, 512, 512);

    // Wood horizontal planks
    const plankH = 64;
    for (let y = 0; y < 512; y += plankH) {
      const pRand = (Math.sin(y * 15.3) * 0.5 + 0.5) * 12 - 6;
      cCtx.fillStyle = `rgb(${158 + pRand}, ${109 + pRand}, ${66 + pRand})`;
      cCtx.fillRect(0, y + 2, 512, plankH - 4);

      // Wood grain lines
      cCtx.strokeStyle = 'rgba(50, 30, 10, 0.2)';
      cCtx.lineWidth = 1;
      for (let gy = y + 4; gy < y + plankH - 4; gy += 6) {
        cCtx.beginPath();
        cCtx.moveTo(0, gy + Math.sin(gy * 0.1) * 3);
        cCtx.lineTo(512, gy + Math.sin(gy * 0.1) * 3);
        cCtx.stroke();
      }
    }

    // Metal frame borders
    cCtx.fillStyle = '#3a4454';
    cCtx.fillRect(0, 0, 512, 24);
    cCtx.fillRect(0, 488, 512, 24);
    cCtx.fillRect(0, 0, 24, 512);
    cCtx.fillRect(488, 0, 24, 512);

    // Diagonal reinforced metal cross
    cCtx.beginPath();
    cCtx.moveTo(24, 24);
    cCtx.lineTo(488, 488);
    cCtx.lineWidth = 22;
    cCtx.strokeStyle = '#3a4454';
    cCtx.stroke();

    // Rivets and bolt studs
    cCtx.fillStyle = '#cbd5e1';
    [
      [12, 12], [500, 12], [12, 500], [500, 500],
      [256, 12], [256, 500], [12, 256], [500, 256], [256, 256]
    ].forEach(([rx, ry]) => {
      cCtx.beginPath();
      cCtx.arc(rx, ry, 6, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.strokeStyle = '#1e293b';
      cCtx.lineWidth = 2;
      cCtx.stroke();
    });

    // CS Stencil marking "CS-GO"
    cCtx.font = 'bold 28px sans-serif';
    cCtx.fillStyle = 'rgba(30, 20, 10, 0.4)';
    cCtx.fillText('CS:GO DUST-II', 60, 160);
    cCtx.fillText('CARGO #09', 60, 195);

    this.crateTexture = new THREE.CanvasTexture(crateCanvas);

    // 4. Corrugated Shipping Container Texture
    const contCanvas = document.createElement('canvas');
    contCanvas.width = 512;
    contCanvas.height = 512;
    const ctCtx = contCanvas.getContext('2d');
    ctCtx.fillStyle = '#1e4d7a';
    ctCtx.fillRect(0, 0, 512, 512);

    // Corrugation ridges
    for (let x = 0; x < 512; x += 32) {
      ctCtx.fillStyle = 'rgba(0,0,0,0.25)';
      ctCtx.fillRect(x, 0, 8, 512);
      ctCtx.fillStyle = 'rgba(255,255,255,0.12)';
      ctCtx.fillRect(x + 8, 0, 8, 512);
    }
    // Container stencil
    ctCtx.font = 'bold 36px monospace';
    ctCtx.fillStyle = '#f1f5f9';
    ctCtx.fillText('VALVE LOGISTICS', 40, 120);
    ctCtx.font = 'bold 24px monospace';
    ctCtx.fillText('CT-UNIT 4048-A', 40, 160);

    this.containerTexture = new THREE.CanvasTexture(contCanvas);

    // 5. Bombsite "A" mark texture
    const siteCanvas = document.createElement('canvas');
    siteCanvas.width = 256;
    siteCanvas.height = 256;
    const sCtx = siteCanvas.getContext('2d');
    sCtx.clearRect(0, 0, 256, 256);
    sCtx.font = 'bold 140px sans-serif';
    sCtx.fillStyle = '#e11d48';
    sCtx.textAlign = 'center';
    sCtx.textBaseline = 'middle';
    sCtx.fillText('A', 128, 128);
    sCtx.lineWidth = 10;
    sCtx.strokeStyle = '#e11d48';
    sCtx.strokeRect(25, 25, 206, 206);
    this.siteATexture = new THREE.CanvasTexture(siteCanvas);

    // 6. Wall Bump Map (Sandstone brick relief & mortar grooves)
    const wallBumpCanvas = document.createElement('canvas');
    wallBumpCanvas.width = 512;
    wallBumpCanvas.height = 512;
    const wbCtx = wallBumpCanvas.getContext('2d');
    wbCtx.fillStyle = '#808080';
    wbCtx.fillRect(0, 0, 512, 512);

    const wbH = 32;
    const wbW = 64;
    for (let y = 0; y < 512; y += wbH) {
      const row = Math.floor(y / wbH);
      const isOffset = row % 2 !== 0;
      const startX = isOffset ? -wbW / 2 : 0;
      for (let x = startX; x < 512 + wbW; x += wbW) {
        const brickShade = 140 + Math.floor(Math.random() * 30);
        wbCtx.fillStyle = `rgb(${brickShade}, ${brickShade}, ${brickShade})`;
        wbCtx.fillRect(x + 2, y + 2, wbW - 4, wbH - 4);
      }
    }
    // Deep mortar lines in bump
    wbCtx.strokeStyle = '#1a1a1a';
    wbCtx.lineWidth = 4;
    for (let y = 0; y <= 512; y += wbH) {
      wbCtx.beginPath(); wbCtx.moveTo(0, y); wbCtx.lineTo(512, y); wbCtx.stroke();
      const isOffset = Math.floor(y / wbH) % 2 !== 0;
      const startX = isOffset ? wbW / 2 : 0;
      for (let x = startX; x <= 512; x += wbW) {
        wbCtx.beginPath(); wbCtx.moveTo(x, y); wbCtx.lineTo(x, y + wbH); wbCtx.stroke();
      }
    }
    // Surface noise
    for (let i = 0; i < 8000; i++) {
      wbCtx.fillStyle = Math.random() > 0.5 ? '#b8b8b8' : '#505050';
      wbCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
    this.wallBumpMap = new THREE.CanvasTexture(wallBumpCanvas);
    this.wallBumpMap.wrapS = THREE.RepeatWrapping;
    this.wallBumpMap.wrapT = THREE.RepeatWrapping;

    // 7. Iconic Dust II Double Doors (Weathered olive-drab wood + armored steel plates & bolts)
    const doorCanvas = document.createElement('canvas');
    doorCanvas.width = 512;
    doorCanvas.height = 512;
    const dCtx = doorCanvas.getContext('2d');

    // Base olive wood
    dCtx.fillStyle = '#3c4936';
    dCtx.fillRect(0, 0, 512, 512);

    // Vertical weathered wood planks
    const plankW = 64;
    for (let x = 0; x < 512; x += plankW) {
      const woodVar = (Math.sin(x * 0.45) * 0.5 + 0.5) * 18 - 9;
      dCtx.fillStyle = `rgb(${58 + woodVar}, ${72 + woodVar}, ${52 + woodVar})`;
      dCtx.fillRect(x + 2, 0, plankW - 4, 512);

      // Plank grooves
      dCtx.strokeStyle = 'rgba(25, 32, 22, 0.7)';
      dCtx.lineWidth = 3;
      dCtx.beginPath(); dCtx.moveTo(x, 0); dCtx.lineTo(x, 512); dCtx.stroke();

      // Wood grain lines
      dCtx.strokeStyle = 'rgba(20, 28, 18, 0.28)';
      dCtx.lineWidth = 1;
      for (let gx = x + 6; gx < x + plankW - 6; gx += 8) {
        dCtx.beginPath();
        dCtx.moveTo(gx, 0);
        dCtx.bezierCurveTo(gx + 3, 170, gx - 3, 340, gx, 512);
        dCtx.stroke();
      }
    }

    // Heavy iron reinforcement plates (bottom kickplate and middle brace)
    dCtx.fillStyle = '#22282c';
    dCtx.fillRect(16, 410, 480, 85); // bottom kickplate
    dCtx.fillRect(16, 210, 480, 75); // middle brace
    dCtx.fillRect(16, 25, 480, 55);  // top brace

    // Plate bevel borders
    dCtx.strokeStyle = '#475569';
    dCtx.lineWidth = 2;
    dCtx.strokeRect(16, 410, 480, 85);
    dCtx.strokeRect(16, 210, 480, 75);
    dCtx.strokeRect(16, 25, 480, 55);

    // Industrial bolts and studs
    const boltPositions = [
      // Top plate bolts
      [32, 52], [140, 52], [256, 52], [370, 52], [480, 52],
      // Middle plate bolts
      [32, 248], [140, 248], [256, 248], [370, 248], [480, 248],
      // Bottom plate bolts
      [32, 435], [140, 435], [256, 435], [370, 435], [480, 435],
      [32, 475], [140, 475], [256, 475], [370, 475], [480, 475]
    ];
    boltPositions.forEach(([bx, by]) => {
      dCtx.fillStyle = '#94a3b8';
      dCtx.beginPath(); dCtx.arc(bx, by, 5, 0, Math.PI * 2); dCtx.fill();
      dCtx.strokeStyle = '#0f172a';
      dCtx.lineWidth = 1.5;
      dCtx.stroke();
    });

    // Lock latch / door handle
    dCtx.fillStyle = '#1e293b';
    dCtx.fillRect(440, 228, 26, 40);
    dCtx.fillStyle = '#cbd5e1';
    dCtx.beginPath(); dCtx.arc(453, 240, 5, 0, Math.PI * 2); dCtx.fill();

    // Scratches and weathering
    for (let i = 0; i < 4500; i++) {
      dCtx.fillStyle = Math.random() > 0.6 ? 'rgba(20, 25, 18, 0.18)' : 'rgba(200, 220, 180, 0.09)';
      dCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
    this.doorTexture = new THREE.CanvasTexture(doorCanvas);

    // 8. Arabian Bazaar Awning Fabric (Striped terracotta & sand-cream canopy)
    const awningCanvas = document.createElement('canvas');
    awningCanvas.width = 512;
    awningCanvas.height = 512;
    const aCtx = awningCanvas.getContext('2d');

    const stripeW = 64;
    for (let x = 0; x < 512; x += stripeW) {
      const isRed = (x / stripeW) % 2 === 0;
      aCtx.fillStyle = isRed ? '#9e3223' : '#ede2ca';
      aCtx.fillRect(x, 0, stripeW, 512);

      // Subtle fold shadow along edges of stripes
      const foldGrad = aCtx.createLinearGradient(x, 0, x + stripeW, 0);
      foldGrad.addColorStop(0, 'rgba(0,0,0,0.18)');
      foldGrad.addColorStop(0.5, 'rgba(255,255,255,0.08)');
      foldGrad.addColorStop(1, 'rgba(0,0,0,0.22)');
      aCtx.fillStyle = foldGrad;
      aCtx.fillRect(x, 0, stripeW, 512);
    }

    // Fabric weave texture
    for (let y = 0; y < 512; y += 4) {
      aCtx.fillStyle = 'rgba(0,0,0,0.06)';
      aCtx.fillRect(0, y, 512, 1);
    }
    this.awningTexture = new THREE.CanvasTexture(awningCanvas);
    this.awningTexture.wrapS = THREE.RepeatWrapping;
    this.awningTexture.wrapT = THREE.RepeatWrapping;

    // 9. Sandbags / Burlap Jute Texture
    const sandbagCanvas = document.createElement('canvas');
    sandbagCanvas.width = 512;
    sandbagCanvas.height = 512;
    const sbCtx = sandbagCanvas.getContext('2d');

    // Base burlap khaki
    sbCtx.fillStyle = '#bfa57a';
    sbCtx.fillRect(0, 0, 512, 512);

    // Jute coarse weave criss-cross
    for (let x = 0; x < 512; x += 8) {
      sbCtx.fillStyle = (x % 16 === 0) ? 'rgba(120, 95, 60, 0.22)' : 'rgba(240, 225, 195, 0.18)';
      sbCtx.fillRect(x, 0, 4, 512);
    }
    for (let y = 0; y < 512; y += 8) {
      sbCtx.fillStyle = (y % 16 === 0) ? 'rgba(90, 70, 45, 0.25)' : 'rgba(250, 235, 205, 0.15)';
      sbCtx.fillRect(0, y, 512, 4);
    }

    // Double seam stitching lines
    sbCtx.strokeStyle = '#6b5030';
    sbCtx.lineWidth = 3;
    sbCtx.setLineDash([6, 6]);
    sbCtx.strokeRect(18, 18, 476, 476);
    sbCtx.strokeRect(26, 26, 460, 460);
    sbCtx.setLineDash([]);

    // Dirt spots and sand dust
    for (let i = 0; i < 6000; i++) {
      sbCtx.fillStyle = Math.random() > 0.5 ? 'rgba(75, 55, 30, 0.12)' : 'rgba(255, 250, 230, 0.1)';
      sbCtx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
    }
    this.sandbagTexture = new THREE.CanvasTexture(sandbagCanvas);
  }

  _buildLighting() {
    // Ambient light (warm desert sky bounce)
    const hemiLight = new THREE.HemisphereLight(0xffedd5, 0x9a6b4b, 0.75);
    this.scene.add(hemiLight);

    // Sun light (sharp CS:GO style directional shadows)
    const sunLight = new THREE.DirectionalLight(0xfff7ed, 1.35);
    sunLight.position.set(35, 50, 25);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 0.5;
    sunLight.shadow.camera.far = 130;
    sunLight.shadow.camera.left = -45;
    sunLight.shadow.camera.right = 45;
    sunLight.shadow.camera.top = 45;
    sunLight.shadow.camera.bottom = -45;
    sunLight.shadow.bias = -0.0003;
    this.scene.add(sunLight);

    // Warm ambient point lights on archways and bombsite
    const siteLamp = new THREE.PointLight(0xffa142, 1.8, 18);
    siteLamp.position.set(18, 3.8, 18);
    this.scene.add(siteLamp);

    // Industrial hanging lamps with warm pointlights
    const lampFixtureMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.8
    });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffedd5,
      emissive: 0xff9933,
      emissiveIntensity: 2.5,
      roughness: 0.2
    });

    const lampPositions = [
      { x: -5, y: 3.4, z: 5, ceilingY: 4.4, color: 0xffaa55, intensity: 1.6, distance: 16 }, // Long Arch
      { x: 8.5, y: 3.2, z: 10, ceilingY: 4.8, color: 0xff9944, intensity: 1.4, distance: 14 }, // Catwalk / Short A
      { x: -10, y: 3.2, z: -5, ceilingY: 4.6, color: 0xffaa55, intensity: 1.2, distance: 12 } // Long Tunnel
    ];

    lampPositions.forEach(lp => {
      // Cord
      const cordH = Math.max(0.2, lp.ceilingY - lp.y);
      const cordGeo = new THREE.CylinderGeometry(0.015, 0.015, cordH, 6);
      const cord = new THREE.Mesh(cordGeo, lampFixtureMat);
      cord.position.set(lp.x, lp.y + cordH / 2, lp.z);
      this.scene.add(cord);

      // Industrial metal shade / hood
      const shadeGeo = new THREE.CylinderGeometry(0.12, 0.32, 0.18, 12, 1, true);
      const shade = new THREE.Mesh(shadeGeo, lampFixtureMat);
      shade.position.set(lp.x, lp.y, lp.z);
      this.scene.add(shade);

      // Emissive bulb
      const bulbGeo = new THREE.SphereGeometry(0.09, 12, 12);
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(lp.x, lp.y - 0.04, lp.z);
      this.scene.add(bulb);

      // Soft warm PointLight
      const pLight = new THREE.PointLight(lp.color, lp.intensity, lp.distance);
      pLight.position.set(lp.x, lp.y - 0.1, lp.z);
      this.scene.add(pLight);
    });
  }

  _buildSky() {
    // Atmospheric Dust2 sky with gradient dome
    const skyGeo = new THREE.SphereGeometry(250, 32, 16);
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 256;
    skyCanvas.height = 512;
    const sCtx = skyCanvas.getContext('2d');

    const grad = sCtx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#1e3a8a');    // Deep zenith blue
    grad.addColorStop(0.45, '#3b82f6'); // CS sky blue
    grad.addColorStop(0.75, '#93c5fd'); // Soft horizon light
    grad.addColorStop(0.92, '#fde68a'); // Warm dust horizon glow
    grad.addColorStop(1.0, '#fed7aa');  // Desert haze ground

    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 256, 512);

    const skyTex = new THREE.CanvasTexture(skyCanvas);
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      fog: false
    });

    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(skyMesh);

    this.scene.fog = new THREE.FogExp2(0xd6b485, 0.009);
  }

  _addBoxCollider(mesh) {
    mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh);
    this.colliders.push(box);
    this.raycastMeshes.push(mesh);
  }

  _buildMapGeometry() {
    const wallMat = new THREE.MeshStandardMaterial({
      map: this.wallTexture,
      bumpMap: this.wallBumpMap,
      bumpScale: 0.045,
      roughness: 0.82,
      metalness: 0.05
    });

    const groundMat = new THREE.MeshStandardMaterial({
      map: this.groundTexture,
      bumpMap: this.groundBumpMap,
      bumpScale: 0.04,
      roughness: 0.88,
      metalness: 0.02
    });

    const crateMat = new THREE.MeshStandardMaterial({
      map: this.crateTexture,
      roughness: 0.65,
      metalness: 0.25
    });

    const containerMat = new THREE.MeshStandardMaterial({
      map: this.containerTexture,
      roughness: 0.55,
      metalness: 0.45
    });

    const doorMat = new THREE.MeshStandardMaterial({
      map: this.doorTexture,
      roughness: 0.72,
      metalness: 0.35
    });

    const awningMat = new THREE.MeshStandardMaterial({
      map: this.awningTexture,
      roughness: 0.9,
      metalness: 0.05,
      side: THREE.DoubleSide
    });

    const sandbagMat = new THREE.MeshStandardMaterial({
      map: this.sandbagTexture,
      roughness: 0.92,
      metalness: 0.02
    });

    const woodPoleMat = new THREE.MeshStandardMaterial({
      color: 0x5a3d24,
      roughness: 0.85,
      metalness: 0.05
    });

    const palmTrunkMat = new THREE.MeshStandardMaterial({
      color: 0x5e4530,
      roughness: 0.9,
      metalness: 0.05
    });

    const palmFrondMat = new THREE.MeshStandardMaterial({
      color: 0x2e6629,
      roughness: 0.65,
      metalness: 0.05,
      side: THREE.DoubleSide
    });

    const goldDomeMat = new THREE.MeshStandardMaterial({
      color: 0xd4a044,
      roughness: 0.35,
      metalness: 0.75
    });

    const skylineMat = new THREE.MeshStandardMaterial({
      color: 0xc49d6c,
      roughness: 0.85,
      metalness: 0.05
    });

    // 1. Floor (80m x 80m)
    const floorGeo = new THREE.PlaneGeometry(80, 80);
    const floor = new THREE.Mesh(floorGeo, groundMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.raycastMeshes.push(floor);

    // 2. Perimeter Walls (6m high with crenellations)
    const wallH = 6;
    const perimeterWalls = [
      { x: 0, y: wallH / 2, z: -35, w: 70, h: wallH, d: 2 },  // North
      { x: 0, y: wallH / 2, z: 35, w: 70, h: wallH, d: 2 },   // South
      { x: -35, y: wallH / 2, z: 0, w: 2, h: wallH, d: 70 },  // West
      { x: 35, y: wallH / 2, z: 0, w: 2, h: wallH, d: 70 }    // East
    ];

    perimeterWalls.forEach(p => {
      const geo = new THREE.BoxGeometry(p.w, p.h, p.d);
      const mesh = new THREE.Mesh(geo, wallMat);
      mesh.position.set(p.x, p.y, p.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this._addBoxCollider(mesh);
    });

    // 3. Central Divider & Tunnels ("Long" / "Mid" structure)
    // Long wall
    const longWall = new THREE.Mesh(new THREE.BoxGeometry(2, 5.2, 30), wallMat);
    longWall.position.set(-10, 2.6, -10);
    longWall.castShadow = true;
    longWall.receiveShadow = true;
    this.scene.add(longWall);
    this._addBoxCollider(longWall);

    // Archway over Long
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(10, 2.0, 2.4), wallMat);
    archTop.position.set(-5, 4.4, 5);
    archTop.castShadow = true;
    archTop.receiveShadow = true;
    this.scene.add(archTop);
    this._addBoxCollider(archTop);

    const archPillar = new THREE.Mesh(new THREE.BoxGeometry(2, 5.4, 2.4), wallMat);
    archPillar.position.set(0, 2.7, 5);
    archPillar.castShadow = true;
    archPillar.receiveShadow = true;
    this.scene.add(archPillar);
    this._addBoxCollider(archPillar);

    // Mid dividing structure
    const midWall1 = new THREE.Mesh(new THREE.BoxGeometry(18, 5.2, 2.2), wallMat);
    midWall1.position.set(12, 2.6, -8);
    midWall1.castShadow = true;
    midWall1.receiveShadow = true;
    this.scene.add(midWall1);
    this._addBoxCollider(midWall1);

    // 4. Bombsite A Platform (Elevated area at North-East)
    const platH = 1.2;
    const platGeo = new THREE.BoxGeometry(16, platH, 16);
    const platMesh = new THREE.Mesh(platGeo, groundMat);
    platMesh.position.set(18, platH / 2, 18);
    platMesh.castShadow = true;
    platMesh.receiveShadow = true;
    this.scene.add(platMesh);
    this._addBoxCollider(platMesh);

    // Ramp to Bombsite A
    const rampGeo = new THREE.BoxGeometry(4, 0.2, 8);
    const rampMesh = new THREE.Mesh(rampGeo, groundMat);
    rampMesh.position.set(18, 0.6, 6);
    rampMesh.rotation.x = -Math.PI / 10;
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;
    this.scene.add(rampMesh);
    this.raycastMeshes.push(rampMesh);

    // Bombsite A sign on crate
    const siteSignMat = new THREE.MeshBasicMaterial({
      map: this.siteATexture,
      transparent: true
    });
    const siteSign = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), siteSignMat);
    siteSign.position.set(18, 2.6, 21.05);
    this.scene.add(siteSign);

    // 5. Shipping Container
    const contMesh = new THREE.Mesh(new THREE.BoxGeometry(3.5, 3.2, 8), containerMat);
    contMesh.position.set(-18, 1.6, -14);
    contMesh.castShadow = true;
    contMesh.receiveShadow = true;
    this.scene.add(contMesh);
    this._addBoxCollider(contMesh);

    // 6. Tactical Crates (Dust 2 classic box stacks)
    const crates = [
      // Site A boxes
      { x: 18, y: 2.2, z: 20, s: 2 },
      { x: 16, y: 2.2, z: 20, s: 2 },
      { x: 17, y: 3.7, z: 20, s: 1.2 },
      { x: 23, y: 1.8, z: 15, s: 1.5 },

      // Mid cover boxes
      { x: 6, y: 1, z: 12, s: 2 },
      { x: 8, y: 0.75, z: 12, s: 1.5 },
      { x: -2, y: 1, z: -15, s: 2 },

      // Long / Tunnel cover boxes
      { x: -16, y: 1, z: 8, s: 2 },
      { x: -16, y: 0.75, z: 10, s: 1.5 },
      { x: -22, y: 1.25, z: 22, s: 2.5 },
      { x: -22, y: 3, z: 22, s: 1.5 },

      // Base cover
      { x: 2, y: 1, z: -25, s: 2 },
      { x: -18, y: 1, z: -26, s: 2 },
      { x: 24, y: 1, z: -20, s: 2 }
    ];

    crates.forEach(c => {
      const cGeo = new THREE.BoxGeometry(c.s, c.s, c.s);
      const cMesh = new THREE.Mesh(cGeo, crateMat);
      cMesh.position.set(c.x, c.y, c.z);
      cMesh.castShadow = true;
      cMesh.receiveShadow = true;
      this.scene.add(cMesh);
      this._addBoxCollider(cMesh);
    });

    // 7. Pillars & Barrels
    const pillarMat = new THREE.MeshStandardMaterial({
      map: this.wallTexture,
      roughness: 0.8,
      metalness: 0.1
    });
    const pillarPositions = [
      { x: -4, z: -4 },
      { x: 4, z: -4 },
      { x: 4, z: 4 },
      { x: -4, z: 4 }
    ];

    pillarPositions.forEach(pos => {
      const pGeo = new THREE.CylinderGeometry(0.5, 0.5, 4.8, 16);
      const pMesh = new THREE.Mesh(pGeo, pillarMat);
      pMesh.position.set(pos.x, 2.4, pos.z);
      pMesh.castShadow = true;
      pMesh.receiveShadow = true;
      this.scene.add(pMesh);
      this._addBoxCollider(pMesh);
    });

    // 8. Metal Oil & Explosive Barrels
    const barrelRedMat = new THREE.MeshStandardMaterial({
      color: 0xbe123c,
      roughness: 0.4,
      metalness: 0.7
    });
    const barrelYellowMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.4,
      metalness: 0.7
    });

    const barrelPositions = [
      { x: 14, z: 12, mat: barrelRedMat },
      { x: 14.8, z: 12.6, mat: barrelYellowMat },
      { x: -14, z: -10, mat: barrelRedMat },
      { x: 4, z: -22, mat: barrelYellowMat }
    ];

    barrelPositions.forEach(bp => {
      const bGeo = new THREE.CylinderGeometry(0.35, 0.35, 1.1, 16);
      const bMesh = new THREE.Mesh(bGeo, bp.mat);
      bMesh.position.set(bp.x, 0.55, bp.z);
      bMesh.castShadow = true;
      bMesh.receiveShadow = true;
      this.scene.add(bMesh);
      this._addBoxCollider(bMesh);
    });

    // 9. Iconic Dust II Double Doors (Long Doors entrance with tactical gap)
    const doorFrameMat = new THREE.MeshStandardMaterial({
      map: this.wallTexture,
      bumpMap: this.wallBumpMap,
      bumpScale: 0.04,
      roughness: 0.8
    });
    // Left door jamb
    const jambLeft = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.4, 0.6), doorFrameMat);
    jambLeft.position.set(-9.2, 2.2, 5.0);
    jambLeft.castShadow = true; jambLeft.receiveShadow = true;
    this.scene.add(jambLeft);
    this._addBoxCollider(jambLeft);

    // Right door jamb
    const jambRight = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.4, 0.6), doorFrameMat);
    jambRight.position.set(-0.8, 2.2, 5.0);
    jambRight.castShadow = true; jambRight.receiveShadow = true;
    this.scene.add(jambRight);
    this._addBoxCollider(jambRight);

    // Header beam
    const doorHeader = new THREE.Mesh(new THREE.BoxGeometry(8.9, 0.5, 0.6), doorFrameMat);
    doorHeader.position.set(-5.0, 4.2, 5.0);
    doorHeader.castShadow = true; doorHeader.receiveShadow = true;
    this.scene.add(doorHeader);
    this._addBoxCollider(doorHeader);

    // Left Door Leaf (partially open inwards)
    const doorGeo = new THREE.BoxGeometry(3.6, 3.8, 0.16);
    const doorLeft = new THREE.Mesh(doorGeo, doorMat);
    doorLeft.position.set(-7.1, 1.9, 4.8);
    doorLeft.rotation.y = -0.22;
    doorLeft.castShadow = true; doorLeft.receiveShadow = true;
    this.scene.add(doorLeft);
    this._addBoxCollider(doorLeft);

    // Right Door Leaf (partially open leaving tactical peek/shooting slit)
    const doorRight = new THREE.Mesh(doorGeo, doorMat);
    doorRight.position.set(-2.9, 1.9, 4.8);
    doorRight.rotation.y = 0.25;
    doorRight.castShadow = true; doorRight.receiveShadow = true;
    this.scene.add(doorRight);
    this._addBoxCollider(doorRight);

    // 10. Catwalk / Short A (Connecting Mid to Bombsite A)
    // Main elevated catwalk floor (height: 1.2m matching Bombsite A)
    const catwalkGeo = new THREE.BoxGeometry(4.2, 1.2, 9.0);
    const catwalkMesh = new THREE.Mesh(catwalkGeo, groundMat);
    catwalkMesh.position.set(8.5, 0.6, 10.5);
    catwalkMesh.castShadow = true; catwalkMesh.receiveShadow = true;
    this.scene.add(catwalkMesh);
    this._addBoxCollider(catwalkMesh);

    // Catwalk connection to Bombsite A platform
    const catwalkConnGeo = new THREE.BoxGeometry(5.0, 1.2, 4.0);
    const catwalkConnMesh = new THREE.Mesh(catwalkConnGeo, groundMat);
    catwalkConnMesh.position.set(12.5, 0.6, 13.0);
    catwalkConnMesh.castShadow = true; catwalkConnMesh.receiveShadow = true;
    this.scene.add(catwalkConnMesh);
    this._addBoxCollider(catwalkConnMesh);

    // Gentle access ramp from Mid (y: 0 to y: 1.2)
    const cwRampGeo = new THREE.BoxGeometry(4.0, 0.2, 6.0);
    const cwRampMesh = new THREE.Mesh(cwRampGeo, groundMat);
    cwRampMesh.position.set(8.5, 0.6, 3.2);
    cwRampMesh.rotation.x = -Math.PI / 15;
    cwRampMesh.castShadow = true; cwRampMesh.receiveShadow = true;
    this.scene.add(cwRampMesh);
    this.raycastMeshes.push(cwRampMesh);

    // Short A tactical stone parapet along Mid edge
    const parapetGeo = new THREE.BoxGeometry(0.35, 0.85, 9.0);
    const parapetMesh = new THREE.Mesh(parapetGeo, wallMat);
    parapetMesh.position.set(6.25, 1.625, 10.5);
    parapetMesh.castShadow = true; parapetMesh.receiveShadow = true;
    this.scene.add(parapetMesh);
    this._addBoxCollider(parapetMesh);

    // Ramp side curb
    const rampCurbGeo = new THREE.BoxGeometry(0.35, 0.8, 6.0);
    const rampCurbMesh = new THREE.Mesh(rampCurbGeo, wallMat);
    rampCurbMesh.position.set(6.25, 1.0, 3.2);
    rampCurbMesh.rotation.x = -Math.PI / 15;
    rampCurbMesh.castShadow = true; rampCurbMesh.receiveShadow = true;
    this.scene.add(rampCurbMesh);
    this._addBoxCollider(rampCurbMesh);

    // 11. Desert Palm Trees (Procedural segmented trunk & crowning fronds)
    const createPalmTree = (px, pz) => {
      const palmGroup = new THREE.Group();
      palmGroup.position.set(px, 0, pz);

      let curY = 0;
      let leanX = 0;
      let leanZ = 0;
      const segCount = 6;
      const segH = 0.9;
      for (let s = 0; s < segCount; s++) {
        const rBottom = 0.42 - s * 0.025;
        const rTop = 0.39 - s * 0.025;
        const trunkSeg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, segH, 10), palmTrunkMat);
        leanX += (Math.sin(s * 1.2) * 0.04);
        leanZ += (Math.cos(s * 0.8) * 0.05);
        trunkSeg.position.set(leanX, curY + segH / 2, leanZ);
        trunkSeg.rotation.z = Math.sin(s * 0.5) * 0.04;
        trunkSeg.castShadow = true; trunkSeg.receiveShadow = true;
        palmGroup.add(trunkSeg);
        curY += segH;
      }

      // Trunk base collider
      const baseCollider = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 5.2, 8), palmTrunkMat);
      baseCollider.position.set(px + leanX * 0.5, 2.6, pz + leanZ * 0.5);
      baseCollider.visible = false;
      this.scene.add(baseCollider);
      this._addBoxCollider(baseCollider);

      // Crowning Fronds / Palm leaves (Radial fan)
      const frondCount = 14;
      for (let f = 0; f < frondCount; f++) {
        const angle = (f / frondCount) * Math.PI * 2;
        const frondGroup = new THREE.Group();
        frondGroup.position.set(leanX, curY, leanZ);
        frondGroup.rotation.y = angle;

        // Leaf blade (curved down)
        const bladeGeo = new THREE.BoxGeometry(0.45, 0.04, 2.8);
        const bladeMesh = new THREE.Mesh(bladeGeo, palmFrondMat);
        bladeMesh.position.set(0, -0.45, 1.4);
        bladeMesh.rotation.x = -Math.PI / 7 - (f % 3) * 0.08;
        bladeMesh.castShadow = true;
        frondGroup.add(bladeMesh);

        // Leaf tip
        const tipGeo = new THREE.ConeGeometry(0.24, 1.2, 4);
        const tipMesh = new THREE.Mesh(tipGeo, palmFrondMat);
        tipMesh.position.set(0, -0.95, 2.7);
        tipMesh.rotation.x = -Math.PI / 3;
        tipMesh.castShadow = true;
        frondGroup.add(tipMesh);

        palmGroup.add(frondGroup);
      }

      this.scene.add(palmGroup);
    };

    createPalmTree(8, -26);  // Palm 1: CT Courtyard / South open area
    createPalmTree(28, 2);   // Palm 2: East Courtyard / near A access

    // 12. Arabian Bazaar Awning (Over Archway entrance)
    const awningGroup = new THREE.Group();
    awningGroup.position.set(-5.0, 3.6, 3.8);

    // Support wooden beams
    const beam1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.2), woodPoleMat);
    beam1.position.set(-3.8, 0.2, 1.0);
    awningGroup.add(beam1);

    const beam2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.2), woodPoleMat);
    beam2.position.set(3.8, 0.2, 1.0);
    awningGroup.add(beam2);

    // Diagonal strut braces
    const strut1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.4), woodPoleMat);
    strut1.position.set(-3.8, -0.3, 0.7);
    strut1.rotation.x = Math.PI / 4;
    awningGroup.add(strut1);

    const strut2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.4), woodPoleMat);
    strut2.position.set(3.8, -0.3, 0.7);
    strut2.rotation.x = Math.PI / 4;
    awningGroup.add(strut2);

    // Slanted fabric canopy
    const canvasGeo = new THREE.PlaneGeometry(8.2, 2.4);
    const canvasMesh = new THREE.Mesh(canvasGeo, awningMat);
    canvasMesh.position.set(0, 0.15, 1.1);
    canvasMesh.rotation.x = Math.PI * 0.16;
    canvasMesh.castShadow = true; canvasMesh.receiveShadow = true;
    awningGroup.add(canvasMesh);

    // Decorative valance frill
    const valanceGeo = new THREE.PlaneGeometry(8.2, 0.35);
    const valanceMesh = new THREE.Mesh(valanceGeo, awningMat);
    valanceMesh.position.set(0, -0.22, 2.2);
    valanceMesh.rotation.x = 0;
    valanceMesh.castShadow = true;
    awningGroup.add(valanceMesh);

    this.scene.add(awningGroup);
    this.raycastMeshes.push(canvasMesh);

    // 13. Tactical Sandbag Barricades (Crouch cover)
    const createSandbagBarricade = (bx, by, bz, rotY = 0) => {
      const bagGeo = new THREE.BoxGeometry(0.85, 0.26, 0.44);
      const group = new THREE.Group();
      group.position.set(bx, by, bz);
      group.rotation.y = rotY;

      // Layer 1 (Bottom 3 bags)
      [-0.8, 0, 0.8].forEach(xOff => {
        const bag = new THREE.Mesh(bagGeo, sandbagMat);
        bag.position.set(xOff, 0.13, 0);
        bag.rotation.y = (Math.random() - 0.5) * 0.08;
        bag.castShadow = true; bag.receiveShadow = true;
        group.add(bag);
      });

      // Layer 2 (Middle 2 bags)
      [-0.4, 0.4].forEach(xOff => {
        const bag = new THREE.Mesh(bagGeo, sandbagMat);
        bag.position.set(xOff, 0.38, 0);
        bag.rotation.y = (Math.random() - 0.5) * 0.08;
        bag.castShadow = true; bag.receiveShadow = true;
        group.add(bag);
      });

      // Layer 3 (Top 2 bags staggered)
      [-0.2, 0.2].forEach(xOff => {
        const bag = new THREE.Mesh(bagGeo, sandbagMat);
        bag.position.set(xOff, 0.62, 0);
        bag.castShadow = true; bag.receiveShadow = true;
        group.add(bag);
      });

      // Combined solid collider
      const colGeo = new THREE.BoxGeometry(2.6, 0.8, 0.55);
      const colMesh = new THREE.Mesh(colGeo, sandbagMat);
      colMesh.position.set(0, 0.4, 0);
      colMesh.visible = false;
      group.add(colMesh);

      this.scene.add(group);
      this._addBoxCollider(colMesh);
    };

    createSandbagBarricade(8.5, 1.2, 12.0, 0);            // Catwalk cover
    createSandbagBarricade(-8.5, 0, 11.5, Math.PI * 0.1); // Long Doors exterior cover
    createSandbagBarricade(22.0, 1.2, 14.5, -Math.PI * 0.2); // Bombsite A defensive bunker

    // 14. Distant Moroccan Skyline (Minaret & Grand Dome rising beyond North Wall)
    // Tower 1: Sandstone Minaret with Balcony and Golden Spire
    const minaretBase = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.4, 6.0, 8), skylineMat);
    minaretBase.position.set(-18, 3.0, -48);
    this.scene.add(minaretBase);

    const minaretShaft = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.9, 10.0, 8), skylineMat);
    minaretShaft.position.set(-18, 11.0, -48);
    this.scene.add(minaretShaft);

    // Muezzin Balcony gallery
    const minaretBalcony = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 1.7, 0.8, 8), skylineMat);
    minaretBalcony.position.set(-18, 16.4, -48);
    this.scene.add(minaretBalcony);

    // Upper lantern
    const minaretLantern = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 3.0, 8), skylineMat);
    minaretLantern.position.set(-18, 18.2, -48);
    this.scene.add(minaretLantern);

    // Golden conical pinnacle
    const minaretCone = new THREE.Mesh(new THREE.ConeGeometry(1.3, 3.5, 8), goldDomeMat);
    minaretCone.position.set(-18, 21.2, -48);
    this.scene.add(minaretCone);

    // Finial spire tip
    const finialGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6);
    const finialMesh = new THREE.Mesh(finialGeo, goldDomeMat);
    finialMesh.position.set(-18, 23.4, -48);
    this.scene.add(finialMesh);

    // Structure 2: Grand Mosque Sandstone Pavilion & Golden Dome
    const mosqueBase = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 10), skylineMat);
    mosqueBase.position.set(14, 4.0, -50);
    this.scene.add(mosqueBase);

    // Arch decorative indentations on mosque wall
    const archIndentMat = new THREE.MeshStandardMaterial({ color: 0x8b6540, roughness: 0.9 });
    for (let ax = -3.5; ax <= 3.5; ax += 3.5) {
      const archIndent = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.5, 0.4), archIndentMat);
      archIndent.position.set(14 + ax, 5.0, -44.8);
      this.scene.add(archIndent);
    }

    // Great Hemisphere Golden Dome
    const domeGeo = new THREE.SphereGeometry(4.8, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const domeMesh = new THREE.Mesh(domeGeo, goldDomeMat);
    domeMesh.position.set(14, 8.0, -50);
    this.scene.add(domeMesh);

    // Dome crown spire
    const domeSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.25, 2.5, 8), goldDomeMat);
    domeSpire.position.set(14, 13.8, -50);
    this.scene.add(domeSpire);
  }

  _setupWaypoints() {
    this.waypoints = [
      new THREE.Vector3(18, 1.2, 18),    // Bombsite A
      new THREE.Vector3(18, 0, 5),       // A Ramp
      new THREE.Vector3(8.5, 1.2, 13),   // Catwalk High (Near Site A)
      new THREE.Vector3(8.5, 1.2, 9),    // Catwalk Mid (Overlook)
      new THREE.Vector3(8.5, 0.6, 3),    // Catwalk Access Ramp
      new THREE.Vector3(5, 0, 15),       // Mid Upper
      new THREE.Vector3(0, 0, 0),        // Mid Center
      new THREE.Vector3(-5, 0, 4.8),     // Double Doors Gap
      new THREE.Vector3(-8.5, 0, 11),    // Long Sandbags
      new THREE.Vector3(-15, 0, 15),     // Long Doors Exit
      new THREE.Vector3(-18, 0, -5),     // Long Corridor
      new THREE.Vector3(-18, 0, -22),    // T Spawn approach
      new THREE.Vector3(0, 0, -24),      // CT Spawn
      new THREE.Vector3(8, 0, -25),      // CT Palm Courtyard
      new THREE.Vector3(20, 0, -15),     // B-Connect
      new THREE.Vector3(10, 0, -5)       // Mid to A connector
    ];
  }
}
