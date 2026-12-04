import './intro-banner.css';

/**
 * 分镜一 疾风 / 露娜 登场字卡（2026-11-13 第五轮，用户：改用《女神异闻录3 Reload》那种高级 UI 字卡；
 * 不要遮挡人物）。DOM 叠在画面最上层、只占画面边缘的条带：竖屏疾风在顶部右侧、露娜在底部左侧，
 * 横屏疾风在右上、露娜在左下。由开场导演按分镜一的时钟逐帧驱动（跳播安全）。
 *
 * 版式：深海军蓝斜切长条 + 青色亮边与扫光，左侧大号描线编号，中间白色重字名字，下面一行字距很宽的
 * 拉丁名和身份；入场是斜切遮罩快速划开（~0.2 s，指数缓出）→ 名字逐字上浮 → 青色扫光；退场向画外划走。
 */
type Who = 'jifeng' | 'luna';
const DATA: Record<Who, { no: string; name: string; latin: string; role: string }> = {
  jifeng: { no: '01', name: '疾风', latin: 'JIFENG', role: 'THE HOUND  ·  追击者' },
  luna: { no: '02', name: '露娜', latin: 'LUNA', role: 'THE HANDLER  ·  指挥官' },
};

export class IntroBanner {
  private readonly root = document.createElement('div');
  private readonly cards: Record<Who, HTMLElement>;

  constructor(host: HTMLElement = document.getElementById('ui') ?? document.body) {
    this.root.className = 'p3-banners';
    this.root.setAttribute('aria-hidden', 'true');
    const card = (who: Who) => {
      const d = DATA[who];
      const el = document.createElement('div');
      el.className = `p3-card p3-card--${who}`;
      el.innerHTML = `
        <span class="p3-slab"><i class="p3-sweep"></i></span>
        <span class="p3-edge"></span>
        <b class="p3-no">${d.no}</b>
        <span class="p3-text">
          <strong class="p3-name">${[...d.name].map((c, i) => `<em style="--i:${i}">${c}</em>`).join('')}</strong>
          <span class="p3-latin">${d.latin}</span>
          <span class="p3-role">${d.role}</span>
        </span>
        <i class="p3-line p3-line--a"></i><i class="p3-line p3-line--b"></i><i class="p3-line p3-line--c"></i>`;
      this.root.appendChild(el);
      return el;
    };
    this.cards = { jifeng: card('jifeng'), luna: card('luna') };
    this.root.hidden = true;
    host.appendChild(this.root);
  }

  /** 每帧：age = 距入场的秒数（< 0 未出现），out = 距退场的秒数（≥ 0 开始退场）。 */
  update(ages: Record<Who, number>, out: number, reduced: boolean): void {
    this.root.hidden = false;
    this.root.classList.toggle('is-reduced', reduced);
    for (const who of ['jifeng', 'luna'] as Who[]) {
      const el = this.cards[who];
      const age = ages[who];
      const inP = reduced ? (age >= 0 ? 1 : 0) : Math.max(0, Math.min(1, age / 0.22));
      const ease = 1 - Math.pow(2, -10 * inP);
      const leave = out >= 0 ? Math.min(1, out / 0.16) : 0;
      el.style.setProperty('--in', inP <= 0 ? '0' : ease.toFixed(4));
      el.style.setProperty('--age', Math.max(0, age).toFixed(3));
      el.style.setProperty('--out', (leave * leave).toFixed(4));
      el.dataset.on = String(age >= 0 && leave < 1);
    }
  }

  hide(): void { this.root.hidden = true; }
  dispose(): void { this.root.remove(); }
}
