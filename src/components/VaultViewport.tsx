import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { AspectFitMode, CameraMode, VaultMediaItem } from '../types/vault';
import {
  BUNKER_BOUNDS,
  CINEMA_SEAT_POSE,
  isNearTerminalDesk,
  resolvePlayerMovement,
  SPAWN_POSE,
} from '../utils/vaultMath';
import {
  detectBrowserGpu,
  resolveQualityConfig,
  type GpuDetectionResult,
  type GraphicsPreset,
  type QualityConfig,
} from '../utils/gpuProfile';
import { createProceduralVaultTextures } from '../three/proceduralTextures';
import { buildVaultEnvironment } from '../three/vaultEnvironment';
import { createVolumetricAtmosphere } from '../three/volumetricAtmosphere';
import { CinemaScreenEngine } from '../three/cinemaScreenEngine';

export interface VaultViewportHandle {
  seekVideo: (seconds: number) => void;
  requestPointerLock: () => void;
  exitPointerLock: () => void;
  resetCameraPosition: () => void;
}

interface VaultViewportProps {
  locked: boolean;
  cameraMode: CameraMode;
  terminalOpen: boolean;
  activeMedia: VaultMediaItem | null;
  isPlaying: boolean;
  volume: number;
  isMuted: boolean;
  loop: boolean;
  aspectFit: AspectFitMode;
  bloomEnabled: boolean;
  graphicsPreset: GraphicsPreset;
  shadowsEnabled: boolean;
  onGpuDetected?: (info: GpuDetectionResult) => void;
  onNearTerminalChange: (near: boolean) => void;
  onPointerLockChange: (locked: boolean) => void;
  onRequestExitCinemaSeat: () => void;
  onVideoTimeUpdate: (currentTime: number, duration: number) => void;
  onVideoEnded: () => void;
  onPlayStateChange: (playing: boolean) => void;
}

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _seatLookMatrix = new THREE.Matrix4();
const _seatPosVec = new THREE.Vector3(
  CINEMA_SEAT_POSE.position.x,
  CINEMA_SEAT_POSE.position.y,
  CINEMA_SEAT_POSE.position.z,
);
const _seatTargetVec = new THREE.Vector3(
  CINEMA_SEAT_POSE.lookAt.x,
  CINEMA_SEAT_POSE.lookAt.y,
  CINEMA_SEAT_POSE.lookAt.z,
);
const _upAxis = new THREE.Vector3(0, 1, 0);
const _lensTint = new THREE.Color();
const _warmLens = new THREE.Color(0xfff1d6);

