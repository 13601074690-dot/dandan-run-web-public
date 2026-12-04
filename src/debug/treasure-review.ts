import type { GameApp } from '../game/game-app';
import { TREASURE_BOX } from '../config/treasure-box';
import { treasureBoxes } from '../game/treasure-box';
import { toThree } from '../render/coords';
import { updateCurve } from '../render/curved-world';
import { Vector3 } from 'three';

/** Opt-in review using the real streamed corridor, runner, render pipeline and case view. */
export function installTreasureReview(app: GameApp): void {
  // Leave the attract-page poster and its CSS blur before holding simulation.
  const driver = app as unknown as { wakeTitle(): void; menuMode: string };
  driver.wakeTitle(); driver.menuMode = 'run';
  app.debugPause();
  app.session.begin();
  app.route.distance = 120;
  app.session.distance = 120;
  app.model.reset(); app.visuals.clear();
  app.lobby.setVisible(false);
  app.menu.hideAll();
  app.hud.hideStart(); app.hud.hideRunHud(); app.hud.hideLoading(); app.hud.hideGameOver();
  app.architecture.update();
  app.runner.reset();
  app.runnerVisual.group.visible = true;
  app.runnerVisual.update(app.runner, app.route, 0.25, app.session.speed, true, false);
  app.runCamera.snap(app.runner);
  app.screenprint.applyProfile('run');
  app.screenprint.setFocus(null);
  updateCurve(toThree(app.route.position(app.route.distance)), toThree(app.route.heading(app.route.distance)));

  const chest = app.model.addObstacle('Low', 0, -2.2, 126.8, treasureBoxes(-1), 'lowCase');
  chest.treasure = { startedAt: null };
  // Put a normal coffee obstacle further ahead to retain an in-game scale reference.
  (app.spawner as unknown as { spawn(type: string, lane: number, z: number): void }).spawn('Dodge', 1, -145);
  let age = -1, playing = false, recording = false;
  const panel = document.createElement('div');
  panel.id = 'treasure-review';
  panel.style.cssText = 'position:fixed;z-index:100;left:14px;right:14px;bottom:14px;background:#13202eea;color:#ffe8a8;padding:14px 18px;border:1px solid #d1a650;border-radius:14px;font:14px/1.5 system-ui;max-width:700px;margin:auto;box-shadow:0 8px 36px #0008';
  panel.innerHTML = '<b>GTI 宝箱 · 实际跑道预览</b><span id="chest-phase" style="float:right">闭合</span><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:9px"><button id="chest-replay">重播开箱</button><button id="chest-closed">闭合</button><button id="chest-flash">弹开瞬间</button><button id="chest-open">开启保持</button><button id="chest-record">录制 4 秒</button><button id="chest-near">近看盒子</button><a href="/">返回游戏</a></div><div style="margin-top:8px">0.07 秒弹开 → 衰减回弹 · 金白光辉填满箱内并溢出箱口</div><a id="chest-download" style="display:none;color:#fff4cf">下载实际渲染录像</a>';
  for (const button of panel.querySelectorAll('button')) button.style.cssText = 'background:#ffe0a0;color:#1b2532;border:0;border-radius:6px;padding:7px 11px;cursor:pointer;font:inherit';
  document.body.appendChild(panel);
  const phase = panel.querySelector('#chest-phase')!;
  const sample = (value: number) => {
    age = value;
    chest.treasure!.startedAt = value < 0 ? null : app.spawner.clock - value;
    chest.boxes = treasureBoxes(value);
    app.visuals.sync(app.model, app.spawner.clock);
    const start = TREASURE_BOX.shakeSeconds + TREASURE_BOX.releaseSeconds;
    phase.textContent = value < 0 ? '闭合' : value < TREASURE_BOX.shakeSeconds ? '弹性晃动' : value < start ? '解扣' : value < start+TREASURE_BOX.openSeconds ? '瞬间弹开 / 金白光迸发' : value < start+TREASURE_BOX.openSeconds+TREASURE_BOX.reboundSeconds ? '箱盖回弹' : '开启 / 金白光辉';
    panel.dataset.age = String(value);
  };
  panel.querySelector('#chest-replay')!.addEventListener('click', () => { sample(0); playing = true; });
  panel.querySelector('#chest-closed')!.addEventListener('click', () => { playing = false; sample(-1); });
  panel.querySelector('#chest-flash')!.addEventListener('click', () => { playing = false; sample(TREASURE_BOX.shakeSeconds+TREASURE_BOX.releaseSeconds+TREASURE_BOX.openSeconds); });
  panel.querySelector('#chest-open')!.addEventListener('click', () => { playing = false; sample(1.65); });
  panel.querySelector('#chest-near')!.addEventListener('click', () => {
    const target = app.scene.getObjectByName(`obstacle-Low-${chest.id}`)!.getWorldPosition(new Vector3());
    const back = toThree(app.route.heading(chest.distance)).multiplyScalar(-3.3);
    app.camera.position.copy(target).add(back).add(new Vector3(-0.45, 1.9, 0));
    app.camera.lookAt(target.x, target.y + 0.65, target.z);
    app.camera.fov = 52; app.camera.updateProjectionMatrix();
  });
  panel.querySelector('#chest-record')!.addEventListener('click', () => {
    if (recording) return;
    recording = true;
    const stream = app.renderer.domElement.captureStream(30);
    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 6000000 });
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      const link = panel.querySelector<HTMLAnchorElement>('#chest-download')!;
      if (link.href.startsWith('blob:')) URL.revokeObjectURL(link.href);
      link.href = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
      link.download = 'GTI-golden-opening.webm'; link.style.display = 'inline-block';
      stream.getTracks().forEach(t => t.stop()); recording = false;
    };
    sample(0); playing = true; recorder.start();
    window.setTimeout(() => recorder.stop(), 4000);
  });
  let previous = performance.now();
  function frame(now: number): void {
    const dt = Math.min(0.05, (now-previous)/1000); previous = now;
    if (playing) sample(age + dt);
    requestAnimationFrame(frame);
  }
  sample(-1); requestAnimationFrame(frame);
}
