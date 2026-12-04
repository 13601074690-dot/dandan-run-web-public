/**
 * UI-01 三角色 ×（分数独立背板 + 米数独立背板）共 6 套差异化街头 3D 矢量背板（纯 SVG，零 Three.js 依赖）。
 * - 全部 SVG 强制采用 preserveAspectRatio="xMinYMax meet" 与容器锁定 aspect-ratio，彻底消除任何横/纵向比例拉伸。
 * - 加粗高对比闭合几何、字体字号与描边，配合关闭低分辨率滤镜/缓存层的 CSS 排版，确保在缩小 30% 后依然锐利清晰。
 * - 统一 1 : 2.8 斜向纵深斜率（dx : dy = 1 : 2.8），所有叠层切片、折角连接棱与右侧纵深导流翼/护翼/滴漆柱严格平行于数字挤出墙。
 */

function depthSlices(
  idPrefix: string,
  d1: string,
  d2: string,
  d3: string,
  echoPath: string,
  echoColor: string,
): string {
  return `
    <g class="hsb-slice hsb-slice-3" aria-hidden="true"><g class="hsb-slice-anim">${d3}</g></g>
    <g class="hsb-slice hsb-slice-2" aria-hidden="true"><g class="hsb-slice-anim">${d2}</g></g>
    <g class="hsb-slice hsb-slice-1" aria-hidden="true"><g class="hsb-slice-anim">${d1}</g></g>
    <path id="${idPrefix}-echo" class="hsb-echo" d="${echoPath}" fill="none" stroke="${echoColor}" stroke-width="3.4" stroke-linejoin="round" opacity="0"/>
  `;
}

/* ==========================================================================
   1. 氮氮（nannan）· 极寒裂晶竞速套件
   ========================================================================== */

function nannanScoreSvg(): string {
  const blade = 'M 8 11 L 194 3 L 208 15 L 196 63 L 16 74 L 4 61 Z';
  const sil = (fill: string, stroke?: string) =>
    `<path d="${blade}" fill="${fill}" ${stroke ? `stroke="${stroke}" stroke-width="2.6" stroke-linejoin="round"` : ''}/>`;

  return `
    <svg class="hsb-svg hsb-svg--nannan" viewBox="0 0 220 80" preserveAspectRatio="xMinYMax meet" overflow="visible">
      <defs>
        <linearGradient id="hsb-nan-s-face" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#1c3878"/>
          <stop offset="65%" stop-color="#0d1a40"/>
          <stop offset="100%" stop-color="#070e26"/>
        </linearGradient>
        <linearGradient id="hsb-nan-s-beam" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#5ce1ff" stop-opacity="0"/>
          <stop offset="48%" stop-color="#c4fbff" stop-opacity="0.9"/>
          <stop offset="72%" stop-color="#ffe63b" stop-opacity="0.82"/>
          <stop offset="100%" stop-color="#5ce1ff" stop-opacity="0"/>
        </linearGradient>
        <clipPath id="hsb-nan-s-clip">
          <path d="${blade}"/>
        </clipPath>
      </defs>

      ${depthSlices('hsb-nan-s', sil('#5ce1ff', '#111018'), sil('#0f3894', '#111018'), sil('#111018'), blade, '#5ce1ff')}

      <!-- 沿 1 : 2.8 纵深斜率梯次退远的右下极寒导流翼 + 左下稳定鳍（错开主数字遮挡） -->
      <g class="hsb-depth-fins" aria-hidden="true">
        <path d="M 201 44 L 218 43 L 214 54 L 198 55 Z" fill="#ffe63b" stroke="#111018" stroke-width="2.4" stroke-linejoin="round"/>
        <path d="M 203 55 L 221 54 L 217 65 L 199 66 Z" fill="#5ce1ff" stroke="#111018" stroke-width="2.4" stroke-linejoin="round"/>
        <path d="M 205 66 L 224 65 L 219 77 L 200 78 Z" fill="#1342ab" stroke="#111018" stroke-width="2.4" stroke-linejoin="round"/>
        <path d="M 9 67 L 25 66 L 29 77 L 13 78 Z" fill="#5ce1ff" stroke="#111018" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M 208 15 L 212 26 M 196 63 L 200 74 M 16 74 L 20 84" stroke="#5ce1ff" stroke-width="2.2" stroke-linecap="round"/>
      </g>

      <g class="hsb-slice hsb-slice-0">
        <g class="hsb-face-group">
          <path d="${blade}" fill="url(#hsb-nan-s-face)" stroke="#111018" stroke-width="3.4" stroke-linejoin="round"/>
          <path d="M 13 16 L 190 9 L 201 18 L 190 58 L 19 68" fill="none" stroke="#5ce1ff" stroke-width="2"/>
          <!-- 左侧低温压力刻度尺（加粗防模糊） -->
          <g fill="#5ce1ff">
            <rect x="12" y="21" width="13" height="2.8" rx="1"/>
            <rect x="12" y="28" width="8" height="2.6" rx="1" opacity="0.82"/>
            <rect x="12" y="35" width="11" height="2.6" rx="1"/>
            <rect x="12" y="42" width="14" height="3" rx="1" fill="#ffe63b"/>
            <rect x="12" y="49" width="9" height="2.6" rx="1" opacity="0.85"/>
          </g>
          <path d="M 164 9 L 192 34 M 176 8 L 200 29" stroke="#ffe63b" stroke-width="2.4" stroke-linecap="round"/>
          <path d="M 178 36 L 182 48 M 186 35 L 190 47" stroke="#5ce1ff" stroke-width="2.2" stroke-linecap="round" opacity="0.88"/>
          <g clip-path="url(#hsb-nan-s-clip)">
            <rect class="hsb-rail-glow" x="-64" y="0" width="58" height="80" fill="url(#hsb-nan-s-beam)" transform="skewX(-20)"/>
          </g>
        </g>
      </g>
    </svg>
  `;
}

