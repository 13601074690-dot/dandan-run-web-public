import {
  ACESFilmicToneMapping, Color, DirectionalLight, HemisphereLight, Mesh,
  MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace,
  Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { JifengAsset, preloadJifeng } from '../render/jifeng-asset';
import { JIFENG_SCALE } from '../config/jifeng';
import { GAME } from '../config/rules';
import { curveUniforms } from '../render/curved-world';

async function main(): Promise<void> {
  const host = document.getElementById('stage')!;
  const status = document.getElementById('status')!;
  await preloadJifeng();
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  host.appendChild(renderer.domElement);
  const scene = new Scene();
  scene.background = new Color(0xe3e0d9);
  scene.add(new HemisphereLight(0xdde8ee, 0x585f61, 1));
  const sun = new DirectionalLight(0xfff8ea, 1.16);
  sun.position.set(-7, 16, 9); scene.add(sun);
  const fill = new DirectionalLight(0xa8c8e0, .2);
  fill.position.set(9, 7, -8); scene.add(fill);
  const floor = new Mesh(new PlaneGeometry(200, 200), new MeshBasicMaterial({ color: 0xe3e0d9 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -.001; scene.add(floor);
  curveUniforms.curvature.value = 0;
  const actor = new JifengAsset(); scene.add(actor.group);
  const camera = new PerspectiveCamera(36, 1, .01, 250);
  const orbit = new OrbitControls(camera, renderer.domElement);
  const framing = JIFENG_SCALE / .51;
  orbit.target.set(0, .49 * framing, 0); orbit.enableDamping = true;
  orbit.minDistance = 1.25 * framing; orbit.maxDistance = 5 * framing;
  orbit.maxPolarAngle = Math.PI * .49;
  const views: Record<string, Vector3> = {
    front: new Vector3(0, .84, 2.2), side: new Vector3(2.2, .84, 0),
    rear: new Vector3(0, .84, -2.2), quarter: new Vector3(1.5, .98, 1.75),
  };
  function view(name: string): void {
    camera.position.copy(views[name]).multiplyScalar(framing); orbit.target.set(0, .49 * framing, 0); orbit.update();
    document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === name)));
  }
  document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b => b.addEventListener('click', () => view(b.dataset.view!)));
  view('quarter');
  function resize(): void {
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    camera.aspect = host.clientWidth / Math.max(1, host.clientHeight); camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize); resize();
  let playing = true, rate = 1, previous = performance.now(), recording = false, clock = 0, clip = 'run';
  const clipLabels: Record<string, string> = { run: '大幅度疾驰', runtrot: '小步快跑对照', runprevious: '早期版本对照' };
  const phase = document.getElementById('phase') as HTMLInputElement;
  const motionSelect = document.getElementById('motion') as HTMLSelectElement;
  motionSelect.addEventListener('change', () => {
    clip = motionSelect.value; clock = 0; actor.sample(clip, 0);
    status.textContent = `整体比例 ${Math.round(JIFENG_SCALE * 100)}% · ${clipLabels[clip]}`;
  });
  phase.addEventListener('input', () => {
    playing = false; play.textContent = '播放';
    clock = Number(phase.value) / 1000 * actor.duration(clip); actor.sample(clip, clock);
  });
  const play = document.getElementById('play') as HTMLButtonElement;
  play.addEventListener('click', () => { playing = !playing; play.textContent = playing ? '暂停' : '播放'; });
  document.getElementById('speed')!.addEventListener('change', e => { rate = Number((e.target as HTMLSelectElement).value); });
  document.getElementById('record')!.addEventListener('click', () => {
    if (recording) return;
    const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    if (!type) { status.textContent = '当前浏览器不支持录像；可直接观看循环预览'; return; }
    recording = true; playing = true; rate = 1; play.textContent = '暂停';
    motionSelect.disabled = true;
    (document.getElementById('speed') as HTMLSelectElement).value = '1';
    const button = document.getElementById('record') as HTMLButtonElement; button.disabled = true;
    const link = document.getElementById('download') as HTMLAnchorElement;
    link.hidden = true;
    clock = 0; actor.sample(clip, 0); view('front'); status.textContent = '录制中 · 正面 → 侧面 → 背面';
    const stream = renderer.domElement.captureStream(30), chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 7000000 });
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = () => {
      if (link.href.startsWith('blob:')) URL.revokeObjectURL(link.href);
      link.href = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
      link.download = clip === 'run' ? 'jifeng-gallop.webm' : clip === 'runtrot' ? 'jifeng-trot.webm' : 'jifeng-run-previous.webm'; link.hidden = false;
      stream.getTracks().forEach(t => t.stop()); recording = false; button.disabled = false;
      motionSelect.disabled = false;
      status.textContent = `整体比例 ${Math.round(JIFENG_SCALE * 100)}% · ${clipLabels[clip]}`;
    };
    recorder.start();
    window.setTimeout(() => view('side'), 3000);
    window.setTimeout(() => view('rear'), 6000);
    window.setTimeout(() => recorder.stop(), 9000);
  });
  document.getElementById('snapshot')!.addEventListener('click', () => {
    renderer.render(scene, camera);
    const link = document.createElement('a'); link.href = renderer.domElement.toDataURL('image/png');
    link.download = `jifeng-${clip}-${phase.value}.png`; link.click();
  });
  status.textContent = `整体比例 ${Math.round(JIFENG_SCALE * 100)}% · 大幅度疾驰`;
  function frame(now: number): void {
    const dt = Math.min(.05, Math.max(0, (now - previous) / 1000)); previous = now;
    if (playing) {
      clock = (clock + dt * rate * Math.max(.8, Math.min(1.8, GAME.baseSpeed / 10))) % actor.duration(clip);
      actor.sample(clip, clock); phase.value = String(Math.round(clock / actor.duration(clip) * 1000));
    }
    orbit.update(); renderer.render(scene, camera); requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
void main().catch(error => { document.getElementById('status')!.textContent = `预览加载失败：${String(error)}`; console.error(error); });
