/**
 * Complete Web Audio studio mixing engine for Dandan Run.
 *
 * Features:
 * - 4 multi-layer dynamic In-Run BGMs (3 phase-locked stems: base / drive / hyper)
 * - 3 Lobby Idle tracks (including beat-phase-linked transition into run_street_funk!)
 * - 47 bespoke offline-synthesized studio SFX with polyphonic playback & anti-clipping compressor
 * - Subway-Surfers pentatonic pitch-climbing coin combo + streak sparkle
 * - Escalating near-miss & 5-tap rage easter egg audio + smooth BGM low-pass ducking
 * - Subtle speed-scaled aerodynamic wind rush
 * - Instant live audition switching from the Settings modal
 */

export type RunBgmId =
  | 'run_street_funk'
  | 'run_future_funk'
  | 'run_rock_brass';

export type LobbyBgmId =
  | 'lobby_linked_groove'
  | 'lobby_lofi_funk';

export interface TrackOption<T extends string> {
  id: T;
  name: string;
  tag: string;
  bpm: number;
  loopDuration: number;
}

export const RUN_BGM_OPTIONS: readonly TrackOption<RunBgmId>[] = [
  { id: 'run_street_funk', name: '街头放克', tag: '地铁跑酷风 · 128 BPM', bpm: 128, loopDuration: 30.000181 },
  { id: 'run_future_funk', name: '动漫霓虹', tag: 'Future Funk · 126 BPM', bpm: 126, loopDuration: 30.47619 },
  { id: 'run_rock_brass', name: '复古铜管', tag: '喷气机摇滚 · 132 BPM', bpm: 132, loopDuration: 29.088798 },
] as const;

export const LOBBY_BGM_OPTIONS: readonly TrackOption<LobbyBgmId>[] = [
  { id: 'lobby_linked_groove', name: '主题联动', tag: '无缝切跑 · 128 BPM', bpm: 128, loopDuration: 30.000181 },
  { id: 'lobby_lofi_funk', name: '都市 Lo-Fi', tag: '慵懒放克 · 104 BPM', bpm: 104, loopDuration: 36.925533 },
] as const;

export const DEFAULT_RUN_BGM: RunBgmId = 'run_street_funk';
export const DEFAULT_LOBBY_BGM: LobbyBgmId = 'lobby_linked_groove';

export type SfxId =
  | 'coin'
  | 'coin_sparkle'
  | 'lane_swipe'
  | 'jump'
  | 'double_jump'
  | 'slide'
  | 'fast_drop'
  | 'near_miss'
  | 'stumble'
  | 'crash'
  | 'chaser_alert'
  | 'collapse_warn'
  | 'collapse_crash'
  | 'capture'
  | 'gadget_pickup'
  | 'gadget_use'
  | 'ice_cast'
  | 'fire_cast'
  | 'goo_cast'
  | 'ult_ready'
  | 'ult_launch'
  | 'stim'
  | 'gold_rose'
  | 'luna_toy'
  | 'med_drone'
  | 'shield_block'
  | 'safe_open_small'
  | 'safe_open_large'
  | 'collectible_rare'
  | 'warning'
  | 'spike_launch'
  | 'emp_hit'
  | 'rage_tick'
  | 'rage_trigger'
  | 'rage_exit'
  | 'ui_click'
  | 'ui_hover'
  | 'ui_back'
  | 'char_switch'
  | 'char_nannan'
  | 'char_lulu'
  | 'char_tete'
  | 'run_start'
  | 'countdown_tick'
  | 'countdown_go'
  | 'game_over'
  | 'high_score';

export interface AudioMixConfig {
  enabled: boolean;
  bgmVolume: number; // 0..1
  sfxVolume: number; // 0..1
  runBgmId: RunBgmId;
  lobbyBgmId: LobbyBgmId;
}

export type MusicContextMode = 'silent' | 'lobby' | 'opening' | 'run' | 'gameover';