function nannanDistanceSvg(): string {
  const pod = 'M 10 10 L 128 5 L 136 10 L 186 8 L 198 19 L 186 57 L 16 64 L 4 52 Z';
  const sil = (fill: string, stroke?: string) =>
    `<path d="${pod}" fill="${fill}" ${stroke ? `stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"` : ''}/>`;

  return `
    <svg class="hsb-svg hsb-svg--nannan" viewBox="0 0 210 74" preserveAspectRatio="xMinYMax meet" overflow="visible">
      <defs>
        <linearGradient id="hsb-nan-d-face" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#152e69"/>
          <stop offset="68%" stop-color="#0b1738"/>
          <stop offset="100%" stop-color="#060c20"/>
        </linearGradient>
        <linearGradient id="hsb-nan-d-beam" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#5ce1ff" stop-opacity="0"/>
          <stop offset="50%" stop-color="#a8f4ff" stop-opacity="0.82"/>
          <stop offset="100%" stop-color="#5ce1ff" stop-opacity="0"/>
        </linearGradient>
        <clipPath id="hsb-nan-d-clip">
          <path d="${pod}"/>
        </clipPath>
      </defs>

      ${depthSlices('hsb-nan-d', sil('#5ce1ff', '#111018'), sil('#0b2f80', '#111018'), sil('#111018'), pod, '#5ce1ff')}

      <!-- 沿 1 : 2.8 纵深延展的上右双轨稳定翼 + 纵深折棱 -->
      <g class="hsb-depth-fins" aria-hidden="true">
        <path d="M 195 16 L 209 15 L 204 29 L 191 30 Z" fill="#5ce1ff" stroke="#111018" stroke-width="2.3" stroke-linejoin="round"/>
        <path d="M 197 32 L 211 31 L 206 45 L 193 46 Z" fill="#1342ab" stroke="#111018" stroke-width="2.3" stroke-linejoin="round"/>
        <path d="M 186 57 L 190 68 M 16 64 L 20 74" stroke="#5ce1ff" stroke-width="2.1" stroke-linecap="round"/>
      </g>

      <g class="hsb-slice hsb-slice-0">
        <g class="hsb-face-group">
          <path d="${pod}" fill="url(#hsb-nan-d-face)" stroke="#111018" stroke-width="3.3" stroke-linejoin="round"/>
          <path d="M 15 15 L 126 10 L 134 15 L 182 12 L 192 21" fill="none" stroke="#5ce1ff" stroke-width="1.9"/>
          <g fill="#5ce1ff">
            <rect x="142" y="14" width="9" height="3" rx="1" fill="#ffe63b"/>
            <rect x="154" y="13.5" width="9" height="3" rx="1"/>
            <rect x="166" y="13" width="9" height="3" rx="1" opacity="0.82"/>
          </g>
          <path d="M 22 55 L 176 48" stroke="#5ce1ff" stroke-width="2.2" stroke-linecap="round" opacity="0.85"/>
          <path d="M 134 50 L 174 48" stroke="#ffe63b" stroke-width="2.6" stroke-linecap="round"/>
          <g clip-path="url(#hsb-nan-d-clip)">
            <rect class="hsb-rail-glow" x="-60" y="0" width="52" height="70" fill="url(#hsb-nan-d-beam)" transform="skewX(-20)"/>
          </g>
          <!-- 右下外延极寒编号签（字号加大到 11.2 保证缩小 30% 后锐利不糊，且在 DISTANCE 右侧零遮挡） -->
          <g class="hsb-stencil-badge" transform="translate(192, 52)">
            <path d="M 3 3.5 L 55 2 L 61 11 L 54 19 L 2 20 Z" fill="#111018"/>
            <path d="M 2 1.5 L 53 0 L 59 9 L 52 17 L 0 18 Z" fill="#ffe63b" stroke="#111018" stroke-width="2.3" stroke-linejoin="round"/>
            <path d="M 3.5 4 L 9 4 L 6.5 14 L 3.5 14 Z" fill="#111018"/>
            <text class="hsb-stencil-text" x="12" y="13" fill="#111018" font-size="11.2" letter-spacing="0.6">CRYO-01</text>
          </g>
        </g>
      </g>
    </svg>
  `;
}

