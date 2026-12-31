import * as THREE from 'three';
import {
  APP_BUILD_ID,
  APP_CHANNEL,
  APP_VERSION,
  IS_PREVIEW,
  STORAGE_PREFIX,
  initBrowserAlmanac,
} from './env';
import { registerServiceWorker } from './sw/register';
import './style.css';

function mountPreviewDiorama(container: HTMLElement): 'webgl2' | 'webgl1' | 'unavailable' {
  const canvas = document.createElement('canvas');
  canvas.className = 'bw-canvas';
  canvas.setAttribute('aria-label', 'Bramblewick sunlit island diorama');
  container.appendChild(canvas);

  let renderer: THREE.WebGLRenderer;
  let glMode: 'webgl2' | 'webgl1' = 'webgl2';

  try {
    const gl2 = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
    if (gl2) {
      renderer = new THREE.WebGLRenderer({ canvas, context: gl2, antialias: true });
      glMode = 'webgl2';
    } else {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
      glMode = 'webgl1';
    }
  } catch {
    canvas.remove();
    const fallback = document.createElement('div');
    fallback.className = 'bw-fallback';
    fallback.innerHTML =
      '<h1>Bramblewick</h1><p>WebGL is unavailable in this browser environment.</p>';
    container.appendChild(fallback);
    return 'unavailable';
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#c7e6f0');
  scene.fog = new THREE.Fog('#d9edf2', 14, 34);

  const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
  const camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 100);
  camera.position.set(0, 3.1, 6.2);
  camera.lookAt(0, 0.7, 0);

  // Warm handmade sunlit lighting
  const hemi = new THREE.HemisphereLight('#fff9eb', '#5e8c71', 1.15);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#fff2cf', 1.65);
  sun.position.set(5, 8, 4);
  scene.add(sun);

  const fill = new THREE.DirectionalLight('#9bd4e6', 0.45);
  fill.position.set(-5, 3, -4);
  scene.add(fill);

  // Calm turquoise sea disc
  const sea = new THREE.Mesh(
    new THREE.CircleGeometry(18, 48),
    new THREE.MeshStandardMaterial({ color: '#4ea2b2', roughness: 0.42, metalness: 0.05 }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.35;
  scene.add(sea);

  // Rotating island turntable
  const island = new THREE.Group();
  scene.add(island);

  // Sandy shore ring
  const shore = new THREE.Mesh(
    new THREE.CylinderGeometry(2.3, 2.7, 0.35, 28),
    new THREE.MeshStandardMaterial({ color: '#e8d5a8', roughness: 0.88 }),
  );
  shore.position.y = -0.2;
  island.add(shore);

  // Painted clay meadow mound
  const meadow = new THREE.Mesh(
    new THREE.CylinderGeometry(1.85, 2.25, 0.48, 28),
    new THREE.MeshStandardMaterial({ color: '#5f9a69', roughness: 0.82 }),
  );
  meadow.position.y = 0.16;
  island.add(meadow);

  // Ceramic saucer
  const saucer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.65, 0.1, 32),
    new THREE.MeshStandardMaterial({ color: '#f5ecd9', roughness: 0.32 }),
  );
  saucer.position.y = 0.46;
  island.add(saucer);

  // Handmade terracotta teacup
  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.46, 0.72, 32),
    new THREE.MeshStandardMaterial({ color: '#c96a42', roughness: 0.4 }),
  );
  cup.position.y = 0.86;
  island.add(cup);

  // Cream decorative glaze band
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.575, 0.545, 0.14, 32),
    new THREE.MeshStandardMaterial({ color: '#f5e8ce', roughness: 0.35 }),
  );
  band.position.y = 0.86;
  island.add(band);

  // Warm tea inside the cup
  const tea = new THREE.Mesh(
    new THREE.CircleGeometry(0.56, 28),
    new THREE.MeshStandardMaterial({ color: '#9f5728', roughness: 0.2 }),
  );
  tea.rotation.x = -Math.PI / 2;
  tea.position.y = 1.18;
  island.add(tea);

  // Teacup handle
  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.065, 12, 24, Math.PI * 1.15),
    new THREE.MeshStandardMaterial({ color: '#c96a42', roughness: 0.4 }),
  );
  handle.position.set(0.58, 0.88, 0);
  handle.rotation.z = -Math.PI * 0.58;
  island.add(handle);

  // Sparkling water droplet floating above the cup
  const droplet = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 20, 20),
    new THREE.MeshStandardMaterial({ color: '#64c5de', roughness: 0.12, metalness: 0.08 }),
  );
  droplet.scale.set(0.85, 1.25, 0.85);
  droplet.position.set(0, 1.78, 0);
  island.add(droplet);

  // Drag-to-orbit pointer/touch interaction
  let dragging = false;
  let lastX = 0;
  let yaw = 0.35;
  let yawVelocity = 0.004;

  canvas.addEventListener('pointerdown', (ev) => {
    dragging = true;
    lastX = ev.clientX;
    yawVelocity = 0;
    canvas.setPointerCapture(ev.pointerId);
  });

  canvas.addEventListener('pointermove', (ev) => {
    if (!dragging) return;
    const dx = ev.clientX - lastX;
    lastX = ev.clientX;
    yaw += dx * 0.008;
    yawVelocity = dx * 0.0012;
  });

  const endDrag = (ev: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    if (canvas.hasPointerCapture(ev.pointerId)) {
      canvas.releasePointerCapture(ev.pointerId);
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  window.addEventListener('resize', onResize);

  const clock = new THREE.Clock();
  const animate = () => {
    const t = clock.getElapsedTime();
    if (!dragging) {
      yaw += Math.max(0.0035, yawVelocity);
      yawVelocity *= 0.94;
    }
    island.rotation.y = yaw;
    droplet.position.y = 1.78 + Math.sin(t * 2.6) * 0.09;
    renderer.render(scene, camera);

    if (window.__BRAMBLEWICK__) {
      window.__BRAMBLEWICK__.frameCount += 1;
    }
    requestAnimationFrame(animate);
  };
  requestAnimationFrame(animate);

  return glMode;
}

function bootstrap(): void {
  const { standalone, almanacEnabled } = initBrowserAlmanac();

  const app = document.getElementById('app');
  if (!app) return;

  const stage = document.createElement('div');
  stage.className = 'bw-stage';
  app.appendChild(stage);

  if (IS_PREVIEW) {
    const badge = document.createElement('div');
    badge.className = 'bw-preview-badge';
    badge.setAttribute('role', 'status');
    badge.setAttribute('aria-label', 'Preview build');
    badge.innerHTML = `<span class="bw-preview-dot" aria-hidden="true"></span>Preview · v${APP_VERSION}`;
    stage.appendChild(badge);
  }

  const card = document.createElement('section');
  card.className = 'bw-hud-card';
  card.innerHTML = `
    <h1 class="bw-title">Bramblewick</h1>
    <p class="bw-subtitle">Drag to spin the teacup isle. Storage channel: <strong>${STORAGE_PREFIX}</strong>.</p>
  `;
  stage.appendChild(card);

  const webgl = mountPreviewDiorama(stage);

  window.__BRAMBLEWICK__ = {
    channel: APP_CHANNEL,
    storagePrefix: STORAGE_PREFIX,
    version: APP_VERSION,
    buildId: APP_BUILD_ID,
    standalone,
    almanacEnabled,
    webgl,
    frameCount: 0,
  };

  void registerServiceWorker();
}

bootstrap();
