import * as THREE from 'three';
import { PROJECTOR_LENS_POS, SCREEN_CENTER } from './vaultEnvironment';

export interface VolumetricAtmosphereOptions {
  dustCount: number;
  dualVolumetricCone: boolean;
}

export interface VolumetricAtmosphereHandles {
  setBeamColor: (color: THREE.Color, intensity: number) => void;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

const VOLUMETRIC_VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

// Lightweight trig-based haze (no expensive multi-octave hash noise per pixel for Intel UHD fill-rate)
const VOLUMETRIC_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    // Fade out well before hitting the cinema screen (vUv.y = 0 at screen, 1 at projector lens)
    // so the beam never washes out screen blacks or causes milky glare!
    float axial = smoothstep(0.08, 0.44, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
    float distanceFade = mix(0.18, 1.0, pow(vUv.y, 1.15));

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndotv = abs(dot(normalize(vNormalWorld), viewDir));
    float edgeSoftness = pow(ndotv, 1.55);

    float wave = 0.5 + 0.5 * sin(vUv.x * 25.1327 + uTime * 0.45 + sin(vUv.y * 9.0 - uTime * 0.7));
    float dustHaze = 0.74 + 0.26 * wave;

    float alpha = axial * distanceFade * edgeSoftness * dustHaze * uIntensity;
    gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.16));
  }
