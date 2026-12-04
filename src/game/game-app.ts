import { syncLuluPresentations } from '../render/lulu-presentation';
import {
  ACESFilmicToneMapping,
  type Object3D,
  PerspectiveCamera,
  Quaternion,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { CAMERA, ROUTE } from '../config/rules';
import { MENU_SELECTION } from '../config/menu';
import { LOBBY_FX } from '../config/lobby-fx';
import { CHARACTERS } from '../config/characters';
import { CubeChaser } from '../game/chaser';
import { RunModel } from '../game/model';
import { Runner } from '../game/runner';
import { RunnerInput } from '../game/input';
import { NannanRageController } from './nannan-rage-controller';
import { preloadNannanGlareFace } from '../render/nannan-refined-face';
import { preloadNannanRageHand } from '../render/nannan-rage-hand';
import { NannanTapMark } from '../render/nannan-tap-mark';
import { RouteWorld } from '../game/route';
import { RunCamera } from '../game/run-camera';
import { GameSession } from '../game/session';
import { ensureRunAssetsLoaded, isRunAssetsLoaded } from './run-assets';
import { ObstacleSpawner } from '../game/spawner';
import { OpeningDirector } from '../game/opening';
import { ArchitectureStream } from '../render/architecture';
import { placeOnRoute, toThree } from '../render/coords';
import { updateCurve } from '../render/curved-world';
import { GameVisuals } from '../render/game-visuals';
import { LaneGuideSystem } from '../render/lane-guides';
import { RunnerMotionFx } from '../render/runner-motion-fx';
import { NearMissFx } from '../render/near-miss-fx';
import { createTreasureBox, type TreasureBoxVisual } from '../render/treasure-box';
import { safeObstacleTemplates } from '../render/safe-obstacle';
import { demulanChariotTemplates } from '../render/demulan-chariot';
import { forkliftTemplates } from '../render/forklift';
import { importedObstacleTemplates } from '../render/props';
import { LobbyStage } from '../render/lobby-stage';
import { setupEnvironment, type SceneLights } from '../render/lighting';
import { OceanSkyDome } from '../render/ocean-sky';
import { archGiUniforms } from '../render/corridor';
import { capMobileObjectTextures } from '../render/mobile-memory';
import { VolumetricShaftSystem } from '../render/volumetric-shafts';
import {
  SPACE_CITY_PRESETS,
  detectMobileGpuDevice,
  type SpaceCityLightingConfig,
} from '../config/space-city-lighting';
import { RunnerVisual } from '../render/runner-visual';
import { CaptureSequence } from '../render/capture-sequence';
import { ScreenprintPipeline } from '../render/screenprint';
import { uploadTextures } from '../render/warm-up';
import { getOpeningLunaModel } from '../render/opening-luna';
import { Hud } from '../ui/hud';
import { MenuUi, type UiSettings } from '../ui/menu';
import { PropBadgeRenderer } from '../ui/prop-badges';
import type { PropTurntables } from '../ui/prop-turntables';
import { SpriteTurntables } from '../ui/sprite-turntables';
import { RUN_GADGETS, RUN_GADGET_RULES as GADGET_RULES } from '../config/run-gadgets';
import { RunGadgetHud } from '../ui/run-gadget-hud';
import { RunGadgetVisuals } from '../render/run-gadget-visuals';
import { GameAudioEngine } from '../audio/game-audio';
import { GadgetScreenFx } from '../render/gadget-screen-fx';
import { SpeedLinesFx } from '../render/speed-lines-fx';
import { BOX_LOOT, HAZARDS, HAZARD_SOUL, REWARDS, type RewardKind } from '../config/box-loot';
import type { HazardEntity } from '../game/box-loot';
import { LobbyImpactFx } from '../render/lobby-impact-fx';
import { bendPoint } from '../render/loot-art';
import { Group as RunFxAnchor } from 'three';
import { GADGET_PLUS, RUNNER_STATUS, ULTIMATE } from '../config/chase-rules';
import type { RunGadgetId } from '../config/run-gadgets';
import type { ChaseMarker, MarkerKind } from '../game/pursuit-state';
import { BoxLootVisuals } from '../render/box-loot-visuals';
import { SafeCollectibleVisuals, safeCollectibleTemplates } from '../render/safe-collectible-visuals';
import { StatusFx } from '../render/status-fx';
import { ChaseHud } from '../ui/chase-hud';
import { RewardDock } from '../ui/reward-dock';
import { BackpackHud } from '../ui/backpack-hud';
import { NearMissHud } from '../ui/near-miss-hud';
import { ChariotWarningHud } from '../ui/chariot-warning-hud';
import { PrewarmLoader } from '../ui/prewarm-loader';
// 第二轮 UI 皮（规则圆角 + 厚黑描边），必须最后引入。
import '../ui/pop-hud.css';
import '../ui/hud-street-board.css';

const MARKER_NOTICE: Record<MarkerKind, string> = {
  frost: '疾风被冻住了!', fire: '疾风踩进火里!', web: '疾风被蛛网困住!', toy: '疾风捡到玩偶，玩得很开心',
};
const REWARD_NOTICE: Record<RewardKind, string> = {
  stim: '激素枪 · 10s 免疫阻碍', rose: '花来! 加速 20s', toy: '露娜玩偶扔在身后', drone: '医疗无人机 +1 层',
};

type MenuMode = 'title' | 'lobby' | 'select' | 'opening' | 'run';
type RunPauseState = 'running' | 'paused' | 'countdown';

const RESUME_COUNTDOWN_SECONDS = 3;

export class GameApp {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(CAMERA.runFieldOfView, 1, 0.06, 520);
  readonly renderer: WebGLRenderer;
  readonly screenprint: ScreenprintPipeline;
  readonly route = new RouteWorld();
  readonly model = new RunModel();
  readonly session: GameSession;
  readonly input: RunnerInput;
  readonly runner: Runner;
  readonly rage = new NannanRageController();
  private ragePoseShown = false;
  private readonly rageLensCenter = new Vector2(0.58, 0.56);
  private readonly nannanTapMark: NannanTapMark;
  private readonly tapMarkAnchor = new Vector3();
  readonly spawner: ObstacleSpawner;
  readonly architecture: ArchitectureStream;
  readonly visuals: GameVisuals;
  readonly runnerVisual = new RunnerVisual('nannan');
  readonly chaser = new CubeChaser();
  readonly captureSequence = new CaptureSequence();
  readonly hud: Hud;
  private readonly gadgetHud: RunGadgetHud;
  private readonly gadgetVisuals: RunGadgetVisuals;
  readonly audio = new GameAudioEngine();
  private lastCoinsCount = 0;
  private runStartBestScore = 0;
  private lastCountdownBeat = 0;
  private chaserAlertCooldown = 0;
  private wasRageActiveForAudio = false;
  private readonly collapseWarned = new Set<number>();
  private readonly collapseCrashed = new Set<number>();
  private readonly chariotWarned = new Set<number>();
  private readonly chariotDropped = new Set<number>();
  private readonly chariotLanded = new Set<number>();
  private readonly onFirstGesture = (): void => {
    this.audio.unlock();
  };
  /** 道具的屏幕边框 / 爆炸层，丝网印之后用主渲染器叠画。 */
  private readonly screenFx = new GadgetScreenFx();
  /** 高速阶段屏幕边缘黑白漫画集中线，与镜头推拉/视野联动。 */
  private readonly speedLinesFx = new SpeedLinesFx();
  private readonly lootVisuals: BoxLootVisuals;
  private readonly collectibleVisuals: SafeCollectibleVisuals;
  /** 2026-11-15：跑局里的美式爆炸（与大厅三人扔道具同一套 LobbyImpactFx，世界坐标模式）。 */
  private readonly runFx = new LobbyImpactFx({ world: true });
  private runFxMistClock = 0;
  readonly laneGuides: LaneGuideSystem;
  readonly runnerMotionFx: RunnerMotionFx;
  readonly nearMissFx: NearMissFx;
  readonly statusFx: StatusFx;
  private readonly chaseHud: ChaseHud;
  private readonly rewardDock: RewardDock;
  readonly backpackHud: BackpackHud;
  readonly nearMissHud: NearMissHud;
  private readonly chariotWarningHud: ChariotWarningHud;
  private readonly itemDock = document.createElement('aside');
  readonly menu: MenuUi;
  readonly lobby: LobbyStage;
  readonly runCamera: RunCamera;
  readonly opening = new OpeningDirector();
  private ready = false;
  private gameOverShown = false;
  private captureBurstShown = false;
  private impactVersion = 0;
  private lastFrame = performance.now();
  private stageTime = 0;
  private menuMode: MenuMode = 'lobby';
  private cutsceneToken = 0;
  private disposed = false;
  /**
   * Boot warm-up gameplay rigs, never attached to the scene: they bake each
   * runner's skin-outline atlas once (cached per texture) and their live
   * materials keep the compiled programs around for the opening companions
   * and roster switches (see `warmUp`).
   */
  private readonly warmRigs: RunnerVisual[] = [];
  private warmTreasure: TreasureBoxVisual | null = null;
  private warming: Promise<void> | null = null;
  private readonly warmGates: Promise<unknown>[] = [];
  private selectFrozenShown = false;
  private selectRevealShown = false;
  private selectionCut: { cover: number; change: (() => void) | null } | null = null;
  private audioEnabled = true;
  private debugPaused = false;
  private debugTimeScale = 1;
  private selectFreezeTime = 0;
  private selectStyle2D = 0.25;
  private frameRequest = 0;
  private titleIdleTimer = 0;
  private titleIdle = false;
  private runPause: RunPauseState = 'running';
  private resumeCountdown = 0;
  private pauseAutomatic = false;
  private readonly curveForward = new Vector3(0, 0, 1);
  private readonly shakeRotation = new Quaternion();
  private readonly shakeRestore = new Quaternion();
  private readonly flashCenter = new Vector2();
  private readonly captureCameraPosition = new Vector3();
  private readonly captureCameraRotation = new Quaternion();
  private readonly lights: SceneLights;
  private readonly oceanSky: OceanSkyDome;
  private readonly volumetricShafts: VolumetricShaftSystem;
  private lightingConfig: SpaceCityLightingConfig = { ...SPACE_CITY_PRESETS.high };
  private startingRun = false;
  private readonly lightFocus = new Vector3();
  private readonly lightForward = new Vector3();
  private lastLightPresentMs = 0;
  private mobileShadowFrameCount = 0;
  private lastShadowMode = '';

  constructor(host: HTMLElement) {
    window.addEventListener('pointerdown', this.onFirstGesture, { passive: true });
    window.addEventListener('keydown', this.onFirstGesture, { passive: true });
    this.session = new GameSession(this.route);
    const isMobile = detectMobileGpuDevice();
    // 移动端 ScreenprintPipeline 已走离屏渲染，关闭主画布冗余 4x MSAA 并使用 1.25x 3D 分辨率预算
    // （DOM UI / HUD 仍保持物理原生全高清渲染），可将 Adreno/Apple 移动 GPU 像素填充压力减半
    this.renderer = new WebGLRenderer({ antialias: !isMobile, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.25 : 2));
    this.renderer.domElement.id = 'scene';
    host.appendChild(this.renderer.domElement);
    this.screenprint = new ScreenprintPipeline(this.renderer);

    this.lights = setupEnvironment(this.scene, this.renderer);
    this.oceanSky = new OceanSkyDome(this.scene, -24.0);
    this.volumetricShafts = new VolumetricShaftSystem(this.scene);
    this.input = new RunnerInput(this.renderer.domElement);
    this.runner = new Runner(this.route, this.input, this.model);
    this.spawner = new ObstacleSpawner(this.route, this.session, this.runner, this.model);
    this.architecture = new ArchitectureStream(
      this.scene,
      this.route,
      './assets/architecture',
      Math.min(isMobile ? 4 : 16, this.renderer.capabilities.getMaxAnisotropy()),
    );
    this.visuals = new GameVisuals(this.scene, this.route);
    this.scene.add(this.runnerVisual.group);
    this.runnerVisual.group.visible = false;
    this.scene.add(this.chaser.group);
    this.scene.add(this.captureSequence.group);
    this.lobby = new LobbyStage(this.scene);
    this.runCamera = new RunCamera(this.camera, this.route);
    this.hud = new Hud(host);
    this.gadgetVisuals = new RunGadgetVisuals(this.scene, this.route);
    window.addEventListener('keydown', this.onGadgetKey);
    // The select-screen prop discs spin real models only in the game; /ui.html stays three-free.
    // 桌面端保留实时 3D 转台；移动端（及 ?turntables=sprite）使用零 WebGL 上下文的预烘焙精灵图集转台。
    const turntableParam = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('turntables') : null;
    const useSpriteTurntables = turntableParam === 'sprite' || (isMobile && turntableParam !== '3d');
    const badges: PropTurntables = useSpriteTurntables ? new SpriteTurntables() : new PropBadgeRenderer();
    this.menu = new MenuUi(host, { turntables: badges });
    this.gadgetHud = new RunGadgetHud(host.querySelector('#hud')!, () => this.useRunGadget(), badges, () => this.useUltimate());
    this.lootVisuals = new BoxLootVisuals(this.scene, this.route);
    this.collectibleVisuals = new SafeCollectibleVisuals(this.scene, this.route);
    this.laneGuides = new LaneGuideSystem(this.scene);
    this.runnerMotionFx = new RunnerMotionFx(this.scene);
    this.nannanTapMark = new NannanTapMark(this.scene);
    this.nearMissFx = new NearMissFx(this.scene);
    this.statusFx = new StatusFx(this.scene, this.route);
    this.scene.add(this.runFx.group);
    this.chaseHud = new ChaseHud(host.querySelector('#hud')!);
    this.rewardDock = new RewardDock(host.querySelector('#hud')!, (index) => this.useReward(index), badges);
    this.backpackHud = new BackpackHud(host.querySelector('#hud')!);
    this.nearMissHud = new NearMissHud(host.querySelector('#hud')!);
    this.chariotWarningHud = new ChariotWarningHud(host.querySelector('#hud')!);
    // 第二轮 UI：专属道具 + 大招在上、分界线、盒子道具在下，合并成右侧一栏。
    this.itemDock.className = 'item-dock';
    this.itemDock.hidden = true;
    this.itemDock.setAttribute('aria-label', '技能与道具');
    const rule = document.createElement('i');
    rule.className = 'item-dock-rule';
    rule.setAttribute('aria-hidden', 'true');
    this.itemDock.append(this.gadgetHud.dockElement, rule, this.rewardDock.element);
    this.gadgetHud.mountBuffs(this.rewardDock.buffElement);
    host.querySelector('#hud')!.appendChild(this.itemDock);
    window.addEventListener('keydown', this.onActionKey);
    this.hud.onRestart = () => this.restart();
    this.hud.onLobby = () => this.returnToLobby();
    this.hud.onPause = () => this.pauseRun(false);
    this.hud.onResume = () => this.beginResumeCountdown();
    window.addEventListener('keydown', this.onPauseKey);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    /** Title splash: any key or tap hands off to the lobby (secondary home). */
    this.hud.onStart = () => {
      this.audio.unlock();
      this.audio.playSfx('ui_click');
      this.enterMenu(false);
    };
    this.menu.onRun = () => this.startRun();
    this.menu.onSelect = () => this.changeSelection(this.menu.selectedIndex, () => this.enterSelect());
    this.menu.onBack = () => this.changeSelection(-1, () => this.exitSelect());
    this.menu.onTitle = () => this.enterTitle(false);
    this.menu.onCharacterChange = (index) => {
      if (this.menuMode === 'select') this.changeSelection(index, () => this.applyCharacter(index, false));
      else this.applyCharacter(index, false);
    };
    this.menu.onSettingsChange = (settings) => this.applySettings(settings);
    this.menu.onAudioPreview = (kind, id) => this.audio.previewTrack(kind, id);
    this.menu.onAudioPreviewStop = () => this.audio.stopPreview();
    this.menu.onUiSfx = (kind) => {
      this.audio.unlock();
      this.audio.playSfx(kind === 'back' ? 'ui_back' : 'ui_click');
    };
    this.applySettings(this.menu.getSettings());
    const initialRunner = CHARACTERS[this.menu.selectedIndex] ?? CHARACTERS[0];
    this.hud.setRunnerName(initialRunner.name, initialRunner.id);

    this.runCamera.snap(this.runner);
    this.runnerVisual.reset(this.route);
    this.runnerVisual.update(this.runner, this.route, 0.016, this.session.speed, false, false);
    this.curveForward.set(Math.sin(this.runCamera.yaw), 0, Math.cos(this.runCamera.yaw));
    updateCurve(toThree(this.route.position(this.route.distance)), this.curveForward);

    this.resize();
    addEventListener('resize', () => this.resize());
    (window as unknown as { __dandan: GameApp }).__dandan = this;
    void this.boot();
    this.wakeFrames();
  }

  private async boot(): Promise<void> {
    try {
      await this.architecture.load((progress) => {
        const loaded = progress.corridorLoaded + progress.hallsLoaded;
        const total = progress.corridorTotal + progress.hallsTotal;
        const ratio = total > 0 ? loaded / total : 0.1;
        const mb = (loaded / 1024 / 1024).toFixed(1);
        this.hud.setProgress(
          ratio,
          total > 0
            ? `加载地图资源… ${mb} / ${(total / 1024 / 1024).toFixed(1)} MB`
            : '加载地图资源…',
        );
      });
      this.architecture.update();
      this.hud.setProgress(0.99, '正在预热镜头与角色…');
      // One pass, after the deferred rigs exist (main.ts: 特特's VRM rigs).
      // `?nowarm` skips it, for A/B timing only.
      await Promise.all(this.warmGates);
      if (!new URLSearchParams(location.search).has('nowarm')) await this.warmUp();
      this.ready = true;
      this.hud.setProgress(1, '准备就绪');
      this.architecture.update();
      // Canvas graffiti lettering needs the display/CN faces ready before the
      // first print is baked, otherwise the name falls back to Arial.
      await document.fonts.ready.catch(() => undefined);
      // The attract page is the real entry point; the lobby is its successor.
      this.enterTitle(true);

      const params = new URLSearchParams(location.search);
      if (params.get('screen') === 'lobby') {
        this.enterMenu(true);
      }
      if (params.get('autostart') === '1') {
        window.setTimeout(() => this.startRun(), 120);
      } else if (params.get('screen') === 'select') {
        window.setTimeout(() => this.enterSelect(true), 120);
      }
    } catch (error) {
      console.error(error);
      this.hud.showError(`资源加载失败：${String(error)}`);
    }
  }

  /**
   * Loading-complete attract page. The live hall keeps breathing as the
   * backdrop and the three roster characters stay on stage: the title's
   * frosted glass is what softens them, not an empty set. Heavy gaussian
   * blur plus the milk-glass veil turns the cast into soft colour behind the
   * INKWAVE-style wordmark, so the page reads as a poster rather than a
   * menu. A tap hands off to the lobby; the lobby's home button brings this
   * page back.
   */
  private enterTitle(snap = false): void {
    if (!this.ready || this.session.hasStarted || this.menuMode === 'opening') return;
    this.clearSelectionCut();
    this.menuMode = 'title';
    this.stageTime = 0;
    this.hud.hideLoading();
    this.hud.hideRunHud();
    this.hud.hideGameOver();
    this.runnerVisual.group.visible = false;
    this.chaser.hide();
    this.lobby.setSelected(null);
    this.lobby.setVisible(true);
    this.lobby.setActorsVisible(true);
    this.menu.hideAll();
    this.hud.showStart();
    this.runCamera.setAttract(true);
    this.runCamera.showLobby(snap);
    this.runCamera.updateMenu(0);
    this.lobby.update(0, this.camera);
    this.screenprint.applyProfile('lobby');
    this.screenprint.setFocus(null);
    this.lastFrame = performance.now();
    this.scheduleTitleIdle();
  }

  private enterMenu(snap = false): void {
    if (!this.ready || this.session.hasStarted || this.menuMode === 'opening') return;
    this.wakeTitle();
    this.menuMode = 'lobby';
    this.syncMenuMusic();
    this.stageTime = 0;
    this.hud.hideLoading();
    this.hud.hideStart();
    this.hud.hideRunHud();
    this.hud.hideGameOver();
    this.runnerVisual.group.visible = false;
    this.chaser.hide();
    this.lobby.setSelected(null);
    this.lobby.setVisible(true);
    this.lobby.setActorsVisible(true);
    this.menu.showLobby();
    this.runCamera.setAttract(false);
    this.runCamera.showLobby(snap);
    this.runCamera.updateMenu(0);
    this.lobby.update(0, this.camera);
    this.screenprint.applyProfile('lobby');
    this.screenprint.setFocus(null);
    this.lastFrame = performance.now();
  }

  private changeSelection(index: number, change: () => void): void {
    const previous = this.runCamera.menuSelectionIndex;
    if (CHARACTERS[index]?.id !== 'nannan' && CHARACTERS[previous]?.id !== 'nannan') {
      change();
      return;
    }
    this.selectionCut = { cover: this.selectionCut?.cover ?? 0, change };
  }

  private advanceSelectionCut(dt: number): boolean {
    const cut = this.selectionCut;
    if (!cut) return false;
    cut.cover = cut.change ? Math.min(1, cut.cover + dt / .045) : Math.max(0, cut.cover - dt / .10);
    const opacity = 1 - cut.cover * cut.cover * (3 - 2 * cut.cover);
    this.renderer.domElement.style.opacity = String(opacity);
    if (cut.change && cut.cover === 1) {
      // Commit under full cover, then render this frame before the camera advances.
      const change = cut.change;
      cut.change = null;
      change();
      return true;
    }
    if (!cut.change && cut.cover === 0) this.clearSelectionCut();
    return false;
  }

  private clearSelectionCut(): void {
    this.selectionCut = null;
    this.renderer.domElement.style.removeProperty('opacity');
  }

  private enterSelect(snap = false): void {
    if (!this.ready || this.session.hasStarted || this.menuMode === 'opening') return;
    this.wakeTitle();
    this.menuMode = 'select';
    this.stageTime = 0;
    this.hud.hideStart();
    this.hud.hideRunHud();
    this.hud.hideGameOver();
    this.runnerVisual.group.visible = false;
    this.chaser.hide();
    this.lobby.setVisible(true);
    this.lobby.setActorsVisible(true);
    this.lobby.setSelected(this.menu.selectedIndex);
    this.selectFrozenShown = false;
    this.selectRevealShown = false;
    this.selectFreezeTime = 0;
    this.selectStyle2D = 0;
    this.menu.showSelect();
    this.runCamera.setAttract(false);
    this.runCamera.showSelect(this.menu.selectedIndex, snap);
    this.runCamera.updateMenu(0);
    this.lobby.update(0, this.camera, this.runCamera.selectionPoseProgress);
    this.screenprint.applyProfile('select');
    this.screenprint.setStyle2D(0);
    this.updateSelectReveal();
    this.updateSelectFreeze();
    this.lastFrame = performance.now();
  }

  private exitSelect(): void {
    if (!this.ready || this.session.hasStarted || this.menuMode === 'opening') return;
    this.menuMode = 'lobby';
    this.stageTime = 0;
    this.selectFrozenShown = false;
    this.selectRevealShown = false;
    // Blend the close-up back into the throwing cast while the lens pulls out.
    this.lobby.setSelected(null, true);
    this.menu.showLobby();
    this.runCamera.setAttract(false);
    this.runCamera.showLobby(false);
    this.screenprint.applyProfile('lobby');
    this.screenprint.setFocus(null);
    this.screenprint.setStyle2D(0);
    this.lastFrame = performance.now();
  }

  /**
   * The pose freezes on its own clock at 86% of the flight; the camera lands
   * last. Only when the lens stops do we solve the exact held frame, settle
   * the art-word layers and let the DOM identity pop.
   */
  /**
   * The identity layer starts generating while the lens is still turning; it
   * lands together with the camera instead of half a second after it. The
   * freeze beat (pose solve + camera jolt + hip shock ring) still happens once
   * the camera actually stops.
   */
  private updateSelectReveal(): void {
    if (this.menuMode !== 'select' || this.selectRevealShown) return;
    if (this.runCamera.selectionTime < MENU_SELECTION.revealStart) return;
    this.selectRevealShown = true;
    this.menu.revealSelectInfo();
    this.lobby.revealSelectedBackdrop();
  }

  private updateSelectFreeze(): void {
    if (this.menuMode !== 'select' || this.selectFrozenShown) return;
    if (!this.runCamera.selectionArrived) return;
    this.selectFrozenShown = true;
    this.selectFreezeTime = 0;
    this.lobby.freezeSelected();
    this.menu.freezeSelect();
    // Physical, face-safe feedback: a short lens jolt. The backdrop adds its
    // own ink pulse and hip-height shock ring; there is no edge flash.
    this.runCamera.punch(1);
  }

  private applyCharacter(index: number, snap: boolean): void {
    const character = CHARACTERS[index];
    this.captureSequence.reset(this.runnerVisual);
    this.runnerVisual.setCharacter(character.id);
    this.hud.setRunnerName(character.name, character.id);
    if (this.menuMode !== 'select') return;
    if (!snap) this.audio.playCharacterStinger(character.id);
    this.selectFrozenShown = false;
    this.selectRevealShown = false;
    this.selectFreezeTime = 0;
    this.selectStyle2D = 0;
    this.screenprint.setStyle2D(0);
    // Switching crew: the old close-up releases over half a second while the
    // new actor eats into its pose under the moving lens.
    this.lobby.setSelected(index, true);
    this.menu.beginSelectRefind();
    this.runCamera.showSelect(index, snap);
    this.runCamera.updateMenu(0);
    this.lobby.update(0, this.camera, this.runCamera.selectionPoseProgress);
    this.updateSelectReveal();
    this.updateSelectFreeze();
  }

  private async startRun(): Promise<void> {
    if (!this.ready || this.startingRun || this.session.hasStarted || this.menuMode === 'opening') return;
    this.startingRun = true;
    try {
      if (!isRunAssetsLoaded() || !this.chaser.loaded) {
        // 原地在「开跑」按钮上展示进度，保持 3D 大厅/选角画面可见（彻底删除旧版 #loading 黑屏）
        this.menu.setRunLoading(true, 0.06, '正在装载跑道与追击者…');
        await ensureRunAssetsLoaded((ratio, label) => {
          this.menu.setRunLoading(true, 0.06 + ratio * 0.86, label);
        });
        this.menu.setRunLoading(true, 0.94, '正在装载总裁厅衔接长廊…');
        await this.architecture.ensureApproachesLoaded();
        this.chaser.ensureLoaded();
        capMobileObjectTextures(this.scene, { colorMax: 1024, dataMax: 512 });
        this.menu.setRunLoading(true, 1, '准备开跑！');
      }
      this.menu.setRunLoading(false);
      if (this.disposed) return;
      this.clearSelectionCut();
      this.wakeTitle();
      this.audio.unlock();
      this.audio.stopPreview();
      this.audio.playSfx('run_start', { volume: 0.90 });
      this.audio.preloadRunTrack(this.menu.getSettings().runBgmId);
      const character = CHARACTERS[this.menu.selectedIndex];
      this.resetRun();
      this.audio.setContextMode('opening');
      this.menu.hideAll();
      this.hud.hideLoading();
      this.hud.hideStart();
      this.hud.hideRunHud();
      this.hud.hideGameOver();
      this.hud.reset();
      this.lobby.setSelected(null);
      this.lobby.setVisible(false);
      this.runCamera.setAttract(false);
      this.runnerVisual.setCharacter(character.id);
      this.runnerVisual.group.visible = false;
      this.hud.setRunnerName(character.name, character.id);
      this.screenprint.applyProfile('run');
      this.screenprint.setFocus(null);
      this.gameOverShown = false;
      this.menuMode = 'opening';
      this.hud.beginBlackout();
      this.opening.begin(this, this.menu.selectedIndex);
      // 用户 3f：开跑前先加载——在黑场后面把这段过场按选定角色整段预渲一遍（着色器、贴图、漫画格渲染目标、
      // 两侧角色与登场卡），预渲完才开始黑场计时，播放时不再卡。调试步进（测试 / 采帧）不等。
      if (!this.debugPaused) this.opening.holdBlackout(this.prewarmOpening());
      this.lastFrame = performance.now();
    } catch (error) {
      console.error('[startRun] failed to load run assets', error);
      this.menu.setRunLoading(false, 0, undefined, '跑局资源加载失败，点此重试');
    } finally {
      this.startingRun = false;
    }
  }

  private async prewarmOpening(): Promise<void> {
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const started = performance.now();
    const canvas = this.renderer.domElement;
    // 预渲的画面不能被看到：画布照常绘制，只是不显示（黑场盖着）。
    canvas.style.visibility = 'hidden';
    document.documentElement.classList.add('opening-prewarm');
    const loader = new PrewarmLoader(CHARACTERS[this.menu.selectedIndex].id);
    try {
      await frame();
      // 只到窗外切镜之前：那之后两侧角色会被释放，往回跳不能恢复。
      // 手机实录预渲约 8 s：减到 7 个代表时刻（分镜一字卡 / 海报、分镜二推进 / 扒框 / 冲镜、逃跑、窗外前）。
      const times = [1.0, 2.2, 3.4, 4.1, 4.8, 5.6, 7.0];
      for (const [index, t] of times.entries()) {
        if (this.menuMode !== 'opening' || performance.now() - started > 6000) break;
        this.opening.debugSeek(t);
        this.present(performance.now());
        loader.set((index + 1) / times.length);
        await frame();
      }
      await loader.finish();
    } catch (error) {
      console.warn('[opening] prewarm skipped', error);
    } finally {
      loader.dispose();
      document.documentElement.classList.remove('opening-prewarm');
      if (this.menuMode === 'opening') this.opening.debugSeek(0);
      canvas.style.removeProperty('visibility');
      this.hud.beginBlackout();
      this.lastFrame = performance.now();
    }
  }

  /** Called by the opening director once the chase hand-off is complete. */
  enterFollowing(): void {
    if (this.menuMode !== 'opening') return;
    this.menuMode = 'run';
    this.runStartBestScore = this.session.bestScore;
    this.session.begin();
    this.audio.setContextMode('run');
    this.audio.playSfx('countdown_go', { volume: 0.72 });
    this.session.distance = this.route.distance;
    this.runner.reset();
    this.session.nearMiss.reset();
    this.nearMissFx.reset();
    this.nearMissHud.reset();
    this.spawner.reset();
    this.input.reset();
    this.runnerVisual.endOpening();
    this.runCamera.snap(this.runner);
    this.hud.reset();
    this.hud.showRunHud();
    this.screenprint.applyProfile('run');
    this.screenprint.setFocus(null);
    this.gameOverShown = false;
    this.lastFrame = performance.now();
  }

  private resetRun(): void {
    this.resetRage();
    this.clearPause();
    this.lastCoinsCount = 0;
    this.lastCountdownBeat = 0;
    this.chaserAlertCooldown = 0;
    this.wasRageActiveForAudio = false;
    this.collapseWarned.clear();
    this.collapseCrashed.clear();
    this.chariotWarned.clear();
    this.chariotDropped.clear();
    this.chariotLanded.clear();
    this.audio.setPauseMuffle(false);
    this.audio.setRageMuffle(false);
    this.captureSequence.reset(this.runnerVisual);
    this.opening.cancel();
    this.session.restart(CHARACTERS[this.menu.selectedIndex].id);
    this.gadgetHud.reset();
    this.gadgetVisuals.reset();
    this.screenFx.reset();
    this.speedLinesFx.reset();
    this.lootVisuals.reset();
    this.collectibleVisuals.reset();
    this.runFx.clear();
    this.runnerMotionFx.reset();
    this.nearMissFx.reset();
    this.statusFx.reset(this.runnerVisual);
    this.chaseHud.reset();
    this.rewardDock.reset();
    this.backpackHud.reset(this.session.collectibles.capacity);
    this.nearMissHud.reset();
    this.chariotWarningHud.reset();
    this.runCamera.fovBoost = 0;
    this.runCamera.speedIntensity = 0;
    this.pendingLauncherShot = null;
    this.captureBurstShown = false;
    this.impactVersion=0;
    delete this.runnerVisual.group.userData.captureTime;
    delete this.runnerVisual.group.userData.runnerReaction;
    this.model.reset();
    this.route.reset();
    this.runner.reset();
    this.session.nearMiss.reset();
    this.nearMissFx.reset();
    this.nearMissHud.reset();
    this.spawner.reset();
    this.architecture.reset();
    this.visuals.clear();
    this.runnerVisual.reset(this.route);
    this.chaser.reset(this.route);
    this.runCamera.snap(this.runner);
    this.input.reset();
    this.gameOverShown = false;
  }

  /**
   * Freeze the whole run, not just the runner. `architecture.update()` and the
   * print pipeline may keep presenting, but distance, spawner RNG, chaser and
   * session clock all stop advancing. Input is gated and its queued gestures
   * are discarded so a resume never executes a swipe made while paused.
   */
  pauseRun(automatic = false): void {
    if (this.menuMode !== 'run' || !this.session.hasStarted || this.session.isGameOver) return;
    if (this.runPause === 'paused') return;
    this.resetRage();
    this.runPause = 'paused';
    this.resumeCountdown = 0;
    this.pauseAutomatic = automatic;
    this.input.setEnabled(false);
    this.itemDock.inert = true;
    this.gadgetHud.setPaused(true);
    this.rewardDock.setPaused(true);
    this.backpackHud.setPaused(true);
    this.nearMissHud.setPaused(true);
    this.chariotWarningHud.setPaused(true);
    this.hud.showPause(automatic);
    this.audio.playSfx('ui_back', { volume: 0.72 });
    this.audio.setPauseMuffle(true);
    this.lastFrame = performance.now();
  }

  /** Re-entry is a three-beat countdown; the world stays frozen until zero. */
  beginResumeCountdown(): void {
    if (this.runPause !== 'paused') return;
    this.runPause = 'countdown';
    this.resumeCountdown = RESUME_COUNTDOWN_SECONDS;
    this.lastCountdownBeat = Math.ceil(this.resumeCountdown);
    this.audio.playSfx('countdown_tick', { volume: 0.82, rate: 0.94 });
    this.hud.showResumeCountdown(this.resumeCountdown);
    this.lastFrame = performance.now();
  }

  private finishResume(): void {
    if (this.runPause !== 'countdown') return;
    this.runPause = 'running';
    this.resumeCountdown = 0;
    this.lastCountdownBeat = 0;
    this.pauseAutomatic = false;
    this.itemDock.inert = false;
    this.gadgetHud.setPaused(false);
    this.rewardDock.setPaused(false);
    this.backpackHud.setPaused(false);
    this.nearMissHud.setPaused(false);
    this.chariotWarningHud.setPaused(false);
    this.hud.hidePause();
    this.input.setEnabled(true);
    this.audio.setPauseMuffle(false);
    this.audio.playSfx('countdown_go', { volume: 0.88 });
    this.lastFrame = performance.now();
  }

  private clearPause(): void {
    this.runPause = 'running';
    this.resumeCountdown = 0;
    this.pauseAutomatic = false;
    this.input.setEnabled(true);
    this.itemDock.inert = false;
    this.gadgetHud.setPaused(false);
    this.rewardDock.setPaused(false);
    this.backpackHud.setPaused(false);
    this.nearMissHud.setPaused(false);
    this.chariotWarningHud.setPaused(false);
    this.hud.hidePause();
  }

  private onGadgetKey = (event: KeyboardEvent): void => {
    if (event.code !== 'KeyE' || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (this.useRunGadget()) event.preventDefault();
  };

  private reducedMotion(): boolean {
    return document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private useRunGadget(): boolean {
    if (this.menuMode !== 'run' || this.runPause !== 'running' || !this.session.hasStarted || this.session.isGameOver) return false;
    const state = this.session.gadgets;
    const mode = state.use();
    if (!mode) return false;
    this.audio.unlock();
    this.audio.playSfx('gadget_use', { volume: 0.85 });
    this.gadgetHud.used();
    if (mode === 'active') this.gadgetHud.notice(`${RUN_GADGETS[state.kind].name} 出手!`, state.clock, 1.1, 'info', { action: 'use', icon: state.kind });
    this.gadgetHud.update(state, true, this.session.pursuit);
    return true;
  }

  private onPauseKey = (event: KeyboardEvent): void => {
    if (event.repeat || (event.key !== 'Escape' && event.key.toLowerCase() !== 'p')) return;
    if (this.menuMode !== 'run' || !this.session.hasStarted || this.session.isGameOver) return;
    event.preventDefault();
    if (this.runPause === 'paused') this.beginResumeCountdown();
    else this.pauseRun(false);
  };

  private onWindowBlur = (): void => {
    if (this.runPause === 'running' || this.runPause === 'countdown') this.pauseRun(true);
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) this.onWindowBlur();
  };

  private restart(): void {
    this.hud.hideGameOver();
    this.menu.hideAll();
    this.hud.endCutscene();
    this.cutsceneToken++;
    this.resetRun();
    this.runStartBestScore = this.session.bestScore;
    this.runnerVisual.group.visible = true;
    this.menuMode = 'run';
    this.session.begin();
    this.audio.unlock();
    this.audio.playSfx('run_start', { volume: 0.86 });
    this.audio.setContextMode('run');
    this.hud.reset();
    this.hud.showRunHud();
    this.screenprint.applyProfile('run');
    this.screenprint.setFocus(null);
    this.lastFrame = performance.now();
  }

  private returnToLobby(): void {
    if (this.menuMode === 'opening') return;
    this.hud.hideGameOver();
    this.hud.hideRunHud();
    this.cutsceneToken++;
    this.resetRun();
    this.hud.reset();
    this.menuMode = 'lobby';
    this.audio.playSfx('ui_back', { volume: 0.72 });
    this.syncMenuMusic();
    this.stageTime = 0;
    this.runnerVisual.group.visible = false;
    this.lobby.setSelected(null);
    this.lobby.setVisible(true);
    this.lobby.setActorsVisible(true);
    this.menu.showLobby();
    this.runCamera.setAttract(false);
    this.runCamera.showLobby(true);
    this.runCamera.updateMenu(0);
    this.lobby.update(0, this.camera);
    this.screenprint.applyProfile('lobby');
    this.screenprint.setFocus(null);
    this.lastFrame = performance.now();
  }

  private syncMenuMusic(): void {
    if (this.menuMode === 'title' || this.menuMode === 'lobby' || this.menuMode === 'select') {
      this.audio.setContextMode('lobby');
    } else if (this.menuMode === 'opening') {
      this.audio.setContextMode('opening');
    } else {
      this.audio.setContextMode(this.session.isGameOver ? 'gameover' : 'run');
    }
  }

  private applySettings(settings: UiSettings): void {
    const reduced = settings.motion === 'reduced';
    const sound = settings.sound === 'on';
    this.audioEnabled = sound;
    this.audio.applyConfig({
      enabled: sound,
      bgmVolume: settings.bgmVolume,
      sfxVolume: settings.sfxVolume,
      runBgmId: settings.runBgmId,
      lobbyBgmId: settings.lobbyBgmId,
    });
    this.syncMenuMusic();
    this.runCamera.setReducedMotion(reduced);
    this.lobby.setReducedMotion(reduced);
    document.documentElement.classList.toggle('reduce-motion', reduced);
    document.documentElement.dataset.sound = sound ? 'on' : 'off';
    document.documentElement.classList.toggle('sound-muted', !sound);
    const mobile = detectMobileGpuDevice();
    const ratio =
      settings.quality === 'high'
        ? Math.min(devicePixelRatio, mobile ? 1.25 : 2)
        : Math.min(devicePixelRatio, mobile ? 1.05 : 1.35);
    this.renderer.setPixelRatio(ratio);
    this.applyLightingConfig({ ...SPACE_CITY_PRESETS[settings.quality], mobileOpt: mobile });
    this.resize();
    this.lastFrame = performance.now();
  }

  private applyLightingConfig(next: SpaceCityLightingConfig): void {
    const mobile = next.mobileOpt ?? detectMobileGpuDevice();
    const prevMobile = this.lightingConfig?.mobileOpt;
    this.lightingConfig = { ...next, mobileOpt: mobile };
    this.lights.setMobileShadowBudget(mobile);
    this.renderer.shadowMap.autoUpdate = !(mobile && next.shadows);
    if (this.renderer.shadowMap.enabled !== next.shadows) {
      this.renderer.shadowMap.enabled = next.shadows;
      this.renderer.shadowMap.needsUpdate = true;
    } else if (mobile && next.shadows) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    archGiUniforms.uArchGiStrength.value = next.giStrength;
    this.volumetricShafts.setMobileBudget(mobile);
    this.volumetricShafts.setStrength(next.volumetricStrength);
    this.screenprint.setSpaceCityLighting({
      ssrStrength: next.ssrStrength,
      ssaoStrength: next.ssaoStrength,
      bloomStrength: next.bloomStrength,
      volumetricStrength: next.volumetricStrength,
      archRealistic: next.archRealistic,
      mobileOpt: mobile,
    });
    if (prevMobile !== undefined && prevMobile !== mobile) {
      const quality = this.menu.getSettings().quality;
      const ratio =
        quality === 'high'
          ? Math.min(devicePixelRatio, mobile ? 1.25 : 2)
          : Math.min(devicePixelRatio, mobile ? 1.05 : 1.35);
      this.renderer.setPixelRatio(ratio);
      this.resize();
    }
  }

  /** 调试/预览：支持运行时单独开关或微调任意航天基地光影模块。 */
  debugSetLighting(partial: Partial<SpaceCityLightingConfig>): SpaceCityLightingConfig {
    this.applyLightingConfig({ ...this.lightingConfig, ...partial });
    return { ...this.lightingConfig };
  }

  private resize(): void {
    const portraitReview=new URLSearchParams(location.search).has('jifengReview')&&new URLSearchParams(location.search).get('format')==='portrait';
    const width = portraitReview ? 430 : innerWidth;
    const height = portraitReview ? 932 : innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const canvas = this.renderer.domElement;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    if(portraitReview){canvas.style.position='absolute';canvas.style.width='322.5px';canvas.style.height='699px';canvas.style.left='calc(50% - 161.25px)';canvas.style.top='0';}
    // Resizing clears the WebGL drawing buffer. While the attract page is
    // sleeping there is no next frame, so repaint the frozen poster once.
    if (this.titleIdle && this.menuMode === 'title') this.present(performance.now());
  }

  /**
   * After ten seconds on the attract page, freeze the last WebGL frame and
   * stop the loop entirely. The static canvas gets one CSS blur, replacing the
   * per-frame backdrop filter. A tap calls `wakeTitle` before the page leaves.
   */
  private scheduleTitleIdle(): void {
    window.clearTimeout(this.titleIdleTimer);
    this.titleIdle = false;
    document.documentElement.classList.remove('title-idle');
    this.titleIdleTimer = window.setTimeout(() => this.settleTitleBackdrop(), 10_000);
  }

  private settleTitleBackdrop(): void {
    this.titleIdleTimer = 0;
    if (this.disposed || this.menuMode !== 'title' || this.titleIdle) return;
    this.titleIdle = true;
    document.documentElement.classList.add('title-idle');
    if (this.frameRequest) cancelAnimationFrame(this.frameRequest);
    this.frameRequest = 0;
  }

  private wakeTitle(): void {
    window.clearTimeout(this.titleIdleTimer);
    this.titleIdleTimer = 0;
    const wasIdle = this.titleIdle;
    this.titleIdle = false;
    document.documentElement.classList.remove('title-idle');
    if (wasIdle) this.wakeFrames();
  }

  private wakeFrames(): void {
    if (this.disposed || this.frameRequest) return;
    this.lastFrame = performance.now();
    this.frameRequest = requestAnimationFrame(this.frame);
  }

  private frame = (now: number): void => {
    this.frameRequest = 0;
    if (this.disposed) return;
    this.frameRequest = requestAnimationFrame(this.frame);
    // Match the original TimeManager maximum. Runner already substeps at 60Hz.
    const raw = Math.min(0.33333334, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    if (!this.debugPaused) this.advance(raw * this.debugTimeScale);
    this.present(now);
  };

  /**
   * Shared simulation gate for live frames and deterministic debug steps.
   * During pause nothing advances; during countdown only the countdown clock
   * advances, so the world cannot creep while the player is reading the menu.
   */
  private advance(dt: number): void {
    if (this.menuMode === 'run' && this.runPause !== 'running') {
      if (this.runPause === 'countdown') {
        this.resumeCountdown = Math.max(0, this.resumeCountdown - dt);
        const beat = Math.ceil(this.resumeCountdown);
        if (beat > 0 && beat < this.lastCountdownBeat) {
          this.lastCountdownBeat = beat;
          this.audio.playSfx('countdown_tick', { volume: 0.85, rate: beat === 2 ? 1.04 : 1.16 });
        }
        this.hud.updateResumeCountdown(this.resumeCountdown);
        if (this.resumeCountdown <= 0) this.finishResume();
      }
      return;
    }
    this.simulate(dt);
  }

  /**
   * Deterministic stepping for the portrait capture probe: SwiftShader runs
   * far below 60 fps, so wall-clock waiting cannot sample a 1.55 s flight.
   */
  debugPause(): void {
    this.debugPaused = true;
  }

  /**
   * Boot warm-up (v0.15; user: 前期预加载时间可以长一些，准备好资源). Pays,
   * behind the loading screen, for what the title → lobby → roster →
   * opening → run chain used to pay inside its first frames: the opening
   * companions' gameplay rigs (skin-outline atlas bake), every texture upload
   * and every shader program (compiled against the screenprint target, then
   * linked). Opening probe before (SwiftShader): 2.5 s first-use compile,
   * 1.7 s uploads and a 0.7 s atlas bake between the run tap and the window
   * cut. Safe to call again, e.g. once 特特's rigs are installed: programs
   * and textures that are already resident cost nothing.
   */
  /**
   * Hold the boot warm-up (and so `ready`) until `gate` settles, so the
   * single pass also covers rigs installed from outside GameApp. A failed
   * gate only skips its rigs; it never blocks the boot.
   */
  deferWarmUp(gate: Promise<unknown>): void {
    this.warmGates.push(gate.catch(() => undefined));
  }

  warmUp(): Promise<void> {
    const pass = (this.warming ?? Promise.resolve()).then(() => this.warmPass());
    this.warming = pass.catch((error: unknown) => {
      console.warn('[warm-up] skipped', error);
    });
    return this.warming;
  }

  private async warmPass(): Promise<void> {
    if (this.disposed) return;
    // 移动端跳过重复克隆 warmRigs 与跑局资源提前显存上传，并在首帧上传前将法线/粗糙度等数据贴图压到 512px，彻底避免 iOS Safari Jetsam 闪退！
    if (detectMobileGpuDevice()) {
      capMobileObjectTextures(this.scene, { colorMax: 1024, dataMax: 512 });
      await this.screenprint.warm(this.scene, this.camera, []);
      return;
    }
    await Promise.all([preloadNannanGlareFace(), preloadNannanRageHand()]);
    const extras: Object3D[] = [];
    if (isRunAssetsLoaded()) {
      if (!this.warmRigs.length) {
        for (const character of CHARACTERS) {
          if (character.id === 'tete') continue;
          this.warmRigs.push(new RunnerVisual(character.id));
        }
      }
      extras.push(...this.warmRigs.map((rig) => rig.group));
      if (!this.warmTreasure) {
        this.warmTreasure = createTreasureBox();
        this.warmTreasure.sample(0.71);
      }
      extras.push(this.warmTreasure.group);
      if (this.chaser.loaded) extras.push(this.chaser.actor.group);
      extras.push(getOpeningLunaModel(), ...importedObstacleTemplates(), ...safeObstacleTemplates(), ...demulanChariotTemplates(), ...forkliftTemplates(), ...safeCollectibleTemplates());
      for (const texture of this.lootVisuals.warmSoulTextures()) this.renderer.initTexture(texture);
    }
    for (const texture of this.lobby.warmSelectPrints()) this.renderer.initTexture(texture);
    uploadTextures(this.renderer, [this.scene, ...extras]);
    await this.screenprint.warm(this.scene, this.camera, extras);
  }

  /** Force the attract-page low-power poster without waiting ten seconds. */
  debugSettleTitle(): void {
    this.settleTitleBackdrop();
  }

  debugResume(): void {
    this.debugPaused = false;
    this.lastFrame = performance.now();
  }

  debugStep(seconds: number): void {
    let remaining = Math.max(0, seconds);
    while (remaining > 0) {
      const step = Math.min(1 / 60, remaining);
      this.advance(step);
      remaining -= step;
    }
  }

  private canStartRage(): boolean {
    const id = this.runnerVisual.characterId;
    return this.menuMode === 'run' && this.runPause === 'running'
      && (id === 'nannan' || id === 'lulu' || id === 'tete')
      && this.session.hasStarted && !this.session.isGameOver && !this.route.controlsLocked
      && !this.session.pursuit.captured && !this.session.pursuit.dominant;
  }

  private isGroundedNormalRun(): boolean {
    return !this.runner.isAirborne && !this.runner.isRolling && !this.runner.isRecovering
      && !this.runner.downTransition && this.runner.feetY <= 0.01;
  }

  triggerNannanRage(): boolean {
    return this.canStartRage() && this.rage.trigger();
  }

  debugSeekRage(t: number): void {
    if (!Number.isFinite(t) || !this.canStartRage()) return;
    this.rage.sample(Math.max(0, t), this.reducedMotion());
    this.session.pursuit.rageProtected = this.rage.protected;
    if (!this.rage.active) this.runCamera.snap(this.runner);
    this.applyRagePresentation(0);
    this.runnerVisual.update(
      this.runner,
      this.route,
      0,
      this.session.speed,
      this.session.hasStarted,
      this.session.isGameOver,
    );
    updateCurve(this.rage.active ? this.runnerVisual.group.position : toThree(this.route.position(this.route.distance)), this.curveForward);
    this.present(this.rage.elapsed * 1000);
  }

  private applyRagePresentation(rawDt: number): void {
    const r = this.rage;
    if (!r.active && !this.ragePoseShown) return;
    const rageHand = r.active
      ? this.runCamera.applyRageOverride(
          this.runner,
          this.route,
          r.cameraForwardProgress,
          rawDt,
          r.phase === 'exit',
          r.zoomSurge,
        )
      : null;
    this.runnerVisual.setRagePose({
      active: r.active, turnWeight: r.turnWeight, glareWeight: r.glareWeight,
      stretchWeight: r.stretchWeight, fingerPop: r.fingerPop,
      trembleTime: this.reducedMotion() ? 0 : r.elapsed,
      handTarget: rageHand?.target ?? null,
      handWidth: rageHand?.worldWidth,
      cameraPosition: this.camera.position,
    });
    this.screenprint.setRageMood(r.dimWeight, r.vignetteWeight);
    if (r.active) {
      this.rageLensCenter.set(0.56, 0.54);
      this.screenprint.setLens(r.lensWeight, this.rageLensCenter);
    } else {
      this.screenprint.setLens(0);
    }
    // Temporarily hide obstacles, gadget/frost bubbles, loot pickups, and status auras during the
    // 2s rage close-up so Nannan's face and blue suit are never obscured by her own pickup bubble.
    const hideClutter = r.active;
    this.visuals.setRageHideObstacles(hideClutter);
    this.gadgetVisuals.group.visible = !hideClutter;
    this.lootVisuals.group.visible = !hideClutter;
    this.collectibleVisuals.group.visible = !hideClutter;
    this.statusFx.group.visible = !hideClutter;
    this.runFx.group.visible = !hideClutter;
    this.volumetricShafts.group.visible = !hideClutter && this.lightingConfig.volumetricStrength > 0.001;
    if (this.ragePoseShown !== r.active) this.hud.setRageDim(r.active);
    this.ragePoseShown = r.active;
  }

  private resetRage(): void {
    this.audio.stopRageSfx();
    this.audio.setRageMuffle(false);
    this.wasRageActiveForAudio = false;
    const wasActive = this.rage.active || this.ragePoseShown;
    this.rage.reset();
    this.runnerVisual.setTapFlinch(null);
    this.nannanTapMark.hide();
    this.session.pursuit.rageProtected = false;
    if (wasActive) {
      this.runCamera.snap(this.runner);
      this.applyRagePresentation(0);
    }
  }

  private simulate(rawDt: number): void {
    let dt = rawDt;
    const taps = this.input.pollTaps();
    if (this.advanceSelectionCut(dt)) return;
    if (this.menuMode === 'opening') {
      this.opening.update(dt);
    } else if (this.menuMode === 'run' && this.session.hasStarted && !this.session.isGameOver) {
      const gadgets = this.session.gadgets;
      const pursuit = this.session.pursuit;
      const loot = this.session.loot;
      const wasGameOverBeforeSim = this.session.isGameOver;
      if ((taps.length || this.rage.hits || this.rage.pendingTrigger) && !this.canStartRage()) {
        this.rage.clearHits();
        this.rage.pendingTrigger = false;
      } else if (taps.length && !this.rage.active && this.rage.cooldown <= 0) {
        const bounds = this.renderer.domElement.getBoundingClientRect();
        const readyNow = this.isGroundedNormalRun();
        for (const tap of taps) {
          if (!this.rage.hitTestNannan(tap.x, tap.y, this.camera, this.runnerVisual, bounds)) continue;
          const count = this.rage.hit(tap.time, readyNow);
          if (count === 5) this.audio.playRageTrigger();
          else if (count) this.audio.playRageTick(count);
        }
      }
      if (this.canStartRage() && this.rage.consumePending(this.isGroundedNormalRun())) {
        this.audio.playRageTrigger();
      }
      if (this.rage.update(rawDt, this.reducedMotion(), performance.now())) this.runCamera.punch(0.55);
      if (this.wasRageActiveForAudio && !this.rage.active) {
        this.audio.playRageExit();
      }
      this.wasRageActiveForAudio = this.rage.active;
      this.audio.setRageMuffle(this.rage.active);
      dt = rawDt * this.rage.worldTimeScale;
      pursuit.rageProtected = this.rage.protected;
      // 状态先写进跑者，倒地时暂停移动操作。
      gadgets.lockRemaining = pursuit.gadgetLockRemaining;
      this.runner.inputBlocked = pursuit.knockedOut || this.rage.active;
      // 电刺只在锁定控制的路段暂缓。
      gadgets.advance(dt, !this.route.controlsLocked);
      this.session.awardGadgetScore(gadgets.clearAhead(this.model, this.route.distance, this.session.speed * dt));
      this.runner.update(dt, this.session);
      const reducedMotion = this.reducedMotion();
      for (const motion of this.runner.consumeMotionEvents()) {
        if (motion.type === 'fast-fall-slam') {
          this.runCamera.slamPunch(reducedMotion ? 0.25 : 1.0);
          this.audio.playSfx('fast_drop', { volume: 0.90, duck: 0.78 });
        } else if (motion.type === 'lane-cut') {
          this.audio.playSfx('lane_swipe', { volume: 0.70, pan: (motion.direction ?? 0) * 0.28 });
        } else if (motion.type === 'double-jump') {
          this.audio.playSfx('double_jump', { volume: 0.85 });
        } else if (motion.type === 'jump-takeoff' || motion.type === 'buffered-jump' || motion.type === 'roll-cancel-jump') {
          this.audio.playSfx('jump', { volume: 0.80 });
        } else if (motion.type === 'roll-start' || motion.type === 'buffered-roll') {
          this.audio.playSfx('slide', { volume: 0.76 });
        }
        this.runnerMotionFx.trigger(motion, this.route, this.runnerVisual.characterId, reducedMotion);
      }
      while (this.lastCoinsCount < this.session.coins) {
        this.lastCoinsCount++;
        this.audio.playCoin(this.runner.lateral);
      }
      this.processNearMissEvents(reducedMotion);
      this.session.update(dt);
      if (!this.session.isGameOver) {
        this.spawner.update(dt);
        for (const obstacle of this.model.obstacles) {
          if (obstacle.collapse) {
            if (obstacle.collapse.phase === 'falling' && !this.collapseWarned.has(obstacle.id)) {
              this.collapseWarned.add(obstacle.id);
              this.audio.playSfx('collapse_warn', { volume: 0.76, pan: Math.max(-0.5, Math.min(0.5, (obstacle.x - this.runner.lateral) * 0.2)) });
            } else if (obstacle.collapse.phase === 'low' && !this.collapseCrashed.has(obstacle.id)) {
              this.collapseCrashed.add(obstacle.id);
              this.audio.playSfx('collapse_crash', { volume: 0.86, duck: 0.74, pan: Math.max(-0.5, Math.min(0.5, (obstacle.x - this.runner.lateral) * 0.2)) });
            }
          }
          if (obstacle.chariot) {
            const pan = Math.max(-0.55, Math.min(0.55, (this.runner.lateral - obstacle.x) * 0.22));
            if (obstacle.chariot.phase === 'approaching' && !this.chariotWarned.has(obstacle.id)) {
              this.chariotWarned.add(obstacle.id);
              this.audio.playSfx('warning', { volume: 0.72, rate: 0.92, pan });
            } else if (obstacle.chariot.phase === 'dropping' && !this.chariotDropped.has(obstacle.id)) {
              this.chariotDropped.add(obstacle.id);
              this.audio.playSfx('fast_drop', { volume: 0.68, rate: 1.08, pan });
            } else if (obstacle.chariot.phase === 'charging' && !this.chariotLanded.has(obstacle.id)) {
              this.chariotLanded.add(obstacle.id);
              this.audio.playSfx('collapse_crash', { volume: 0.88, rate: 0.94, duck: 0.76, pan });
              if (!reducedMotion) this.runCamera.punch(0.55);
            }
          }
        }
        this.chaserAlertCooldown = Math.max(0, this.chaserAlertCooldown - dt);
        if (!this.rage.active && pursuit.gap < 9.5 && this.chaserAlertCooldown <= 0) {
          this.chaserAlertCooldown = 1.65;
          this.audio.playSfx('chaser_alert', { volume: 0.62 });
        }
        gadgets.placePickups(this.route, this.model);
        const runnerProbe = { lateral: this.runner.lateral, feetY: this.runner.feetY, height: this.runner.height, distance: this.route.distance };
        loot.update(dt, runnerProbe,
          this.session.speed, pursuit, gadgets.freezeRemaining > 0, {
            route: this.route, obstacles: this.model.obstacles, preparedUntil: this.spawner.nextSpawnDistance,
            fixedObstacles: () => this.architecture.fixedObstacleSpaces(),
          });
        this.session.collectibles.update(dt, runnerProbe);
      } else if (!wasGameOverBeforeSim && !pursuit.captured) {
        this.audio.playSfx('crash', { volume: 0.96, duck: 0.35 });
      }
      this.processRunGadgetEvents();
      this.processPursuitEvents();
      this.processLootEvents();
      this.processCollectibleEvents();
      this.runCamera.fovBoost = pursuit.roseRemaining > 0 ? BOX_LOOT.roseFov : 0;
    }
    if (this.menuMode === 'run') {
      this.audio.updateRunDynamics({
        speed: this.session.speed,
        distance: this.route.distance,
        roseActive: this.session.pursuit.roseRemaining > 0,
        feverActive: this.session.gadgets.feverRemaining > 0,
        paused: this.runPause !== 'running',
        rageActive: this.rage.active,
        gameOver: this.session.isGameOver,
      });
      const activeRun =
        this.session.hasStarted &&
        !this.session.isGameOver &&
        !this.session.pursuit.dominant &&
        !this.session.pursuit.captured;
      let targetSpeedIntensity = 0;
      if (activeRun && this.session.pursuit.roseRemaining > 0) {
        // 仅在使用道具“金玫瑰”期间激活屏幕边缘速度线与极速机位联动，结束前 0.35s 平滑收拢。
        targetSpeedIntensity = Math.min(1, this.session.pursuit.roseRemaining / 0.35);
      }
      this.runCamera.speedIntensity = targetSpeedIntensity;
      this.speedLinesFx.update(dt, targetSpeedIntensity, this.reducedMotion());
      // 结束后（抓捕演出期间）边框照常褪去，不定格在画面上。
      this.screenFx.setFever(false);
      this.screenFx.update(dt);
    } else {
      this.runCamera.speedIntensity = 0;
      this.speedLinesFx.update(dt, 0, this.reducedMotion());
    }

    this.architecture.update();
    this.visuals.sync(this.model, this.spawner.clock);
    this.laneGuides.update(this.route, this.menuMode === 'run');
    this.nearMissFx.update(
      dt,
      this.runner,
      this.route,
      this.session.pursuit.dominant ? 0 : this.session.nearMiss.fxTrailIntensity,
      this.session.nearMiss.streak,
      this.runnerVisual.characterId,
      this.menuMode === 'run' && this.session.hasStarted && !this.session.isGameOver,
      this.reducedMotion(),
    );

    if (this.menuMode === 'opening') {
      // The opening director drives the rig, the camera and the bend uniform.
    } else if (
      this.menuMode === 'title' ||
      this.menuMode === 'lobby' ||
      this.menuMode === 'select'
    ) {
      this.stageTime += dt;
      this.runCamera.updateMenu(dt);
      // Start the identity + print generation before the stage solves this
      // frame, so both are already anchored when the camera sample lands.
      if (this.menuMode === 'select') this.updateSelectReveal();
      const poseProgress = this.menuMode === 'select'
        ? this.runCamera.selectionPoseProgress
        : 1;
      this.lobby.update(dt, this.camera, poseProgress, this.menuMode === 'lobby');
      if (this.menuMode === 'select') {
        this.updateSelectFreeze();
        this.selectFreezeTime = this.selectFrozenShown ? this.selectFreezeTime + dt : 0;
        // No 2D poster freeze for now: the actor keeps the lit toon shading
        // and only the depth-of-field slice separates them from the hall.
        const focus = this.lobby.selectedFocusPoint();
        if (focus) {
          this.screenprint.setFocus(
            this.camera.position.distanceTo(focus),
            MENU_SELECTION.focusSharp,
            MENU_SELECTION.focusFalloff,
          );
        }
      }
    } else {
      if (this.session.isGameOver && this.session.pursuit.captured) {
        if(this.chaser.captureTime<0){this.captureCameraPosition.copy(this.camera.position);this.captureCameraRotation.copy(this.camera.quaternion);}
        this.chaser.beginCapture(this.runner.lateral, this.runnerVisual.characterId);
        this.chaser.capture(this.route,dt);
        this.runnerVisual.group.userData.captureTime=this.chaser.captureTime;
      }
      const reduced = this.reducedMotion();
      this.statusFx.preparePose(this.session, this.runnerVisual, reduced);
      this.runnerVisual.setTapFlinch(
        this.canStartRage() && !this.rage.active ? this.rage.sampleFlinch(reduced) : null,
      );
      this.runnerVisual.setNoodleExcited(this.session.pursuit.roseRemaining > 0 || this.session.pursuit.gap < 18);
      if (this.session.hasStarted) {
        if (this.rage.active) this.applyRagePresentation(rawDt);
        else if (this.ragePoseShown) this.applyRagePresentation(0);
      }
      this.runnerVisual.update(
        this.runner,
        this.route,
        dt,
        this.session.speed,
        this.session.hasStarted,
        this.session.isGameOver,
      );
      this.presentLauncherShot();
      if(this.session.pursuit.captured){
        this.captureSequence.update(this.runnerVisual,this.chaser,this.route);
        if(!this.captureBurstShown && this.captureSequence.debug().stage==='hold'){this.captureBurstShown=true;this.statusFx.captureBurst(this.runnerVisual);}
        this.statusFx.update(this.session, this.runnerVisual, this.chaser, dt, this.camera, reduced);
      }
      if (this.session.hasStarted) {
        if(this.session.pursuit.hitVersion!==this.impactVersion){
          this.impactVersion=this.session.pursuit.hitVersion;
          this.runCamera.punch(matchMedia('(prefers-reduced-motion: reduce)').matches?1:4);
        }
        if (!this.rage.active) this.runCamera.update(dt, this.runner);
        if(this.session.pursuit.captured)this.frameCapture();
        if (!this.session.isGameOver) {
          this.chaser.chase(this.route,this.runner.lateral,this.session.pursuit.gap,this.session.pursuit.chaserSpeed,dt,this.camera);
          this.gadgetVisuals.update(this.session.gadgets, this.runner, this.runnerVisual, dt, this.session.speed, reduced);
          this.lootVisuals.update(this.session.loot, this.session.gadgets.freezeRemaining > 0, dt, this.camera, reduced);
          this.collectibleVisuals.update(this.session.collectibles, dt, reduced);
          this.statusFx.update(this.session, this.runnerVisual, this.chaser, dt, this.camera, reduced);
          this.updateRunFx(dt, reduced);
        }
      }
      this.nearMissHud.update(this.camera);
    }
    if (this.menuMode === 'run' && this.canStartRage()) {
      // Anchor the floating right-side hit mark to Nannan's steady runner position at head height
      // so the emblem floats cleanly in mid-air without colliding into her recoiling blue hood.
      this.tapMarkAnchor.copy(this.runnerVisual.group.position);
      this.tapMarkAnchor.y += 1.54;
      this.nannanTapMark.update(this.tapMarkAnchor, this.camera, this.rage.tapMarkState(this.reducedMotion()));
    } else {
      this.nannanTapMark.hide();
    }
    this.runnerMotionFx.update(
      dt,
      this.runner,
      this.route,
      this.menuMode === 'run' && this.session.hasStarted && !this.session.isGameOver,
      this.reducedMotion(),
      this.camera,
      this.runnerVisual.characterId,
    );
    if (this.menuMode !== 'opening') {
      // Bend the world around the smoothed chase heading, not the raw route
      // tangent. At authored hall corners the tangent flips up to 46 deg in a
      // single frame while the chase lens eases over CAMERA.turnResponse;
      // feeding the raw tangent into the curve uniform rotated the entire
      // scene in one frame and read as warping geometry.
      this.curveForward.set(Math.sin(this.runCamera.yaw), 0, Math.cos(this.runCamera.yaw));
      updateCurve(this.rage.active ? this.runnerVisual.group.position : toThree(this.route.position(this.route.distance)), this.curveForward);
    }

    if (this.menuMode === 'run' && this.session.isGameOver && !this.gameOverShown && (!this.session.pursuit.captured || this.chaser.captureDone)) {
      this.gameOverShown = true;
      this.audio.setContextMode('gameover');
      const isNewRecord = this.session.score > this.runStartBestScore && this.session.score > 0;
      this.audio.playSfx(isNewRecord ? 'high_score' : 'game_over', { volume: 0.92, duck: 0.35 });
      this.hud.showGameOver(this.session);
    }

    this.hud.update(this.session, dt);
    const runActive = this.menuMode === 'run' && !this.session.isGameOver;
    this.gadgetHud.update(this.session.gadgets, runActive, this.session.pursuit);
    this.chaseHud.update(this.session, runActive && this.session.hasStarted, dt);
    this.rewardDock.update(this.session.loot, this.session.pursuit, runActive && this.session.hasStarted);
    const dockOn = runActive && this.session.hasStarted;
    this.backpackHud.update(this.session.collectibles.usedSlots, this.session.collectibles.capacity, dockOn);
    this.chariotWarningHud.update(this.model.obstacles, this.route, this.camera, dockOn && !this.rage.active);
    if (this.itemDock.hidden === dockOn) {
      this.itemDock.hidden = !dockOn;
      this.itemDock.classList.remove('is-in');
      if (dockOn) {
        this.hud.syncResponsiveLayout();
        void this.itemDock.offsetWidth;
        this.itemDock.classList.add('is-in');
      }
    }
  }

  private processNearMissEvents(reduced: boolean): void {
    const events = this.session.nearMiss.drain();
    if (!events.length) return;
    const characterId = this.runnerVisual.characterId;
    for (const event of events) {
      if (this.session.isGameOver) break;
      this.session.awardGadgetScore(event.points);
      this.hud.markScoreBonus();
      this.session.gadgets.addCharge(event.chargeGain);
      this.gadgetHud.pulseChargeGain(event.chargeGain);
      this.nearMissFx.trigger(event, this.runner, this.route, characterId, reduced);

      // 固定锚定在判定发生处的世界坐标上（擦肩瞬间所在位置），不随角色往前跑
      const sideWorldOffset = event.lateralDir !== 0 ? -event.lateralDir * 0.72 : (event.kind === 'jump' ? -0.55 : 0.65);
      const anchorY = event.kind === 'roll' ? 1.55 : event.feetY + 1.55;
      const anchorWorld = bendPoint(
        this.routePoint(event.lateral + sideWorldOffset, event.distance, anchorY),
      );
      this.nearMissHud.trigger(event, anchorWorld, this.camera);

      if (!reduced) {
        this.runCamera.nearMissKick(event.screenDir, event.tier === 3 ? 1.25 : event.tier === 2 ? 1.05 : 0.85);
      }
      this.audio.playNearMiss(event.streak, event.tier, event.screenDir);
    }
  }

  private processRunGadgetEvents(): void {
    const state = this.session.gadgets;
    for (const event of state.drain()) {
      if (this.session.isGameOver) break;
      switch (event.type) {
        case 'warning':
          this.audio.playSfx('warning', { volume: 0.82 });
          break;
        case 'spike-launch':
          this.gadgetVisuals.launchSpike(this.chaser);
          this.audio.playSfx('spike_launch', { volume: 0.86 });
          break;
        case 'spike-impact': {
          // 2026-11-13：命中 = 电击抽搐 3 s（极慢），激素枪免疫、无人机挡一次。
          const result = this.session.pursuit.applyHit('shock', 'spike');
          if (result !== 'hit') {
            this.gadgetVisuals.spikeImpact(this.runnerVisual, false);
            break;
          }
          this.gadgetVisuals.spikeImpact(this.runnerVisual, true);
          this.gadgetHud.spikeHit(state.clock);
          this.audio.playSfx('emp_hit', { volume: 0.90, duck: 0.65 });
          this.gadgetHud.notice('电刺命中 · 电击抽搐!', state.clock, 1.4, 'warn', { action: 'hit', icon: 'spike' });
          break;
        }
        case 'spike-frozen':
          this.gadgetVisuals.cancelSpike('ice');
          this.audio.playSfx('ice_cast', { volume: 0.82 });
          this.gadgetHud.notice('电刺被冻住了!', state.clock, 1.1, 'ok', { action: 'status', icon: 'frost' });
          break;
        case 'spike-cancel': {
          this.gadgetVisuals.cancelSpike(RUN_GADGETS[event.kind].effect);
          this.audio.playSfx('shield_block', { volume: 0.88 });
          if (event.kind === 'lulu') {
            // 鲁鲁拦截：身后留下一片燃烧地段，疾风到了停 3 s。
            const marker = this.session.pursuit.addMarker('fire', this.route.distance - 3);
            this.statusFx.placeMarker(marker, this.route);
            this.chaseHud.markerPlaced(marker.kind);
          }
          this.gadgetHud.notice(event.kind === 'tete' ? '拦截! FEVER 5s' : event.kind === 'lulu' ? '拦截! 身后起火' : '拦截! 电刺抵消', state.clock, 1.2, 'ok', { action: 'hit', icon: event.kind });
          break;
        }
        case 'ult':
          this.statusFx.beginUltimate(event.kind);
          this.chaseHud.ultimate(event.kind);
          this.gadgetHud.notice(`${ULTIMATE[event.kind].name}!`, state.clock, 1.3, 'info', { action: 'use', icon: event.kind });
          this.audio.playSfx('ult_launch', { volume: 0.94, duck: 0.55 });
          break;
        case 'ult-release':
          this.releaseUltimate(event.kind);
          break;
        case 'charged':
          this.gadgetHud.notice('大招充满! (Q)', state.clock, 1.2, 'ok', { action: 'status', icon: state.kind });
          this.audio.playSfx('ult_ready', { volume: 0.90 });
          break;
        case 'pickup': {
          this.gadgetVisuals.pickupBurst(event.pickup, this.reducedMotion());
          this.gadgetHud.collect();
          this.gadgetHud.notice(`${RUN_GADGETS[event.pickup.kind].name} +1`, state.clock, 1.1, 'ok', { action: 'pickup', icon: event.pickup.kind });
          this.audio.playSfx('gadget_pickup', { volume: 0.84 });
          break;
        }
        case 'use':
          this.gadgetVisuals.beginUse(event.kind, event.mode, event.at);
          break;
        case 'burst': {
          const effect = RUN_GADGETS[event.kind].effect;
          const burstAt = this.gadgetVisuals.endUse();
          this.gadgetVisuals.worldBurst(effect, burstAt);
          // 美式爆炸：鲁鲁 = 火焰爆炸，特特 = 蜘蛛网 + 母巢黑紫腐蚀粘液，氮氮 = 冰爆 + 四散的寒气。
          if (burstAt) this.runFx.burstAt(effect === 'ice' ? 'ice' : effect === 'fire' ? 'fire' : 'blast', bendPoint(burstAt.clone()), 2.4, { mist: effect === 'ice' ? 8 : 0, goo: effect === 'goo' });
          // 2026-11-13 用户：三人技能使用后屏幕下方的特效删除（不再调用 screenFx.burst）。
          if (event.mode === 'active' && event.kind === 'nannan') {
            this.session.loot.freezeAll();
            this.gadgetHud.notice(`冰封前方 ${GADGET_PLUS.freezeSeconds}s`, state.clock, 1.2, 'ok', { action: 'status', icon: 'frost' });
          }
          if (event.mode === 'active' && event.kind === 'tete') {
            this.session.loot.clearHazardCharges += GADGET_PLUS.clearBoxHazards;
            this.gadgetHud.notice(`FEVER 时长翻倍 · 清除 ${GADGET_PLUS.clearBoxHazards} 个陷阱`, state.clock, 1.5, 'ok', { action: 'status', icon: 'tete' });
          }
          this.audio.playSfx(effect === 'ice' ? 'ice_cast' : effect === 'fire' ? 'fire_cast' : 'goo_cast', { volume: 0.92, duck: 0.65 });
          // 冷罐爆开屏幕微震（用户要求），燃烧弹 / 母巢略轻。
          if (!this.reducedMotion()) this.runCamera.punch(effect === 'ice' ? 1.15 : .8);
          break;
        }
        case 'clear':
          this.gadgetVisuals.smokeAt(event.obstacle);
          this.gadgetHud.notice(`清场 ×${GADGET_RULES.clearMultiplier}  +${event.points}`, state.clock, .7, 'score', { action: 'status', icon: 'fire' });
          break;
      }
    }
    if (this.session.isGameOver) this.gadgetVisuals.reset();
  }

  /** 阻碍道具爆开：EMP 沿用原冲击形状，使用蓝紫配色。 */
  private hazardBurst(h: HazardEntity): void {
    if (h.kind === 'arrow') return;
    const spec = HAZARDS[h.kind];
    const size = spec.cover === 'pair' ? 3.2 : spec.cover === 'lane' ? 2.4 : 1.8;
    h.lanes.forEach((x, i) => {
      const at = bendPoint(this.routePoint(x, h.distance, .8));
      this.runFx.burstAt(h.kind === 'emp' ? 'blast' : 'fire', at, size, {
        goo: false, shake: i === 0, palette: h.kind === 'emp' ? 'emp' : undefined,
      });
    });
  }

  private readonly runFxAnchor = new RunFxAnchor();
  private routePoint(x: number, distance: number, y: number): Vector3 {
    placeOnRoute(this.runFxAnchor, this.route, x, distance, y);
    return this.runFxAnchor.position.clone();
  }

  /** 跑局美式爆炸逐帧推进；疾风被冻住期间身上持续冒寒气。 */
  private updateRunFx(dt: number, reduced: boolean): void {
    this.runFx.setReducedMotion(reduced);
    this.runFx.update(dt, this.camera);
    const pursuit = this.session.pursuit;
    this.runFxMistClock -= dt;
    if (pursuit.chaserHold?.kind === 'frost' && pursuit.chaserHoldRemaining > 0 && this.chaser.group.visible && this.runFxMistClock <= 0) {
      this.runFxMistClock = reduced ? .7 : .32;
      this.runFx.mist(bendPoint(this.chaser.group.getWorldPosition(new Vector3()).add(new Vector3(0, 1, 0))), 2.4, 2);
    }
  }

  private processPursuitEvents(): void {
    const pursuit = this.session.pursuit;
    const clock = this.session.gadgets.clock;
    for (const event of pursuit.drain()) {
      switch (event.type) {
        case 'hit':
          this.session.nearMiss.onImpact();
          this.statusFx.hit(event.kind, this.runnerVisual);
          if (event.kind === 'emp') {
            this.session.gadgets.addCharge(RUNNER_STATUS.emp.chargeBonus);
            this.audio.playSfx('emp_hit', { volume: 0.92, duck: 0.65 });
            this.gadgetHud.notice(`EMP! 专属道具锁 ${RUNNER_STATUS.emp.gadgetLockSeconds}s · 大招 +20%`, clock, 1.6, 'warn', { action: 'hit', icon: 'emp' });
          } else if (event.kind === 'stunChariot') {
            this.audio.playSfx('crash', { volume: 0.96, duck: 0.48 });
            this.gadgetHud.notice('德穆兰战车撞击 · 晕眩 4s!', clock, 1.85, 'warn', { action: 'hit', icon: 'chariot' });
            const hitAt = bendPoint(this.routePoint(this.runner.lateral, this.route.distance, 1.1));
            this.runFx.burstAt('blast', hitAt, 2.4, { mist: 0, goo: false });
          } else if (event.kind === 'knockC4' || event.kind === 'knockGrenade') {
            this.audio.playSfx('crash', { volume: 0.95, duck: 0.55 });
            this.gadgetHud.notice(event.kind === 'knockC4' ? 'C4 爆炸 · 击倒' : '手雷爆炸 · 击倒', clock, 1.3, 'warn', { action: 'hit', icon: 'fire' });
          } else if (event.kind === 'web') {
            this.audio.playSfx('goo_cast', { volume: 0.85 });
            this.gadgetHud.notice('电网缠身 · 位置暴露!', clock, 1.4, 'warn', { action: 'hit', icon: 'web' });
          } else if (event.kind === 'shock' && event.source === 'hazard') {
            this.audio.playSfx('emp_hit', { volume: 0.88 });
            this.gadgetHud.notice('电击箭矢 · 电击抽搐', clock, 1.3, 'warn', { action: 'hit', icon: 'spike' });
          } else if (event.source === 'cannon') {
            this.audio.playSfx('stumble', { volume: 0.92, duck: 0.72 });
            this.gadgetHud.notice('手炮命中 · 踉跄', clock, 1.1, 'warn', { action: 'hit', icon: 'shell' });
          } else if (event.kind === 'stumble') {
            this.audio.playSfx('stumble', { volume: 0.92, duck: 0.72 });
          }
          if (event.source !== 'obstacle' && event.source !== 'spike' && !this.reducedMotion()) this.runCamera.punch(event.kind === 'stumble' ? 1.4 : 2.6);
          break;
        case 'blocked':
          this.statusFx.blocked(this.runnerVisual);
          this.audio.playSfx('shield_block', { volume: 0.88 });
          this.gadgetHud.notice(event.by === 'immune' ? '激素枪免疫!' : '无人机挡下!', clock, 1, 'ok', { action: 'status', icon: event.by === 'immune' ? 'stim' : 'drone' });
          this.rewardDock.update(this.session.loot, pursuit, true);
          break;
        case 'marker':
          this.statusFx.markerHit(event.marker);
          this.audio.playSfx(
            event.marker.kind === 'frost' ? 'ice_cast' : event.marker.kind === 'fire' ? 'fire_cast' : event.marker.kind === 'toy' ? 'luna_toy' : 'goo_cast',
            { volume: 0.86 },
          );
          if (this.chaser.group.visible) {
            const at = bendPoint(this.chaser.group.getWorldPosition(new Vector3()).add(new Vector3(0, 1.2, 0)));
            this.runFx.burstAt(event.marker.kind === 'frost' ? 'ice' : 'blast', at, 2.6, { mist: event.marker.kind === 'frost' ? 8 : 0, goo: event.marker.kind !== 'frost' });
          }
          this.chaseHud.markerHit(event.marker.kind);
          this.gadgetHud.notice(MARKER_NOTICE[event.marker.kind], clock, 1.3, 'ok', { action: 'hit', icon: event.marker.kind });
          break;
        case 'shell-hit':
        case 'shell-burst': {
          const burst = event.type === 'shell-burst';
          if (this.chaser.group.visible) {
            const at = bendPoint(this.routePoint(this.runner.lateral, event.distance, 1.08));
            this.runFx.burstAt('fire', at, burst ? 3.4 : 2.35, { goo: false, shake: false });
          }
          this.chaseHud.markerHit('fire');
          this.gadgetHud.notice(burst ? '二次爆炸 · 疾风停步 2s' : '炮弹命中 · 疾风减速 50% / 10s', clock, 1.65, 'ok', { action: 'hit', icon: 'shell' });
          this.audio.playSfx(burst ? 'fire_cast' : 'ult_launch', { volume: 0.90, duck: 0.65 });
          break;
        }
        case 'revive':
          this.statusFx.revive(this.chaser);
          this.chaseHud.markerHit('web');
          this.audio.playSfx('ult_ready', { volume: 0.92, duck: 0.55 });
          this.gadgetHud.notice('寻猎蜘蛛现身! 复活一次', clock, 1.8, 'ok', { action: 'status', icon: 'tete' });
          if (!this.reducedMotion()) this.runCamera.punch(3);
          break;
        case 'capture':
          this.resetRage();
          this.audio.playSfx('capture', { volume: 0.94, duck: 0.35 });
          this.audio.setContextMode('gameover');
          this.session.distance = this.route.distance;
          this.session.gameOver();
          break;
      }
    }
  }

  private processLootEvents(): void {
    const clock = this.session.gadgets.clock;
    for (const event of this.session.loot.drain()) {
      switch (event.type) {
        case 'box':
          this.lootVisuals.boxOpened(event.box, event.outcome);
          this.audio.playSfx(event.box.visual === 'safeLarge' ? 'safe_open_large' : 'safe_open_small', { volume: 0.88 });
          if (event.outcome === 'cleared') this.gadgetHud.notice('哨兵母巢清掉了一个陷阱', clock, 1, 'ok', { action: 'status', icon: 'tete' });
          break;
        case 'throw': {
          this.lootVisuals.thrown(event.hazard);
          const soulId = HAZARD_SOUL[event.hazard.kind];
          if (soulId) this.audio.playSoulPop(soulId, event.hazard.fromX);
          break;
        }
        case 'land':
          this.lootVisuals.landed(event.hazard);
          break;
        case 'explode':
          this.lootVisuals.exploded(event.hazard);
          this.hazardBurst(event.hazard);
          this.audio.playSfx(event.hazard.kind === 'emp' ? 'emp_hit' : 'fire_cast', { volume: 0.88, duck: 0.68 });
          if (!this.reducedMotion()) this.runCamera.punch(event.hazard.kind === 'arrow' ? .6 : 1.2);
          break;
        case 'freeze':
          this.lootVisuals.frozen(event.hazard);
          this.audio.playSfx('ice_cast', { volume: 0.72 });
          this.runFx.mist(bendPoint(this.routePoint(event.hazard.x, event.hazard.distance, .6)), 2, 4);
          break;
        case 'reward-spawn':
          break;
        case 'reward-pick': {
          this.lootVisuals.rewardBurst(event.bubble);
          this.gadgetHud.notice(`${REWARDS[event.bubble.kind].name} +1`, clock, 1.1, 'ok', { action: 'pickup', icon: event.bubble.kind });
          this.audio.playSfx('gadget_pickup', { volume: 0.86 });
          break;
        }
        case 'reward-full':
          this.gadgetHud.notice(`公用道具最多 ${BOX_LOOT.rewardLimit} 个`, clock, 1, 'info');
          break;
        case 'reward-use':
          break;
      }
    }
  }

  private processCollectibleEvents(): void {
    const clock = this.session.gadgets.clock;
    for (const event of this.session.collectibles.drain()) {
      if (event.type === 'collect') {
        const { item } = event.bubble;
        this.session.awardGadgetScore(item.score);
        this.collectibleVisuals.collectBurst(event.bubble, this.reducedMotion());
        const icon = item.quality === 'red' ? 'collectibleRed' : item.quality === 'gold' ? 'collectibleGold' : 'collectiblePurple';
        const slotNote = item.quality === 'red' ? ` · 占 ${item.slots} 格` : '';
        this.gadgetHud.notice(`${item.name} +${item.score}${slotNote}`, clock, 1.35, 'score', { action: 'pickup', icon });
        this.audio.playSfx(item.quality === 'purple' ? 'gadget_pickup' : 'collectible_rare', { volume: 0.90 });
      } else if (event.type === 'backpack-full') {
        this.backpackHud.warnFull();
        this.audio.playSfx('warning', { volume: 0.65 });
        this.gadgetHud.notice(`背包容量不足 · 需要 ${event.bubble.item.slots} 格`, clock, 1.35, 'warn', { action: 'status', icon: 'backpack' });
      }
    }
  }

  private pendingLauncherShot: { kind: 'lulu' | 'nannan'; marker: ChaseMarker | null } | null = null;

  /** Resolve the gameplay release, then sample the gun's current muzzle after posing. */
  private releaseUltimate(kind: RunGadgetId): void {
    const pursuit = this.session.pursuit;
    if (kind === 'lulu') {
      pursuit.launchChaseShell(this.route.distance - 1.2, this.runner.lateral);
      this.pendingLauncherShot = { kind, marker: null };
      return;
    }
    const marker = pursuit.addMarker(kind === 'nannan' ? 'frost' : 'web', this.route.distance - 1.5);
    this.statusFx.placeMarker(marker, this.route);
    this.chaseHud.markerPlaced(marker.kind);
    if (kind === 'nannan') this.pendingLauncherShot = { kind, marker };
    if (kind === 'tete' && !pursuit.reviveArmed) {
      pursuit.armRevive();
      this.gadgetHud.notice('被动「寻猎蜘蛛」已就绪', this.session.gadgets.clock, 1.4, 'info', { action: 'status', icon: 'tete' });
    }
  }

  private presentLauncherShot(): void {
    const shot = this.pendingLauncherShot;
    if (!shot) return;
    this.pendingLauncherShot = null;
    if (this.session.isGameOver) return;
    const muzzle = this.statusFx.launcherShot(shot.kind, this.runnerVisual, shot.marker);
    if (shot.kind === 'nannan') {
      const runner = this.runnerVisual.group;
      const torso = runner.getWorldPosition(new Vector3()).add(new Vector3(0, .6, 0));
      const side = new Vector3(1, 0, 0).transformDirection(runner.matrixWorld);
      this.runFx.burstAt('ice', muzzle.clone().addScaledVector(side, .52).add(new Vector3(0, -.37, 0)), 1.26, { goo: false, mist: 5, shake: false });
      this.runFx.mist(bendPoint(torso.clone().addScaledVector(side, .66)), 1.64, 8);
      this.runFx.mist(bendPoint(torso.addScaledVector(side, -.76)), 1.64, 9);
    } else {
      this.runFx.burstAt('fire', muzzle, 1.3, { goo: false, shake: false });
    }
    this.audio.playSfx(shot.kind === 'nannan' ? 'ice_cast' : 'ult_launch', { volume: 0.92, duck: 0.62 });
  }

  private useUltimate(): boolean {
    if (this.menuMode !== 'run' || this.runPause !== 'running' || !this.session.hasStarted || this.session.isGameOver) return false;
    if (this.session.pursuit.knockedOut) return false;
    return this.session.gadgets.useUltimate();
  }

  private useReward(index: number): boolean {
    if (this.menuMode !== 'run' || this.runPause !== 'running' || !this.session.hasStarted || this.session.isGameOver) return false;
    const kind = this.session.loot.useSlot(index);
    if (!kind) return false;
    const pursuit = this.session.pursuit;
    const clock = this.session.gadgets.clock;
    if (kind === 'stim') {
      pursuit.grantImmunity(REWARDS.stim.seconds!);
      this.audio.playSfx('stim', { volume: 0.90 });
    } else if (kind === 'rose') {
      pursuit.grantRose(REWARDS.rose.seconds!);
      this.audio.playSfx('gold_rose', { volume: 0.96, duck: 0.52 });
    } else if (kind === 'drone') {
      pursuit.addShield();
      this.audio.playSfx('med_drone', { volume: 0.88 });
    } else {
      const marker = pursuit.addMarker('toy', this.route.distance - 1);
      this.statusFx.placeMarker(marker, this.route);
      this.chaseHud.markerPlaced('toy');
      this.audio.playSfx('luna_toy', { volume: 0.88 });
    }
    this.statusFx.reward(kind, this.runnerVisual);
    this.gadgetHud.notice(REWARD_NOTICE[kind], clock, 1.2, 'ok', { action: 'use', icon: kind });
    return true;
  }

  private onActionKey = (event: KeyboardEvent): void => {
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'KeyQ') { if (this.useUltimate()) event.preventDefault(); return; }
    const digit = ['Digit1', 'Digit2', 'Digit3'].indexOf(event.code);
    if (digit >= 0 && this.useReward(digit)) event.preventDefault();
  };

  private frameCapture():void {
    const t=Math.min(1,Math.max(0,(this.chaser.captureTime-.15)/.75)),blend=t*t*(3-2*t);
    const forward=toThree(this.route.heading(this.route.distance));
    const left=toThree(this.route.left);
    const lateral=this.runner.lateral;
    const target=this.runnerVisual.group.getWorldPosition(new Vector3()).addScaledVector(forward,-.3);
    const boxView=Math.min(1,Math.max(0,(Number(this.captureSequence.debug().sequenceTime)-1.9)/.7));
    target.y=this.route.position(this.route.distance).y+.6+.55*boxView*boxView*(3-2*boxView);
    const cameraLane=(lateral>0?-1:1)*2.8;
    const desired=toThree(this.route.position(this.route.distance-2.8)).addScaledVector(left,cameraLane);desired.y+=2.0;
    this.camera.position.copy(desired);this.camera.lookAt(target);const rotation=this.camera.quaternion.clone();
    this.camera.position.lerpVectors(this.captureCameraPosition,desired,blend);
    this.camera.quaternion.slerpQuaternions(this.captureCameraRotation,rotation,blend);
    this.camera.updateMatrixWorld(true);
  }

  private present(now: number): void {
    this.opening.restoreCompanionBends();
    const inSelectOrPullback = this.menuMode === 'select' || (this.menuMode === 'lobby' && this.runCamera.selectionFlying);
    const luluSettledOrClose =
      this.menuMode === 'select' &&
      CHARACTERS[this.runCamera.menuSelectionIndex]?.id === 'lulu' &&
      (this.runCamera.selectionArrived || this.runCamera.selectionProgress >= 0.42);
    this.architecture.syncSelectOcclusion(inSelectOrPullback, luluSettledOrClose, this.camera.position);

    const lightDt = this.lastLightPresentMs > 0 ? Math.min(0.1, Math.max(0, (now - this.lastLightPresentMs) * 0.001)) : 0;
    this.lastLightPresentMs = now;
    const inRunOrOpening = this.menuMode === 'run' || this.menuMode === 'opening';
    this.architecture.setLobbyCorridorCulling(!inRunOrOpening);
    this.screenprint.setSelectFastMode(this.menuMode === 'select');
    if (this.lightingConfig.mobileOpt && this.lightingConfig.shadows) {
      this.mobileShadowFrameCount += 1;
      const modeChanged = this.lastShadowMode !== this.menuMode;
      this.lastShadowMode = this.menuMode;
      const cadence = this.menuMode === 'select' ? 4 : 2;
      if (modeChanged || this.mobileShadowFrameCount % cadence === 0) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
    if (inRunOrOpening) {
      this.lightForward.copy(toThree(this.route.heading(this.route.distance))).setY(0);
      if (this.lightForward.lengthSq() > 1e-4) this.lightForward.normalize();
      else this.lightForward.set(0, 0, 1);
      this.lightFocus.copy(toThree(this.route.position(this.route.distance))).addScaledVector(this.lightForward, 5.5);
      this.lights.updateFocus(this.lightFocus, this.lightForward, lightDt, this.lightingConfig.shadows);
    } else {
      this.lightFocus.set(23.6, 0.8, 0.2);
      this.lights.updateFocus(this.lightFocus, null, lightDt, this.lightingConfig.shadows);
    }
    this.screenprint.setSunDirection(this.lights.sunDir);
    this.oceanSky.update(
      this.camera,
      this.lights.sunDir,
      this.reducedMotion() ? 0 : now * 0.001,
      this.lightingConfig.mobileOpt ?? false,
    );
    if (!this.rage.active) {
      this.volumetricShafts.update(this.route, this.route.distance, inRunOrOpening, now * 0.001, this.reducedMotion());
    }
    if (this.menuMode === 'lobby') this.lobby.prepareLaunchers();
    syncLuluPresentations();
    if (this.menuMode === 'lobby') this.lobby.presentLaunchers();
    this.opening.applyCompanionBends();
    this.screenprint.setComicActors(this.menuMode === 'opening' && this.opening.phase === 'shot1'
      ? [this.chaser.group, ...this.opening.shot1Actors] : this.menuMode === 'opening' && this.opening.phase === 'launch'
      ? [this.runnerVisual.group, ...this.opening.companionGroups()] : []);
    // v0.15 corridor feedback: the lens (not the DOM) shakes on the big
    // bursts, and the element light spills into the hall. Both are render-
    // time only; the authored lobby camera pose is restored after the frame.
    const fx = this.lobby.impactFx;
    const lobbyFx = this.menuMode === 'lobby';
    const shaken = lobbyFx && fx.shakeRotation(this.shakeRotation);
    if (shaken) {
      this.shakeRestore.copy(this.camera.quaternion);
      this.camera.quaternion.multiply(this.shakeRotation);
      this.camera.updateMatrixWorld();
    }
    if (lobbyFx && fx.flashStrength > 0) {
      this.screenprint.setFlash(
        fx.flashColor, fx.flashStrength, fx.flashCenter(this.camera, this.flashCenter),
        LOBBY_FX.flashRadius, LOBBY_FX.flashAmbient,
      );
    } else if (this.menuMode === 'run' && this.runFx.flashStrength > 0) {
      // 跑局美式爆炸的元素光同样溢进画面（screenprint 闪光）。
      this.screenprint.setFlash(
        this.runFx.flashColor, this.runFx.flashStrength * .8, this.runFx.flashCenter(this.camera, this.flashCenter),
        LOBBY_FX.flashRadius, LOBBY_FX.flashAmbient,
      );
    } else {
      this.screenprint.setFlash(null, 0);
    }

    this.screenprint.clearFaceProtection();
    if (
      this.menuMode === 'title' ||
      this.menuMode === 'lobby' ||
      this.menuMode === 'select'
    ) {
      if (this.lobby.actorsVisible) {
        for (let index = 0; index < this.lobby.actors.length; index++) {
          this.screenprint.protectFace(this.lobby.actors[index].rig.group, this.camera, index);
        }
      }
    } else {
      // 2026-11-01 shot 2 three-shot: all three faces read as faces, also in the
      // comic cels (close-up guard: measured facing, small faces included).
      const closeUp = this.menuMode === 'opening' && this.opening.phase === 'launch' ? { closeUp: true } : undefined;
      this.screenprint.protectFace(this.runnerVisual.group, this.camera, 0, closeUp);
      if (this.menuMode === 'opening') {
        this.opening.companionGroups().slice(0, 2).forEach((group, index) => this.screenprint.protectFace(group, this.camera, index + 1, closeUp));
      }
    }
    this.screenprint.render(this.scene, this.camera, now / 1000);
    if (this.menuMode === 'run') {
      this.speedLinesFx.render(this.renderer);
      this.screenFx.render(this.renderer);
    }
    if(this.menuMode==='run' && this.session.hasStarted && !this.session.isGameOver && this.runPause==='running') {
      this.screenprint.probeSceneDepth(()=>this.visuals.observeTreasure(this.model,this.renderer,this.camera,this.spawner.clock));
    }
    if (shaken) {
      this.camera.quaternion.copy(this.shakeRestore);
      this.camera.updateMatrixWorld();
    }
  }

  debugAdvance(distance: number): void {
    if (!this.session.hasStarted) return;
    this.route.advance(distance);
    this.session.distance = this.route.distance;
    this.architecture.update();
    this.runCamera.snap(this.runner);
  }

  debugSpawnChariot(lane?: number, ahead?: number): boolean {
    if (!this.session.hasStarted || this.session.isGameOver) return false;
    return this.spawner.debugSpawnChariot(lane, ahead) !== null;
  }

  startForTest(): void {
    this.startRun();
  }

  openSelectForTest(): void {
    this.enterSelect(true);
  }

  debugState(): Record<string, unknown> {
    return {
      shaderErrors: (this.renderer.info.programs ?? []).flatMap(program => {
        const diagnostics = (program as unknown as { diagnostics?: { runnable: boolean; programLog: string } }).diagnostics;
        return diagnostics && !diagnostics.runnable ? [diagnostics.programLog || 'Shader compilation failed'] : [];
      }),
      ready: this.ready,
      screen: this.menuMode,
      character: CHARACTERS[this.menu.selectedIndex].id,
      audio: this.audioEnabled ? 'on' : 'off',
      audioEngine: this.audio.getDebugState(),
      titleIdle: this.titleIdle,
      select: {
        frozenShown: this.selectFrozenShown,
        revealShown: this.selectRevealShown,
        freezeTime: +this.selectFreezeTime.toFixed(2),
        style2d: +this.selectStyle2D.toFixed(3),
        flying: this.runCamera.selectionFlying,
        poseProgress: +this.runCamera.selectionPoseProgress.toFixed(3),
        selectionTime: +this.runCamera.selectionTime.toFixed(3),
        inputLocked: this.menu.selectLocked,
        queuedShift: this.menu.selectQueued,
      },
      started: this.session.hasStarted,
      rage: {
        active: this.rage.active, phase: this.rage.phase, hits: this.rage.hits, pendingTrigger: this.rage.pendingTrigger,
        elapsed: this.rage.elapsed, worldTimeScale: this.rage.worldTimeScale, cooldown: this.rage.cooldown,
        postProtectionRemaining: this.rage.postProtectionRemaining,
        lastTapSide: this.rage.lastTapSide, flinchDir: this.rage.flinchDir,
        markCount: this.rage.markCount, markOpacity: +this.rage.markOpacity.toFixed(3),
      },
      opening: {
        active: this.opening.active,
        phase: this.opening.phase,
        elapsed: +this.opening.elapsed.toFixed(3),
      },
      chaser: this.chaser.debug(),
      capture: this.captureSequence.debug(),
      pursuit: this.session.pursuit.snapshot(),
      nearMiss: this.session.nearMiss.snapshot(),
      loot: this.session.loot.snapshot(),
      collectibles: this.session.collectibles.snapshot(),
      pause: {
        state: this.runPause,
        countdown: +this.resumeCountdown.toFixed(3),
        automatic: this.pauseAutomatic,
      },
      gameOver: this.session.isGameOver,
      distance: this.route.distance,
      lateral: this.runner.lateral,
      feetY: this.runner.feetY,
      speed: this.session.speed,
      score: this.session.score,
      coins: this.session.coins,
      obstacles: this.model.obstacles.length,
      chariots: this.model.obstacles
        .filter((o) => !!o.chariot)
        .map((o) => ({
          id: o.id,
          lane: o.lane,
          phase: o.chariot!.phase,
          ahead: +(o.distance - this.route.distance).toFixed(2),
          speed: +o.chariot!.speed.toFixed(2),
          rolled: +o.chariot!.distanceRolled.toFixed(2),
          hitRunner: o.chariot!.hitRunner,
          halted: o.chariot!.halted,
        })),
      coinEntities: this.model.coins.length,
      gadgets: this.session.gadgets.snapshot(),
      screenFx: this.screenFx.active,
      speedFx: { intensity: +this.speedLinesFx.currentIntensity.toFixed(3), active: this.speedLinesFx.active },
      visuals: this.visuals.debugCounts(),
      architecture: this.architecture.debugCounts(),
      lobby: this.lobby.debugState(),
      motion: this.runnerVisual.debugNativeMotion(),
      camera: {
        position: this.camera.position.toArray().map((value) => +value.toFixed(3)),
        fov: +this.camera.fov.toFixed(2),
      },
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      lighting: { ...this.lightingConfig },
      runAssetsLoaded: isRunAssetsLoaded(),
    };
  }

  dispose(): void {
    this.disposed = true;
    window.clearTimeout(this.titleIdleTimer);
    if (this.frameRequest) cancelAnimationFrame(this.frameRequest);
    this.frameRequest = 0;
    window.removeEventListener('keydown', this.onPauseKey);
    window.removeEventListener('keydown', this.onGadgetKey);
    window.removeEventListener('keydown', this.onActionKey);
    this.oceanSky.dispose();
    this.volumetricShafts.dispose();
    this.lootVisuals.dispose();
    this.collectibleVisuals.dispose();
    this.laneGuides.dispose();
    this.runnerMotionFx.dispose();
    this.nannanTapMark.dispose();
    this.nearMissFx.dispose();
    this.statusFx.dispose();
    this.chaseHud.dispose();
    this.rewardDock.dispose();
    this.backpackHud.dispose();
    this.nearMissHud.dispose();
    this.chariotWarningHud.dispose();
    this.gadgetHud.dispose();
    this.gadgetVisuals.dispose();
    this.audio.dispose();
    window.removeEventListener('pointerdown', this.onFirstGesture);
    window.removeEventListener('keydown', this.onFirstGesture);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.input.dispose();
    this.lobby.dispose();
    this.menu.dispose();
    this.captureSequence.dispose(this.runnerVisual);
    this.runnerVisual.dispose();
    this.chaser.dispose();
    this.visuals.clear();
    this.speedLinesFx.dispose();
    this.warmTreasure?.dispose(); this.warmTreasure = null;
    for (const rig of this.warmRigs) rig.dispose();
    this.warmRigs.length = 0;
    this.screenprint.dispose();
    this.renderer.dispose();
  }
}
