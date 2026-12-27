import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createArenaSurround,
  createBadmintonCourt,
  createBadmintonRacket,
  createNetAssembly,
  createShuttlecock,
} from './models';
import { createCourtTextures } from './textures';

export type CameraPreset = 'broadcast' | 'overhead' | 'net' | 'rackets';

interface CameraPresetConfig {
  position: [number, number, number];
  target: [number, number, number];
}

const CAMERA_PRESETS: Record<CameraPreset, CameraPresetConfig> = {
  broadcast: { position: [9.8, 6.2, 11.4], target: [0, 0.55, -0.3] },
  overhead: { position: [0.01, 15.8, 1.2], target: [0, 0, 0] },
  net: { position: [6.4, 2.35, 3.2], target: [0, 1.05, 0] },
  rackets: { position: [5.4, 2.05, 4.35], target: [3.2, 0.22, 1.35] },
};

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface BadmintonCourtCanvasProps {
  preset: CameraPreset;
  celebrateCounter?: number;
}

export function BadmintonCourtCanvas({
  preset,
  celebrateCounter = 0,
}: BadmintonCourtCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const presetRef = useRef<CameraPreset>(preset);
  const transitionActiveRef = useRef(false);
  const triggerRenderRef = useRef<(() => void) | null>(null);
  const shuttleBounceRef = useRef<{ active: boolean; progress: number }>({
    active: false,
    progress: 0,
  });

  useEffect(() => {
    presetRef.current = preset;
    transitionActiveRef.current = true;
    triggerRenderRef.current?.();
  }, [preset]);

  useEffect(() => {
    if (celebrateCounter > 0) {
      shuttleBounceRef.current = { active: true, progress: 0 };
      triggerRenderRef.current?.();
    }
  }, [celebrateCounter]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    const canvas = renderer.domElement;
    canvas.setAttribute('data-testid', 'badminton-3d-canvas');
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    const handleContextRestored = () => {
      setWebglFailed(false);
      triggerRenderRef.current?.();
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    const bgHex = 0x061a13;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.025);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 90);
    const initial = CAMERA_PRESETS[presetRef.current];
    camera.position.set(...initial.position);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minDistance = 2.6;
    controls.maxDistance = 26;
    controls.target.set(...initial.target);
    controls.update();

    // Balanced studio/arena 3-point lighting with warm key vs cool hemisphere fill
    const hemiLight = new THREE.HemisphereLight(0xc2ddff, 0x0a291c, 0.92);
    hemiLight.position.set(0, 14, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.85);
    keyLight.position.set(7.5, 11.5, 8.5);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 32;
      keyLight.shadow.camera.left = -10.5;
      keyLight.shadow.camera.right = 10.5;
      keyLight.shadow.camera.top = 12;
      keyLight.shadow.camera.bottom = -12;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7fd4b3, 0.65);
    rimLight.position.set(-8, 5.5, -10);
    scene.add(rimLight);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const textures = createCourtTextures(maxAnisotropy);

    const court = createBadmintonCourt(textures);
    scene.add(court.group);

    const net = createNetAssembly(textures);
    scene.add(net.group);

    const arena = createArenaSurround();
    scene.add(arena.group);

    // Pair of composite badminton rackets cleanly placed on the right sideline apron clear of the net sled
    const racketGold = createBadmintonRacket(textures, 0xe6ad3a);
    racketGold.group.position.set(4.12, 0.045, 3.05);
    racketGold.group.rotation.set(-Math.PI / 2, 0.0, 0.36);
    scene.add(racketGold.group);

    const racketTeal = createBadmintonRacket(textures, 0x20a870);
    racketTeal.group.position.set(3.55, 0.045, 2.38);
    racketTeal.group.rotation.set(-Math.PI / 2, 0.0, -0.45);
    scene.add(racketTeal.group);

    // Soft contact shadows under resting rackets and shuttlecocks
    const propShadowGeo = new THREE.CircleGeometry(0.45, 20);
    const propShadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.48,
    });

    const addPropShadow = (x: number, z: number, sx: number, sz: number) => {
      const disc = new THREE.Mesh(propShadowGeo, propShadowMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(x, 0.008, z);
      disc.scale.set(sx, sz, 1);
      scene.add(disc);
    };

    addPropShadow(3.75, 2.05, 1.35, 2.2);
    addPropShadow(4.18, 1.48, 1.35, 2.2);

    // 3 composite feather shuttlecocks resting naturally on court mat + 1 clearing net
    const shuttleHero = createShuttlecock();
    shuttleHero.group.position.set(2.35, 0.145, 1.45);
    shuttleHero.group.rotation.set(0.18, 0.45, 1.24);
    scene.add(shuttleHero.group);
    addPropShadow(2.15, 1.45, 0.85, 0.68);

    const shuttleTwo = createShuttlecock();
    shuttleTwo.group.position.set(-2.15, 0.145, 2.35);
    shuttleTwo.group.rotation.set(0.12, -0.65, -1.24);
    scene.add(shuttleTwo.group);
    addPropShadow(-1.95, 2.35, 0.82, 0.65);

    const shuttleRally = createShuttlecock();
    shuttleRally.group.position.set(0, 2.15, -0.15);
    shuttleRally.group.rotation.set(1.05, 0.15, 0.12);
    scene.add(shuttleRally.group);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;

        let needsMore = false;

        if (transitionActiveRef.current) {
          const goal = CAMERA_PRESETS[presetRef.current];
          _targetPos.set(...goal.position);
          _targetLook.set(...goal.target);
          if (isSoftwareGl) {
            camera.position.copy(_targetPos);
            controls.target.copy(_targetLook);
            transitionActiveRef.current = false;
          } else {
            const alpha = 1 - Math.exp(-5.5 * dt);
            camera.position.lerp(_targetPos, alpha);
            controls.target.lerp(_targetLook, alpha);
            if (
              camera.position.distanceToSquared(_targetPos) < 0.002 &&
              controls.target.distanceToSquared(_targetLook) < 0.002
            ) {
              camera.position.copy(_targetPos);
              controls.target.copy(_targetLook);
              transitionActiveRef.current = false;
            } else {
              needsMore = true;
            }
          }
        }

        if (shuttleBounceRef.current.active) {
          shuttleBounceRef.current.progress += isSoftwareGl ? 0.35 : dt * 0.9;
          const t = Math.min(shuttleBounceRef.current.progress, 1);
          const arcZ = -4.2 + t * 8.4;
          const arcY = 2.0 + Math.sin(t * Math.PI) * 2.1;
          shuttleRally.group.position.set(Math.sin(t * Math.PI) * 0.9, arcY, arcZ);
          shuttleRally.group.rotation.set(0.4 + t * 1.9, t * Math.PI, 0.15);
          if (t >= 1) {
            shuttleBounceRef.current.active = false;
            shuttleRally.group.position.set(0, 2.02, 0);
            shuttleRally.group.rotation.set(0.9, 0.2, 0.12);
          } else {
            needsMore = true;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (disposed) return;
          if (renderDirty || needsMore) {
            requestRender();
          }
        };

        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    };

    triggerRenderRef.current = requestRender;

    const onControlStart = () => {
      transitionActiveRef.current = false;
    };
    const onControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    const onResize = () => {
      if (disposed || !container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    // Initial render
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);

      court.dispose();
      net.dispose();
      arena.dispose();
      racketGold.dispose();
      racketTeal.dispose();
      shuttleHero.dispose();
      shuttleTwo.dispose();
      shuttleRally.dispose();
      propShadowGeo.dispose();
      propShadowMat.dispose();
      textures.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
      triggerRenderRef.current = null;
    };
  }, []);

  if (webglFailed) {
    return (
      <div
        className="fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, #138252 0%, #0b5637 48%, #061c14 100%)',
        }}
        aria-hidden="true"
      />
    );
  }

  return <div ref={mountRef} className="fixed inset-0 z-0" aria-hidden="true" />;
}
