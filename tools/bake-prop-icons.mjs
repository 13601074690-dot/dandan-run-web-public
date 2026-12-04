/**
 * Offline prop icon & 24-frame turntable sprite atlas baker.
 *
 * Uses Vite dev server on port 4182 + Playwright Chromium (D3D11) to render
 * Three.js models with the exact studio lighting, RoomEnvironment, materials,
 * and #15121c comic silhouette outline + drop shadow used by PropBadgeRenderer
 * and the approved Red Wolf hand cannon hazard pin.
 *
 * Outputs:
 *   - public/assets/ui/hazard-pins/{c4,grenade,emp,arrow,cannon}.png (288x288 RGBA)
 *   - public/assets/ui/props/<key>.png (256x256 RGBA static hero icon)
 *   - public/assets/ui/props/<key>-spin.webp (6x4 @ 192x192 = 1152x768)
 *   - public/assets/ui/props/<key>-spin-lg.webp (6x4 @ 448x448 = 2688x1792, 6 character props)
 *   - public/assets/ui/props/manifest.json
 *
 * Run: node tools/bake-prop-icons.mjs
 * Optional: node tools/bake-prop-icons.mjs --probe-hazards
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import sharp from 'sharp';

const require = createRequire(path.resolve('package.json'));
const { chromium } = require('playwright-core');

const ROOT = process.cwd();
const PORT = 4182;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
const PROBE_HAZARDS = process.argv.includes('--probe-hazards');

const HAZARD_DIR = path.join(ROOT, 'public/assets/ui/hazard-pins');
const PROPS_DIR = path.join(ROOT, 'public/assets/ui/props');
const PROBE_OUT = path.join(ROOT, 'output/review-bake/hazard-candidates.png');

const COLS = 6;
const ROWS = 4;
const FRAMES = 24;
const SMALL_FRAME = 192;
const LARGE_FRAME = 448;
const ICON_SIZE = 256;
const PIN_SIZE = 288;
const BAKE_FILL = 0.75;

const HAZARD_SPECS = [
  {
    kind: 'cannon',
    glb: '/assets/props/hazard-cannon.glb',
    rot: [0.24, 1.08, 0.80, 'ZYX'],
    span: 0.85,
    depthOffset: 0.54,
    strokePx: 11,
    emissiveLift: 'cannon',
  },
  {
    kind: 'c4',
    glb: '/assets/props/hazard-c4.glb',
    rot: [0.92, -0.28, 0.18, 'ZYX'],
    span: 0.85,
    depthOffset: 0.54,
    strokePx: 11,
    emissiveLift: 'subtle-04',
  },
  {
    kind: 'grenade',
    glb: '/assets/props/hazard-grenade.glb',
    rot: [0.42, 0.52, -0.14, 'ZYX'],
    span: 0.85,
    depthOffset: 0.54,
    strokePx: 11,
    emissiveLift: 'subtle-02',
  },
  {
    kind: 'emp',
    glb: '/assets/props/hazard-emp.glb',
    rot: [0.24, -0.70, 0.14, 'ZYX'],
    span: 0.85,
    depthOffset: 0.54,
    strokePx: 11,
    emissiveLift: 'subtle-05',
  },
  {
    kind: 'arrow',
    procedural: 'arrow',
    rot: [-0.22, 0.36, 0.58, 'ZYX'],
    span: 0.86,
    depthOffset: 0.54,
    strokePx: 11,
    emissiveLift: 'none',
  },
];

const EXTRA_PROP_KEYS = [
  'tete-hive-closed',
  'reward-stim',
  'reward-rose',
  'reward-toy',
  'reward-drone',
  'jifeng-spike',
];

async function waitForServer(url) {
  for (let i = 0; i < 80; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Vite server timeout on ${url}`);
}

function decodeDataUrl(dataUrl) {
  const comma = dataUrl.indexOf(',');
  return Buffer.from(dataUrl.slice(comma + 1), 'base64');
}

async function writePng(outPath, dataUrl) {
  const raw = decodeDataUrl(dataUrl);
  await sharp(raw).png({ compressionLevel: 9 }).toFile(outPath);
}

async function writeWebp(outPath, dataUrl) {
  const raw = decodeDataUrl(dataUrl);
  await sharp(raw)
    .webp({ quality: 92, alphaQuality: 100, effort: 4 })
    .toFile(outPath);
}

const vite = spawn(
  process.execPath,
  [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
  { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
);

let viteLog = '';
vite.stdout.on('data', (chunk) => { viteLog += chunk.toString(); });
vite.stderr.on('data', (chunk) => { viteLog += chunk.toString(); });

let browser;
try {
  await waitForServer(BASE_URL);

  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
  });

  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('pageerror', (err) => console.error('[bake pageerror]', err));

  // Avoid booting the full 3D game scene; keep origin at BASE_URL so Vite serves ES modules & GLBs.
  await page.route(BASE_URL, (route) => {
    route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>',
    });
  });

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });

  if (PROBE_HAZARDS) {
    const candidateSheet = await page.evaluate(async ({ PIN_SIZE }) => {
      const THREE = await import('/node_modules/three/build/three.module.js');
      const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
      const { MeshoptDecoder } = await import('/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js');
      const { RoomEnvironment } = await import('/node_modules/three/examples/jsm/environments/RoomEnvironment.js');
      const { PROP_RAMP } = await import('/src/render/prop-models.ts');

      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);

      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
      renderer.setSize(PIN_SIZE * 2, PIN_SIZE * 2, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setClearColor(0x000000, 0);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      const scene = new THREE.Scene();
      scene.environment = env;
      scene.add(new THREE.HemisphereLight(0xffffff, 0x3b4058, 1.35));
      const key = new THREE.DirectionalLight(0xffffff, 2.0);
      key.position.set(1.8, 2.8, 2.5);
      const rim = new THREE.DirectionalLight(0xd4f0ff, 1.35);
      rim.position.set(-2.3, 1.2, -1.8);
      scene.add(key, rim);

      const cam = new THREE.PerspectiveCamera(26, 1, 0.05, 50);

      function buildArrow() {
        const g = new THREE.Group();
        const toon = (color, emissive = 0x000000) => new THREE.MeshToonMaterial({ color, gradientMap: PROP_RAMP, emissive });
        const glow = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
        const addPart = (geo, mat, at, rot = [0, 0, 0]) => {
          const m = new THREE.Mesh(geo, mat);
          m.position.set(...at);
          m.rotation.set(...rot);
          g.add(m);
        };
        addPart(new THREE.CylinderGeometry(0.032, 0.032, 1.15, 10), toon(0x2a2f3a), [0, 0.55, 0]);
        addPart(new THREE.ConeGeometry(0.095, 0.22, 10), toon(0x9fb2c8, 0x10253a), [0, -0.02, 0], [Math.PI, 0, 0]);
        for (let i = 0; i < 3; i += 1) {
          addPart(new THREE.BoxGeometry(0.02, 0.24, 0.16), toon(0x5fe1ff, 0x0b4a66), [0, 1.0, 0], [0, (i * Math.PI) / 1.5, 0]);
        }
        addPart(new THREE.TorusGeometry(0.08, 0.024, 8, 16), glow(0x9ff4ff), [0, 0.2, 0], [Math.PI / 2, 0, 0]);
        return g;
      }

      function normalizeModel(obj, liftMode) {
        const root = new THREE.Group();
        root.add(obj);
        const box0 = new THREE.Box3().setFromObject(root);
        const size0 = new THREE.Vector3();
        const center0 = new THREE.Vector3();
        box0.getSize(size0);
        box0.getCenter(center0);
        const scale = 1 / (Math.max(size0.x, size0.y, size0.z) || 1);
        obj.scale.setScalar(scale);
        obj.position.sub(center0.multiplyScalar(scale));
        if (liftMode !== 'none') {
          root.traverse((o) => {
            if (!o.isMesh) return;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) {
              if (!m || !m.isMeshStandardMaterial) continue;
              if (liftMode === 'cannon') {
                if (m.emissive && m.emissive.getHex() !== 0) m.emissiveIntensity = 0.85;
                else { m.emissive.copy(m.color); m.emissiveIntensity = 0.16; }
              } else if (liftMode === 'subtle') {
                if (m.emissive && m.emissive.getHex() !== 0) m.emissiveIntensity = Math.max(m.emissiveIntensity, 0.9);
                else { m.emissive.copy(m.color); m.emissiveIntensity = 0.14; }
              } else if (liftMode === 'standard') {
                if (!m.emissive || m.emissive.getHex() === 0) {
                  m.emissive.copy(m.color);
                  m.emissiveIntensity = 0.08;
                }
              }
            }
          });
        }
        return root;
      }

      function renderPose(root, rot, span = 0.85, strokePx = 11) {
        scene.add(root);
        root.rotation.set(rot[0], rot[1], rot[2], rot[3] || 'ZYX');
        root.position.set(0, 0, 0);
        root.updateWorldMatrix(true, true);
        const b = new THREE.Box3().setFromObject(root);
        const c = new THREE.Vector3();
        const s = new THREE.Vector3();
        b.getCenter(c);
        b.getSize(s);
        root.position.sub(c);
        const maxSpan = Math.max(s.x, s.y);
        const fovRad = (cam.fov * Math.PI) / 180;
        const dist = (maxSpan / span) / (2 * Math.tan(fovRad / 2)) + s.z * 0.54;
        cam.position.set(0, 0, dist);
        cam.lookAt(0, 0, 0);
        cam.updateProjectionMatrix();
        renderer.clear();
        renderer.render(scene, cam);
        scene.remove(root);

        const raw = document.createElement('canvas');
        raw.width = raw.height = PIN_SIZE;
        const rctx = raw.getContext('2d');
        rctx.imageSmoothingEnabled = true;
        rctx.imageSmoothingQuality = 'high';
        rctx.drawImage(renderer.domElement, 0, 0, PIN_SIZE, PIN_SIZE);

        const sil = document.createElement('canvas');
        sil.width = sil.height = PIN_SIZE;
        const sctx = sil.getContext('2d');
        sctx.drawImage(raw, 0, 0);
        sctx.globalCompositeOperation = 'source-in';
        sctx.fillStyle = '#15121c';
        sctx.fillRect(0, 0, PIN_SIZE, PIN_SIZE);

        const out = document.createElement('canvas');
        out.width = out.height = PIN_SIZE;
        const octx = out.getContext('2d');
        const samples = 24;
        for (let r = strokePx; r >= 2; r -= 2) {
          for (let i = 0; i < samples; i += 1) {
            const a = (i / samples) * Math.PI * 2;
            octx.drawImage(sil, Math.cos(a) * r, Math.sin(a) * r);
          }
        }
        octx.drawImage(raw, 0, 0);
        return out;
      }

      const candidates = [
        { label: 'c4_A', glb: '/assets/props/hazard-c4.glb', lift: 'standard', rot: [0.78, -0.36, 0.22, 'ZYX'] },
        { label: 'c4_B', glb: '/assets/props/hazard-c4.glb', lift: 'standard', rot: [0.95, -0.25, 0.18, 'ZYX'] },
        { label: 'gren_A', glb: '/assets/props/hazard-grenade.glb', lift: 'standard', rot: [0.26, 0.58, -0.14, 'ZYX'] },
        { label: 'gren_B', glb: '/assets/props/hazard-grenade.glb', lift: 'subtle', rot: [0.22, 0.42, -0.10, 'ZYX'] },
        { label: 'emp_A', glb: '/assets/props/hazard-emp.glb', lift: 'subtle', rot: [0.22, -0.68, 0.14, 'ZYX'] },
        { label: 'emp_B', glb: '/assets/props/hazard-emp.glb', lift: 'standard', rot: [0.22, -0.82, 0.16, 'ZYX'] },
        { label: 'arrow_A', proc: 'arrow', lift: 'none', rot: [0.24, 0.36, 2.52, 'ZYX'] },
        { label: 'arrow_B', proc: 'arrow', lift: 'none', rot: [-0.20, 0.45, 2.52, 'ZYX'] },
      ];

      const sheet = document.createElement('canvas');
      sheet.width = PIN_SIZE * 4;
      sheet.height = PIN_SIZE * 2;
      const ctx = sheet.getContext('2d');
      ctx.fillStyle = '#fffaf0';
      ctx.fillRect(0, 0, sheet.width, sheet.height);

      for (let i = 0; i < candidates.length; i += 1) {
        const c = candidates[i];
        const obj = c.proc ? buildArrow() : (await loader.loadAsync(c.glb)).scene;
        const root = normalizeModel(obj, c.lift);
        const rendered = renderPose(root, c.rot);
        const gx = (i % 4) * PIN_SIZE;
        const gy = Math.floor(i / 4) * PIN_SIZE;
        ctx.drawImage(rendered, gx, gy);
        ctx.fillStyle = '#15121c';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText(c.label, gx + 10, gy + 24);
      }

      return sheet.toDataURL('image/png');
    }, { PIN_SIZE });

    fs.mkdirSync(path.dirname(PROBE_OUT), { recursive: true });
    await writePng(PROBE_OUT, candidateSheet);
    console.log('Saved hazard candidate probe:', PROBE_OUT);
    process.exit(0);
  }

  // Full production bake
  const baked = await page.evaluate(async ({
    HAZARD_SPECS,
    EXTRA_PROP_KEYS,
    COLS,
    ROWS,
    FRAMES,
    SMALL_FRAME,
    LARGE_FRAME,
    ICON_SIZE,
    PIN_SIZE,
    BAKE_FILL,
  }) => {
    const THREE = await import('/node_modules/three/build/three.module.js');
    const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
    const { MeshoptDecoder } = await import('/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js');
    const { RoomEnvironment } = await import('/node_modules/three/examples/jsm/environments/RoomEnvironment.js');
    const { BADGE_STYLE, CHARACTER_PROPS } = await import('/src/config/lobby-fx.ts');
    const { GLB_TEXTURE_LIFT, PROP_RAMP, loadPropTemplate } = await import('/src/render/prop-models.ts');

    const INK = '#15121c';

    // ---------- Part A: Hazard Pins (288x288) ----------
    const gltfLoader = new GLTFLoader();
    gltfLoader.setMeshoptDecoder(MeshoptDecoder);

    const pinRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    pinRenderer.setSize(PIN_SIZE * 2, PIN_SIZE * 2, false);
    pinRenderer.outputColorSpace = THREE.SRGBColorSpace;
    pinRenderer.toneMapping = THREE.NoToneMapping;
    pinRenderer.setClearColor(0x000000, 0);

    const pinPmrem = new THREE.PMREMGenerator(pinRenderer);
    const pinEnv = pinPmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const pinScene = new THREE.Scene();
    pinScene.environment = pinEnv;
    pinScene.add(new THREE.HemisphereLight(0xffffff, 0x3b4058, 1.35));
    const pinKey = new THREE.DirectionalLight(0xffffff, 2.0);
    pinKey.position.set(1.8, 2.8, 2.5);
    const pinRim = new THREE.DirectionalLight(0xd4f0ff, 1.35);
    pinRim.position.set(-2.3, 1.2, -1.8);
    pinScene.add(pinKey, pinRim);
    const pinCam = new THREE.PerspectiveCamera(26, 1, 0.05, 50);

    function buildProceduralArrow() {
      const g = new THREE.Group();
      const toon = (color, emissive = 0x000000) => new THREE.MeshToonMaterial({ color, gradientMap: PROP_RAMP, emissive });
      const glow = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
      const addPart = (geo, mat, at, rot = [0, 0, 0]) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(...at);
        m.rotation.set(...rot);
        g.add(m);
      };
      addPart(new THREE.CylinderGeometry(0.032, 0.032, 1.15, 12), toon(0x2a2f3a), [0, 0.55, 0]);
      addPart(new THREE.ConeGeometry(0.095, 0.22, 12), toon(0x9fb2c8, 0x10253a), [0, -0.02, 0], [Math.PI, 0, 0]);
      for (let i = 0; i < 3; i += 1) {
        addPart(new THREE.BoxGeometry(0.02, 0.24, 0.16), toon(0x5fe1ff, 0x0b4a66), [0, 1.0, 0], [0, (i * Math.PI) / 1.5, 0]);
      }
      addPart(new THREE.TorusGeometry(0.08, 0.024, 8, 16), glow(0x9ff4ff), [0, 0.2, 0], [Math.PI / 2, 0, 0]);
      return g;
    }

    function dilateOutline(rawCanvas, size, strokePx, dropX = 0, dropY = 0) {
      const sil = document.createElement('canvas');
      sil.width = sil.height = size;
      const sctx = sil.getContext('2d');
      sctx.drawImage(rawCanvas, 0, 0, size, size);
      sctx.globalCompositeOperation = 'source-in';
      sctx.fillStyle = INK;
      sctx.fillRect(0, 0, size, size);

      const dil = document.createElement('canvas');
      dil.width = dil.height = size;
      const dctx = dil.getContext('2d');
      const samples = 48;
      dctx.drawImage(sil, 0, 0);
      const step = strokePx > 6 ? 1.5 : 1.2;
      for (let r = strokePx; r >= 1.0; r -= step) {
        for (let i = 0; i < samples; i += 1) {
          const a = (i / samples) * Math.PI * 2;
          dctx.drawImage(sil, Math.cos(a) * r, Math.sin(a) * r);
        }
      }

      const out = document.createElement('canvas');
      out.width = out.height = size;
      const octx = out.getContext('2d');
      if (dropX !== 0 || dropY !== 0) {
        octx.drawImage(dil, dropX, dropY);
      }
      octx.drawImage(dil, 0, 0);
      octx.drawImage(rawCanvas, 0, 0, size, size);
      return out;
    }

    const hazardPins = {};
    for (const spec of HAZARD_SPECS) {
      const obj = spec.procedural === 'arrow'
        ? buildProceduralArrow()
        : (await gltfLoader.loadAsync(spec.glb)).scene;

      const root = new THREE.Group();
      root.add(obj);
      const box0 = new THREE.Box3().setFromObject(root);
      const size0 = new THREE.Vector3();
      const center0 = new THREE.Vector3();
      box0.getSize(size0);
      box0.getCenter(center0);
      const scale = 1 / (Math.max(size0.x, size0.y, size0.z) || 1);
      obj.scale.setScalar(scale);
      obj.position.sub(center0.multiplyScalar(scale));

      if (spec.emissiveLift !== 'none') {
        root.traverse((o) => {
          if (!o.isMesh) return;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) {
            if (!m || !m.isMeshStandardMaterial) continue;
            if (spec.emissiveLift === 'cannon') {
              if (m.emissive && m.emissive.getHex() !== 0) m.emissiveIntensity = 0.85;
              else { m.emissive.copy(m.color); m.emissiveIntensity = 0.16; }
            } else if (spec.emissiveLift.startsWith('subtle-')) {
              const lift = Number(spec.emissiveLift.slice(7)) / 100;
              if (m.emissive && m.emissive.getHex() !== 0) m.emissiveIntensity = Math.max(m.emissiveIntensity, 0.9);
              else { m.emissive.copy(m.color); m.emissiveIntensity = lift; }
            }
          }
        });
      }

      root.rotation.set(spec.rot[0], spec.rot[1], spec.rot[2], spec.rot[3]);
      root.position.set(0, 0, 0);
      root.updateWorldMatrix(true, true);
      const b = new THREE.Box3().setFromObject(root);
      const c = new THREE.Vector3();
      const s = new THREE.Vector3();
      b.getCenter(c);
      b.getSize(s);
      root.position.sub(c);

      const maxSpan = Math.max(s.x, s.y);
      const fovRad = (pinCam.fov * Math.PI) / 180;
      const dist = (maxSpan / spec.span) / (2 * Math.tan(fovRad / 2)) + s.z * spec.depthOffset;
      pinCam.position.set(0, 0, dist);
      pinCam.lookAt(0, 0, 0);
      pinCam.updateProjectionMatrix();

      pinScene.add(root);
      pinRenderer.clear();
      pinRenderer.render(pinScene, pinCam);
      pinScene.remove(root);

      const raw = document.createElement('canvas');
      raw.width = raw.height = PIN_SIZE;
      const rctx = raw.getContext('2d');
      rctx.imageSmoothingEnabled = true;
      rctx.imageSmoothingQuality = 'high';
      rctx.drawImage(pinRenderer.domElement, 0, 0, PIN_SIZE, PIN_SIZE);

      const out = dilateOutline(raw, PIN_SIZE, spec.strokePx, 0, 0);
      hazardPins[spec.kind] = out.toDataURL('image/png');
    }

    pinEnv.dispose();
    pinPmrem.dispose();
    pinRenderer.dispose();

    // ---------- Part B: UI Prop Icons & 24-Frame Turntable Atlases ----------
    // Match PropBadgeRenderer scene, lighting, RoomEnvironment, materials, and projected fit.
    const propRenderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
    });
    propRenderer.setPixelRatio(1);
    propRenderer.outputColorSpace = THREE.SRGBColorSpace;
    propRenderer.setClearColor(0x000000, 0);

    const propPmrem = new THREE.PMREMGenerator(propRenderer);
    const propEnvTarget = propPmrem.fromScene(new RoomEnvironment(), 0.04, 0.1, 50, { size: 64 });
    propPmrem.dispose();

    const propScene = new THREE.Scene();
    propScene.environment = propEnvTarget.texture;
    propScene.environmentIntensity = 0.75;
    propScene.add(new THREE.HemisphereLight(0xffffff, 0x3a3f58, 1.35));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.5);
    keyLight.position.set(1.6, 2.7, 2.3);
    const rimLight = new THREE.DirectionalLight(0xc6ecff, 1.7);
    rimLight.position.set(-2.3, 1.3, -1.9);
    propScene.add(keyLight, rimLight);

    const propCam = new THREE.PerspectiveCamera(26, 1, 0.05, 60);

    const badgeMaterials = new WeakMap();
    function badgeMaterial(source) {
      if (source.userData.preservePropMaterial) return source;
      const cached = badgeMaterials.get(source);
      if (cached) return cached;
      let material = source;
      if (source.isMeshStandardMaterial) {
        material = new THREE.MeshToonMaterial({
          map: source.map ?? null,
          color: source.map ? 0xffffff : source.color.clone(),
          emissive: source.emissive.clone(),
          emissiveMap: source.emissiveMap ?? null,
          emissiveIntensity: source.emissiveIntensity,
          gradientMap: PROP_RAMP,
          transparent: source.transparent,
          alphaTest: source.alphaTest,
          side: source.side,
        });
        if (source.map) material.color.setScalar(GLB_TEXTURE_LIFT);
      }
      badgeMaterials.set(source, material);
      return material;
    }

    const FIT_ANGLES = 48;
    const FIT_COS = Array.from({ length: FIT_ANGLES }, (_, i) => Math.cos((i / FIT_ANGLES) * Math.PI * 2));
    const FIT_SIN = Array.from({ length: FIT_ANGLES }, (_, i) => Math.sin((i / FIT_ANGLES) * Math.PI * 2));

    function samplePoints(model) {
      model.updateWorldMatrix(true, true);
      const meshes = [];
      let total = 0;
      model.traverse((object) => {
        if (!object.isMesh || !object.geometry.getAttribute('position')) return;
        meshes.push(object);
        total += object.geometry.getAttribute('position').count;
      });
      const stride = Math.max(1, Math.ceil(total / 2400));
      const values = [];
      const vertex = new THREE.Vector3();
      let radius = 0.05;
      for (const part of meshes) {
        const position = part.geometry.getAttribute('position');
        const step = position.count <= 256 ? 1 : stride;
        for (let i = 0; i < position.count; i += step) {
          vertex.fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld);
          values.push(vertex.x, vertex.y, vertex.z);
          radius = Math.max(radius, vertex.length());
        }
      }
      return { points: new Float32Array(values), radius };
    }

    function projectedExtents(points, distance, tanHalf, cosE, sinE) {
      let x = 0;
      let low = Infinity;
      let high = -Infinity;
      for (let a = 0; a < FIT_ANGLES; a += 1) {
        const c = FIT_COS[a];
        const s = FIT_SIN[a];
        for (let i = 0; i < points.length; i += 3) {
          const px = points[i];
          const py = points[i + 1];
          const pz = points[i + 2];
          const rx = px * c + pz * s;
          const rz = pz * c - px * s;
          const k = 1 / ((distance - (py * sinE + rz * cosE)) * tanHalf);
          const up = (py * cosE - rz * sinE) * k;
          const across = Math.abs(rx) * k;
          if (across > x) x = across;
          if (up < low) low = up;
          if (up > high) high = up;
        }
      }
      return { x, low, high };
    }

    function computeFit(points, radius, fill = BAKE_FILL) {
      const half = (propCam.fov * Math.PI) / 360;
      const tanHalf = Math.tan(half);
      const elevation = (BADGE_STYLE.elevation * Math.PI) / 180;
      const cosE = Math.cos(elevation);
      const sinE = Math.sin(elevation);
      let distance = radius / (Math.sin(half) * fill);
      let extents = projectedExtents(points, distance, tanHalf, cosE, sinE);
      for (let pass = 0; pass < 4; pass += 1) {
        const span = Math.max(extents.x, (extents.high - extents.low) / 2, 1e-4);
        distance = Math.max(radius * 1.2, (distance * span) / fill);
        extents = projectedExtents(points, distance, tanHalf, cosE, sinE);
      }
      const centre = (extents.high + extents.low) / 2;
      return { distance, shift: -centre * distance * tanHalf };
    }

    function renderPropFrame(model, fit, radius, angle, frameSize, strokePx, dropY) {
      const ss = frameSize * 2;
      propRenderer.setSize(ss, ss, false);

      const elevation = (BADGE_STYLE.elevation * Math.PI) / 180;
      const cosE = Math.cos(elevation);
      const sinE = Math.sin(elevation);

      model.rotation.set(0, angle, 0);
      model.position.set(0, cosE * fit.shift, -sinE * fit.shift);
      const reach = (radius + Math.abs(fit.shift)) * 1.5;
      propCam.aspect = 1;
      propCam.position.set(0, sinE * fit.distance, cosE * fit.distance);
      propCam.near = Math.max(0.01, fit.distance - reach);
      propCam.far = fit.distance + reach;
      propCam.lookAt(0, 0, 0);
      propCam.updateProjectionMatrix();

      propRenderer.setViewport(0, 0, ss, ss);
      propRenderer.clear();
      propRenderer.render(propScene, propCam);

      const raw = document.createElement('canvas');
      raw.width = raw.height = frameSize;
      const rctx = raw.getContext('2d');
      rctx.imageSmoothingEnabled = true;
      rctx.imageSmoothingQuality = 'high';
      rctx.drawImage(propRenderer.domElement, 0, 0, frameSize, frameSize);

      return dilateOutline(raw, frameSize, strokePx, 0, dropY);
    }

    const characterPropKeys = Object.values(CHARACTER_PROPS).flatMap((pair) => pair.map((p) => p.key));
    const allPropKeys = [...characterPropKeys, ...EXTRA_PROP_KEYS];
    const characterKeySet = new Set(characterPropKeys);

    const propsOut = {};
    for (const key of allPropKeys) {
      const template = await loadPropTemplate(key);
      const model = template.clone(true);
      model.traverse((object) => {
        if (!object.isMesh) return;
        object.material = Array.isArray(object.material)
          ? object.material.map((m) => badgeMaterial(m))
          : badgeMaterial(object.material);
      });

      const { points, radius } = samplePoints(model);
      const fit = computeFit(points, radius, BAKE_FILL);
      propScene.add(model);

      // 1. Static hero icon (256x256) at BADGE_STYLE.startAngle
      const iconCanvas = renderPropFrame(model, fit, radius, BADGE_STYLE.startAngle, ICON_SIZE, 6.0, 7.4);

      // 2. Small turntable sheet (6x4 @ 192x192)
      const smSheet = document.createElement('canvas');
      smSheet.width = COLS * SMALL_FRAME;
      smSheet.height = ROWS * SMALL_FRAME;
      const smCtx = smSheet.getContext('2d');
      for (let i = 0; i < FRAMES; i += 1) {
        const angle = BADGE_STYLE.startAngle + (i / FRAMES) * Math.PI * 2;
        const cell = renderPropFrame(model, fit, radius, angle, SMALL_FRAME, 4.5, 5.5);
        smCtx.drawImage(cell, (i % COLS) * SMALL_FRAME, Math.floor(i / COLS) * SMALL_FRAME);
      }

      // 3. Large turntable sheet (6x4 @ 448x448) for the 6 CHARACTER_PROPS
      let spinLgUrl = null;
      if (characterKeySet.has(key)) {
        const lgSheet = document.createElement('canvas');
        lgSheet.width = COLS * LARGE_FRAME;
        lgSheet.height = ROWS * LARGE_FRAME;
        const lgCtx = lgSheet.getContext('2d');
        for (let i = 0; i < FRAMES; i += 1) {
          const angle = BADGE_STYLE.startAngle + (i / FRAMES) * Math.PI * 2;
          const cell = renderPropFrame(model, fit, radius, angle, LARGE_FRAME, 7.5, 9.0);
          lgCtx.drawImage(cell, (i % COLS) * LARGE_FRAME, Math.floor(i / COLS) * LARGE_FRAME);
        }
        spinLgUrl = lgSheet.toDataURL('image/png');
      }

      propScene.remove(model);
      propsOut[key] = {
        hasLg: characterKeySet.has(key),
        iconUrl: iconCanvas.toDataURL('image/png'),
        spinUrl: smSheet.toDataURL('image/png'),
        spinLgUrl,
      };
    }

    propEnvTarget.dispose();
    propRenderer.dispose();

    return {
      startAngle: BADGE_STYLE.startAngle,
      hazardPins,
      propsOut,
    };
  }, {
    HAZARD_SPECS,
    EXTRA_PROP_KEYS,
    COLS,
    ROWS,
    FRAMES,
    SMALL_FRAME,
    LARGE_FRAME,
    ICON_SIZE,
    PIN_SIZE,
    BAKE_FILL,
  });

  fs.mkdirSync(HAZARD_DIR, { recursive: true });
  fs.mkdirSync(PROPS_DIR, { recursive: true });

  for (const [kind, dataUrl] of Object.entries(baked.hazardPins)) {
    const outPath = path.join(HAZARD_DIR, `${kind}.png`);
    await writePng(outPath, dataUrl);
    const meta = await sharp(outPath).metadata();
    console.log(`[hazard-pin] ${kind}.png ${meta.width}x${meta.height} (${fs.statSync(outPath).size} B)`);
  }

  const manifestProps = {};
  for (const [key, data] of Object.entries(baked.propsOut)) {
    const iconRel = `assets/ui/props/${key}.png`;
    const spinRel = `assets/ui/props/${key}-spin.webp`;
    await writePng(path.join(ROOT, 'public', iconRel), data.iconUrl);
    await writeWebp(path.join(ROOT, 'public', spinRel), data.spinUrl);

    const entry = {
      icon: iconRel,
      spin: spinRel,
      frameSize: SMALL_FRAME,
    };

    if (data.hasLg && data.spinLgUrl) {
      const spinLgRel = `assets/ui/props/${key}-spin-lg.webp`;
      await writeWebp(path.join(ROOT, 'public', spinLgRel), data.spinLgUrl);
      entry.spinLg = spinLgRel;
      entry.frameSizeLg = LARGE_FRAME;
    }

    manifestProps[key] = entry;
    const iconBytes = fs.statSync(path.join(ROOT, 'public', iconRel)).size;
    const spinBytes = fs.statSync(path.join(ROOT, 'public', spinRel)).size;
    const lgBytes = entry.spinLg ? fs.statSync(path.join(ROOT, 'public', entry.spinLg)).size : 0;
    console.log(
      `[prop] ${key}: png=${(iconBytes / 1024).toFixed(1)}KB, spin=${(spinBytes / 1024).toFixed(1)}KB`
      + (lgBytes ? `, spin-lg=${(lgBytes / 1024).toFixed(1)}KB` : ''),
    );
  }

  const manifest = {
    version: 1,
    cols: COLS,
    rows: ROWS,
    frames: FRAMES,
    startAngle: baked.startAngle,
    props: manifestProps,
  };
  const manifestPath = path.join(PROPS_DIR, 'manifest.json');
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${manifestPath} (${Object.keys(manifestProps).length} props)`);
} finally {
  if (browser) await browser.close();
  vite.kill('SIGTERM');
  if (viteLog && process.exitCode) {
    console.error('Vite output:\n', viteLog.slice(-1500));
  }
}