interface ActiveBgmGroup {
  kind: 'lobby' | 'run';
  trackId: string;
  startedAt: number;
  loopDuration: number;
  rootGain: GainNode;
  sources: AudioBufferSourceNode[];
  driveGain?: GainNode;
  hyperGain?: GainNode;
}

const COIN_COMBO_SEMITONES = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19] as const;

export function isValidRunBgm(v: unknown): v is RunBgmId {
  return RUN_BGM_OPTIONS.some((o) => o.id === v);
}

export function isValidLobbyBgm(v: unknown): v is LobbyBgmId {
  return LOBBY_BGM_OPTIONS.some((o) => o.id === v);
}

export class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private bgmFilter: BiquadFilterNode | null = null;
  private bgmDuckGain: GainNode | null = null;
  private bgmVolumeGain: GainNode | null = null;
  private sfxVolumeGain: GainNode | null = null;

  // Wind rush layer (subtle aerodynamic feel at high speed / Gold Rose)
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;

  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly loading = new Map<string, Promise<AudioBuffer | null>>();
  private readonly lastCueMs = new Map<string, number>();

  private activeBgm: ActiveBgmGroup | null = null;
  private bgmSwitchToken = 0;

  private config: AudioMixConfig = {
    enabled: true,
    bgmVolume: 0.75,
    sfxVolume: 0.90,
    runBgmId: DEFAULT_RUN_BGM,
    lobbyBgmId: DEFAULT_LOBBY_BGM,
  };

  private contextMode: MusicContextMode = 'lobby';
  private previewState: { kind: 'lobby' | 'run'; id: string } | null = null;
  private unlocked = false;
  private muffledByRage = false;
  private muffledByPause = false;
  private currentDriveTarget = 0;
  private currentHyperTarget = 0;
  private coinStreak = 0;
  private lastCoinMs = 0;
  private activeRageSource: AudioBufferSourceNode | null = null;
  private preloadedCore = false;

  private readonly baseUrl = `${import.meta.env.BASE_URL}assets/audio/`;

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -8;
      compressor.knee.value = 10;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.12;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.config.enabled ? 1 : 0;

      const bgmBus = ctx.createGain();
      const bgmFilter = ctx.createBiquadFilter();
      bgmFilter.type = 'lowpass';
      bgmFilter.frequency.value = 20000;
      bgmFilter.Q.value = 0.7;

      const bgmDuckGain = ctx.createGain();
      bgmDuckGain.gain.value = 1;

      const bgmVolumeGain = ctx.createGain();
      bgmVolumeGain.gain.value = this.config.bgmVolume;

      const sfxVolumeGain = ctx.createGain();
      sfxVolumeGain.gain.value = this.config.sfxVolume;

      bgmBus.connect(bgmFilter);
      bgmFilter.connect(bgmDuckGain);
      bgmDuckGain.connect(bgmVolumeGain);
      bgmVolumeGain.connect(compressor);

      sfxVolumeGain.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.ctx = ctx;
      this.compressor = compressor;
      this.masterGain = masterGain;
      this.bgmBus = bgmBus;
      this.bgmFilter = bgmFilter;
      this.bgmDuckGain = bgmDuckGain;
      this.bgmVolumeGain = bgmVolumeGain;
      this.sfxVolumeGain = sfxVolumeGain;
      this.setupWindNode(ctx, sfxVolumeGain);
      return ctx;
    } catch {
      return null;
    }
  }

  private setupWindNode(ctx: AudioContext, dest: AudioNode): void {
    // 2.5s seamless filtered pink-ish noise buffer for gentle speed wind rush
    const len = Math.floor(ctx.sampleRate * 2.5);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        d[i] = (b0 + b1 + b2 + white * 0.02) * 0.5;
      }
      // Crossfade last 2048 samples into start for seamless loop
      const cf = 2048;
      for (let i = 0; i < cf; i++) {
        const a = i / cf;
        d[i] = d[i] * a + d[len - cf + i] * (1 - a);
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 0.9;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start();

    this.windSource = src;
    this.windFilter = filter;
    this.windGain = gain;
  }

  /** Unlock audio on first user pointer/key gesture and preload core SFX + active BGM. */
  unlock(): void {
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    if (!this.preloadedCore) {
      this.preloadedCore = true;
      void this.preloadEssential();
    }
    this.syncMusic();
  }

  private async preloadEssential(): Promise<void> {
    const coreSfx: SfxId[] = [
      'coin', 'coin_sparkle', 'lane_swipe', 'jump', 'double_jump', 'slide', 'fast_drop',
      'near_miss', 'stumble', 'crash', 'ui_click', 'ui_back', 'char_switch',
      'rage_tick', 'rage_trigger', 'rage_exit', 'run_start', 'countdown_tick', 'countdown_go',
      'gadget_pickup', 'gadget_use', 'ice_cast', 'fire_cast', 'goo_cast', 'gold_rose',
    ];
    await Promise.allSettled([
      this.loadBuffer(`bgm/${this.config.lobbyBgmId}.mp3`),
      ...coreSfx.map((id) => this.loadBuffer(`sfx/${id}.mp3`)),
    ]);
  }

  private async loadBuffer(relPath: string): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(relPath);
    if (cached) return cached;
    const pending = this.loading.get(relPath);
    if (pending) return pending;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    const task = (async (): Promise<AudioBuffer | null> => {
      try {
        const resp = await fetch(`${this.baseUrl}${relPath}`);
        if (!resp.ok) return null;
        const arr = await resp.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        this.buffers.set(relPath, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.loading.delete(relPath);
      }
    })();
    this.loading.set(relPath, task);
    return task;
  }

  applyConfig(next: Partial<AudioMixConfig>): void {
    const prevRun = this.config.runBgmId;
    const prevLobby = this.config.lobbyBgmId;
    this.config = {
      enabled: next.enabled ?? this.config.enabled,
      bgmVolume: Math.max(0, Math.min(1, next.bgmVolume ?? this.config.bgmVolume)),
      sfxVolume: Math.max(0, Math.min(1, next.sfxVolume ?? this.config.sfxVolume)),
      runBgmId: next.runBgmId && isValidRunBgm(next.runBgmId) ? next.runBgmId : this.config.runBgmId,
      lobbyBgmId: next.lobbyBgmId && isValidLobbyBgm(next.lobbyBgmId) ? next.lobbyBgmId : this.config.lobbyBgmId,
    };

    if (this.ctx && this.masterGain && this.bgmVolumeGain && this.sfxVolumeGain) {
      const t = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(this.config.enabled ? 1 : 0, t, 0.025);
      this.bgmVolumeGain.gain.setTargetAtTime(this.config.bgmVolume, t, 0.03);
      this.sfxVolumeGain.gain.setTargetAtTime(this.config.sfxVolume, t, 0.03);
    }

    if (this.unlocked) {
      if (!this.config.enabled) {
        this.fadeOutActiveBgm(0.18);
      } else if (
        !this.activeBgm ||
        (!this.previewState && this.contextMode === 'run' && prevRun !== this.config.runBgmId) ||
        (!this.previewState && this.contextMode === 'lobby' && prevLobby !== this.config.lobbyBgmId)
      ) {
        this.syncMusic();
      }
    }
  }

  setContextMode(mode: MusicContextMode): void {
    if (this.contextMode === mode && this.activeBgm) return;
    this.contextMode = mode;
    if (mode !== 'run') {
      this.setWindIntensity(0);
    }
    this.updateMuffleFilter();
    this.syncMusic();
  }

  /** Instant live audition inside the Settings panel (plays selected lobby OR run track immediately). */
  previewTrack(kind: 'lobby' | 'run', id: LobbyBgmId | RunBgmId): void {
    this.unlock();
    this.previewState = { kind, id };
    this.updateMuffleFilter();
    this.syncMusic();
  }

  /** Called when Settings modal closes: stop auditioning and return cleanly to active scene BGM. */
  stopPreview(): void {
    if (!this.previewState) return;
    this.previewState = null;
    this.updateMuffleFilter();
    this.syncMusic();
  }

  private syncMusic(): void {
    if (!this.unlocked || !this.config.enabled) return;

    // Preview takes priority while user is auditioning tracks in Settings
    if (this.previewState) {
      const { kind, id } = this.previewState;
      if (this.activeBgm && this.activeBgm.kind === kind && this.activeBgm.trackId === id) {
        if (kind === 'run') this.setLayerGains(1.0, 0.32, 0.25);
        return;
      }
      if (kind === 'lobby') void this.startLobbyTrack(id as LobbyBgmId, 0.35);
      else void this.startRunTrack(id as RunBgmId, 0.35, true);
      return;
    }

    if (this.contextMode === 'silent' || this.contextMode === 'opening') {
      this.fadeOutActiveBgm(0.32);
      return;
    }

    if (this.contextMode === 'lobby') {
      const id = this.config.lobbyBgmId;
      if (this.activeBgm && this.activeBgm.kind === 'lobby' && this.activeBgm.trackId === id) return;
      void this.startLobbyTrack(id, 0.45);
      return;
    }

    if (this.contextMode === 'run') {
      const id = this.config.runBgmId;
      if (this.activeBgm && this.activeBgm.kind === 'run' && this.activeBgm.trackId === id) return;
      void this.startRunTrack(id, 0.32, false);
      return;
    }

    if (this.contextMode === 'gameover') {
      // Keep track quietly muffled & ducked behind game-over card!
      this.updateMuffleFilter();
    }
  }

  private async startLobbyTrack(id: LobbyBgmId, fadeSec: number): Promise<void> {
    const token = ++this.bgmSwitchToken;
    const ctx = this.ensureContext();
    if (!ctx || !this.bgmBus) return;
    const meta = LOBBY_BGM_OPTIONS.find((o) => o.id === id) ?? LOBBY_BGM_OPTIONS[0];
    const buf = await this.loadBuffer(`bgm/${id}.mp3`);
    if (!buf || token !== this.bgmSwitchToken || !this.config.enabled) return;

    const now = ctx.currentTime + 0.03;
    const rootGain = ctx.createGain();
    rootGain.gain.setValueAtTime(0.0001, now);
    rootGain.gain.linearRampToValueAtTime(1.0, now + fadeSec);
    rootGain.connect(this.bgmBus);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = Math.min(buf.duration, meta.loopDuration);
    src.connect(rootGain);
    src.start(now, 0);

    this.fadeOutActiveBgm(fadeSec * 0.9);
    this.activeBgm = {
      kind: 'lobby',
      trackId: id,
      startedAt: now,
      loopDuration: src.loopEnd,
      rootGain,
      sources: [src],
    };
  }

  private async startRunTrack(id: RunBgmId, fadeSec: number, isPreview: boolean): Promise<void> {
    const token = ++this.bgmSwitchToken;
    const ctx = this.ensureContext();
    if (!ctx || !this.bgmBus) return;
    const meta = RUN_BGM_OPTIONS.find((o) => o.id === id) ?? RUN_BGM_OPTIONS[0];

    const [baseBuf, driveBuf, hyperBuf] = await Promise.all([
      this.loadBuffer(`bgm/${id}_base.mp3`),
      this.loadBuffer(`bgm/${id}_drive.mp3`),
      this.loadBuffer(`bgm/${id}_hyper.mp3`),
    ]);
    if (!baseBuf || !driveBuf || !hyperBuf || token !== this.bgmSwitchToken || !this.config.enabled) return;

    const now = ctx.currentTime + 0.03;
    // Beat-phase-linked transition from lobby_linked_groove -> run_street_funk (same 128 BPM Fm loop!)
    let phaseOffset = 0;
    if (
      !isPreview &&
      this.activeBgm &&
      this.activeBgm.kind === 'lobby' &&
      this.activeBgm.trackId === 'lobby_linked_groove' &&
      id === 'run_street_funk'
    ) {
      const elapsed = Math.max(0, now - this.activeBgm.startedAt);
      phaseOffset = elapsed % meta.loopDuration;
    }

    const rootGain = ctx.createGain();
    rootGain.gain.setValueAtTime(0.0001, now);
    rootGain.gain.linearRampToValueAtTime(1.0, now + fadeSec);
    rootGain.connect(this.bgmBus);

    const driveGain = ctx.createGain();
    const initDrive = isPreview ? 1.0 : this.currentDriveTarget;
    driveGain.gain.setValueAtTime(initDrive, now);
    driveGain.connect(rootGain);

    const hyperGain = ctx.createGain();
    const initHyper = isPreview ? 0.34 : this.currentHyperTarget;
    hyperGain.gain.setValueAtTime(initHyper, now);
    hyperGain.connect(rootGain);

    const loopEnd = Math.min(baseBuf.duration, driveBuf.duration, hyperBuf.duration, meta.loopDuration);
    const makeStem = (buf: AudioBuffer, dest: AudioNode): AudioBufferSourceNode => {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.loopStart = 0;
      s.loopEnd = loopEnd;
      s.connect(dest);
      s.start(now, phaseOffset % loopEnd);
      return s;
    };

    const sBase = makeStem(baseBuf, rootGain);
    const sDrive = makeStem(driveBuf, driveGain);
    const sHyper = makeStem(hyperBuf, hyperGain);

    this.fadeOutActiveBgm(fadeSec * 0.85);
    this.activeBgm = {
      kind: 'run',
      trackId: id,
      startedAt: now - phaseOffset,
      loopDuration: loopEnd,
      rootGain,
      sources: [sBase, sDrive, sHyper],
      driveGain,
      hyperGain,
    };
  }

  private fadeOutActiveBgm(fadeSec: number): void {
    const prev = this.activeBgm;
    if (!prev || !this.ctx) return;
    this.activeBgm = null;
    const now = this.ctx.currentTime;
    try {
      prev.rootGain.gain.cancelScheduledValues(now);
      prev.rootGain.gain.setValueAtTime(Math.max(0.0001, prev.rootGain.gain.value), now);
      prev.rootGain.gain.linearRampToValueAtTime(0.0001, now + Math.max(0.04, fadeSec));
      const stopAt = now + Math.max(0.06, fadeSec) + 0.04;
      for (const s of prev.sources) {
        try {
          s.stop(stopAt);
        } catch {
          // already stopped
        }
      }
      window.setTimeout(() => {
        try {
          prev.rootGain.disconnect();
        } catch {
          // ignore
        }
      }, Math.ceil((fadeSec + 0.15) * 1000));
    } catch {
      // ignore
    }
  }

  private setLayerGains(drive: number, hyper: number, smoothSec = 0.45): void {
    this.currentDriveTarget = Math.max(0, Math.min(1, drive));
    this.currentHyperTarget = Math.max(0, Math.min(1, hyper));
    if (!this.ctx || !this.activeBgm || this.activeBgm.kind !== 'run') return;
    const t = this.ctx.currentTime;
    this.activeBgm.driveGain?.gain.setTargetAtTime(this.currentDriveTarget, t, smoothSec);
    this.activeBgm.hyperGain?.gain.setTargetAtTime(this.currentHyperTarget, t, smoothSec);
  }

  /**
   * Called each frame during active run to evolve multi-layer stems + subtle speed wind!
   */
  updateRunDynamics(params: {
    speed: number;
    distance: number;
    roseActive: boolean;
    feverActive: boolean;
    paused: boolean;
    rageActive: boolean;
    gameOver: boolean;
  }): void {
    if (this.previewState) return;
    // Drive layer smoothly unfolds as runner accelerates (full punch by ~140m or 18 m/s)
    const speedNorm = Math.max(0, Math.min(1, (params.speed - 12.0) / 10.5));
    const distNorm = Math.max(0, Math.min(1, params.distance / 110));
    const drive = Math.max(0.32, Math.min(1.0, Math.max(speedNorm, distNorm)));
    // Hyper layer lights up on Gold Rose (20s hyper!), FEVER, or blistering top speed (> 25.5 m/s)
    const hyper = params.roseActive
      ? 1.0
      : params.feverActive
        ? 0.85
        : Math.max(0, Math.min(0.65, (params.speed - 24.5) / 5.5));
    this.setLayerGains(drive, hyper, params.roseActive ? 0.22 : 0.55);

    const active = !params.paused && !params.rageActive && !params.gameOver;
    const wind = active
      ? Math.max(0, Math.min(1, (params.speed - 13.5) / 14.0)) * (params.roseActive ? 1.35 : 0.72)
      : 0;
    this.setWindIntensity(wind);
  }

  private setWindIntensity(level: number): void {
    if (!this.ctx || !this.windGain || !this.windFilter) return;
    const t = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1.4, level));
    this.windGain.gain.setTargetAtTime(clamped * 0.068, t, 0.14);
    this.windFilter.frequency.setTargetAtTime(300 + clamped * 560, t, 0.14);
  }

  setRageMuffle(active: boolean): void {
    if (this.muffledByRage === active) return;
    this.muffledByRage = active;
    this.updateMuffleFilter();
  }

  setPauseMuffle(paused: boolean): void {
    if (this.muffledByPause === paused) return;
    this.muffledByPause = paused;
    this.updateMuffleFilter();
  }

  private updateMuffleFilter(): void {
    if (!this.ctx || !this.bgmFilter || !this.bgmDuckGain) return;
    const t = this.ctx.currentTime;
    if (this.previewState) {
      this.bgmFilter.frequency.setTargetAtTime(20000, t, 0.08);
      this.bgmDuckGain.gain.setTargetAtTime(1.0, t, 0.08);
      return;
    }
    if (this.muffledByRage) {
      this.bgmFilter.frequency.setTargetAtTime(480, t, 0.06);
      this.bgmDuckGain.gain.setTargetAtTime(0.20, t, 0.06);
    } else if (this.muffledByPause) {
      this.bgmFilter.frequency.setTargetAtTime(680, t, 0.09);
      this.bgmDuckGain.gain.setTargetAtTime(0.36, t, 0.09);
    } else if (this.contextMode === 'gameover') {
      this.bgmFilter.frequency.setTargetAtTime(760, t, 0.15);
      this.bgmDuckGain.gain.setTargetAtTime(0.34, t, 0.15);
    } else {
      this.bgmFilter.frequency.setTargetAtTime(20000, t, 0.14);
      this.bgmDuckGain.gain.setTargetAtTime(1.0, t, 0.12);
    }
  }

  /** Brief musical BGM duck when a major impact / fanfare hits so SFX stays crystal-clear. */
  duckBriefly(depth = 0.52, holdSec = 0.25): void {
    if (!this.ctx || !this.bgmDuckGain || this.muffledByRage || this.muffledByPause || this.previewState) return;
    const t = this.ctx.currentTime;
    this.bgmDuckGain.gain.cancelScheduledValues(t);
    this.bgmDuckGain.gain.setTargetAtTime(depth, t, 0.02);
    this.bgmDuckGain.gain.setTargetAtTime(1.0, t + holdSec, 0.18);
  }

  // ==================== SFX PLAYBACK ====================

  playSfx(
    id: SfxId,
    opts?: {
      volume?: number;
      rate?: number;
      pan?: number;
      minGapMs?: number;
      duck?: number;
    },
  ): void {
    if (!this.config.enabled || !this.unlocked || this.config.sfxVolume <= 0.001) return;
    const nowMs = performance.now();
    const minGap = opts?.minGapMs ?? 24;
    const prev = this.lastCueMs.get(id) ?? 0;
    if (nowMs - prev < minGap) return;
    this.lastCueMs.set(id, nowMs);

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxVolumeGain) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);

    if (opts?.duck) this.duckBriefly(opts.duck, 0.22);

    const cached = this.buffers.get(`sfx/${id}.mp3`);
    if (cached) {
      this.fireBuffer(cached, id, opts);
      return;
    }
    void this.loadBuffer(`sfx/${id}.mp3`).then((buf) => {
      if (buf && this.config.enabled) this.fireBuffer(buf, id, opts);
    });
  }

  private fireBuffer(
    buf: AudioBuffer,
    id: SfxId,
    opts?: { volume?: number; rate?: number; pan?: number },
  ): void {
    if (!this.ctx || !this.sfxVolumeGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = Math.max(0.4, Math.min(2.4, opts?.rate ?? 1.0));

    const gain = this.ctx.createGain();
    gain.gain.value = opts?.volume ?? 1.0;

    if (opts?.pan && Math.abs(opts.pan) > 0.01 && typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, opts.pan));
      src.connect(gain);
      gain.connect(panner);
      panner.connect(this.sfxVolumeGain);
    } else {
      src.connect(gain);
      gain.connect(this.sfxVolumeGain);
    }

    if (id === 'rage_trigger') {
      this.stopRageSfx();
      this.activeRageSource = src;
      src.onended = () => {
        if (this.activeRageSource === src) this.activeRageSource = null;
      };
    }

    src.start();
  }

  stopRageSfx(): void {
    if (this.activeRageSource) {
      try {
        this.activeRageSource.stop();
      } catch {
        // ignore
      }
      this.activeRageSource = null;
    }
  }

  /** Subway-Surfers style pentatonic/major pitch-climbing coin pickup chime! */
  playCoin(lateral = 0): void {
    const now = performance.now();
    if (now - this.lastCoinMs > 620) this.coinStreak = 0;
    else this.coinStreak = Math.min(this.coinStreak + 1, COIN_COMBO_SEMITONES.length - 1);
    this.lastCoinMs = now;

    const semi = COIN_COMBO_SEMITONES[this.coinStreak];
    const rate = Math.pow(2, semi / 12);
    const pan = Math.max(-0.45, Math.min(0.45, lateral * 0.16));
    this.playSfx('coin', { volume: 0.72, rate, pan, minGapMs: 28 });

    // Sparkling harmonic flourish at peak streak (every 8th / 12th coin!)
    if (this.coinStreak === 7 || this.coinStreak === 11) {
      this.playSfx('coin_sparkle', { volume: 0.56, rate: this.coinStreak === 11 ? 1.12 : 1.0, pan, minGapMs: 120 });
    }
  }

  playNearMiss(streak: number, tier: number, screenDir = 0): void {
    const rate = 1.0 + Math.min(6, Math.max(0, streak - 1)) * 0.08 + (tier - 1) * 0.05;
    this.playSfx('near_miss', {
      volume: tier >= 3 ? 0.96 : 0.84,
      rate,
      pan: screenDir * 0.32,
      minGapMs: 65,
    });
  }

  /** 盒子抛出阻碍道具时干员 2D 灵魂探头弹出的轻巧幽灵合成音效（按干员微调音高）。 */
  playSoulPop(soulId: 'vyron' | 'dwolf' | 'luna' | 'silverwing', lateral = 0): void {
    if (!this.config.enabled || !this.unlocked || this.config.sfxVolume <= 0.001) return;
    const nowMs = performance.now();
    const key = `soul_pop_${soulId}`;
    const prev = this.lastCueMs.get(key) ?? 0;
    if (nowMs - prev < 110) return;
    this.lastCueMs.set(key, nowMs);

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxVolumeGain) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);

    const t0 = ctx.currentTime + 0.005;
    const baseHz = soulId === 'luna' ? 540 : soulId === 'silverwing' ? 470 : soulId === 'vyron' ? 420 : 350;
    const peakHz = baseHz * (soulId === 'silverwing' ? 2.08 : 1.92);

    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t0);
    out.gain.exponentialRampToValueAtTime(0.24, t0 + 0.028);
    out.gain.exponentialRampToValueAtTime(0.14, t0 + 0.11);
    out.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);

    if (Math.abs(lateral) > 0.05 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.55, Math.min(0.55, lateral * 0.22));
      out.connect(panner);
      panner.connect(this.sfxVolumeGain);
    } else {
      out.connect(this.sfxVolumeGain);
    }

    // 主声部：俏皮幽灵探头上扬滑音（boop-whoop）
    const mainOsc = ctx.createOscillator();
    mainOsc.type = 'sine';
    mainOsc.frequency.setValueAtTime(baseHz, t0);
    mainOsc.frequency.exponentialRampToValueAtTime(peakHz, t0 + 0.095);
    mainOsc.frequency.exponentialRampToValueAtTime(peakHz * 0.86, t0 + 0.24);
    mainOsc.connect(out);
    mainOsc.start(t0);
    mainOsc.stop(t0 + 0.26);

    // 泛音与出手轻甩音（对齐 0.085s 蓄力甩出瞬间）
    const flickGain = ctx.createGain();
    flickGain.gain.setValueAtTime(0.0001, t0 + 0.065);
    flickGain.gain.exponentialRampToValueAtTime(0.14, t0 + 0.09);
    flickGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.19);
    flickGain.connect(out);

    const flickOsc = ctx.createOscillator();
    flickOsc.type = 'triangle';
    flickOsc.frequency.setValueAtTime(peakHz * 1.45, t0 + 0.065);
    flickOsc.frequency.exponentialRampToValueAtTime(baseHz * 0.9, t0 + 0.185);
    flickOsc.connect(flickGain);
    flickOsc.start(t0 + 0.065);
    flickOsc.stop(t0 + 0.2);
  }

  playRageTick(hitCount: number): void {
    const rates = [0.94, 1.08, 1.24, 1.44];
    const rate = rates[Math.max(0, Math.min(rates.length - 1, hitCount - 1))];
    this.playSfx('rage_tick', { volume: 0.92, rate, minGapMs: 45 });
  }

  playRageTrigger(): void {
    this.setRageMuffle(true);
    this.playSfx('rage_trigger', { volume: 1.0, minGapMs: 120 });
  }

  playRageExit(): void {
    this.setRageMuffle(false);
    this.playSfx('rage_exit', { volume: 0.85, minGapMs: 120 });
  }

  playCharacterStinger(charId: string): void {
    this.playSfx('char_switch', { volume: 0.76, minGapMs: 60 });
    const cue: SfxId =
      charId === 'lulu' ? 'char_lulu' : charId === 'tete' ? 'char_tete' : 'char_nannan';
    window.setTimeout(() => this.playSfx(cue, { volume: 0.78, minGapMs: 80 }), 70);
  }

  /** Preload a specific run track's 3 stems in background so clicking 开跑 is instantaneous! */
  preloadRunTrack(id: RunBgmId): void {
    void Promise.allSettled([
      this.loadBuffer(`bgm/${id}_base.mp3`),
      this.loadBuffer(`bgm/${id}_drive.mp3`),
      this.loadBuffer(`bgm/${id}_hyper.mp3`),
    ]);
  }

  getDebugState(): Record<string, unknown> {
    return {
      unlocked: this.unlocked,
      ctxState: this.ctx?.state ?? 'uninitialized',
      config: { ...this.config },
      contextMode: this.contextMode,
      previewState: this.previewState,
      activeTrack: this.activeBgm ? `${this.activeBgm.kind}:${this.activeBgm.trackId}` : null,
      decodedBuffers: this.buffers.size,
      driveGain: Number(this.currentDriveTarget.toFixed(2)),
      hyperGain: Number(this.currentHyperTarget.toFixed(2)),
      muffledByRage: this.muffledByRage,
      muffledByPause: this.muffledByPause,
    };
  }

  dispose(): void {
    this.fadeOutActiveBgm(0.05);
    this.stopRageSfx();
    try {
      this.windSource?.stop();
    } catch {
      // ignore
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
