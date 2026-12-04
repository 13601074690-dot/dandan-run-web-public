/**
 * 跑局道具 UI 的矢量素材（2026-11-11 v2 · 美式街头涂鸦）。
 * 统一语法：近黑墨描边 2.6–3.2、圆角接头、硬偏移墨影、喷漆高光点；颜色走 CSS 变量，便于按角色换色。
 */

/** 钻墙电刺：螺旋钻头 + 闪电，警示黄。 */
export const SPIKE_MARK = `<svg viewBox="0 0 48 48" aria-hidden="true">
  <g stroke="#101218" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
    <path d="M7 41 31 17l6 1 4 4 1 6-24 24Z" transform="translate(-3 -6)" fill="#101218"/>
    <path d="M5 37 29 13l6 1 4 4 1 6-24 24Z" transform="translate(-2 -6)" fill="#c9d4e2"/>
    <path d="m13 25 7 7m-3-11 7 7m-3-11 7 7" stroke-width="2.4"/>
    <path d="m33 6 12-3-3 12" fill="#ffe14d"/>
    <path d="M30 2 21 15h7l-4 10 12-15h-7l4-8Z" fill="#ffe14d"/>
  </g>
  <circle cx="40" cy="38" r="2.4" fill="#ffe14d"/><circle cx="44" cy="31" r="1.4" fill="#ffe14d"/>
</svg>`;

/** 充能技能：喷漆罐 + 星芒（技能内容暂未开放）。 */
export const CHARGE_MARK = `<svg viewBox="0 0 36 36" aria-hidden="true">
  <g stroke="#101218" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">
    <path d="M12 12h10v19a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2Z" fill="currentColor"/>
    <path d="M13 8h8v4h-8Z" fill="#f4ecdc"/><path d="M15 5h4v3h-4Z" fill="#101218"/>
    <path d="M14 17h6" stroke="#f4ecdc"/>
    <path d="m27 4 1.4 3.4L32 8.6l-3.6 1.2L27 13l-1.4-3.2L22 8.6l3.6-1.2Z" fill="#fff4b0" stroke-width="1.6"/>
  </g>
  <circle cx="25" cy="15" r="1.3" fill="currentColor"/><circle cx="29" cy="17" r="1" fill="currentColor"/>
</svg>`;

/** 涂鸦皇冠（King 签名常用记号），充能满时盖在图标上。 */
export const STREET_CROWN = `<svg viewBox="0 0 40 26" aria-hidden="true">
  <path d="M4 22 2 6l9 7 9-11 9 11 9-7-2 16Z" fill="#ffe14d" stroke="#101218" stroke-width="3" stroke-linejoin="round"/>
  <circle cx="2" cy="5" r="2.4" fill="#ffe14d" stroke="#101218" stroke-width="2"/><circle cx="20" cy="2.6" r="2.4" fill="#ffe14d" stroke="#101218" stroke-width="2"/><circle cx="38" cy="5" r="2.4" fill="#ffe14d" stroke="#101218" stroke-width="2"/>
</svg>`;

/** 道具槽的喷漆圆底：不规则喷边 + 三条下垂漆滴，颜色取角色道具色。 */
export const STREET_DRIPS = `<svg viewBox="0 0 100 120" preserveAspectRatio="none" aria-hidden="true">
  <path class="rg-well-ink" d="M50 4c14 0 22 3 31 11 9 9 14 18 14 33 0 13-4 22-11 30l2 20c0 6-8 6-8 0l-2-12c-5 3-10 5-15 6l1 22c0 7-9 7-9 0l-1-21c-6 0-11-2-16-4l-1 9c0 6-8 6-8 0l1-14C12 77 5 65 5 48 5 33 11 22 20 14 28 7 37 4 50 4Z" transform="translate(3 4)"/>
  <path class="rg-well-paint" d="M50 4c14 0 22 3 31 11 9 9 14 18 14 33 0 13-4 22-11 30l2 20c0 6-8 6-8 0l-2-12c-5 3-10 5-15 6l1 22c0 7-9 7-9 0l-1-21c-6 0-11-2-16-4l-1 9c0 6-8 6-8 0l1-14C12 77 5 65 5 48 5 33 11 22 20 14 28 7 37 4 50 4Z"/>
  <ellipse class="rg-well-shine" cx="34" cy="26" rx="12" ry="6" transform="rotate(-28 34 26)"/>
</svg>`;

export const GADGET_MARKS = {
  nannan: '<svg viewBox="0 0 48 48" aria-hidden="true"><g transform="rotate(25 24 24)" stroke="#101218" stroke-width="2.8" stroke-linejoin="round"><path d="M16 8h16v29l-4 5h-8l-4-5Z" fill="#b7c4cd"/><path d="M17 15h14v17H17z" fill="#3de4fa"/><path d="M20 17v13m7-13v13" stroke="#ecffff" stroke-width="1.7"/><path d="M14 10V6h20v5Zm0 24h20v5H14z" fill="#738893"/></g></svg>',
  lulu: '<svg viewBox="0 0 48 48" aria-hidden="true"><g transform="rotate(22 24 24)" stroke="#101218" stroke-width="2.6" stroke-linejoin="round"><path d="M19 8h11v8H19z" fill="#9e9d82"/><path d="M28 9h8l2 6-4 1-3-4h-4" fill="#b4b393"/><path d="M15 17l6-3h7l5 4 4 14-5 7H17l-6-7Z" fill="#6b774b"/><path d="M11 32h26l-4 8H16z" fill="#ffc75a"/><path d="m14 25 6-4 5 3 6-4 3 8-9 2-8-2z" fill="#4a573d" stroke="none"/><path d="M19 35h11" stroke="#fff2b5" stroke-width="1.5"/></g></svg>',
  tete: '<svg viewBox="0 0 48 48" aria-hidden="true"><g stroke="#101218" stroke-width="2.6" stroke-linejoin="round"><path d="m8 22 5-9 19-3 8 9v15l-12 7-16-5Z" fill="#777289"/><path d="m8 22 16 4 16-7v15l-12 7-16-5Z" fill="#393644"/><path d="m13 13 11 4 8-7m-8 7v9m0 0 4 15" fill="none"/><path d="m13 27 7 2 1 4-7-2Zm18 1 5-2v4l-5 3Z" fill="#e6a4ff" stroke-width="1.7"/></g></svg>',
} as const;