/* ==========================================================================
   2. 鲁鲁（lulu）· 重炮爆破弹药装甲
   ========================================================================== */

function luluScoreSvg(): string {
  const armor = 'M 6 10 L 192 3 L 201 15 L 214 21 L 198 35 L 212 47 L 192 65 L 14 75 L 3 62 Z';
  const inner = 'M 11 15 L 188 9 L 196 18 L 205 22 L 191 34 L 203 46 L 187 60 L 17 69 Z';
  const sil = (fill: string, stroke?: string) =>
    `<path d="${armor}" fill="${fill}" ${stroke ? `stroke="${stroke}" stroke-width="2.6" stroke-linejoin="round"` : ''}/>`;

  return `
    <svg class="hsb-svg hsb-svg--lulu" viewBox="0 0 220 80" preserveAspectRatio="xMinYMax meet" overflow="visible">
      <defs>
        <linearGradient id="hsb-lul-s-face" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#521223"/>
          <stop offset="65%" stop-color="#2c0a16"/>
          <stop offset="100%" stop-color="#15050b"/>
        </linearGradient>
        <pattern id="hsb-lul-s-hazard" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
          <rect width="8" height="16" fill="#ffd34e"/>
          <rect x="8" width="8" height="16" fill="#111018"/>
        </pattern>
        <linearGradient id="hsb-lul-s-beam" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#ffd34e" stop-opacity="0"/>
          <stop offset="50%" stop-color="#ffe794" stop-opacity="0.72"/>
          <stop offset="100%" stop-color="#ff3b4e" stop-opacity="0"/>
        </linearGradient>
        <clipPath id="hsb-lul-s-clip">
          <path d="${armor}"/>
        </clipPath>
      </defs>

      ${depthSlices('hsb-lul-s', sil('#ffd34e', '#111018'), sil('#961124', '#111018'), sil('#111018'), armor, '#ffd34e')}

      <!-- 沿 1 : 2.8 纵深斜率梯次冲出的右下爆破护翼 + 左下重钢铆接凸耳（完整显露于 SCORE 侧翼） -->
      <g class="hsb-depth-fins" aria-hidden="true">
        <path d="M 200 44 L 218 47 L 214 57 L 197 54 Z" fill="#ffd34e" stroke="#111018" stroke-width="2.4" stroke-linejoin="round"/>
        <path d="M 202 55 L 221 58 L 217 68 L 198 65 Z" fill="#ff3b4e" stroke="#111018" stroke-width="2.4" stroke-linejoin="round"/>
        <path d="M 204 66 L 222 69 L 217 79 L 199 76 Z" fill="#8f0f21" stroke="#111018" stroke-width="2.4" stroke-linejoin="round"/>
        <path d="M 8 67 L 26 66 L 30 77 L 12 78 Z" fill="#ffd34e" stroke="#111018" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M 192 65 L 196 76 M 14 75 L 18 85" stroke="#ffd34e" stroke-width="2.2" stroke-linecap="round"/>
      </g>

      <g class="hsb-slice hsb-slice-0">
        <g class="hsb-face-group">
          <path d="${armor}" fill="url(#hsb-lul-s-face)" stroke="#111018" stroke-width="3.4" stroke-linejoin="round"/>
          <path d="${inner}" fill="none" stroke="#ff3b4e" stroke-width="2"/>

          <g clip-path="url(#hsb-lul-s-clip)">
            <!-- 黑黄警戒嵌条置于右下净空区（不被顶部主数字遮盖），斜向锁死右下缘 -->
            <path d="M 134 56 L 200 52 L 194 69 L 128 72 Z" fill="url(#hsb-lul-s-hazard)" stroke="#111018" stroke-width="2.2"/>
            <rect class="hsb-rail-glow" x="-60" y="0" width="54" height="80" fill="url(#hsb-lul-s-beam)" transform="skewX(-18)"/>
          </g>

          <g fill="#ffd34e" stroke="#111018" stroke-width="2">
            <polygon points="12,20 16.5,17.5 21,20 21,25 16.5,27.5 12,25"/>
            <polygon points="11,56 15.5,53.5 20,56 20,61 15.5,63.5 11,61"/>
          </g>
        </g>
      </g>
    </svg>
  `;
}

