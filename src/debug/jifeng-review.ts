import type { GameApp } from '../game/game-app';
import { toThree } from '../render/coords';
import { updateCurve } from '../render/curved-world';
import { CHARACTERS } from '../config/characters';
import { MENU } from '../config/rules';
import { JIFENG_OPENING_LIVE } from '../config/jifeng-opening';
import { CAPTURE_TIMING } from '../game/capture-timeline';
import { Matrix4 } from 'three';
import type { CaptureSurfacePart } from '../render/capture-surface';
/** Visible opt-in controls exercise actual collision/render paths, without browser internals. */
export function installJifengReview(app: GameApp): void {
    const driver = app as unknown as {
        wakeTitle(): void;
        menuMode: string;
        resetRun(): void;
        enterFollowing(): void;
    };
    let playing = false, studio = false, last = performance.now();
    const panel = document.createElement('div');
    panel.id = 'jifeng-review';
    panel.style.cssText = 'position:fixed;z-index:100;left:10px;top:100px;background:#172330ee;color:#fff1cb;border:1px solid #ca9a62;border-radius:9px;padding:10px;font:12px/1.5 system-ui;max-width:410px';
    panel.innerHTML = '<b>疾风 · 实机验证</b><div style="display:flex;gap:5px;flex-wrap:wrap;margin:6px 0"><button data-act="opening">重播开场</button><button data-act="shot">腾空定格</button><button data-act="run">追击画面</button><button data-act="studio">正面材质</button><button data-act="hit">撞整面障碍</button><button data-act="second">再次撞击</button><button data-act="recover">15秒恢复</button><button data-act="play">播放/暂停</button><button data-act="step">前进0.5秒</button><button data-act="character">切换角色</button><button data-act="side">侧看抓捕</button><button data-act="record">录制8秒</button><button data-act="save">保存画面</button><a href="/">返回游戏</a></div><pre id="jifeng-status" style="margin:0;max-height:220px;overflow:auto;white-space:pre-wrap"></pre><a id="jifeng-video" hidden>下载实机录像</a><a id="jifeng-image" hidden>下载画面</a>';
    panel.querySelectorAll('button').forEach(b => b.style.cssText = 'font:inherit;background:#ffe4b2;border:0;border-radius:4px;padding:4px 7px;cursor:pointer');
    document.body.appendChild(panel);
    panel.style.maxWidth = '340px';
    panel.style.top = '70px';
    const samples = document.createElement('details');
    samples.innerHTML = `<summary>分镜与抓捕阶段采样</summary>
      <label>开场时刻 <select aria-label="开场时刻">
        <option value=".45">发令起始</option><option value=".7">指向三人</option>
        <option value=".89">疾风位于左侧画外</option><option value="1.1">左侧局部入画</option>
        <option value="1.14">越过侧边遮挡</option><option value="1.19">完整腾空飞扑</option>
        <option value="1.25">定格与弹性推近开始</option><option value="1.4">推近与动态模糊</option>
        <option value="1.8">介绍条展开</option><option value="2.6">疾风介绍画面</option>
        <option value="4">介绍停留末段</option><option value="4.25">切三位角色</option>
      </select></label><button data-act="openingSample">查看开场时刻</button><br>
      <label>抓捕时刻 <select aria-label="抓捕时刻"><option value=".45">接近</option><option value=".9">抓稳</option><option value="1.4">保持一秒中</option><option value="1.9">开始溶解</option><option value="2.25">溶解中</option><option value="2.6">变成闭盒</option><option value="3.05">空中摇晃</option><option value="3.55">重力下落</option><option value="3.85">落地回弹</option><option value="4.3">盒子落稳</option><option value="5.7">结束界面</option></select></label><button data-act="captureSample">查看抓捕时刻</button><br>
      <button data-act="bounds">取景校验</button><a href="/?jifengReview&format=portrait">竖屏验证</a> · <a href="/?jifengReview">横屏验证</a>`;
    samples.querySelectorAll('button').forEach(b => b.style.cssText = 'font:inherit;background:#ffe4b2;border:0;border-radius:4px;padding:4px 7px;margin:3px;cursor:pointer');
    panel.insertBefore(samples, panel.querySelector('pre'));
    const meshExport = document.createElement('button');
    meshExport.textContent = '导出抓捕网格'; meshExport.dataset.act = 'exportCapture';
    samples.appendChild(meshExport);
    const meshLink = document.createElement('a');
    meshLink.id = 'jifeng-mesh'; meshLink.textContent = '下载抓捕网格'; meshLink.hidden = true;
    samples.appendChild(meshLink);
    const surfaceButton = document.createElement('button');
    surfaceButton.textContent = '复核实际网格'; surfaceButton.dataset.act = 'surfaceCheck';
    samples.appendChild(surfaceButton);
    const collapseButton=document.createElement('button');collapseButton.textContent='撞倒塌箱';collapseButton.dataset.act='collapse';collapseButton.style.cssText='font:inherit;background:#ffe4b2;border:0;border-radius:4px;padding:4px 7px;cursor:pointer';panel.querySelector('div')!.appendChild(collapseButton);
    const status = panel.querySelector('#jifeng-status')!;
    let groundCheck=0;
    const show = () => { const s = app.debugState(); if(performance.now()-groundCheck>1000){panel.dataset.ground=String(app.chaser.actor.groundHeight()-app.route.position(app.chaser.distance).y);groundCheck=performance.now();} status.textContent = JSON.stringify({ character: app.runnerVisual.characterId, phase: s.opening, chaser: s.chaser, capture: s.capture, pursuit: s.pursuit, shaderErrors: s.shaderErrors, surfaceCheck: panel.dataset.surfaceCheck ? JSON.parse(panel.dataset.surfaceCheck) : undefined, gameOver: s.gameOver, distance: +app.route.distance.toFixed(2), lateral: app.runner.lateral, impact: app.runner.impactElapsed, ground:Number(panel.dataset.ground), projected: panel.dataset.projected ? JSON.parse(panel.dataset.projected) : undefined, calls: s.calls, triangles: s.triangles }, null, 1); };
    const run = () => {
        driver.wakeTitle();
        driver.resetRun();
        driver.menuMode = 'run';
        app.debugPause();
        app.session.begin();
        app.route.distance = 120;
        app.session.distance = 120;
        app.lobby.setVisible(false);
        app.menu.hideAll();
        app.hud.hideStart();
        app.hud.hideLoading();
        app.hud.hideGameOver();
        app.hud.showRunHud();
        app.architecture.update();
        app.runnerVisual.group.visible = true;
        app.runnerVisual.update(app.runner, app.route, .016, app.session.speed, true, false);
        app.runCamera.snap(app.runner);
        app.screenprint.applyProfile('run');
        app.screenprint.setFocus(null);
        app.model.reset();
        app.visuals.clear();
        app.chaser.reset(app.route);
        app.chaser.chase(app.route, 0, 100, 8, 1, app.camera);
        studio = false;
        playing = false;
        updateCurve(toThree(app.route.position(app.route.distance)), toThree(app.route.heading(app.route.distance)));
        show();
    };
    const impact = () => {
        // A real Full collider, placed immediately ahead of the current capsule.
        app.model.obstacles.length = 0;
        app.model.coins.length = 0;
        app.visuals.clear();
        app.model.addObstacle('Full', app.runner.lane, app.runner.lateral, app.route.distance + 1.05, [{ x: 0, y: 1.3, z: 0, hx: .95, hy: 1.3, hz: .65 }], 'coffeeMachine');
        app.debugStep(.2);
        show();
    };
    const cleanStep = (seconds: number) => {
        let remaining = seconds;
        while (remaining > 1e-6) {
            app.model.obstacles.length = 0; app.model.coins.length = 0;
            const dt = Math.min(1 / 60, remaining); app.debugStep(dt); remaining -= dt;
        }
        app.visuals.clear();
    };
    const startOpening = async (): Promise<void> => {
        playing = false; studio = false;
        driver.resetRun(); driver.menuMode = 'lobby';
        app.startForTest(); app.debugPause();
        // Tete's installation gates startRun with a promise, including other actors.
        await new Promise<void>(resolve => {
            const check = () => { if (app.opening.active) resolve(); else requestAnimationFrame(check); };
            check();
        });
    };
    panel.addEventListener('click', async event => {
        const act = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
        if (!act)
            return;
        if (act === 'run')
            run();
        if (act === 'bounds') {
            panel.dataset.projected = JSON.stringify(app.chaser.actor.projectedBounds(app.camera));
            show();
        }
        if (act === 'exportCapture') {
            const data = (app.captureSequence as unknown as { exportContactData(): unknown }).exportContactData();
            const payload = JSON.stringify({ character: app.runnerVisual.characterId, state: app.debugState(), data });
            meshLink.href = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
            meshLink.download = `capture-${app.runnerVisual.characterId}.json`; meshLink.hidden = false;
            const response = await fetch('/__jifeng-review-export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload });
            meshLink.textContent = response.ok ? `已保存：${(await response.json()).saved}` : '下载抓捕网格';
        }
        if (act === 'surfaceCheck') {
            const data = app.captureSequence.exportContactData() as { avatar: CaptureSurfacePart[]; pursuer: CaptureSurfacePart[] } | null;
            if (data) {
                const { CaptureSurfaceCollision } = await import('../render/capture-surface');
                const surface = new CaptureSurfaceCollision(data.avatar), probe = surface.createProbe(data.pursuer);
                panel.dataset.surfaceCheck = JSON.stringify({ character: app.runnerVisual.characterId, time: app.chaser.captureTime, ...surface.check(probe, new Matrix4(), true) });
                surface.dispose(); probe.dispose(); show();
            }
        }
        if (act === 'openingSample') {
            const target = Number(panel.querySelector<HTMLSelectElement>('[aria-label="开场时刻"]')!.value);
            await startOpening();
            app.debugStep(target);
            show();
        }
        if (act === 'captureSample') {
            run(); impact(); cleanStep(1.3); impact();
            let target = Number(panel.querySelector<HTMLSelectElement>('[aria-label="抓捕时刻"]')!.value);
            if (target >= CAPTURE_TIMING.contact) {
                const contactTime = () => Number((app.captureSequence.debug().contact as { contactTime?: number } | undefined)?.contactTime ?? -1);
                while (contactTime() < 0 && app.chaser.captureTime < 3) app.debugStep(1 / 60);
                if (contactTime() < 0) { show(); return; }
                target += contactTime() - CAPTURE_TIMING.contact;
            }
            let remaining = Math.max(0, target - app.chaser.captureTime);
            while (remaining > 1e-5) { const dt = Math.min(1 / 60, remaining); app.debugStep(dt); remaining -= dt; }
            show();
        }
        if (act === 'hit')
            impact();
        if(act==='collapse'){
            app.model.obstacles.length=0;app.model.coins.length=0;
            (app.spawner as unknown as {spawnCollapsingCrates(a:number,b:number,z:number):void}).spawnCollapsingCrates(app.runner.lane,(app.runner.lane+1)%3,-app.route.distance-1.1);
            app.debugStep(.5);show();
        }
        if (act === 'second') {
            app.model.obstacles.length = 0;
            cleanStep(1.3);
            impact();
        }
        if (act === 'recover') {
            app.model.obstacles.length = 0;
            for (let i = 0; i < 31; i++) {
                app.model.obstacles.length = 0;
                app.model.coins.length = 0;
                cleanStep(.5);
            }
            show();
        }
        if (act === 'step') {
            cleanStep(.5);
            show();
        }
        if (act === 'side') {
            playing = false;
            studio = true;
            const anchor = app.runnerVisual.captureTarget(), forward = toThree(app.route.heading(app.route.distance));
            const right = forward.clone().set(-forward.z, 0, forward.x);
            app.camera.position.copy(anchor).addScaledVector(right, 3.4).addScaledVector(forward, -1.2);
            app.camera.position.y += 1;
            app.camera.lookAt(anchor.x, anchor.y + .1, anchor.z);
            app.camera.fov = 48;
            app.camera.updateProjectionMatrix();
        }
        if (act === 'save') {
            requestAnimationFrame(() => requestAnimationFrame(() => {
                app.renderer.domElement.toBlob(blob => {
                    if (!blob)
                        return;
                    const a = panel.querySelector<HTMLAnchorElement>('#jifeng-image')!;
                    a.href = URL.createObjectURL(blob);
                    a.download = 'jifeng-frame.png';
                    a.hidden = false;
                    void fetch('/__jifeng-review-media?name=frame', { method: 'POST', body: blob });
                }, 'image/png');
            }));
        }
        if (act === 'play')
            playing = !playing;
        if (act === 'opening' || act === 'shot') {
            await startOpening();
            if (act === 'shot') {
                app.debugStep(MENU.blackoutDuration + JIFENG_OPENING_LIVE + 1.2);
                show();
            }
            else
                playing = true;
        }
        if (act === 'studio') {
            run();
            studio = true;
            app.runnerVisual.group.visible = false;
            const anchor = toThree(app.route.position(120)), forward = toThree(app.route.heading(120));
            app.chaser.group.position.copy(anchor);
            app.chaser.group.rotation.set(0, Math.atan2(forward.x, forward.z), 0);
            app.chaser.actor.sample('idle', 0);
            const right = forward.clone().set(-forward.z, 0, forward.x);
            app.camera.position.copy(anchor).addScaledVector(forward, 4).addScaledVector(right, .75);
            app.camera.position.y += 1.55;
            app.camera.lookAt(anchor.x, anchor.y + 1.03, anchor.z);
            app.camera.fov = 40;
            app.camera.updateProjectionMatrix();
            updateCurve(toThree(app.route.position(120)), toThree(app.route.heading(120)));
            show();
        }
        if (act === 'character') {
            const id = (CHARACTERS.findIndex(c => c.id === app.runnerVisual.group.userData.character) + 1) % 3;
            const index = ((panel as HTMLElement).dataset.character ? Number(panel.dataset.character) + 1 : 1) % 3;
            panel.dataset.character = String(index);
            (app.menu as unknown as { selected: number }).selected = index;
            app.runnerVisual.setCharacter(CHARACTERS[index].id);
            void id;
            run();
        }
        if (act === 'record') {
            const name = app.opening.active ? 'opening' : app.session.pursuit.captured ? `capture-${app.runnerVisual.characterId}` : 'chase';
            const chunks: BlobPart[] = [];
            const stream = app.renderer.domElement.captureStream(30), recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 7000000 });
            recorder.ondataavailable = e => { if (e.data.size)
                chunks.push(e.data); };
            recorder.onstop = () => { const a = panel.querySelector<HTMLAnchorElement>('#jifeng-video')!; const blob = new Blob(chunks, { type: recorder.mimeType }); a.href = URL.createObjectURL(blob); a.download = 'jifeng-gameplay.webm'; a.hidden = false; stream.getTracks().forEach(t => t.stop()); void fetch(`/__jifeng-review-media?name=${name}`, { method: 'POST', body: blob }); };
            playing = true;
            recorder.start();
            window.setTimeout(() => recorder.stop(), 8000);
        }
    });
    function frame(now: number): void { const dt = Math.min(.05, (now - last) / 1000); last = now; if (playing && !studio)
        app.debugStep(dt);
    else if (playing && studio && !app.session.isGameOver)
        app.chaser.actor.run(dt, app.session.speed); show(); requestAnimationFrame(frame); }
    run();
    requestAnimationFrame(frame);
}

