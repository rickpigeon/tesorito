/**
 * Tesorito: ink drawn by code (seeded, so every treasure gets its own splashes).
 * No image files: the shapes are SVG paths built here, in the spirit of rough grunge brush strokes and
 * ink splatters. Pure (strings in, strings out).
 */
import { escapeHTML, rng } from "./constants.mjs";

const TAU = Math.PI * 2;
const f = n => Math.round(n * 10) / 10;

/** Closed smooth path through points (Catmull-Rom as cubic Béziers). */
function smoothClosed(pts) {
  const n = pts.length;
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for ( let i = 0; i < n; i++ ) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${f(c1x)} ${f(c1y)} ${f(c2x)} ${f(c2y)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return `${d}Z`;
}

/** Straight closed polygon. */
const poly = pts => `M${pts.map(p => `${f(p[0])} ${f(p[1])}`).join("L")}Z`;

const angleGap = (a, b) => Math.abs((((a - b + Math.PI) % TAU) + TAU) % TAU - Math.PI);

/**
 * An ink splash around (0, 0), body radius 100: a wobbly blob with fingers, droplets flung past the fingers
 * and a few holes where the paper shows through.
 */
export function splash(seed, { fingers = 11, reach = 1, drops = 22, wobble = 0.09, holes = 5, body = true } = {}) {
  const R = rng(seed);
  const waves = [[3, R() * TAU, wobble], [5, R() * TAU, wobble * 0.7], [9, R() * TAU, wobble * 0.4], [17, R() * TAU, wobble * 0.22]];
  const fing = Array.from({ length: fingers }, () => ({ a: R() * TAU, len: (0.2 + R() * 0.9) * reach, w: 0.035 + R() * 0.085 }));
  const pts = [];
  const N = 150;
  let extent = 100;
  for ( let i = 0; i < N; i++ ) {
    const a = (i / N) * TAU;
    let r = 1;
    for ( const [k, ph, amp] of waves ) r += amp * Math.sin(k * a + ph);
    for ( const g of fing ) r += g.len * Math.exp(-((angleGap(a, g.a) / g.w) ** 2));
    pts.push([Math.cos(a) * r * 100, Math.sin(a) * r * 100]);
    extent = Math.max(extent, r * 100);
  }
  let d = body ? smoothClosed(pts) : "";
  if ( body ) {
    for ( let i = 0; i < holes; i++ ) {
      const a = R() * TAU, dist = 35 + R() * 45, rr = 1.5 + R() * 4.5;
      const cx = Math.cos(a) * dist, cy = Math.sin(a) * dist;
      d += `M${f(cx - rr)} ${f(cy)}a${f(rr)} ${f(rr * 0.8)} 0 1 0 ${f(rr * 2)} 0a${f(rr)} ${f(rr * 0.8)} 0 1 0 ${f(-rr * 2)} 0Z`;
    }
  }
  const dots = [];
  for ( let i = 0; i < drops; i++ ) {
    const g = fing[Math.floor(R() * fing.length)];
    const onFinger = R() < 0.72;
    const a = onFinger ? g.a + (R() - 0.5) * g.w * 2.2 : R() * TAU;
    const start = onFinger ? 1 + g.len : 1.02;
    const dist = (start + 0.06 + R() * 0.75 * reach) * 100;
    const size = (1.6 + R() * 8) * (onFinger ? 1 : 0.65) * (1.25 - Math.min(1, (dist - 100) / 220) * 0.6);
    const stretch = 1 + R() * 1.8;
    dots.push({ x: Math.cos(a) * dist, y: Math.sin(a) * dist, rx: size * stretch, ry: size, rot: (a * 180) / Math.PI });
    extent = Math.max(extent, dist + size * stretch);
  }
  return { d, dots, extent: extent + 6 };
}

/** <svg> of a splash. `cls` goes on the svg; colour comes from CSS (fill: currentColor). */
export function splashSVG(seed, opts = {}, cls = "") {
  const s = splash(seed, opts);
  const E = Math.ceil(s.extent);
  const dots = s.dots.map(o => `<ellipse cx="${f(o.x)}" cy="${f(o.y)}" rx="${f(o.rx)}" ry="${f(o.ry)}" transform="rotate(${f(o.rot)} ${f(o.x)} ${f(o.y)})"/>`).join("");
  return `<svg class="${escapeHTML(cls)}" viewBox="${-E} ${-E} ${2 * E} ${2 * E}" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="${s.d}"/><g class="tsr-drops">${dots}</g></svg>`;
}

/**
 * A dry brush stroke, left to right, in a w × h box: a loaded head, bristle streaks that thin out and break
 * near the tail, ragged edges and a little spatter.
 */
export function brush(seed, { w = 1000, h = 120, dry = 0.4, bristles = 15, arc = 0.05, spatter = 8 } = {}) {
  const R = rng(seed);
  const bendSign = R() < 0.5 ? -1 : 1;
  const bend = x => Math.sin((x / w) * Math.PI) * h * arc * bendSign;
  const bandH = h / bristles;
  const tailStart = w * (1 - dry);
  const shapes = [];
  const step = Math.max(10, w / 60);

  for ( let b = 0; b < bristles; b++ ) {
    const mid = 1 - Math.abs((b + 0.5) / bristles - 0.5) * 2; // 0 at the edges, 1 in the middle
    const y0 = b * bandH;
    const start = w * (0.015 + (1 - mid) * 0.07 + R() * 0.03);
    const end = Math.min(w * 0.995, tailStart + (w - tailStart) * (0.2 + R() * 0.8) * (0.55 + mid * 0.45));
    let x = start;
    while ( x < end - 4 ) {
      let len = end - x;
      if ( x > tailStart * 0.92 && R() < 0.55 ) len = Math.min(len, w * (0.02 + R() * 0.1));
      const xa = x, xb = x + len;
      const top = [], bot = [];
      const thick = bandH * (1.6 + R() * 0.8) * (0.75 + mid * 0.25);
      for ( let px = xa; px <= xb + 0.01; px += step ) {
        const xx = Math.min(px, xb);
        const t = (xx - xa) / Math.max(1, xb - xa);
        const pinch = Math.min(1, t * 6, (1 - t) * 4); // pointed ends
        const jitter = (R() - 0.5) * bandH * 0.5;
        const yc = y0 + bandH / 2 + bend(xx) + jitter;
        top.push([xx, yc - (thick / 2) * pinch - R() * bandH * 0.2]);
        bot.push([xx, yc + (thick / 2) * pinch + R() * bandH * 0.2]);
        if ( xx === xb ) break;
      }
      if ( top.length >= 2 ) shapes.push(poly([...top, ...bot.reverse()]));
      x = xb + (xb > tailStart * 0.9 ? w * (0.008 + R() * 0.04) : 0);
    }
  }

  // Loaded head: a ragged blob where the brush first touched the paper.
  const head = [];
  const hx = w * 0.035, hy = h / 2 + bend(w * 0.035);
  const N = 36;
  for ( let i = 0; i < N; i++ ) {
    const a = (i / N) * TAU;
    const rx = w * 0.03 * (0.85 + R() * 0.3), ry = h * 0.52 * (0.9 + R() * 0.15);
    head.push([hx + Math.cos(a) * rx, hy + Math.sin(a) * ry]);
  }
  shapes.push(smoothClosed(head));

  // Spatter near the head and along the edges.
  for ( let i = 0; i < spatter; i++ ) {
    const sx = R() < 0.5 ? w * R() * 0.25 : w * (0.3 + R() * 0.6);
    const sy = R() < 0.5 ? -h * (0.05 + R() * 0.25) : h * (1.05 + R() * 0.25);
    const rr = 1 + R() * Math.min(6, h * 0.05);
    shapes.push(`M${f(sx - rr)} ${f(sy)}a${f(rr)} ${f(rr)} 0 1 0 ${f(rr * 2)} 0a${f(rr)} ${f(rr)} 0 1 0 ${f(-rr * 2)} 0Z`);
  }
  return { d: shapes.join(""), w, h };
}

/** <svg> of a brush stroke that stretches to its box (preserveAspectRatio none). */
export function brushSVG(seed, opts = {}, cls = "") {
  const b = brush(seed, opts);
  const padY = b.h * 0.35;
  return `<svg class="${escapeHTML(cls)}" viewBox="0 ${f(-padY)} ${b.w} ${f(b.h + padY * 2)}" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="${b.d}"/></svg>`;
}

/**
 * A jagged starburst around (0, 0), radius 100 (the total of the Rebelde layout). Points and notches get a
 * little random length so it looks cut by hand.
 */
export function burstSVG(seed, { spikes = 16, inner = 0.7, jag = 0.2 } = {}) {
  const R = rng(seed);
  const pts = [];
  for ( let i = 0; i < spikes * 2; i++ ) {
    const a = (i / (spikes * 2)) * TAU - Math.PI / 2 + (R() - 0.5) * (Math.PI / spikes) * 0.35;
    const r = i % 2 === 0 ? 100 * (1 - R() * jag) : 100 * inner * (1 - R() * jag * 0.6);
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return `<svg viewBox="-100 -100 200 200" aria-hidden="true" focusable="false"><path d="${poly(pts)}"/></svg>`;
}

/** Shared SVG filters (dry-brush grain and rough edges). Put once in the overlay. */
export const INK_DEFS = `<svg class="tsr-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>
  <filter id="tesorito-dry" x="-2%" y="-30%" width="104%" height="160%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.004 0.42" numOctaves="2" seed="7" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -7 4.6" result="m"/>
    <feComposite in="SourceGraphic" in2="m" operator="in"/>
  </filter>
  <filter id="tesorito-rough" x="-5%" y="-5%" width="110%" height="110%">
    <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="3" result="t"/>
    <feDisplacementMap in="SourceGraphic" in2="t" scale="5" xChannelSelector="R" yChannelSelector="G"/>
  </filter>
</defs></svg>`;

/* ------------------------------------------------------------------ */
/*  Icons (line drawings, 24 × 24, stroke = currentColor)              */
/* ------------------------------------------------------------------ */

const ICON_PATHS = {
  moedas: `<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v4c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 10v4c0 1.7 3.1 3 7 3s7-1.3 7-3v-4"/><path d="M5 14v4c0 1.7 3.1 3 7 3s7-1.3 7-3v-4"/>`,
  riqueza: `<path d="M6.5 3h11L22 9l-10 12L2 9z"/><path d="M2 9h20"/><path d="M12 21 8.5 9 12 3l3.5 6z"/>`,
  diverso: `<path d="M8.5 6h7l-1.8 3.2C17 10.7 19.5 13.6 19.5 17c0 2.4-1.9 4-4 4h-7c-2.1 0-4-1.6-4-4 0-3.4 2.5-6.3 5.8-7.8z"/><path d="M9 3.5h6"/><path d="M10 13.5h4"/>`,
  pocao: `<path d="M9.5 2.5h5"/><path d="M10.5 2.5v5.6L5 18a2.2 2.2 0 0 0 2 3.3h10a2.2 2.2 0 0 0 2-3.3l-5.5-9.9V2.5"/><path d="M7.2 14.5h9.6"/>`,
  arma: `<path d="M20.5 3.5 10 14"/><path d="M20.5 3.5 21 8 11.5 16"/><path d="M20.5 3.5 16 3 8 12.5"/><path d="M6.5 11 13 17.5"/><path d="M9.5 15.5 4 21"/><path d="M3 19.5 4.5 21"/>`,
  armadura: `<path d="M12 2.5 4.5 5.5v6c0 4.8 3.2 8.4 7.5 10 4.3-1.6 7.5-5.2 7.5-10v-6z"/><path d="M12 2.5v19"/>`,
  esoterico: `<path d="M4 20 14.5 9.5"/><path d="M13 8l3 3"/><path d="M18 2.5v3"/><path d="M21.5 6h-3"/><path d="M15.5 4.5l1 1"/><path d="M20.5 9.5l-1-1"/>`,
  acessorio: `<circle cx="12" cy="15" r="6"/><path d="M9.5 6.5 12 3l2.5 3.5L12 9z"/>`,
  nada: `<path d="M3 8.5h10.5a3 3 0 1 0-3-3"/><path d="M3 12.5h15a3 3 0 1 1-3 3"/><path d="M3 16.5h6"/>`
};

export function iconSVG(key) {
  const body = ICON_PATHS[key] ?? ICON_PATHS.diverso;
  return `<svg class="tsr-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

/** Font Awesome classes for the chat card (no inline SVG there). */
export const ICON_FA = {
  moedas: "fa-solid fa-coins",
  riqueza: "fa-solid fa-gem",
  diverso: "fa-solid fa-box-open",
  pocao: "fa-solid fa-flask",
  arma: "fa-solid fa-khanda",
  armadura: "fa-solid fa-shield-halved",
  esoterico: "fa-solid fa-wand-sparkles",
  acessorio: "fa-solid fa-ring",
  nada: "fa-solid fa-wind"
};

/** A d10 seen from the front (kite with the front face), in a 100 × 110 box. */
export const D10_SVG = `<svg class="tsr-d10" viewBox="0 0 100 110" aria-hidden="true" focusable="false">
  <path class="tsr-d10-body" d="M50 3 96 44 90 70 50 107 10 70 4 44Z"/>
  <path class="tsr-d10-face" d="M50 3 78 58 50 76 22 58Z"/>
  <path class="tsr-d10-lines" d="M50 3 78 58 50 76 22 58Z M78 58 96 44 M78 58 90 70 M22 58 4 44 M22 58 10 70 M50 76 50 107" fill="none"/>
</svg>`;
