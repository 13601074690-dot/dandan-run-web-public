import './prewarm-loader.css';

/**
 * 开跑前预渲过场时的小加载条（2026-11-13，用户：可以加小提示，进度条示意是选定角色的描边剪影跑动）。
 * 黑场上，底部居中：一句提示 + 圆角粗描边进度槽，选定角色的奔跑剪影（白 + 黑描边）跑在进度前端，
 * 后面拖着速度线和扬尘；完成时剪影一跃冲出、整条弹缩消失。
 */
const TIPS = ['疾风就位中…', '露娜在清点猎犬…', '鞋带系紧了吗…', '正在把走廊擦亮…'];

export class PrewarmLoader {
  private readonly root = document.createElement('div');
  private readonly fill: HTMLElement;
  private readonly runner: HTMLElement;

  constructor(characterId: string, host: HTMLElement = document.getElementById('ui') ?? document.body) {
    this.root.className = 'pw';
    this.root.setAttribute('role', 'progressbar');
    this.root.setAttribute('aria-label', '过场加载');
    this.root.innerHTML = `
      <span class="pw-tip">${TIPS[Math.floor(Math.random() * TIPS.length)]}</span>
      <span class="pw-track"><i class="pw-fill"></i><i class="pw-dash"></i></span>
      <span class="pw-runner"><i class="pw-sprite" data-id="${characterId}"></i><b class="pw-lines"></b><b class="pw-dust"></b></span>`;
    this.fill = this.root.querySelector('.pw-fill')!;
    this.runner = this.root.querySelector('.pw-runner')!;
    host.appendChild(this.root);
    this.set(0);
  }

  set(progress: number): void {
    const p = Math.max(0, Math.min(1, progress));
    this.root.style.setProperty('--p', p.toFixed(3));
    this.root.setAttribute('aria-valuenow', String(Math.round(p * 100)));
    void this.fill; void this.runner;
  }

  /** 完成：剪影冲出，整条弹缩消失。 */
  finish(): Promise<void> {
    this.set(1);
    this.root.classList.add('is-done');
    return new Promise((resolve) => window.setTimeout(() => { this.root.remove(); resolve(); }, 380));
  }

  dispose(): void { this.root.remove(); }
}
