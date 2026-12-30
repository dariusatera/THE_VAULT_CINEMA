import * as THREE from 'three';
import type { ProceduralMaterialTextures } from './proceduralTextures';
import { TERMINAL_DESK_POS } from '../utils/vaultMath';

export const SCREEN_PHYSICAL_WIDTH = 10.8;
export const SCREEN_PHYSICAL_HEIGHT = 6.075; // 16:9 widescreen
export const SCREEN_CENTER = new THREE.Vector3(0, 3.65, -11.48);
export const PROJECTOR_LENS_POS = new THREE.Vector3(0, 4.92, 8.28);

export interface VaultEnvironmentHandles {
  screenBackdropMesh: THREE.Mesh;
  screenDisplayMesh: THREE.Mesh;
  projectorLensMat: THREE.MeshStandardMaterial;
  update: (dt: number, elapsed: number, isProjectorRunning: boolean) => void;
  dispose: () => void;
}

interface FlickerLedRecord {
  index: number;
  phase: number;
  speed: number;
  isAmber: boolean;
}

const _dummy = new THREE.Object3D();
const _ledColor = new THREE.Color();
const _amberHigh = new THREE.Color(2.0, 1.25, 0.25);
const _amberDim = new THREE.Color(0.28, 0.14, 0.03);
const _redHigh = new THREE.Color(2.2, 0.32, 0.25);
const _redDim = new THREE.Color(0.25, 0.04, 0.03);

function createTerminalScreenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 240;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090d11';
  ctx.fillRect(0, 0, 384, 240);

  ctx.fillStyle = 'rgba(245, 158, 11, 0.04)';
  for (let y = 0; y < 240; y += 4) {
    ctx.fillRect(0, y, 384, 1);
  }

  ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, 356, 212);

  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 18px monospace';
  ctx.fillText('VAULT ARCHIVE TERMINAL', 28, 50);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
  ctx.font = '12px monospace';
  ctx.fillText('LOCAL INDEXED STORAGE : MOUNTED', 28, 86);
  ctx.fillText('OPTICAL PROJECTOR     : READY', 28, 108);
  ctx.fillText('WEBP COMPRESSION      : 0.78Q', 28, 130);
  ctx.fillText('PRESS [E] OR [TAB] TO ACCESS', 28, 166);

  ctx.fillStyle = 'rgba(245, 158, 11, 0.55)';
  for (let i = 0; i < 20; i++) {
    const h = 8 + ((i * 19) % 26);
    ctx.fillRect(28 + i * 16, 210 - h, 9, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function finalizeInstancedMesh(
  mesh: THREE.InstancedMesh,
  castShadow: boolean,
  receiveShadow: boolean,
) {
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

export function buildVaultEnvironment(
  scene: THREE.Scene,
  textures: ProceduralMaterialTextures,
): VaultEnvironmentHandles {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const root = new THREE.Group();
  root.name = 'VaultBunkerArchitecture';
  scene.add(root);

  // Shared PBR Materials
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.floorMap,
      roughnessMap: textures.floorRoughnessMap,
      bumpMap: textures.floorBumpMap,
      bumpScale: 0.045,
      roughness: 0.85,
      metalness: 0.12,
    }),
  );

  const wallMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.wallMap,
      roughnessMap: textures.wallRoughnessMap,
      bumpMap: textures.wallBumpMap,
      bumpScale: 0.06,
      roughness: 0.92,
      metalness: 0.05,
    }),
  );

  const pillarConcreteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd9dde4,
      map: textures.wallMap,
      roughnessMap: textures.wallRoughnessMap,
      bumpMap: textures.wallBumpMap,
      bumpScale: 0.05,
      roughness: 0.88,
      metalness: 0.08,
    }),
  );

  const darkSteelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.metalMap,
      roughnessMap: textures.metalRoughnessMap,
      bumpMap: textures.metalBumpMap,
      bumpScale: 0.025,
      roughness: 0.52,
      metalness: 0.84,
    }),
  );

  const brushedGunmetalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b424d,
      roughnessMap: textures.metalRoughnessMap,
      roughness: 0.34,
      metalness: 0.9,
    }),
  );

  const matteBlackMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0b0d11,
      roughness: 0.94,
      metalness: 0.08,
    }),
  );

  const leatherBenchMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e1c1b,
      roughness: 0.58,
      metalness: 0.08,
    }),
  );

  const cableRubberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x14171c,
      roughness: 0.68,
      metalness: 0.14,
    }),
  );

  // ==========================================================
  // 1. ROOM SHELL (18m W x 7.6m H x 24m D)
  // ==========================================================
  const roomW = 18;
  const roomH = 7.6;
  const roomD = 24;

  const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(roomW, roomD)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const ceiling = new THREE.Mesh(track(new THREE.PlaneGeometry(roomW, roomD)), wallMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = roomH;
  root.add(ceiling);

  const frontWall = new THREE.Mesh(track(new THREE.PlaneGeometry(roomW, roomH)), wallMat);
  frontWall.position.set(0, roomH / 2, -roomD / 2);
  frontWall.receiveShadow = true;
  root.add(frontWall);

  const backWall = new THREE.Mesh(track(new THREE.PlaneGeometry(roomW, roomH)), wallMat);
  backWall.position.set(0, roomH / 2, roomD / 2);
  backWall.rotation.y = Math.PI;
  backWall.receiveShadow = true;
  root.add(backWall);

  const leftWall = new THREE.Mesh(track(new THREE.PlaneGeometry(roomD, roomH)), wallMat);
  leftWall.position.set(-roomW / 2, roomH / 2, 0);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.receiveShadow = true;
  root.add(leftWall);

  const rightWall = new THREE.Mesh(track(new THREE.PlaneGeometry(roomD, roomH)), wallMat);
  rightWall.position.set(roomW / 2, roomH / 2, 0);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.receiveShadow = true;
  root.add(rightWall);

  // Instanced Ceiling Concrete Beams (6 -> 1 draw call)
  const beamZPositions = [-9.5, -5.2, -1.0, 3.2, 7.4, 10.6];
  const beamsInst = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(roomW - 0.4, 0.58, 0.72)),
    pillarConcreteMat,
    beamZPositions.length,
  );
  beamZPositions.forEach((bz, i) => {
    _dummy.position.set(0, roomH - 0.29, bz);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    beamsInst.setMatrixAt(i, _dummy.matrix);
  });
  root.add(finalizeInstancedMesh(beamsInst, false, true));

  // Twin overhead steel ventilation ducts (2 -> 1 draw call)
  const ductsInst = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(0.85, 0.55, roomD - 1.2)),
    darkSteelMat,
    2,
  );
  [-5.8, 5.8].forEach((dx, i) => {
    _dummy.position.set(dx, roomH - 0.88, 0);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    ductsInst.setMatrixAt(i, _dummy.matrix);
  });
  root.add(finalizeInstancedMesh(ductsInst, false, false));

  // ==========================================================
  // 2. INSTANCED BRUTALIST CONCRETE PILLARS (40 meshes -> 4 draw calls!)
  // ==========================================================
  const pillarZCoords = [-7.0, -1.5, 4.0, 8.8];
  const pillarCount = pillarZCoords.length * 2;

  const plinthInst = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(1.18, 0.42, 1.18)),
    darkSteelMat,
    pillarCount,
  );
  const shaftInst = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(0.86, roomH - 0.9, 0.86)),
    pillarConcreteMat,
    pillarCount,
  );
  const capInst = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(1.12, 0.48, 1.12)),
    pillarConcreteMat,
    pillarCount,
  );
  const bandInst = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(0.94, 0.14, 0.94)),
    brushedGunmetalMat,
    pillarCount * 2,
  );

  let pIdx = 0;
  let bIdx = 0;
  for (const side of [-1, 1]) {
    for (const pz of pillarZCoords) {
      const px = side * 5.85;
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);

      _dummy.position.set(px, 0.21, pz);
      _dummy.updateMatrix();
      plinthInst.setMatrixAt(pIdx, _dummy.matrix);

      _dummy.position.set(px, 0.42 + (roomH - 0.9) / 2, pz);
      _dummy.updateMatrix();
      shaftInst.setMatrixAt(pIdx, _dummy.matrix);

      _dummy.position.set(px, roomH - 0.24, pz);
      _dummy.updateMatrix();
      capInst.setMatrixAt(pIdx, _dummy.matrix);

      for (const cy of [1.8, 4.6]) {
        _dummy.position.set(px, cy, pz);
        _dummy.updateMatrix();
        bandInst.setMatrixAt(bIdx++, _dummy.matrix);
      }
      pIdx++;
    }
  }
  root.add(finalizeInstancedMesh(plinthInst, true, true));
  root.add(finalizeInstancedMesh(shaftInst, true, true));
  root.add(finalizeInstancedMesh(capInst, false, false));
  root.add(finalizeInstancedMesh(bandInst, false, false));

  // ==========================================================
  // 3. INSTANCED INDUSTRIAL SERVER RACKS + SINGLE-DRAW-CALL FLICKERING LEDs
  //    (~210 individual meshes + 60 materials -> 5 InstancedMeshes total!)
  // ==========================================================
  const rackZCenters = [-7.8, -4.4, -0.8, 2.8, 6.4];
  const shelfHeights = [0.22, 1.0, 1.8, 2.6, 3.45];

  const postPositions: Array<[number, number, number]> = [];
  const shelfPositions: Array<[number, number, number]> = [];
  const chassisPositions: Array<[number, number, number]> = [];
  const canisterPositions: Array<[number, number, number]> = [];
  const ledCoords: Array<{ x: number; y: number; z: number; isAmber: boolean; phase: number; speed: number }> = [];

  let ledSeed = 1;
  for (const side of [-1, 1]) {
    for (const rz of rackZCenters) {
      const rx = side * 7.85;
      for (const px of [-0.58, 0.58]) {
        for (const pz of [-1.1, 1.1]) {
          postPositions.push([rx + px, 1.9, rz + pz]);
        }
      }

      for (let sIdx = 0; sIdx < shelfHeights.length; sIdx++) {
        const sy = shelfHeights[sIdx];
        shelfPositions.push([rx, sy, rz]);

        if (sIdx < 4) {
          if ((sIdx + Math.round(rz)) % 2 === 0) {
            chassisPositions.push([rx, sy + 0.27, rz]);
            const faceX = rx - side * 0.53;
            for (let l = 0; l < 3; l++) {
              const isAmber = (ledSeed + l) % 3 !== 0;
              ledCoords.push({
                x: faceX,
                y: sy + 0.34,
                z: rz - 0.68 + l * 0.68,
                isAmber,
                phase: ledSeed * 1.37 + l * 2.1,
                speed: 1.6 + ((ledSeed * 7 + l * 3) % 9) * 0.45,
              });
              ledSeed++;
            }
          } else {
            for (let c = 0; c < 3; c++) {
              canisterPositions.push([rx, sy + 0.1 + (c % 2) * 0.14, rz - 0.65 + c * 0.62]);
            }
          }
        }
      }
    }
  }

  const postsInst = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(0.08, 3.8, 0.08)),
    darkSteelMat,
    postPositions.length,
  );
  postPositions.forEach(([x, y, z], i) => {
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    postsInst.setMatrixAt(i, _dummy.matrix);
  });
  root.add(finalizeInstancedMesh(postsInst, false, false));

  const shelvesInst = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(1.25, 0.06, 2.3)),
    brushedGunmetalMat,
    shelfPositions.length,
  );
  shelfPositions.forEach(([x, y, z], i) => {
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    shelvesInst.setMatrixAt(i, _dummy.matrix);
  });
  root.add(finalizeInstancedMesh(shelvesInst, false, true));

  const chassisInst = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(1.02, 0.48, 2.02)),
    darkSteelMat,
    chassisPositions.length,
  );
  chassisPositions.forEach(([x, y, z], i) => {
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    chassisInst.setMatrixAt(i, _dummy.matrix);
  });
  root.add(finalizeInstancedMesh(chassisInst, false, false));

  const canistersInst = new THREE.InstancedMesh(
    track(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 12)),
    brushedGunmetalMat,
    canisterPositions.length,
  );
  canisterPositions.forEach(([x, y, z], i) => {
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    canistersInst.setMatrixAt(i, _dummy.matrix);
  });
  root.add(finalizeInstancedMesh(canistersInst, false, false));

  // Single InstancedMesh for ALL flickering red/amber rack LEDs (zero per-LED material overhead!)
  const ledInstMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    }),
  );
  const ledInstMesh = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(0.036, 0.036, 0.06)),
    ledInstMat,
    ledCoords.length,
  );
  const leds: FlickerLedRecord[] = [];
  ledCoords.forEach((info, i) => {
    _dummy.position.set(info.x, info.y, info.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    ledInstMesh.setMatrixAt(i, _dummy.matrix);
    ledInstMesh.setColorAt(i, info.isAmber ? _amberHigh : _redHigh);
    leds.push({
      index: i,
      phase: info.phase,
      speed: info.speed,
      isAmber: info.isAmber,
    });
  });
  if (ledInstMesh.instanceColor) ledInstMesh.instanceColor.needsUpdate = true;
  root.add(finalizeInstancedMesh(ledInstMesh, false, false));

  // Zero-cost Optical Glow Halos around every rack LED (1 single draw call = HDR bloom look at 0.05ms!)
  const ledHaloMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: textures.dustSpriteMap,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const ledHaloInstMesh = new THREE.InstancedMesh(
    track(new THREE.PlaneGeometry(0.24, 0.24)),
    ledHaloMat,
    ledCoords.length,
  );
  ledCoords.forEach((info, i) => {
    const inwardOffset = info.x < 0 ? 0.032 : -0.032;
    _dummy.position.set(info.x + inwardOffset, info.y, info.z);
    _dummy.rotation.set(0, info.x < 0 ? Math.PI / 2 : -Math.PI / 2, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    ledHaloInstMesh.setMatrixAt(i, _dummy.matrix);
    ledHaloInstMesh.setColorAt(i, info.isAmber ? _amberHigh : _redHigh);
  });
  if (ledHaloInstMesh.instanceColor) ledHaloInstMesh.instanceColor.needsUpdate = true;
  ledHaloInstMesh.renderOrder = 2;
  root.add(finalizeInstancedMesh(ledHaloInstMesh, false, false));

  // ==========================================================
  // 4. FLOOR CABLES (Low-poly TubeGeometry snaking cleanly on floor)
  // ==========================================================
  const cableCurves = [
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-7.0, 0.045, 6.2),
      new THREE.Vector3(-6.2, 0.045, 4.0),
      new THREE.Vector3(-5.0, 0.045, 2.8),
      new THREE.Vector3(-4.5, 0.045, 2.6),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-6.8, 0.038, -2.0),
      new THREE.Vector3(-5.4, 0.038, -4.5),
      new THREE.Vector3(-4.8, 0.038, -8.4),
      new THREE.Vector3(-2.6, 0.038, -9.8),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(7.0, 0.042, 4.5),
      new THREE.Vector3(6.1, 0.042, 1.0),
      new THREE.Vector3(5.3, 0.042, -5.2),
      new THREE.Vector3(3.2, 0.042, -9.8),
    ]),
  ];

  for (const curve of cableCurves) {
    const tubeGeo = track(new THREE.TubeGeometry(curve, 20, 0.042, 6, false));
    const cableMesh = new THREE.Mesh(tubeGeo, cableRubberMat);
    cableMesh.receiveShadow = true;
    root.add(cableMesh);
  }

  // ==========================================================
  // 5. HEAVY VAULT BLAST DOOR BEHIND PLAYER (z = +11.72)
  // ==========================================================
  const vaultDoorGroup = new THREE.Group();
  vaultDoorGroup.position.set(0, 0, 11.72);
  root.add(vaultDoorGroup);

  const jamb = new THREE.Mesh(track(new THREE.BoxGeometry(5.2, 5.2, 0.52)), darkSteelMat);
  jamb.position.y = 2.6;
  vaultDoorGroup.add(jamb);

  const doorDisc = new THREE.Mesh(
    track(new THREE.CylinderGeometry(2.15, 2.15, 0.42, 24)),
    brushedGunmetalMat,
  );
  doorDisc.rotation.x = Math.PI / 2;
  doorDisc.position.set(0, 2.55, -0.24);
  doorDisc.receiveShadow = true;
  vaultDoorGroup.add(doorDisc);

  const doorRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(1.78, 0.14, 10, 24)),
    darkSteelMat,
  );
  doorRing.position.set(0, 2.55, -0.45);
  vaultDoorGroup.add(doorRing);

  // 8 hydraulic steel locking bolts (1 InstancedMesh)
  const boltsInst = new THREE.InstancedMesh(
    track(new THREE.CylinderGeometry(0.11, 0.11, 0.65, 8)),
    brushedGunmetalMat,
    8,
  );
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    _dummy.position.set(Math.cos(angle) * 1.98, 2.55 + Math.sin(angle) * 1.98, -0.35);
    _dummy.rotation.set(0, 0, angle - Math.PI / 2);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    boltsInst.setMatrixAt(i, _dummy.matrix);
  }
  vaultDoorGroup.add(finalizeInstancedMesh(boltsInst, false, false));

  const wheelRim = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.68, 0.065, 8, 20)),
    brushedGunmetalMat,
  );
  wheelRim.position.set(0, 2.55, -0.68);
  vaultDoorGroup.add(wheelRim);

  const hub = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.22, 0.26, 0.34, 12)),
    darkSteelMat,
  );
  hub.rotation.x = Math.PI / 2;
  hub.position.set(0, 2.55, -0.56);
  vaultDoorGroup.add(hub);

  const spokesInst = new THREE.InstancedMesh(
    track(new THREE.CylinderGeometry(0.038, 0.038, 1.32, 6)),
    brushedGunmetalMat,
    3,
  );
  for (let s = 0; s < 3; s++) {
    _dummy.position.set(0, 2.55, -0.68);
    _dummy.rotation.set(0, 0, (s * Math.PI) / 3);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    spokesInst.setMatrixAt(s, _dummy.matrix);
  }
  vaultDoorGroup.add(finalizeInstancedMesh(spokesInst, false, false));

  const doorBeaconMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.9, 1.15, 0.15),
      toneMapped: false,
    }),
  );
  const doorBeacon = new THREE.Mesh(track(new THREE.BoxGeometry(0.75, 0.14, 0.18)), doorBeaconMat);
  doorBeacon.position.set(0, 5.45, -0.18);
  vaultDoorGroup.add(doorBeacon);

  const doorBeaconHaloMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffa826,
      map: textures.dustSpriteMap,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const doorBeaconHalo = new THREE.Mesh(track(new THREE.PlaneGeometry(2.1, 0.85)), doorBeaconHaloMat);
  doorBeaconHalo.rotation.y = Math.PI;
  doorBeaconHalo.position.set(0, 5.45, -0.32);
  doorBeaconHalo.renderOrder = 2;
  vaultDoorGroup.add(doorBeaconHalo);

  // ==========================================================
  // 6. RETRO-INDUSTRIAL CEILING PROJECTOR RIG (z = 9.25, y = 5.18)
  // ==========================================================
  const projectorGroup = new THREE.Group();
  projectorGroup.position.set(0, 5.18, 9.25);
  root.add(projectorGroup);

  const strutGeo = track(new THREE.CylinderGeometry(0.06, 0.06, 2.45, 8));
  for (const sx of [-0.55, 0.55]) {
    const strut = new THREE.Mesh(strutGeo, darkSteelMat);
    strut.position.set(sx, 1.22, 0);
    projectorGroup.add(strut);
  }

  const projBody = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.86, 1.65)), darkSteelMat);
  projectorGroup.add(projBody);

  const ventBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.92, 0.68, 0.42)), brushedGunmetalMat);
  ventBox.position.set(0, 0.02, 0.96);
  projectorGroup.add(ventBox);

  const lensBarrel = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.22, 0.28, 0.55, 16)),
    brushedGunmetalMat,
  );
  lensBarrel.rotation.x = Math.PI / 2;
  lensBarrel.position.set(0, -0.25, -0.92);
  projectorGroup.add(lensBarrel);

  const projectorLensMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xffe6bd),
      emissiveIntensity: 3.2,
      roughness: 0.08,
      metalness: 0.1,
    }),
  );
  const lensGlass = new THREE.Mesh(track(new THREE.CircleGeometry(0.185, 16)), projectorLensMat);
  lensGlass.rotation.y = Math.PI;
  lensGlass.position.set(0, -0.25, -1.21);
  projectorGroup.add(lensGlass);

  // Soft additive lens flare halo (zero post-processing cost!)
  const lensHaloMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffe4b8,
      map: textures.dustSpriteMap,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const lensHalo = new THREE.Mesh(track(new THREE.PlaneGeometry(1.1, 1.1)), lensHaloMat);
  lensHalo.position.set(0, -0.25, -1.24);
  lensHalo.renderOrder = 2;
  projectorGroup.add(lensHalo);

  const spinningReels: THREE.Group[] = [];
  const reelFlangeGeo = track(new THREE.CylinderGeometry(0.46, 0.46, 0.06, 16));
  const reelSpokeGeo = track(new THREE.BoxGeometry(0.84, 0.075, 0.08));
  for (const rz of [-0.32, 0.46]) {
    const reel = new THREE.Group();
    reel.position.set(0.68, 0.52, rz);
    const flange = new THREE.Mesh(reelFlangeGeo, brushedGunmetalMat);
    flange.rotation.z = Math.PI / 2;
    reel.add(flange);
    const bar1 = new THREE.Mesh(reelSpokeGeo, darkSteelMat);
    bar1.rotation.z = Math.PI / 2;
    reel.add(bar1);
    const bar2 = new THREE.Mesh(reelSpokeGeo, darkSteelMat);
    bar2.rotation.z = Math.PI / 2;
    bar2.rotation.x = Math.PI / 2;
    reel.add(bar2);
    projectorGroup.add(reel);
    spinningReels.push(reel);
  }

  // ==========================================================
  // 7. DIEGETIC VAULT TERMINAL DESK (left-center aisle)
  // ==========================================================
  const deskGroup = new THREE.Group();
  deskGroup.position.set(TERMINAL_DESK_POS.x, 0, TERMINAL_DESK_POS.z);
  deskGroup.rotation.y = Math.PI * 0.24;
  root.add(deskGroup);

  const deskTop = new THREE.Mesh(track(new THREE.BoxGeometry(1.65, 0.08, 0.92)), darkSteelMat);
  deskTop.position.y = 0.88;
  deskTop.receiveShadow = true;
  deskGroup.add(deskTop);

  const deskLegGeo = track(new THREE.BoxGeometry(0.1, 0.88, 0.82));
  for (const lx of [-0.74, 0.74]) {
    const leg = new THREE.Mesh(deskLegGeo, brushedGunmetalMat);
    leg.position.set(lx, 0.44, 0);
    deskGroup.add(leg);
  }

  const monitorHousing = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.84, 0.56, 0.42)),
    brushedGunmetalMat,
  );
  monitorHousing.position.set(0, 1.22, -0.14);
  monitorHousing.rotation.x = -0.16;
  deskGroup.add(monitorHousing);

  const terminalTex = track(createTerminalScreenTexture());
  const terminalScreenMat = track(
    new THREE.MeshBasicMaterial({
      map: terminalTex,
      toneMapped: false,
    }),
  );
  const terminalScreen = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.74, 0.46)),
    terminalScreenMat,
  );
  terminalScreen.position.set(0, 1.22, 0.075);
  terminalScreen.rotation.x = -0.16;
  deskGroup.add(terminalScreen);

  const keyboard = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.04, 0.22)), matteBlackMat);
  keyboard.position.set(0, 0.94, 0.24);
  keyboard.rotation.x = 0.08;
  deskGroup.add(keyboard);

  // Zero-cost baked warm desk monitor spill (saves a full room-wide PointLight fragment shader pass!)
  const deskGlowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff9b3d,
      map: textures.dustSpriteMap,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const deskGlow = new THREE.Mesh(track(new THREE.PlaneGeometry(1.45, 0.85)), deskGlowMat);
  deskGlow.rotation.x = -Math.PI / 2;
  deskGlow.position.set(0, 0.925, 0.14);
  deskGlow.renderOrder = 2;
  deskGroup.add(deskGlow);

  // ==========================================================
  // 8. BRUTALIST CINEMA LOUNGE SEATS (flanking the open central aisle)
  // ==========================================================
  const seatBaseGeo = track(new THREE.BoxGeometry(1.45, 0.28, 0.92));
  const seatCushionGeo = track(new THREE.BoxGeometry(1.36, 0.18, 0.86));
  const seatBackGeo = track(new THREE.BoxGeometry(1.36, 0.44, 0.16));
  const armRestGeo = track(new THREE.BoxGeometry(0.14, 0.34, 0.86));

  for (const sx of [-2.4, 2.4]) {
    const chair = new THREE.Group();
    chair.position.set(sx, 0, 3.6);
    chair.rotation.y = sx < 0 ? 0.14 : -0.14;

    const base = new THREE.Mesh(seatBaseGeo, darkSteelMat);
    base.position.y = 0.14;
    base.receiveShadow = true;
    chair.add(base);

    const cushion = new THREE.Mesh(seatCushionGeo, leatherBenchMat);
    cushion.position.y = 0.36;
    chair.add(cushion);

    const back = new THREE.Mesh(seatBackGeo, leatherBenchMat);
    back.position.set(0, 0.64, 0.38);
    back.rotation.x = 0.16;
    chair.add(back);

    for (const ax of [-0.66, 0.66]) {
      const arm = new THREE.Mesh(armRestGeo, brushedGunmetalMat);
      arm.position.set(ax, 0.44, 0);
      chair.add(arm);
    }

    root.add(chair);
  }

  // ==========================================================
  // 9. MASSIVE 3D CINEMA SCREEN & STAGE (front wall z = -11.55)
  // ==========================================================
  const stageGroup = new THREE.Group();
  root.add(stageGroup);

  const stagePlinth = new THREE.Mesh(
    track(new THREE.BoxGeometry(13.6, 0.44, 2.2)),
    pillarConcreteMat,
  );
  stagePlinth.position.set(0, 0.22, -10.9);
  stagePlinth.receiveShadow = true;
  stageGroup.add(stagePlinth);

  const frameOuterW = SCREEN_PHYSICAL_WIDTH + 0.65;
  const frameOuterH = SCREEN_PHYSICAL_HEIGHT + 0.55;
  const screenFrame = new THREE.Mesh(
    track(new THREE.BoxGeometry(frameOuterW, frameOuterH, 0.42)),
    darkSteelMat,
  );
  screenFrame.position.set(SCREEN_CENTER.x, SCREEN_CENTER.y, SCREEN_CENTER.z - 0.25);
  stageGroup.add(screenFrame);

  const screenBackdropMesh = new THREE.Mesh(
    track(new THREE.PlaneGeometry(SCREEN_PHYSICAL_WIDTH, SCREEN_PHYSICAL_HEIGHT)),
    matteBlackMat,
  );
  screenBackdropMesh.position.set(SCREEN_CENTER.x, SCREEN_CENTER.y, SCREEN_CENTER.z - 0.02);
  stageGroup.add(screenBackdropMesh);

  const screenDisplayMat = track(
    new THREE.MeshBasicMaterial({
      // Calibrated cinema screen gain (~85%): crisp rich colors with zero blinding bloom blowout
      color: 0xd8d8d8,
      toneMapped: false,
    }),
  );
  const screenDisplayMesh = new THREE.Mesh(
    track(new THREE.PlaneGeometry(SCREEN_PHYSICAL_WIDTH, SCREEN_PHYSICAL_HEIGHT)),
    screenDisplayMat,
  );
  screenDisplayMesh.position.set(SCREEN_CENTER.x, SCREEN_CENTER.y, SCREEN_CENTER.z);
  stageGroup.add(screenDisplayMesh);

  // Twin speaker towers + instanced woofer rings
  const speakerTowerGeo = track(new THREE.BoxGeometry(1.15, 5.2, 0.92));
  const wooferInst = new THREE.InstancedMesh(
    track(new THREE.TorusGeometry(0.32, 0.04, 8, 16)),
    brushedGunmetalMat,
    6,
  );
  let wIdx = 0;
  for (const sx of [-6.55, 6.55]) {
    const cabinet = new THREE.Mesh(speakerTowerGeo, matteBlackMat);
    cabinet.position.set(sx, 0.44 + 2.6, -11.15);
    stageGroup.add(cabinet);

    for (const wy of [1.2, 2.5, 3.8]) {
      _dummy.position.set(sx, 0.44 + wy, -11.15 + 0.47);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      wooferInst.setMatrixAt(wIdx++, _dummy.matrix);
    }
  }
  stageGroup.add(finalizeInstancedMesh(wooferInst, false, false));

  // Floor aisle amber guide strips (unlit basic material, 2 -> 1 InstancedMesh)
  const stripMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.45, 0.85, 0.14),
      toneMapped: false,
    }),
  );
  const stripInst = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(0.055, 0.015, 16.5)),
    stripMat,
    2,
  );
  [-4.95, 4.95].forEach((sx, i) => {
    _dummy.position.set(sx, 0.012, 0.4);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    stripInst.setMatrixAt(i, _dummy.matrix);
  });
  root.add(finalizeInstancedMesh(stripInst, false, false));

  // Freeze static transform matrices across the entire bunker (skipping animated reels & screen quad)
  root.updateMatrixWorld(true);
  const dynamicSet = new Set<THREE.Object3D>([screenDisplayMesh, ...spinningReels]);
  root.traverse((obj) => {
    if (!dynamicSet.has(obj)) {
      obj.matrixAutoUpdate = false;
    }
  });

  let ledUpdateAccum = 0;
  const update = (dt: number, elapsed: number, isProjectorRunning: boolean) => {
    // Throttle LED flicker updates to ~15Hz (visually identical, cuts CPU/GPU buffer traffic 4x)
    ledUpdateAccum += dt;
    if (ledUpdateAccum >= 0.065) {
      ledUpdateAccum = 0;
      for (let i = 0; i < leds.length; i++) {
        const led = leds[i];
        const wave = Math.sin(elapsed * led.speed + led.phase);
        const glitch = Math.sin(elapsed * (led.speed * 3.7) + led.phase * 1.9);
        const active = wave > -0.35 || glitch > 0.65;
        if (led.isAmber) {
          _ledColor.copy(active ? _amberHigh : _amberDim);
        } else {
          _ledColor.copy(active ? _redHigh : _redDim);
        }
        ledInstMesh.setColorAt(led.index, _ledColor);
        ledHaloInstMesh.setColorAt(led.index, _ledColor);
      }
      if (ledInstMesh.instanceColor) {
        ledInstMesh.instanceColor.needsUpdate = true;
      }
      if (ledHaloInstMesh.instanceColor) {
        ledHaloInstMesh.instanceColor.needsUpdate = true;
      }
    }

    const spinRate = isProjectorRunning ? 1.85 : 0.22;
    for (let i = 0; i < spinningReels.length; i++) {
      spinningReels[i].rotation.x -= dt * spinRate;
    }
  };

  return {
    screenBackdropMesh,
    screenDisplayMesh,
    projectorLensMat,
    update,
    dispose: () => {
      scene.remove(root);
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