export const VaultViewport = forwardRef<VaultViewportHandle, VaultViewportProps>(
  function VaultViewport(props, ref) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);

    const propsRef = useRef(props);
    propsRef.current = props;

    const screenEngineRef = useRef<CinemaScreenEngine | null>(null);
    const rendererDomRef = useRef<HTMLCanvasElement | null>(null);
    const gpuInfoRef = useRef<GpuDetectionResult | null>(null);
    const liveConfigRef = useRef<QualityConfig | null>(null);
    const applyQualityRuntimeRef = useRef<((cfg: QualityConfig, bloomOn: boolean, shadowsOn: boolean) => void) | null>(null);

    const playerStateRef = useRef({
      x: SPAWN_POSE.position.x,
      y: SPAWN_POSE.position.y,
      z: SPAWN_POSE.position.z,
      yaw: SPAWN_POSE.yaw,
      pitch: SPAWN_POSE.pitch,
      walkPhase: 0,
      wasNearTerminal: false,
      wasLocked: true,
    });

    useImperativeHandle(ref, () => ({
      seekVideo: (seconds: number) => {
        screenEngineRef.current?.seekVideo(seconds);
      },
      requestPointerLock: () => {
        rendererDomRef.current?.requestPointerLock?.();
      },
      exitPointerLock: () => {
        if (document.pointerLockElement) {
          document.exitPointerLock?.();
        }
      },
      resetCameraPosition: () => {
        playerStateRef.current.x = SPAWN_POSE.position.x;
        playerStateRef.current.y = SPAWN_POSE.position.y;
        playerStateRef.current.z = SPAWN_POSE.position.z;
        playerStateRef.current.yaw = SPAWN_POSE.yaw;
        playerStateRef.current.pitch = SPAWN_POSE.pitch;
      },
    }));

    // Sync active media item into CinemaScreenEngine
    useEffect(() => {
      const engine = screenEngineRef.current;
      if (!engine) return;
      engine
        .loadMediaItem(props.activeMedia, {
          volume: props.volume,
          muted: props.isMuted,
          loop: props.loop,
          autoPlay: props.isPlaying,
        })
        .catch(() => {});
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [props.activeMedia?.id]);

    useEffect(() => {
      screenEngineRef.current?.setVideoPlaying(props.isPlaying);
    }, [props.isPlaying]);

    useEffect(() => {
      screenEngineRef.current?.setAudioSettings(props.volume, props.isMuted, props.loop);
    }, [props.volume, props.isMuted, props.loop]);

    useEffect(() => {
      screenEngineRef.current?.setAspectFit(props.aspectFit);
    }, [props.aspectFit]);

    // Apply live graphics preset / shadows / bloom updates without recreating WebGL context
    useEffect(() => {
      if (!gpuInfoRef.current || !applyQualityRuntimeRef.current) return;
      const resolved = resolveQualityConfig(props.graphicsPreset, gpuInfoRef.current);
      liveConfigRef.current = resolved;
      const effectiveShadows =
        props.graphicsPreset === 'auto'
          ? resolved.shadowsEnabled && props.shadowsEnabled
          : resolved.shadowsEnabled && props.shadowsEnabled;
      applyQualityRuntimeRef.current(resolved, props.bloomEnabled, effectiveShadows);
    }, [props.graphicsPreset, props.bloomEnabled, props.shadowsEnabled]);

    useEffect(() => {
      if ((props.locked || props.terminalOpen) && document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    }, [props.locked, props.terminalOpen]);

    // Mount Three.js scene ONCE
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const gpuInfo = detectBrowserGpu();
      gpuInfoRef.current = gpuInfo;
      propsRef.current.onGpuDetected?.(gpuInfo);

      const initialCfg = resolveQualityConfig(propsRef.current.graphicsPreset, gpuInfo);
      liveConfigRef.current = initialCfg;
      const isSoftwareGl = gpuInfo.isSoftwareGl;

      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;

      const renderer = new THREE.WebGLRenderer({
        antialias: initialCfg.antialias,
        powerPreference: 'high-performance',
        stencil: false,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, initialCfg.maxPixelRatio),
      );
      renderer.setSize(width, height);
      const initialShadows =
        !isSoftwareGl && initialCfg.shadowsEnabled && propsRef.current.shadowsEnabled;
      renderer.shadowMap.enabled = initialShadows;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.setAttribute('data-testid', 'vault-canvas');

      container.appendChild(renderer.domElement);
      rendererDomRef.current = renderer.domElement;

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      // Scene + Deep Bunker Exponential Fog
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x06080b);
      scene.fog = new THREE.FogExp2(0x06080b, 0.032);

      // Static baked PMREM environment map (zero runtime per-frame cost!)
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.28;
      roomEnv.dispose();
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(62, width / height, 0.1, 55);
      camera.position.set(SPAWN_POSE.position.x, SPAWN_POSE.position.y, SPAWN_POSE.position.z);

      // Procedural PBR Textures + Instanced Brutalist Architecture
      const textures = createProceduralVaultTextures(renderer, {
        textureSize: initialCfg.textureSize,
        maxAnisotropy: initialCfg.maxAnisotropy,
      });
      const envHandles = buildVaultEnvironment(scene, textures);
      const atmosphere = createVolumetricAtmosphere(scene, textures.dustSpriteMap, {
        dustCount: initialCfg.dustCount,
        dualVolumetricCone: initialCfg.dualVolumetricCone,
      });

      const screenEngine = new CinemaScreenEngine(envHandles.screenDisplayMesh, {
        onVideoTimeUpdate: (cur, dur) => propsRef.current.onVideoTimeUpdate(cur, dur),
        onVideoEnded: () => propsRef.current.onVideoEnded(),
        onPlayStateChange: (playing) => propsRef.current.onPlayStateChange(playing),
      });
      screenEngineRef.current = screenEngine;
      screenEngine.setAspectFit(propsRef.current.aspectFit);
      if (propsRef.current.activeMedia) {
        screenEngine
          .loadMediaItem(propsRef.current.activeMedia, {
            volume: propsRef.current.volume,
            muted: propsRef.current.isMuted,
            loop: propsRef.current.loop,
            autoPlay: propsRef.current.isPlaying,
          })
          .catch(() => {});
      }

      // ==========================================================
      // LEAN LIGHTING RIG (Streamlined light count for Intel UHD fragment shader speed!)
      // ==========================================================
      const hemiLight = new THREE.HemisphereLight(0x2d3f57, 0x0b0c10, 0.48);
      scene.add(hemiLight);

      const overheadKey = new THREE.SpotLight(0xffe1b8, 22, 26, Math.PI * 0.44, 0.72, 1.8);
      overheadKey.position.set(0, 7.1, 5.2);
      overheadKey.target.position.set(0, 0.5, 1.2);
      overheadKey.castShadow = initialShadows;
      overheadKey.shadow.mapSize.set(initialCfg.shadowMapSize, initialCfg.shadowMapSize);
      overheadKey.shadow.camera.near = 1;
      overheadKey.shadow.camera.far = 22;
      overheadKey.shadow.bias = -0.0005;
      overheadKey.shadow.normalBias = 0.02;
      scene.add(overheadKey);
      scene.add(overheadKey.target);

      // DYNAMIC SCREEN BOUNCE LIGHTS
      const screenBouncePoint = new THREE.PointLight(0x6488b8, 20, 30, 1.5);
      screenBouncePoint.position.set(0, 3.85, -7.2);
      scene.add(screenBouncePoint);

      const screenBounceSpot = new THREE.SpotLight(0x6488b8, 30, 32, Math.PI * 0.52, 0.88, 1.45);
      screenBounceSpot.position.set(0, 4.1, -10.2);
      screenBounceSpot.target.position.set(0, 1.0, 4.5);
      screenBounceSpot.visible = initialCfg.useSecondaryBounceSpot;
      scene.add(screenBounceSpot);
      scene.add(screenBounceSpot.target);

      // ==========================================================
      // POST-PROCESSING: Scaled-Resolution UnrealBloomPass (35%-50% res cuts Intel UHD GPU cost ~6-8x!)
      // Also completely bypassed when Bloom is toggled off so zero extra FBO blit runs!
      // ==========================================================
      let composer: EffectComposer | null = null;
      let bloomPass: UnrealBloomPass | null = null;
      let useComposer = false;

      if (!isSoftwareGl) {
        const bScale = Math.max(0.25, initialCfg.bloomScale || 0.4);
        composer = new EffectComposer(renderer);
        composer.addPass(new RenderPass(scene, camera));
        bloomPass = new UnrealBloomPass(
          new THREE.Vector2(Math.max(128, Math.floor(width * bScale)), Math.max(72, Math.floor(height * bScale))),
          0.42,
          0.48,
          0.74,
        );
        bloomPass.enabled = propsRef.current.bloomEnabled;
        composer.addPass(bloomPass);
        composer.addPass(new OutputPass());
        useComposer = propsRef.current.bloomEnabled;
        renderer.compile(scene, camera);
      }

      // Runtime quality updater (no WebGL teardown)
      applyQualityRuntimeRef.current = (
        cfg: QualityConfig,
        bloomOn: boolean,
        shadowsOn: boolean,
      ) => {
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, cfg.maxPixelRatio);
        renderer.setPixelRatio(dpr);
        renderer.setSize(w, h);
        renderer.shadowMap.enabled = !isSoftwareGl && shadowsOn;
        overheadKey.castShadow = !isSoftwareGl && shadowsOn;
        screenBounceSpot.visible = cfg.useSecondaryBounceSpot;

        if (composer && bloomPass && !isSoftwareGl) {
          composer.setPixelRatio(dpr);
          composer.setSize(w, h);
          const bScale = Math.max(0.25, cfg.bloomScale || 0.4);
          bloomPass.resolution.set(
            Math.max(128, Math.floor(w * bScale)),
            Math.max(72, Math.floor(h * bScale)),
          );
          bloomPass.enabled = bloomOn;
          useComposer = bloomOn;
        }
      };

      // ==========================================================
      // INPUT LISTENERS
      // ==========================================================
      const keysDown = new Set<string>();
      let isDragging = false;
      let lastPointerX = 0;
      let lastPointerY = 0;

      const isTypingTarget = (target: EventTarget | null) => {
        if (!(target instanceof HTMLElement)) return false;
        const tag = target.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
      };

      const onKeyDown = (e: KeyboardEvent) => {
        if (propsRef.current.locked || propsRef.current.terminalOpen || isTypingTarget(e.target)) {
          return;
        }
        const code = e.code;
        if (code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD') {
          keysDown.add(code);
          if (propsRef.current.cameraMode === 'cinema') {
            propsRef.current.onRequestExitCinemaSeat();
          }
        }
      };

      const onKeyUp = (e: KeyboardEvent) => {
        keysDown.delete(e.code);
      };

      const clearHeldInputs = () => {
        keysDown.clear();
        isDragging = false;
      };

      const onPointerDown = (e: PointerEvent) => {
        if (propsRef.current.locked || propsRef.current.terminalOpen) return;
        if (e.button !== 0) return;
        isDragging = true;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
      };

      const onPointerMove = (e: PointerEvent) => {
        if (propsRef.current.locked || propsRef.current.terminalOpen) return;
        const isLockedPointer = document.pointerLockElement === renderer.domElement;
        if (!isLockedPointer && !isDragging) return;

        const dx = isLockedPointer ? e.movementX : e.clientX - lastPointerX;
        const dy = isLockedPointer ? e.movementY : e.clientY - lastPointerY;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;

        const sensitivity = isLockedPointer ? 0.0022 : 0.0036;
        const st = playerStateRef.current;
        st.yaw -= dx * sensitivity;
        st.pitch = THREE.MathUtils.clamp(st.pitch - dy * sensitivity, -0.78, 0.85);
      };

      const onPointerUp = () => {
        isDragging = false;
      };

      const onPointerLockChange = () => {
        propsRef.current.onPointerLockChange(
          document.pointerLockElement === renderer.domElement,
        );
      };

      const onVisibilityChange = () => {
        if (document.hidden) clearHeldInputs();
      };

      const onResize = () => {
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        const cfg = liveConfigRef.current ?? initialCfg;
        const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, cfg.maxPixelRatio);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(dpr);
        renderer.setSize(w, h);
        if (composer) {
          composer.setPixelRatio(dpr);
          composer.setSize(w, h);
        }
        if (bloomPass) {
          const bScale = Math.max(0.25, cfg.bloomScale || 0.4);
          bloomPass.resolution.set(
            Math.max(128, Math.floor(w * bScale)),
            Math.max(72, Math.floor(h * bScale)),
          );
        }
      };

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', clearHeldInputs);
      document.addEventListener('visibilitychange', onVisibilityChange);
      document.addEventListener('pointerlockchange', onPointerLockChange);
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('resize', onResize);

      // ==========================================================
      // FRAME LOOP (pauses cleanly when tab hidden, afterDraw on software WebGL)
      // ==========================================================
      let frameId = 0;
      let disposed = false;
      let lastTime = performance.now();
      let elapsed = 0;

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (gl && typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) return;
            const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (status === gl.UNSIGNALED) {
              frameId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              frameId = window.setTimeout(cb, 80);
            }
          };
          frameId = window.setTimeout(poll, 5);
        } else {
          frameId = window.setTimeout(cb, 85);
        }
      };

      const tick = () => {
        if (disposed) return;

        // Save integrated GPU thermals/battery while browser tab is in background
        if (document.hidden) {
          lastTime = performance.now();
          frameId = window.setTimeout(tick, 250);
          return;
        }

        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        elapsed += dt;

        const p = propsRef.current;
        const st = playerStateRef.current;

        if (st.wasLocked && !p.locked) {
          st.x = SPAWN_POSE.position.x;
          st.y = SPAWN_POSE.position.y;
          st.z = SPAWN_POSE.position.z;
          st.yaw = SPAWN_POSE.yaw;
          st.pitch = SPAWN_POSE.pitch;
        }
        st.wasLocked = p.locked;

        if (p.locked) {
          const tourAngle = Math.sin(elapsed * 0.22) * 0.34;
          camera.position.set(
            Math.sin(tourAngle) * 3.8,
            2.35 + Math.sin(elapsed * 0.35) * 0.16,
            6.8 + Math.cos(tourAngle) * 1.4,
          );
          _lookTarget.set(0, 3.35, -10.5);
          camera.lookAt(_lookTarget);
        } else if (p.cameraMode === 'cinema') {
          const posAlpha = 1 - Math.exp(-7.5 * dt);
          camera.position.lerp(_seatPosVec, posAlpha);

          _seatLookMatrix.lookAt(camera.position, _seatTargetVec, _upAxis);
          _targetQuat.setFromRotationMatrix(_seatLookMatrix);
          camera.quaternion.slerp(_targetQuat, posAlpha);

          _euler.setFromQuaternion(camera.quaternion, 'YXZ');
          st.yaw = _euler.y;
          st.pitch = _euler.x;
          st.x = camera.position.x;
          st.z = camera.position.z;
        } else {
          _forward.set(-Math.sin(st.yaw), 0, -Math.cos(st.yaw));
          _right.set(Math.cos(st.yaw), 0, -Math.sin(st.yaw));
          _moveDir.set(0, 0, 0);

          if (!p.terminalOpen) {
            if (keysDown.has('KeyW')) _moveDir.add(_forward);
            if (keysDown.has('KeyS')) _moveDir.sub(_forward);
            if (keysDown.has('KeyD')) _moveDir.add(_right);
            if (keysDown.has('KeyA')) _moveDir.sub(_right);
          }

          const isMoving = _moveDir.lengthSq() > 0.0001;
          if (isMoving) {
            _moveDir.normalize();
            const speed = 4.4;
            const resolved = resolvePlayerMovement(
              st.x + _moveDir.x * speed * dt,
              st.z + _moveDir.z * speed * dt,
            );
            st.x = resolved.x;
            st.z = resolved.z;
            st.walkPhase += dt * 7.8;
          }

          const bobOffset = isMoving ? Math.sin(st.walkPhase) * 0.045 : 0;
          _targetPos.set(st.x, BUNKER_BOUNDS.eyeHeight + bobOffset, st.z);

          const smoothAlpha = 1 - Math.exp(-12 * dt);
          camera.position.lerp(_targetPos, smoothAlpha);

          _euler.set(st.pitch, st.yaw, 0, 'YXZ');
          _targetQuat.setFromEuler(_euler);
          camera.quaternion.slerp(_targetQuat, 1 - Math.exp(-18 * dt));
        }

        const nearDesk = !p.locked && p.cameraMode === 'freeroam' && isNearTerminalDesk(st.x, st.z);
        if (nearDesk !== st.wasNearTerminal) {
          st.wasNearTerminal = nearDesk;
          p.onNearTerminalChange(nearDesk);
        }

        // Dynamic Screen Bounce Light (boost single PointLight slightly when SpotLight is off on Intel UHD Eco!)
        const bounce = screenEngine.update(dt, elapsed);
        const bounceBoost = p.activeMedia ? 1.0 : 0.64;
        const singleLightBoost = screenBounceSpot.visible ? 1.0 : 1.48;

        screenBouncePoint.color.copy(bounce.color);
        screenBouncePoint.intensity = (16 + bounce.luminance * 34) * bounceBoost * singleLightBoost;

        if (screenBounceSpot.visible) {
          screenBounceSpot.color.copy(bounce.color);
          screenBounceSpot.intensity = (20 + bounce.luminance * 46) * bounceBoost;
        }

        _lensTint.copy(bounce.color).lerp(_warmLens, 0.45);
        envHandles.projectorLensMat.emissive.copy(_lensTint);

        atmosphere.setBeamColor(bounce.color, bounce.luminance * bounceBoost);
        atmosphere.update(dt, elapsed);
        envHandles.update(dt, elapsed, Boolean(p.activeMedia) && p.isPlaying);

        // Render Frame (skip composer entirely when bloom is disabled for raw single-pass speed!)
        if (composer && useComposer && !isSoftwareGl) {
          composer.render();
        } else {
          renderer.render(scene, camera);
        }

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = window.requestAnimationFrame(tick);
        }
      };

      if (isSoftwareGl) {
        frameId = window.setTimeout(tick, 16);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }

      return () => {
        disposed = true;
        window.cancelAnimationFrame(frameId);
        window.clearTimeout(frameId);
        applyQualityRuntimeRef.current = null;

        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', clearHeldInputs);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        document.removeEventListener('pointerlockchange', onPointerLockChange);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('resize', onResize);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

        screenEngine.dispose();
        screenEngineRef.current = null;
        atmosphere.dispose();
        envHandles.dispose();
        textures.dispose();
        envRT.dispose();
        if (composer) composer.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        rendererDomRef.current = null;
      };
    }, []);

    return (
      <div className="fixed inset-0 w-full h-full bg-[#06080b] overflow-hidden">
        <div ref={mountRef} className="w-full h-full" />
        {contextLost && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090c]/95 text-center p-6">
            <div className="max-w-md border border-white/10 bg-[#0d1016] p-6">
              <h2 className="font-display text-2xl font-semibold tracking-wide text-slate-100">
                Graphics Context Interrupted
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                WebGL rendering paused by your browser. Reload or switch back to this tab to resume
                The Vault Cinema.
              </p>
            </div>
          </div>
        )}
      </div>
    );
  },
);
