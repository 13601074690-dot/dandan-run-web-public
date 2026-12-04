import './title-pop.css';

/**
 * 标题背景（2026-11-13 第二轮 UI，用户：不要主标题背后的涂鸦墨团；主标题周围要有疾风追氮氮奔跑的设计，
 * 剪影加描边，外加美式涂鸦 / 波普）。
 *
 * 结构（全部规则几何 + 厚黑描边，不歪斜）：
 *   · 波普圆：黄底 + 红色 Ben-Day 网点 + 厚黑圈 + 硬投影，慢慢呼吸；
 *   · 放射线：圆后面的黑白放射条纹，缓慢转动；
 *   · 追逐弧：和跑局追击 HUD 同一条圆弧（墨线 + 白线 + 深色轨），疾风剪影追着氮氮剪影从左跑到右，
 *     两个剪影都是真实模型渲的 8 帧奔跑精灵，加白 + 黑两层描边；脚下扬尘、身后速度线；
 *   · 波普小件：“!!” 气泡、星星、闪电，规则形状、弹性入场。
 * 只有 DOM / CSS，没有 WebGL，纯 UI 入口也能用。
 */
export function titleChaseArt(variant: 'start' | 'lobby'): string {
  return `
  <div class="tp tp--${variant}" aria-hidden="true">
    <span class="tp-rays"></span>
    <span class="tp-sun"><i></i></span>
    <svg class="tp-arc" viewBox="0 0 400 120" preserveAspectRatio="none">
      <path class="tp-arc-shadow" d="M18 104 Q200 -30 382 104"/>
      <path class="tp-arc-ink" d="M18 104 Q200 -30 382 104"/>
      <path class="tp-arc-key" d="M18 104 Q200 -30 382 104"/>
      <path class="tp-arc-track" d="M18 104 Q200 -30 382 104"/>
      <path class="tp-arc-dash" d="M18 104 Q200 -30 382 104"/>
    </svg>
    <span class="tp-runner tp-runner--chaser"><i class="tp-sprite" data-id="jifeng"></i><b class="tp-lines"></b></span>
    <span class="tp-runner tp-runner--hero"><i class="tp-sprite" data-id="nannan"></i><b class="tp-lines"></b><em class="tp-sweat"></em></span>
    <span class="tp-bubble tp-bubble--a">!!</span>
    <span class="tp-bubble tp-bubble--b">?!</span>
    <span class="tp-star tp-star--a"></span>
    <span class="tp-star tp-star--b"></span>
    <span class="tp-star tp-star--c"></span>
    <span class="tp-bolt"></span>
  </div>`;
}