function luluDistanceSvg(): string {
  const casing = 'M 6 9 L 184 3 L 197 14 L 189 27 L 199 39 L 184 58 L 14 64 L 3 53 Z';
  const inner = 'M 11 14 L 180 9 L 190 17 L 183 27 L 191 38 L 179 53 L 18 58 Z';
  const sil = (fill: string, stroke?: string) =>
    `<path d="${casing}" fill="${fill}" ${stroke ? `stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"` : ''}/>`;

  return `
    <svg class="hsb-svg hsb-svg--lulu" viewBox="0 0 210 74" preserveAspectRatio="xMinYMax meet" overflow="visible">
      <defs>
        <linearGradient id="hsb-lul-d-face" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#420f1e"/>
          <stop offset="68%" stop-color="#220811"/>
          <stop offset="100%" stop-color="#120409"/>
        </linearGradient>
        <pattern id="hsb-lul-d-hazard" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
          <rect width="7" height="14" fill="#ffd34e"/>
          <rect x="7" width="7" height="14" fill="#111018"/>
        </pattern>
        <linearGradient id="hsb-lul-d-beam" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#ffd34e" stop-opacity="0"/>
          <stop offset="50%" stop-color="#ffe794" stop-opacity="0.68"/>
          <stop offset="100%" stop-color="#ff3b4e" stop-opacity="0"/>
        </linearGradient>
        <clipPath id="hsb-lul-d-clip">
          <path d="${casing}"/>
        </clipPath>
      </defs>

      ${depthSlices('hsb-lul-d', sil('#ffd34e', '#111018'), sil('#8a0e1f', '#111018'), sil('#111018'), casing, '#ffd34e')}

      <g class="hsb-depth-fins" aria-hidden="true">
        <path d="M 193 14 L 207 16 L 203 28 L 189 26 Z" fill="#ff3b4e" stroke="#111018" stroke-width="2.3" stroke-linejoin="round"/>
        <path d="M 196 31 L 210 33 L 205 45 L 191 43 Z" fill="#ffd34e" stroke="#111018" stroke-width="2.3" stroke-linejoin="round"/>
        <path d="M 184 58 L 188 69 M 14 64 L 18 74" stroke="#ffd34e" stroke-width="2.1" stroke-linecap="round"/>
      </g>

      <g class="hsb-slice hsb-slice-0">
        <g class="hsb-face-group">
          <path d="${casing}" fill="url(#hsb-lul-d-face)" stroke="#111018" stroke-width="3.3" stroke-linejoin="round"/>
          <path d="${inner}" fill="none" stroke="#ff3b4e" stroke-width="1.9"/>
          <g clip-path="url(#hsb-lul-d-clip)">
            <path d="M 6 52 L 126 48 L 120 62 L 6 64 Z" fill="url(#hsb-lul-d-hazard)" stroke="#111018" stroke-width="2"/>
            <rect class="hsb-rail-glow" x="-56" y="0" width="48" height="70" fill="url(#hsb-lul-d-beam)" transform="skewX(-18)"/>
          </g>
          <polygon points="11,24 15.5,21.5 20,24 20,29 15.5,31.5 11,29" fill="#ffd34e" stroke="#111018" stroke-width="1.9"/>
          <!-- 右下外延铆接重工铭牌（粗框高辨识） -->
          <g class="hsb-stencil-badge" transform="translate(192, 52)">
            <path d="M 2 3.5 L 54 2 L 57 17.5 L 5 19.5 Z" fill="#111018"/>
            <path d="M 0 1.5 L 52 0 L 55 15.5 L 3 17.5 Z" fill="#ff3b4e" stroke="#111018" stroke-width="2.3" stroke-linejoin="round"/>
            <rect x="3.5" y="4" width="3.5" height="9" fill="#ffd34e"/>
            <circle cx="48.5" cy="8.5" r="1.7" fill="#ffd34e"/>
            <text class="hsb-stencil-text" x="11" y="13" fill="#fff9e8" font-size="11.4" letter-spacing="0.7">MK-02</text>
          </g>
        </g>
      </g>
    </svg>
  `;
}