`;

export function createVolumetricAtmosphere(
  scene: THREE.Scene,
  dustSpriteMap: THREE.CanvasTexture,
  options: VolumetricAtmosphereOptions = { dustCount: 240, dualVolumetricCone: false },
): VolumetricAtmosphereHandles {
  const beamStart = PROJECTOR_LENS_POS.clone();
  const beamEnd = SCREEN_CENTER.clone().add(new THREE.Vector3(0, 0, 0.2));
  const beamLength = beamStart.distanceTo(beamEnd);
  const midpoint = new THREE.Vector3().addVectors(beamStart, beamEnd).multiplyScalar(0.5);
  const upDir = new THREE.Vector3().subVectors(beamStart, beamEnd).normalize();

  // FrontSide cuts fragment overdraw in half compared to DoubleSide!
  const outerConeGeo = new THREE.CylinderGeometry(0.24, 5.5, beamLength, 24, 1, true);
  const outerBeamMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0x9fb8d8) },
      uIntensity: { value: 0.28 },
      uTime: { value: 0 },
    },
    vertexShader: VOLUMETRIC_VERTEX_SHADER,
    fragmentShader: VOLUMETRIC_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  const outerBeamMesh = new THREE.Mesh(outerConeGeo, outerBeamMat);
  outerBeamMesh.position.copy(midpoint);
  outerBeamMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), upDir);
  outerBeamMesh.scale.set(1.06, 1.0, 0.66);
  outerBeamMesh.renderOrder = 2;
  scene.add(outerBeamMesh);

  let innerConeGeo: THREE.CylinderGeometry | null = null;
  let innerBeamMat: THREE.ShaderMaterial | null = null;
  let innerBeamMesh: THREE.Mesh | null = null;

  if (options.dualVolumetricCone) {
    innerConeGeo = new THREE.CylinderGeometry(0.14, 3.4, beamLength, 20, 1, true);
    innerBeamMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xcbdcf0) },
        uIntensity: { value: 0.18 },
        uTime: { value: 0 },
      },
      vertexShader: VOLUMETRIC_VERTEX_SHADER,
      fragmentShader: VOLUMETRIC_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    });
    innerBeamMesh = new THREE.Mesh(innerConeGeo, innerBeamMat);
    innerBeamMesh.position.copy(midpoint);
    innerBeamMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), upDir);
    innerBeamMesh.scale.set(1.05, 1.0, 0.62);
    innerBeamMesh.renderOrder = 2;
    scene.add(innerBeamMesh);
  }

  // Floating Ambient Cinema Dust Motes (sized to active GPU tier)
  const dustCount = Math.max(80, options.dustCount);
  const positions = new Float32Array(dustCount * 3);
  const velocities = new Float32Array(dustCount * 3);
  const phases = new Float32Array(dustCount);
  const beamShare = Math.floor(dustCount * 0.65);

  for (let i = 0; i < dustCount; i++) {
    if (i < beamShare) {
      const t = Math.random();
      const spreadX = 0.4 + (1 - t) * 4.9;
      const spreadY = 0.35 + (1 - t) * 2.4;
      positions[i * 3 + 0] = (Math.random() - 0.5) * 2 * spreadX;
      positions[i * 3 + 1] = THREE.MathUtils.lerp(3.5, 5.1, t) + (Math.random() - 0.5) * spreadY;
      positions[i * 3 + 2] = THREE.MathUtils.lerp(-10.8, 7.8, t);
    } else {
      positions[i * 3 + 0] = (Math.random() - 0.5) * 14.0;
      positions[i * 3 + 1] = 0.6 + Math.random() * 6.2;
      positions[i * 3 + 2] = -10.5 + Math.random() * 19.5;
    }

    velocities[i * 3 + 0] = (Math.random() - 0.5) * 0.06;
    velocities[i * 3 + 1] = 0.02 + Math.random() * 0.045;
    velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.06;
    phases[i] = Math.random() * Math.PI * 2;
  }

  const dustGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  dustGeo.setAttribute('position', posAttr);

  const dustMat = new THREE.PointsMaterial({
    color: new THREE.Color(0xdbeafe),
    map: dustSpriteMap,
    size: 0.068,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  dustPoints.renderOrder = 3;
  scene.add(dustPoints);

  const _whiteTint = new THREE.Color(0xffffff);

  const setBeamColor = (color: THREE.Color, intensity: number) => {
    outerBeamMat.uniforms.uColor.value.copy(color);
    const boost = options.dualVolumetricCone ? 1.0 : 1.18;
    outerBeamMat.uniforms.uIntensity.value = THREE.MathUtils.clamp(
      (0.075 + intensity * 0.095) * boost,
      0.06,
      0.16,
    );
    if (innerBeamMat) {
      innerBeamMat.uniforms.uColor.value.copy(color).lerp(_whiteTint, 0.2);
      innerBeamMat.uniforms.uIntensity.value = THREE.MathUtils.clamp(
        0.045 + intensity * 0.065,
        0.04,
        0.11,
      );
    }
    dustMat.color.copy(color).lerp(_whiteTint, 0.35);
    dustMat.opacity = THREE.MathUtils.clamp(0.2 + intensity * 0.16, 0.18, 0.38);
  };

  let dustAccumDt = 0;
  const update = (dt: number, elapsed: number) => {
    outerBeamMat.uniforms.uTime.value = elapsed;
    if (innerBeamMat) innerBeamMat.uniforms.uTime.value = elapsed * 1.25;

    // Update dust buffer at ~30Hz (silky smooth slow drift, half the VBO upload bandwidth!)
    dustAccumDt += dt;
    if (dustAccumDt < 0.032) return;
    const step = dustAccumDt;
    dustAccumDt = 0;

    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < dustCount; i++) {
      const idx = i * 3;
      const ph = phases[i];
      arr[idx + 0] += (velocities[idx + 0] + Math.sin(elapsed * 0.35 + ph) * 0.025) * step;
      arr[idx + 1] += velocities[idx + 1] * step;
      arr[idx + 2] += (velocities[idx + 2] + Math.cos(elapsed * 0.28 + ph) * 0.025) * step;

      if (arr[idx + 1] > 7.0) arr[idx + 1] = 0.55;
      if (arr[idx + 0] > 7.2) arr[idx + 0] = -7.2;
      if (arr[idx + 0] < -7.2) arr[idx + 0] = 7.2;
      if (arr[idx + 2] > 9.8) arr[idx + 2] = -10.8;
      if (arr[idx + 2] < -10.8) arr[idx + 2] = 9.8;
    }
    posAttr.needsUpdate = true;
  };

  return {
    setBeamColor,
    update,
    dispose: () => {
      scene.remove(outerBeamMesh);
      outerConeGeo.dispose();
      outerBeamMat.dispose();
      if (innerBeamMesh) scene.remove(innerBeamMesh);
      if (innerConeGeo) innerConeGeo.dispose();
      if (innerBeamMat) innerBeamMat.dispose();
      scene.remove(dustPoints);
      dustGeo.dispose();
      dustMat.dispose();
    },
  };
}
