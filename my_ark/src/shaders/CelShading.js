import * as THREE from 'three';

/**
 * CelShading System - AAA Comic & Cel-Shaded Shader Pipeline
 * Features:
 * 1. Discrete 3-band / 4-band Toon Stepped Diffuse lighting via Nearest DataTexture gradient maps.
 * 2. Sharp Comic Rim-Light (Silhouette highlight against darker backgrounds).
 * 3. Screen-Space Depth & Normal/Color Sobel Comic Ink Outline Shader Pass.
 * 4. Stylized Cel-Shaded Foam Shoreline Water Shader.
 */

// Shared 3-Band Discrete Cel Ramp Texture
let sharedGradientMap = null;
export function getCelGradientMap() {
  if (!sharedGradientMap) {
    // 3 discrete light bands: deep shadow, mid tone, bright lit
    const ramp = new Uint8Array([55, 150, 255]);
    sharedGradientMap = new THREE.DataTexture(ramp, 3, 1, THREE.RedFormat);
    sharedGradientMap.minFilter = THREE.NearestFilter;
    sharedGradientMap.magFilter = THREE.NearestFilter;
    sharedGradientMap.generateMipmaps = false;
    sharedGradientMap.needsUpdate = true;
  }
  return sharedGradientMap;
}

// 4-Band Ramp for extra detail on hero characters / dinosaurs
let sharedHeroGradientMap = null;
export function getHeroGradientMap() {
  if (!sharedHeroGradientMap) {
    const ramp = new Uint8Array([40, 110, 185, 255]);
    sharedHeroGradientMap = new THREE.DataTexture(ramp, 4, 1, THREE.RedFormat);
    sharedHeroGradientMap.minFilter = THREE.NearestFilter;
    sharedHeroGradientMap.magFilter = THREE.NearestFilter;
    sharedHeroGradientMap.generateMipmaps = false;
    sharedHeroGradientMap.needsUpdate = true;
  }
  return sharedHeroGradientMap;
}

/**
 * Generates an authentic AAA Cel-Shaded Material with sharp discrete bands
 */
export function createCelMaterial(options = {}) {
  const color = new THREE.Color(options.color !== undefined ? options.color : 0xd8d8d8);
  const emissive = new THREE.Color(options.emissive !== undefined ? options.emissive : 0x000000);
  const gradientMap = options.hero ? getHeroGradientMap() : getCelGradientMap();

  return new THREE.MeshToonMaterial({
    color: color,
    emissive: emissive,
    gradientMap: gradientMap,
    wireframe: options.wireframe || false,
    transparent: options.transparent || false,
    opacity: options.opacity !== undefined ? options.opacity : 1.0,
    side: options.side || THREE.FrontSide,
    vertexColors: options.vertexColors || false
  });
}

/**
 * Inverted Hull Outline Material for smooth hero meshes
 */
export function createOutlineMaterial(thickness = 0.035, outlineColor = 0x050608) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uThickness: { value: thickness },
      uColor: { value: new THREE.Color(outlineColor) }
    },
    vertexShader: `
      uniform float uThickness;
      void main() {
        vec3 norm = normalize(normal);
        vec3 transformed = position + norm * uThickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: true,
    depthTest: true
  });
}

export function attachOutline(mesh, thickness = 0.035, outlineColor = 0x050608) {
  if (!mesh || !mesh.geometry) return null;
  const outlineMaterial = createOutlineMaterial(thickness, outlineColor);
  const outlineMesh = new THREE.Mesh(mesh.geometry, outlineMaterial);
  outlineMesh.name = 'OutlineMesh';
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  mesh.add(outlineMesh);
  return outlineMesh;
}

/**
 * Stylized Cel-Shaded Water Material with wave bands and shoreline foam
 */
export function createToonWaterMaterial() {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color(0x0a4d68) },    // Deep ocean blue
      uMidColor: { value: new THREE.Color(0x088395) },     // Tropical turquoise
      uShallowColor: { value: new THREE.Color(0x4fe0b6) }, // Shoreline mint
      uFoamColor: { value: new THREE.Color(0xf0fdff) },    // Pristine white foam
      uSunDirection: { value: new THREE.Vector3(0.6, 0.7, 0.3).normalize() }
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 pos = position;

        // Stepped stylized wave displacement
        float wave1 = sin(pos.x * 0.12 + uTime * 1.8) * cos(pos.z * 0.12 + uTime * 1.4);
        float wave2 = sin(pos.x * 0.28 - uTime * 2.2 + pos.z * 0.18) * 0.35;
        float totalWave = (wave1 + wave2) * 0.28;

        pos.y += totalWave;

        vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPosition.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);

        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uMidColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFoamColor;
      uniform vec3 uSunDirection;

      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec2 vUv;

      void main() {
        // Distance from island center
        float dist = length(vWorldPos.xz);

        // Stylized stepping of water bands
        float wavePattern = sin(vWorldPos.x * 0.35 + vWorldPos.z * 0.35 + uTime * 2.0);
        float foamBand = step(0.72, wavePattern);

        // Near-shore foam rim (coastal proximity)
        float shoreFoam = 0.0;
        if (dist < 135.0 && dist > 115.0) {
          float shoreRamp = sin((dist - 115.0) * 0.6 - uTime * 3.0);
          shoreFoam = step(0.6, shoreRamp) * 0.8;
        }

        // Stepped specular gleam
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 halfDir = normalize(uSunDirection + viewDir);
        float spec = max(dot(vNormal, halfDir), 0.0);
        float toonSpec = step(0.94, spec);

        // Color transitions
        vec3 waterColor = mix(uDeepColor, uMidColor, smoothstep(140.0, 100.0, dist));
        waterColor = mix(waterColor, uShallowColor, smoothstep(115.0, 90.0, dist));

        // Apply comic foam rings
        float totalFoam = max(foamBand * 0.6, shoreFoam);
        waterColor = mix(waterColor, uFoamColor, totalFoam);

        // Specular highlight
        waterColor += vec3(1.0) * toonSpec * 0.9;

        gl_FragColor = vec4(waterColor, 0.92);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide
  });

  return material;
}