/* ==========================================================================
   3. 特特（tete）· 剧毒街头乙烯基贴纸
   ========================================================================== */

function teteScoreSvg(): string {
  const sticker = 'M 20 10 Q 108 3 190 9 Q 208 11 206 27 L 200 54 Q 197 69 178 72 L 22 76 Q 6 76 7 60 L 10 23 Q 11 11 20 10 Z';
  const sil = (fill: string, stroke?: string) =>
    `<path d="${sticker}" fill="${fill}" ${stroke ? `stroke="${stroke}" stroke-width="2.7" stroke-linejoin="round"` : ''}/>`;

  return `
    <svg class="hsb-svg hsb-svg--tete" viewBox="0 0 220 80" preserveAspectRatio="xMinYMax meet" overflow="visible">
      <defs>
        <linearGradient id="hsb-tet-s-face" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#3c1b46"/>
          <stop offset="68%" stop-color="#1d0d27"/>
          <stop offset="100%" stop-color="#100617"/>
        </linearGradient>
        <linearGradient id="hsb-tet-s-beam" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#b4e61e" stop-opacity="0"/>
          <stop offset="50%" stop-color="#e9ff8f" stop-opacity="0.72"/>
          <stop offset="100%" stop-color="#b4e61e" stop-opacity="0"/>
        </linearGradient>
        <clipPath id="hsb-tet-s-clip">
          <path d="${sticker}"/>
        </clipPath>
      </defs>

      ${depthSlices('hsb-tet-s', sil('#b4e61e', '#111018'), sil('#562061', '#111018'), sil('#111018'), sticker, '#b4e61e')}

      <g class="hsb-depth-fins" aria-hidden="true">
        <path d="M 201 44 L 216 45 Q 219 52 213 57 L 199 56 Z" fill="#b4e61e" stroke="#111018" stroke-width="2.3" stroke-linejoin="round"/>
        <path d="M 203 55 L 218 56 Q 220 63 214 68 L 200 67 Z" fill="#ffbf1f" stroke="#111018" stroke-width="2.3" stroke-linejoin="round"/>
        <path d="M 204 66 L 218 67 Q 220 74 214 79 L 200 78 Z" fill="#70287d" stroke="#111018" stroke-width="2.3" stroke-linejoin="round"/>
        <path d="M 10 68 Q 20 68 24 77 Q 17 81 11 78 Z" fill="#b4e61e" stroke="#111018" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M 192 67 L 196 77 M 18 76 L 22 85" stroke="#b4e61e" stroke-width="2.1" stroke-linecap="round"/>
      </g>

      <g class="hsb-slice hsb-slice-0">
        <g class="hsb-face-group">
          <path d="${sticker}" fill="url(#hsb-tet-s-face)" stroke="#b4e61e" stroke-width="5.2" stroke-linejoin="round"/>
          <path d="${sticker}" fill="none" stroke="#111018" stroke-width="2.5" stroke-linejoin="round"/>
          <g clip-path="url(#hsb-tet-s-clip)">
            <path d="M 8 55 C 66 47, 130 65, 204 37" fill="none" stroke="#b4e61e" stroke-width="10" stroke-linecap="round" opacity="0.24"/>
            <path d="M 8 55 C 66 47, 130 65, 204 37" fill="none" stroke="#b4e61e" stroke-width="3.2" stroke-linecap="round"/>
            <path d="M 18 59 C 70 51, 132 69, 196 43" fill="none" stroke="#ffbf1f" stroke-width="1.8" stroke-linecap="round"/>
            <circle cx="152" cy="50" r="3.8" fill="#e9ff8f" stroke="#111018" stroke-width="1.6"/>
            <circle cx="171" cy="44" r="2.8" fill="#ffbf1f" stroke="#111018" stroke-width="1.5"/>
            <circle cx="187" cy="39" r="4.4" fill="#b4e61e" stroke="#111018" stroke-width="1.6"/>
            <rect class="hsb-rail-glow" x="-60" y="0" width="54" height="80" fill="url(#hsb-tet-s-beam)" transform="skewX(-22)"/>
          </g>
          <g fill="#e9ff8f" transform="translate(172, 59)">
            <rect x="0" y="0" width="2.4" height="9"/>
            <rect x="4.5" y="0" width="4" height="9"/>
            <rect x="10.5" y="0" width="2.2" height="9"/>
            <rect x="15" y="0" width="3.6" height="9"/>
          </g>
        </g>
      </g>
    </svg>
  `;
}

function teteDistanceSvg(): string {
  const bumper = 'M 22 9 Q 104 4 182 9 Q 198 11 196 26 L 192 45 Q 189 55 174 57 Q 158 58 148 63 Q 137 67 125 62 Q 114 57 100 63 L 22 65 Q 7 65 7 49 L 9 22 Q 10 10 22 9 Z';
  const sil = (fill: string, stroke?: string) =>
    `<path d="${bumper}" fill="${fill}" ${stroke ? `stroke="${stroke}" stroke-width="2.6" stroke-linejoin="round"` : ''}/>`;

  return `
    <svg class="hsb-svg hsb-svg--tete" viewBox="0 0 210 74" preserveAspectRatio="xMinYMax meet" overflow="visible">
      <defs>
        <linearGradient id="hsb-tet-d-face" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#33163d"/>
          <stop offset="68%" stop-color="#180a21"/>
          <stop offset="100%" stop-color="#0d0513"/>
        </linearGradient>
        <linearGradient id="hsb-tet-d-beam" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#b4e61e" stop-opacity="0"/>
          <stop offset="50%" stop-color="#e9ff8f" stop-opacity="0.68"/>
          <stop offset="100%" stop-color="#b4e61e" stop-opacity="0"/>
        </linearGradient>
        <clipPath id="hsb-tet-d-clip">
          <path d="${bumper}"/>
        </clipPath>
      </defs>

      ${depthSlices('hsb-tet-d', sil('#b4e61e', '#111018'), sil('#4f1c59', '#111018'), sil('#111018'), bumper, '#b4e61e')}

      <g class="hsb-depth-fins" aria-hidden="true">
        <rect x="195" y="14" width="13" height="10" rx="5" fill="#b4e61e" stroke="#111018" stroke-width="2.2" transform="rotate(14 201 19)"/>
        <rect x="197" y="33" width="13" height="10" rx="5" fill="#ffbf1f" stroke="#111018" stroke-width="2.2" transform="rotate(14 203 38)"/>
        <path d="M 178 58 L 182 68 M 22 65 L 26 74" stroke="#b4e61e" stroke-width="2.1" stroke-linecap="round"/>
      </g>

      <g class="hsb-slice hsb-slice-0">
        <g class="hsb-face-group">
          <path d="${bumper}" fill="url(#hsb-tet-d-face)" stroke="#b4e61e" stroke-width="4.8" stroke-linejoin="round"/>
          <path d="${bumper}" fill="none" stroke="#111018" stroke-width="2.4" stroke-linejoin="round"/>
          <g clip-path="url(#hsb-tet-d-clip)">
            <path d="M 16 50 L 188 41" fill="none" stroke="#b4e61e" stroke-width="2.8" stroke-linecap="round"/>
            <path d="M 28 55 L 176 47" fill="none" stroke="#ffbf1f" stroke-width="1.9" stroke-linecap="round"/>
            <circle cx="154" cy="43" r="3.4" fill="#e9ff8f" stroke="#111018" stroke-width="1.5"/>
            <circle cx="171" cy="42" r="4.0" fill="#b4e61e" stroke="#111018" stroke-width="1.5"/>
            <rect class="hsb-rail-glow" x="-56" y="0" width="48" height="70" fill="url(#hsb-tet-d-beam)" transform="skewX(-22)"/>
          </g>
          <!-- 右下外延酸绿圆角贴标（粗框大字，严格居中圆角矩形） -->
          <g class="hsb-stencil-badge" transform="translate(192, 52) rotate(-3)">
            <rect x="2" y="3" width="56" height="18" rx="9" fill="#111018"/>
            <rect x="0" y="1" width="56" height="18" rx="9" fill="#b4e61e" stroke="#111018" stroke-width="2.3"/>
            <circle cx="9.5" cy="10" r="2.8" fill="#35193d"/>
            <text class="hsb-stencil-text" x="15.5" y="13.8" fill="#111018" font-size="11.0" letter-spacing="0.6">BIO-03</text>
          </g>
        </g>
      </g>
    </svg>
  `;
}

export function scoreBoardMarkup(): string {
  return `
    <div class="hud-plate-board hud-plate-board--score" aria-hidden="true">
      ${nannanScoreSvg()}
      ${luluScoreSvg()}
      ${teteScoreSvg()}
    </div>
  `;
}

export function distanceBoardMarkup(): string {
  return `
    <div class="hud-plate-board hud-plate-board--distance" aria-hidden="true">
      ${nannanDistanceSvg()}
      ${luluDistanceSvg()}
      ${teteDistanceSvg()}
    </div>
  `;
}
