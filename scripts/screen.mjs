/**
 * Tesorito: the full-screen show. Two phases:
 *   1. dice: the percentile d10s of each column roll are thrown in, bounce and land on the result
 *      (the faces are the real ones of the treasure), then the table row of each roll shows;
 *   2. result: an ink splash takes the screen, the title slams in, the loot comes in on brush strokes,
 *      the known value counts up and the best item gets the spotlight.
 * The same treasure object plays on every client (it comes from the GM through the socket).
 */
import { COINS, COLUMNS, MODES, MODULE_ID, RARITY_RANK, escapeHTML, fmt, rng } from "./constants.mjs";
import { allEntries, bestEntry, coinTotals, displayGroups, isEmpty, totalValue } from "./generator.mjs";
import { percentileFaces } from "./dice.mjs";
import { D10_SVG, INK_DEFS, brushSVG, burstSVG, iconSVG, splashSVG } from "./ink.mjs";
import { entranceOf, familyOf, getLook, lively, normLook } from "./theme.mjs";
import * as sfx from "./sound.mjs";

const ROOT_ID = "tesorito-screen";
const PROMPT_ID = "tesorito-prompt";
let current = null;

/* Result timeline (ms after the splash), kept in step with the CSS delays. */
const STATS_T0 = 800;
const STATS_STEP = 180;
const SPOT_T0 = 900;
const PILLS_T0 = 1200;
/* The tidy layouts are quicker: the panel fades in, the numbers count, the rows come in one after the other. */
const TIDY = { t0: 380, count0: 260, countStep: 110, countDur: 650 };
/* The ink layouts with a grid (Faixas, Respingos, Rebelde): head, money and spotlight first, then the loot. */
const NEAT = { t0: 1000, count0: 600, countStep: 140, countDur: 750, spot: 850 };

const RARITY_TAG = {
  "magico-maior": "Mágico maior",
  "magico-medio": "Mágico médio",
  "magico-menor": "Mágico menor",
  superior: "Superior",
  pocao: "Poção",
  riqueza: "Riqueza",
  comum: "Item"
};

const reducedMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
function quickMode() {
  try {
    return game.settings.get(MODULE_ID, "animacao") === "rapida";
  } catch {
    return false;
  }
}

function seedOf(text) {
  let h = 2166136261;
  for ( const ch of String(text) ) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

const prettyRaw = raw => String(raw ?? "").replace(/(\d)x(\d)/g, "$1×$2");

/* ------------------------------------------------------------------ */
/*  Markup                                                             */
/* ------------------------------------------------------------------ */

function diceHTML(t, seed) {
  const counts = {};
  const totals = {};
  for ( const c of t.checks ) totals[c.column] = (totals[c.column] ?? 0) + 1;
  return t.checks.map((c, gi) => {
    counts[c.column] = (counts[c.column] ?? 0) + 1;
    const label = `${COLUMNS[c.column]?.label ?? c.column}${totals[c.column] > 1 ? ` ${counts[c.column] === 1 ? "I" : "II"}` : ""}`;
    const [tens, units] = percentileFaces(c.roll);
    const die = (cls, face, k) => `
      <div class="tsr-die ${cls}" data-final="${face}" data-kind="${cls === "tsr-die-tens" ? "tens" : "units"}">
        <span class="tsr-die-splat">${splashSVG(seed + gi * 13 + k, { fingers: 7, reach: 0.6, drops: 10, holes: 0 })}</span>
        <div class="tsr-die-body">${D10_SVG}<b class="tsr-die-face">${face}</b></div>
      </div>`;
    return `<div class="tsr-dgroup" style="--g:${gi}">
      <div class="tsr-dpair">${die("tsr-die-tens", tens, 1)}${die("tsr-die-units", units, 2)}</div>
      <div class="tsr-dlabel">
        <span class="tsr-dcol">${escapeHTML(label)}</span>
        <strong class="tsr-dval"><span class="tsr-dval-brush">${brushSVG(seed + gi * 31, { w: 400, h: 90, dry: 0.35, bristles: 10 })}</span><span class="tsr-dval-num">${c.roll}</span></strong>
        <span class="tsr-drow ${c.spec.kind === "nada" ? "is-nothing" : ""}">${c.spec.kind === "nada" ? "nada" : escapeHTML(prettyRaw(c.raw))}</span>
      </div>
    </div>`;
  }).join("");
}

const modeTagOf = t => (t.mode === "dobro" ? "Dobro ×2" : t.mode === "metade" ? "Metade" : "Padrão");

/** Coins by kind and the riquezas (no total). `short` is the label of the tidy layouts. */
function moneyRows(t) {
  const halved = t.mode === "metade";
  const coins = coinTotals(t);
  const rows = [];
  for ( const k of ["TO", "T$", "TC"] ) {
    if ( !coins[k] ) continue;
    const c = COINS[k];
    rows.push({ num: coins[k], unit: c.label, label: c.name, tag: k === "T$" ? (halved ? "Metade" : "") : `≈ ${fmt(coins[k] * c.ts)} T$` });
  }
  const riq = allEntries(t).filter(e => e.kind === "riqueza");
  if ( riq.length ) {
    rows.push({
      num: riq.reduce((s, e) => s + e.value, 0), unit: "T$",
      label: riq.length === 1 ? "em 1 riqueza" : `em ${riq.length} riquezas`,
      short: riq.length === 1 ? "1 riqueza" : `${riq.length} riquezas`,
      tag: halved ? "Metade" : ""
    });
  }
  return rows;
}

/** The money column of the ink layout: coins by kind, riquezas, and the known value (last, in red). */
function statRows(t) {
  const rows = moneyRows(t);
  const total = totalValue(t);
  const modeTag = modeTagOf(t);
  // A single line that already is the whole value (only T$ coins): show it once, as the total.
  if ( rows.length === 1 && rows[0].unit === "T$" && rows[0].num === total ) {
    return [{ ...rows[0], tag: modeTag, total: true }];
  }
  rows.push({ num: total, unit: "T$", label: "valor conhecido", tag: modeTag, total: true });
  return rows;
}

/** A number that counts up on screen (or is already there, when the screen is still). */
function countHTML(num, still) {
  const to = Math.round(num * 10) / 10;
  return `<b class="tsr-count" data-to="${to}">${still ? fmt(to) : "0"}</b>`;
}

/** Value and detail of an item group (the value leaves the detail and gets its own place). */
function itemBits(g) {
  const value = typeof g.value === "number" && g.value > 0 ? `${fmt(g.value)} T$` : "";
  const detail = value ? String(g.detail ?? "").replace(/ · [\d.,]+ T\$$/, "") : String(g.detail ?? "");
  return { value, detail };
}

function statsHTML(t, seed, still) {
  const rows = statRows(t);
  const n = rows.length;
  const dy = n > 1 ? Math.min(11.5, 42 / (n - 1)) : 0;
  const dx = dy * 0.46;
  return rows.map((r, i) => {
    const x = 40 - i * dx, y = 8 + i * dy;
    const tag = r.tag ? `<span class="tsr-stat-tag"><span class="tsr-stat-tag-brush">${brushSVG(seed + 600 + i, { w: 500, h: 90, dry: 0.3, bristles: 9, spatter: 2 })}</span><span class="tsr-stat-tag-text">${escapeHTML(r.tag)}</span><span class="tsr-star">✦</span></span>` : "";
    return `<li class="tsr-stat${r.total ? " is-total" : ""}" style="--i:${i};left:${x.toFixed(2)}vw;top:${y.toFixed(2)}vh">
      <span class="tsr-stat-main">
        <span class="tsr-stat-num">${countHTML(r.num, still)}<em>${escapeHTML(r.unit)}</em></span>
        <span class="tsr-stat-label">${escapeHTML(r.label)}</span>
      </span>
      ${tag}
    </li>`;
  }).join("");
}

function pillHTML(g, i, bestId) {
  const best = !!bestId && g.ids.includes(bestId);
  const { value, detail } = itemBits(g);
  return `<li class="tsr-pill tsr-r-${g.rarity}${best ? " is-best" : ""}" style="--i:${i}" data-rank="${RARITY_RANK[g.rarity] ?? 0}">
    <span class="tsr-pill-icon">${iconSVG(g.icon)}</span>
    <span class="tsr-pill-txt"><b>${escapeHTML(g.name)}</b><small>${escapeHTML(detail)}${g.ref ? `<span class="tsr-ref"> · ${escapeHTML(g.ref)}</span>` : ""}</small></span>
    <span class="tsr-pill-end">${value ? `<span class="tsr-pill-val">${value}</span>` : ""}<i>×${g.qty}</i></span>
  </li>`;
}

/** The best thing of the treasure: the best item, or the coins, or nothing. */
function spotData(t) {
  const best = bestEntry(t);
  const total = totalValue(t);
  if ( best ) {
    let detail;
    if ( best.parts?.length ) detail = best.parts.map(p => (p.double ? `${p.name} (conta como 2)` : p.name)).join(", ");
    else {
      const segs = String(best.detail ?? "").split(" · ").filter(x => !/^[\d.,]+ T\$$/.test(x));
      detail = segs.slice(1).join(" · ") || (best.specific ? segs[0] : "");
    }
    if ( best.value ) detail = `${detail}${detail ? " · " : ""}${fmt(best.value)} T$`;
    return { item: true, icon: best.icon, rarity: best.rarity, tag: RARITY_TAG[best.rarity] ?? "Item", name: best.name, detail };
  }
  if ( total > 0 ) return { item: false, icon: "moedas", rarity: "moedas", tag: "Moedas", name: `${fmt(total)} T$`, detail: "Só moedas desta vez, e já está ótimo." };
  return { item: false, icon: "nada", rarity: "nada", tag: "Nada", name: "O baú estava vazio", detail: "Só poeira, teias e um cheiro estranho." };
}

/** Right side of the ink layout: the best thing of the treasure, big. */
function spotHTML(t, seed) {
  const s = spotData(t);
  return `<section class="tsr-spot tsr-r-${s.rarity}" data-rank="${RARITY_RANK[s.rarity] ?? 0}">
    <div class="tsr-spot-art">
      <span class="tsr-spot-blot">${splashSVG(seed + 700, { fingers: 10, reach: 0.55, drops: 16, holes: 0, wobble: 0.06 })}</span>
      ${iconSVG(s.icon)}
    </div>
    <p class="tsr-spot-tag">${escapeHTML(s.tag)}</p>
    <h2 class="tsr-spot-name">${escapeHTML(s.name)}</h2>
    ${s.detail ? `<p class="tsr-spot-detail">${escapeHTML(s.detail)}</p>` : ""}
  </section>`;
}

function resultHTML(t, seed, host, still) {
  const empty = isEmpty(t);
  const best = bestEntry(t);
  const groups = displayGroups(t).filter(g => g.kind !== "moedas");
  const n = groups.length;
  const density = n > 10 ? "is-three" : n > 5 ? "is-two" : "";
  const title = empty ? "NADA" : "TESOURO";
  const letters = [...title].map((ch, i) => `<span style="--l:${i}">${escapeHTML(ch)}</span>`).join("");
  const ribbon = [`ND ${t.nd}`, t.title].filter(Boolean).join(" · ");
  const meta = [t.rolledBy ? `rolado por ${t.rolledBy}` : "", ...t.checks.map(c => `${COLUMNS[c.column]?.short ?? c.column} d% ${c.roll}`)].filter(Boolean).join(" · ");
  const pills = n
    ? groups.map((g, i) => pillHTML(g, i, best?.id)).join("")
    : `<li class="tsr-pill tsr-r-nada" style="--i:0"><span class="tsr-pill-icon">${iconSVG("nada")}</span><span class="tsr-pill-txt"><b>Nenhum item</b><small>${empty ? "Nada nas duas colunas." : "Só dinheiro desta vez."}</small></span><span class="tsr-pill-end"></span></li>`;

  return `
    <div class="tsr-bg"></div>
    <div class="tsr-ink tsr-ink-mist">${splashSVG(seed + 1, { fingers: 12, reach: 0.7, drops: 18, holes: 0, wobble: 0.08 })}</div>
    <div class="tsr-ink tsr-ink-red">${splashSVG(seed + 2, { fingers: 16, reach: 0.95, drops: 40, holes: 4, wobble: 0.08 })}</div>
    <div class="tsr-ink tsr-ink-red2">${splashSVG(seed + 3, { fingers: 10, reach: 0.8, drops: 22, holes: 2 })}</div>
    <div class="tsr-slash tsr-slash-a">${brushSVG(seed + 4, { w: 1000, h: 160, dry: 0.25, bristles: 14, spatter: 6, arc: 0.02 })}</div>
    <div class="tsr-slash tsr-slash-b">${brushSVG(seed + 5, { w: 1000, h: 110, dry: 0.35, bristles: 12, spatter: 4, arc: 0.02 })}</div>
    <div class="tsr-teal tsr-teal-1">${brushSVG(seed + 6, { w: 1000, h: 150, dry: 0.4, bristles: 16, spatter: 10, arc: 0.03 })}</div>
    <div class="tsr-teal tsr-teal-2">${brushSVG(seed + 7, { w: 1000, h: 110, dry: 0.45, bristles: 13, spatter: 8, arc: 0.03 })}</div>
    <div class="tsr-teal tsr-teal-3">${brushSVG(seed + 8, { w: 1000, h: 70, dry: 0.5, bristles: 9, spatter: 6, arc: 0.04 })}</div>
    <div class="tsr-ink tsr-ink-black">${splashSVG(seed + 9, { fingers: 14, reach: 0.9, drops: 30, holes: 5 })}</div>
    <div class="tsr-ink tsr-ink-gold">${splashSVG(seed + 10, { fingers: 8, reach: 1.2, drops: 26, body: false })}</div>
    <header class="tsr-head">
      <h1 class="tsr-title">${letters}</h1>
      <p class="tsr-ribbon"><span>${escapeHTML(ribbon)}</span></p>
    </header>
    <ol class="tsr-stats">${statsHTML(t, seed, still)}</ol>
    ${spotHTML(t, seed)}
    <section class="tsr-spoils">
      <h2 class="tsr-spoils-title">Espólios${meta ? `<small>${escapeHTML(meta)}</small>` : ""}</h2>
      <ol class="tsr-loot ${density}">${pills}</ol>
    </section>
    <footer class="tsr-foot">
      <button type="button" class="tsr-continue" data-tsr="continue"><span class="tsr-key">Enter</span><span class="tsr-continue-text">${host ? "Fechar para todos" : "Continuar"}</span></button>
    </footer>`;
}

/* ---------------- tidy layouts: Painel, Lista, Cartas ---------------- */

function itemRowHTML(g, i, best) {
  const { value, detail } = itemBits(g);
  const ref = g.ref ? `<span class="tsr-t-ref">${detail ? " · " : ""}${escapeHTML(g.ref)}</span>` : "";
  return `<li class="tsr-t-item tsr-r-${g.rarity}${best ? " is-best" : ""}${value ? "" : " no-val"}" style="--i:${i}" data-rank="${RARITY_RANK[g.rarity] ?? 0}">
    <span class="tsr-t-icon">${iconSVG(g.icon)}</span>
    <span class="tsr-t-txt"><b>${escapeHTML(g.name)}</b>${detail || ref ? `<small>${escapeHTML(detail)}${ref}</small>` : ""}</span>
    <span class="tsr-t-lead"></span>
    <span class="tsr-t-val">${value}</span>
    <span class="tsr-t-qty">×${g.qty}</span>
  </li>`;
}

function itemCardHTML(g, i, best) {
  const { value, detail } = itemBits(g);
  const ref = g.ref ? `<span class="tsr-t-ref">${detail ? " · " : ""}${escapeHTML(g.ref)}</span>` : "";
  return `<li class="tsr-t-card tsr-r-${g.rarity}${best ? " is-best" : ""}" style="--i:${i}" data-rank="${RARITY_RANK[g.rarity] ?? 0}">
    <div class="tsr-t-card-top"><span class="tsr-t-icon">${iconSVG(g.icon)}</span><span class="tsr-t-rar">${escapeHTML(RARITY_TAG[g.rarity] ?? "Item")}</span></div>
    ${best ? `<span class="tsr-t-star">Destaque</span>` : ""}
    <b class="tsr-t-card-name">${escapeHTML(g.name)}</b>
    ${detail || ref ? `<small class="tsr-t-card-detail">${escapeHTML(detail)}${ref}</small>` : ""}
    <div class="tsr-t-card-foot"><span class="tsr-t-val">${value}</span><span class="tsr-t-qty">×${g.qty}</span></div>
  </li>`;
}

/**
 * The result in one tidy panel in the middle of the screen.
 * @param {object} t
 * @param {"painel"|"lista"|"cartas"} layout
 * @param {object} [o]
 * @param {boolean} [o.host]   "Fechar para todos"
 * @param {boolean} [o.still]  numbers already in place (no count-up): no effects, and the look window's preview
 */
export function tidyHTML(t, layout, { host = false, still = false } = {}) {
  const empty = isEmpty(t);
  const best = bestEntry(t);
  const spot = spotData(t);
  const groups = displayGroups(t).filter(g => g.kind !== "moedas");
  const bi = best ? groups.findIndex(g => g.ids.includes(best.id)) : -1;
  if ( bi > 0 ) groups.unshift(groups.splice(bi, 1)[0]);
  const isBest = g => !!best && g.ids.includes(best.id);
  const n = groups.length;
  const coins = moneyRows(t);
  const kicker = [`ND ${t.nd}`, t.title].filter(Boolean).join(" · ");
  const meta = [t.rolledBy ? `rolado por ${t.rolledBy}` : "", ...t.checks.map(c => `${COLUMNS[c.column]?.short ?? c.column} d% ${c.roll}`)].filter(Boolean).join(" · ");

  const head = side => `<header class="tsr-t-head">
      <div class="tsr-t-titles">
        <p class="tsr-t-kicker">${escapeHTML(kicker)}</p>
        <h1 class="tsr-t-title">${empty ? "Nada" : "Tesouro"}</h1>
      </div>
      ${side}
    </header>`;
  const mode = `<span class="tsr-t-mode">${escapeHTML(modeTagOf(t))}</span>`;
  const total = `<div class="tsr-t-total"><span class="tsr-t-total-lbl">Valor conhecido</span><span class="tsr-t-lead"></span><span class="tsr-t-total-val">${countHTML(totalValue(t), still)}<em>T$</em></span></div>`;
  const coinList = coins.length
    ? `<ul class="tsr-t-coins">${coins.map((r, i) => `<li class="tsr-t-coin" style="--i:${i}">
        <span class="tsr-t-coin-lbl">${escapeHTML(r.short ?? r.label)}</span><span class="tsr-t-lead"></span>
        <span class="tsr-t-coin-val">${countHTML(r.num, still)}<em>${escapeHTML(r.unit)}</em></span>${r.tag ? `<small class="tsr-t-coin-tag">${escapeHTML(r.tag)}</small>` : ""}
      </li>`).join("")}</ul>`
    : `<p class="tsr-t-none">Nenhuma moeda.</p>`;
  const noItems = `<p class="tsr-t-none">${empty ? "Nada nas duas colunas: só poeira, teias e um cheiro estranho." : "Nenhum item. Só dinheiro desta vez."}</p>`;
  const itemsHead = `<h2 class="tsr-t-h">Itens${n ? ` <small>${n}</small>` : ""}</h2>`;
  const foot = `<footer class="tsr-t-foot">
      <p class="tsr-t-meta">${escapeHTML(meta)}</p>
      <button type="button" class="tsr-continue" data-tsr="continue"><span class="tsr-key">Enter</span><span class="tsr-continue-text">${host ? "Fechar para todos" : "Continuar"}</span></button>
    </footer>`;
  const rank = RARITY_RANK[spot.rarity] ?? 0;
  const open = `<div class="tsr-tidy tsr-t-${layout}" data-rank="${rank}">`;

  if ( layout === "lista" ) {
    return `${open}
      ${head(mode)}
      <div class="tsr-t-scroll">
        <section class="tsr-t-sec"><h2 class="tsr-t-h">Dinheiro</h2>${coinList}</section>
        <section class="tsr-t-sec">${itemsHead}${n ? `<ol class="tsr-t-items${n > 6 ? " is-compact" : ""}">${groups.map((g, i) => itemRowHTML(g, i, isBest(g))).join("")}</ol>` : noItems}</section>
      </div>
      ${total}
      ${foot}
    </div>`;
  }
  if ( layout === "cartas" ) {
    return `${open}
      ${head(`<div class="tsr-t-side">${mode}${total}</div>`)}
      ${coins.length ? `<div class="tsr-t-strip">${coinList}</div>` : ""}
      <div class="tsr-t-scroll">${n ? `<ol class="tsr-t-cards${n > 12 ? " is-many" : ""}">${groups.map((g, i) => itemCardHTML(g, i, isBest(g))).join("")}</ol>` : noItems}</div>
      ${foot}
    </div>`;
  }
  const spotBox = spot.item ? `<section class="tsr-t-spot tsr-r-${spot.rarity}">
      <span class="tsr-t-icon">${iconSVG(spot.icon)}</span>
      <p class="tsr-t-spot-tag">Destaque · ${escapeHTML(spot.tag)}</p>
      <h2 class="tsr-t-spot-name">${escapeHTML(spot.name)}</h2>
      ${spot.detail ? `<p class="tsr-t-spot-detail">${escapeHTML(spot.detail)}</p>` : ""}
    </section>` : "";
  return `${open}
    ${head(mode)}
    <div class="tsr-t-body">
      <section class="tsr-t-money"><h2 class="tsr-t-h">Dinheiro</h2>${coinList}${total}</section>
      <section class="tsr-t-loot">${spotBox}${itemsHead}${n ? `<ol class="tsr-t-items${n > 7 ? " is-compact" : ""}${n > 12 ? " is-two" : ""}">${groups.map((g, i) => itemRowHTML(g, i, isBest(g))).join("")}</ol>` : noItems}</section>
    </div>
    ${foot}
  </div>`;
}

/* ---------------- ink layouts with a grid: Faixas, Respingos, Rebelde ---------------- */

/* Kinds of loot, in the order Faixas lists them (the first that matches a rarity takes the item). */
const LOOT_TIERS = [
  { id: "magico", label: "Mágicos", has: r => String(r).startsWith("magico") },
  { id: "superior", label: "Superiores", has: r => r === "superior" },
  { id: "pocao", label: "Poções", has: r => r === "pocao" },
  { id: "riqueza", label: "Riquezas", has: r => r === "riqueza" },
  { id: "comum", label: "Equipamento e itens", has: () => true }
];

const continueHTML = host => `<button type="button" class="tsr-continue" data-tsr="continue"><span class="tsr-key">Enter</span><span class="tsr-continue-text">${host ? "Fechar para todos" : "Continuar"}</span></button>`;
const refHTML = (g, detail) => (g.ref ? `<span class="tsr-n-ref">${detail ? " · " : ""}${escapeHTML(g.ref)}</span>` : "");
const rankOf = g => RARITY_RANK[g.rarity] ?? 0;

/** What the organized ink layouts show: the loot with the best item first, the money, the spotlight. */
function lootData(t) {
  const best = bestEntry(t);
  const groups = displayGroups(t).filter(g => g.kind !== "moedas");
  const bi = best ? groups.findIndex(g => g.ids.includes(best.id)) : -1;
  if ( bi > 0 ) groups.unshift(groups.splice(bi, 1)[0]);
  const empty = isEmpty(t);
  return {
    empty,
    groups,
    isBest: g => !!best && g.ids.includes(best.id),
    coins: moneyRows(t),
    total: totalValue(t),
    spot: spotData(t),
    mode: modeTagOf(t),
    kicker: [`ND ${t.nd}`, t.title].filter(Boolean).join(" · "),
    meta: [t.rolledBy ? `rolado por ${t.rolledBy}` : "", ...t.checks.map(c => `${COLUMNS[c.column]?.short ?? c.column} d% ${c.roll}`)].filter(Boolean).join(" · "),
    noLoot: empty ? "Nada nas duas colunas: só poeira, teias e um cheiro estranho." : "Nenhum item. Só dinheiro desta vez."
  };
}

/** Letters cut out of different papers (Rebelde): each one boxed, turned and sized a little differently. */
function ransomHTML(text, seed) {
  const R = rng(seed);
  let prev = -1;
  return [...text].map((ch, i) => {
    if ( ch === " " ) return `<span class="tsr-x-gap"></span>`;
    let k = i === 0 ? 1 : Math.floor(R() * 4);
    if ( k === prev ) k = (k + 1) % 4;
    prev = k;
    const rot = ((R() - 0.5) * 18).toFixed(1);
    const sc = (0.84 + R() * 0.3).toFixed(2);
    const dy = ((R() - 0.5) * 0.2).toFixed(2);
    const serif = R() < 0.5 ? " is-serif" : "";
    return `<span class="tsr-x-l k${k}${serif}" style="--l:${i};--rot:${rot}deg;--sc:${sc};--dy:${dy}em">${escapeHTML(ch)}</span>`;
  }).join("");
}

/** Faixas: the title on a black brush band, the money on strokes at the left, the spotlight and the loot by kind at the right. */
function faixasHTML(d, seed, still) {
  const n = d.groups.length;
  const coins = d.coins.map((r, i) => `<li class="tsr-f-coin" style="--i:${i}">
      <span class="tsr-f-stroke">${brushSVG(seed + 200 + i, { w: 600, h: 100, dry: 0.3, bristles: 11, spatter: 3, arc: 0.02 })}</span>
      <span class="tsr-f-coin-num">${countHTML(r.num, still)}<em>${escapeHTML(r.unit)}</em></span>
      <span class="tsr-f-coin-lbl">${escapeHTML(r.label)}${r.tag ? `<small>${escapeHTML(r.tag)}</small>` : ""}</span>
    </li>`).join("");
  const s = d.spot;
  let k = 0;
  const tiers = LOOT_TIERS.map(tier => {
    const list = d.groups.filter(g => LOOT_TIERS.find(x => x.has(g.rarity)) === tier);
    if ( !list.length ) return "";
    const rows = list.map(g => {
      const { value, detail } = itemBits(g);
      const best = d.isBest(g);
      return `<li class="tsr-n-item tsr-f-item tsr-r-${g.rarity}${best ? " is-best tsr-n-shine" : ""}" style="--i:${k++}" data-rank="${rankOf(g)}">
        <span class="tsr-f-ico">${iconSVG(g.icon)}</span>
        <span class="tsr-f-txt"><b>${escapeHTML(g.name)}</b>${detail || g.ref ? `<small>${escapeHTML(detail)}${refHTML(g, detail)}</small>` : ""}</span>
        <span class="tsr-f-val">${value}</span>
        <span class="tsr-f-qty">×${g.qty}</span>
      </li>`;
    }).join("");
    return `<h3 class="tsr-f-tier-h"><span>${escapeHTML(tier.label)}</span></h3><ol class="tsr-f-items">${rows}</ol>`;
  }).join("");
  return `<div class="tsr-n-bg"></div>
    <header class="tsr-f-head">
      <span class="tsr-f-band">${brushSVG(seed + 230, { w: 1000, h: 170, dry: 0.12, bristles: 26, spatter: 10, arc: 0.015 })}</span>
      <div class="tsr-f-titles"><h1 class="tsr-f-title">${d.empty ? "Nada" : "Tesouro"}</h1><p class="tsr-f-kicker">${escapeHTML(d.kicker)}</p></div>
      <span class="tsr-f-mode">${escapeHTML(d.mode)}</span>
    </header>
    <section class="tsr-f-money">
      <h2 class="tsr-n-h">Recompensas</h2>
      ${coins ? `<ol class="tsr-f-coins">${coins}</ol>` : `<p class="tsr-n-none">Nenhuma moeda.</p>`}
      <div class="tsr-f-total">
        <span class="tsr-f-stroke">${brushSVG(seed + 210, { w: 700, h: 130, dry: 0.25, bristles: 13, spatter: 5, arc: 0.02 })}</span>
        <span class="tsr-f-total-lbl">Valor conhecido</span>
        <span class="tsr-f-total-num">${countHTML(d.total, still)}<em>T$</em></span>
      </div>
    </section>
    <section class="tsr-f-loot">
      <div class="tsr-f-spot tsr-r-${s.rarity}${s.item ? " tsr-n-shine" : ""}">
        <span class="tsr-n-spot-art tsr-f-spot-art"><span class="tsr-f-blot">${splashSVG(seed + 220, { fingers: 9, reach: 0.5, drops: 10, holes: 0 })}</span>${iconSVG(s.icon)}</span>
        <div class="tsr-f-spot-txt">
          <p class="tsr-f-spot-tag">${s.item ? `Destaque · ${escapeHTML(s.tag)}` : escapeHTML(s.tag)}</p>
          <h2 class="tsr-f-spot-name">${escapeHTML(s.name)}</h2>
          ${s.detail ? `<p class="tsr-f-spot-detail">${escapeHTML(s.detail)}</p>` : ""}
        </div>
      </div>
      <h2 class="tsr-n-h">Espólios${n ? ` <small>${n}</small>` : ""}</h2>
      ${n ? `<div class="tsr-f-tiers${n > 6 ? " is-two" : ""}${n > 14 ? " is-compact" : ""}">${tiers}</div>` : `<p class="tsr-n-none">${escapeHTML(d.noLoot)}</p>`}
    </section>`;
}

/** Respingos: the title on a red splash, the money as ink medallions, every reward on a splash of its rarity. */
function respingosHTML(d, seed, still) {
  const n = d.groups.length;
  const coins = d.coins.map((r, i) => `<li class="tsr-s-coin" style="--i:${i}">
      <span class="tsr-s-disc">
        <span class="tsr-s-coin-blot" style="--rot:${(i * 67) % 360}deg">${splashSVG(seed + 300 + i, { fingers: 7, reach: 0.35, drops: 7, holes: 0, wobble: 0.06 })}</span>
        <span class="tsr-s-coin-num">${countHTML(r.num, still)}<em>${escapeHTML(r.unit)}</em></span>
      </span>
      <span class="tsr-s-coin-lbl">${escapeHTML(r.short ?? r.label)}${r.tag ? `<small>${escapeHTML(r.tag)}</small>` : ""}</span>
    </li>`).join("");
  const tile = (g, i) => {
    const { value, detail } = itemBits(g);
    const best = d.isBest(g);
    const rar = escapeHTML(RARITY_TAG[g.rarity] ?? "Item");
    return `<li class="tsr-n-item tsr-s-tile tsr-r-${g.rarity}${best ? " is-best tsr-n-shine" : ""}" style="--i:${i}" data-rank="${rankOf(g)}">
      <span class="tsr-s-art${best ? " tsr-n-spot-art" : ""}"><span class="tsr-s-blot">${splashSVG(seed + 320 + i, { fingers: 8, reach: 0.45, drops: 9, holes: 0, wobble: 0.07 })}</span>${iconSVG(g.icon)}</span>
      ${best ? `<span class="tsr-s-star">Destaque · ${rar}</span>` : `<span class="tsr-s-rar">${rar}</span>`}
      <b class="tsr-s-name">${escapeHTML(g.name)}</b>
      ${detail || g.ref ? `<small class="tsr-s-detail">${escapeHTML(detail)}${refHTML(g, detail)}</small>` : ""}
      <span class="tsr-s-foot">${value ? `<span class="tsr-s-val">${value}</span>` : ""}<span class="tsr-s-qty">×${g.qty}</span></span>
    </li>`;
  };
  const nothing = `<li class="tsr-n-item tsr-s-tile tsr-r-nada is-none" style="--i:0" data-rank="0">
      <span class="tsr-s-art"><span class="tsr-s-blot">${splashSVG(seed + 320, { fingers: 8, reach: 0.45, drops: 9, holes: 0 })}</span>${iconSVG("nada")}</span>
      <b class="tsr-s-name">Nenhum item</b><small class="tsr-s-detail">${escapeHTML(d.noLoot)}</small>
    </li>`;
  return `<div class="tsr-n-bg"></div>
    <header class="tsr-s-head">
      <span class="tsr-s-title-blot">${splashSVG(seed + 340, { fingers: 13, reach: 0.75, drops: 22, holes: 3, wobble: 0.08 })}</span>
      <h1 class="tsr-s-title">${d.empty ? "Nada" : "Tesouro"}</h1>
      <p class="tsr-s-kicker"><span>${escapeHTML(d.kicker)}</span><b>${escapeHTML(d.mode)}</b></p>
    </header>
    <section class="tsr-s-money">
      ${coins ? `<ol class="tsr-s-coins">${coins}</ol>` : `<p class="tsr-n-none">Nenhuma moeda.</p>`}
      <div class="tsr-s-total">
        <span class="tsr-s-total-blot">${splashSVG(seed + 350, { fingers: 11, reach: 0.6, drops: 16, holes: 2, wobble: 0.07 })}</span>
        <span class="tsr-s-total-num">${countHTML(d.total, still)}<em>T$</em></span>
        <span class="tsr-s-total-lbl">Valor conhecido</span>
      </div>
    </section>
    <section class="tsr-s-loot">
      <h2 class="tsr-n-h tsr-s-h">Espólios${n ? ` <small>${n}</small>` : ""}</h2>
      <ol class="tsr-s-grid${n > 12 ? " is-many" : n <= 6 ? " is-few" : ""}">${n ? d.groups.map(tile).join("") : nothing}</ol>
    </section>`;
}

/** Rebelde: red, black and white; cut-out letters, a numbered loot list on slanted bars, the total in a starburst. */
function rebeldeHTML(d, seed, still) {
  const n = d.groups.length;
  const s = d.spot;
  const coins = d.coins.map((r, i) => `<li class="tsr-x-coin" style="--i:${i}">
      <span class="tsr-x-coin-num">${countHTML(r.num, still)}<em>${escapeHTML(r.unit)}</em></span>
      <span class="tsr-x-coin-lbl">${escapeHTML(r.label)}${r.tag ? ` <small>${escapeHTML(r.tag)}</small>` : ""}</span>
    </li>`).join("");
  const rows = d.groups.map((g, i) => {
    const { value, detail } = itemBits(g);
    const best = d.isBest(g);
    return `<li class="tsr-n-item tsr-x-item tsr-r-${g.rarity}${best ? " is-best" : ""}" style="--i:${i};--z:${[0, 1.4, 0.5, 1.9][i % 4]}em" data-rank="${rankOf(g)}">
      <span class="tsr-x-no">${String(i + 1).padStart(2, "0")}</span>
      <span class="tsr-x-bar${best ? " tsr-n-shine" : ""}">
        <span class="tsr-x-ico">${iconSVG(g.icon)}</span>
        <span class="tsr-x-txt"><b>${escapeHTML(g.name)}</b>${detail || g.ref ? `<small>${escapeHTML(detail)}${refHTML(g, detail)}</small>` : ""}</span>
        <span class="tsr-x-val">${value}</span>
        <span class="tsr-x-qty">×${g.qty}</span>
      </span>
    </li>`;
  }).join("");
  return `<div class="tsr-n-bg tsr-x-bg"><i class="tsr-x-dots"></i><i class="tsr-x-shard s1"></i><i class="tsr-x-shard s2"></i><i class="tsr-x-shard s3"></i><i class="tsr-x-shard s4"></i></div>
    <header class="tsr-x-head">
      <h1 class="tsr-x-title">${ransomHTML(d.empty ? "NADA" : "TESOURO", seed)}</h1>
      <p class="tsr-x-kicker"><span>${escapeHTML(d.kicker)}</span></p>
    </header>
    <section class="tsr-x-money">
      <h2 class="tsr-x-h">Recompensas</h2>
      ${coins ? `<ol class="tsr-x-coins">${coins}</ol>` : `<p class="tsr-n-none">Nenhuma moeda.</p>`}
    </section>
    <div class="tsr-x-total">
      <span class="tsr-x-burst">${burstSVG(seed + 400, { spikes: 15, inner: 0.7, jag: 0.22 })}</span>
      <span class="tsr-x-burst is-in">${burstSVG(seed + 401, { spikes: 13, inner: 0.76, jag: 0.18 })}</span>
      <span class="tsr-x-total-txt">
        <span class="tsr-x-total-lbl">Valor conhecido</span>
        <span class="tsr-x-total-num">${countHTML(d.total, still)}<em>T$</em></span>
        <span class="tsr-x-mode">${escapeHTML(d.mode)}</span>
      </span>
    </div>
    <section class="tsr-x-spot tsr-r-${s.rarity}${s.item ? " tsr-n-shine" : ""}">
      <span class="tsr-x-spot-tag">${s.item ? "Destaque" : escapeHTML(s.tag)}</span>
      <span class="tsr-n-spot-art tsr-x-spot-art">${iconSVG(s.icon)}</span>
      <div class="tsr-x-spot-txt">
        ${s.item ? `<p class="tsr-x-spot-rar">${escapeHTML(s.tag)}</p>` : ""}
        <h2 class="tsr-x-spot-name">${escapeHTML(s.name)}</h2>
        ${s.detail ? `<p class="tsr-x-spot-detail">${escapeHTML(s.detail)}</p>` : ""}
      </div>
    </section>
    <section class="tsr-x-loot">
      <h2 class="tsr-x-h">Espólios${n ? ` <small>${n}</small>` : ""}</h2>
      ${n ? `<ol class="tsr-x-list${n > 8 ? " is-two" : ""}${n > 16 ? " is-compact" : ""}">${rows}</ol>` : `<p class="tsr-n-none">${escapeHTML(d.noLoot)}</p>`}
    </section>`;
}

/**
 * The result on an ink screen with the money and the loot in order.
 * @param {object} t
 * @param {"faixas"|"respingos"|"rebelde"} layout
 * @param {object} [o]
 * @param {boolean} [o.host]   "Fechar para todos"
 * @param {boolean} [o.still]  numbers already in place (no count-up): no effects, and the look window's preview
 */
export function neatHTML(t, layout, { host = false, still = false } = {}) {
  const seed = seedOf(t.id);
  const d = lootData(t);
  const body = layout === "respingos" ? respingosHTML(d, seed, still) : layout === "rebelde" ? rebeldeHTML(d, seed, still) : faixasHTML(d, seed, still);
  return `<div class="tsr-neat tsr-n-${layout === "respingos" || layout === "rebelde" ? layout : "faixas"}" data-rank="${RARITY_RANK[d.spot.rarity] ?? 0}">
    ${body}
    <footer class="tsr-n-foot"><p class="tsr-n-meta">${escapeHTML(d.meta)}</p>${continueHTML(host)}</footer>
  </div>`;
}

/* ---------------- entrances and extra ink (Aparência > Entrada, Efeitos intensos) ---------------- */

/** The overlay that brings the result in. */
function entranceHTML(kind, seed) {
  if ( kind === "explosao" ) return `<div class="tsr-wipe">${splashSVG(seed + 51, { fingers: 14, reach: 0.9, drops: 30 })}</div>`;
  if ( kind === "corte" ) return `<div class="tsr-entry tsr-entry-corte"><i class="c1"></i><i class="c2"></i><i class="c3"></i><i class="flash"></i></div>`;
  if ( kind === "pincelada" ) {
    return `<div class="tsr-entry tsr-entry-pincelada">
      <i class="p1">${brushSVG(seed + 61, { w: 1000, h: 300, dry: 0.3, bristles: 22, spatter: 14, arc: 0.04 })}</i>
      <i class="p2">${brushSVG(seed + 62, { w: 1000, h: 120, dry: 0.4, bristles: 12, spatter: 8, arc: 0.05 })}</i>
    </div>`;
  }
  if ( kind === "gotas" ) {
    const R = rng(seed + 63);
    const spots = [[18, 30], [52, 22], [84, 34], [30, 70], [66, 64], [92, 78], [8, 86], [48, 50]];
    const drops = spots.map(([x, y], i) => {
      const style = `--x:${x + (R() - 0.5) * 10}%;--y:${y + (R() - 0.5) * 10}%;--w:${Math.round(62 + R() * 30)}cqh;--d:${Math.round(i * 45 + R() * 60)}ms`;
      return `<i class="g${i % 3 === 1 ? " is-red" : ""}" style="${style}">${splashSVG(seed + 70 + i, { fingers: 9, reach: 0.7, drops: 12, holes: 1 })}</i>`;
    }).join("");
    return `<div class="tsr-entry tsr-entry-gotas">${drops}</div>`;
  }
  return "";
}

/** Ink running down from the top edge (Efeitos intensos). */
function dripsHTML(seed) {
  const R = rng(seed + 90);
  const drips = Array.from({ length: 15 }, (_, i) => {
    const x = (i + 0.2 + R() * 0.6) * (100 / 15);
    return `<i style="--x:${x.toFixed(1)}%;--w:${(0.5 + R() * 1.1).toFixed(2)}cqh;--h:${Math.round(5 + R() * R() * 34)}cqh;--d:${Math.round(450 + R() * 1100)}ms"></i>`;
  }).join("");
  const el = document.createElement("div");
  el.className = "tsr-drips";
  el.innerHTML = drips;
  return el;
}

/* ------------------------------------------------------------------ */
/*  Lifecycle                                                          */
/* ------------------------------------------------------------------ */

function schedule(state, ms, fn) {
  const id = setTimeout(() => {
    if ( !state.done ) fn();
  }, ms);
  state.timers.push(id);
  return id;
}

function clearAll(state) {
  state.timers.forEach(clearTimeout);
  state.intervals.forEach(clearInterval);
  state.timers = [];
  state.intervals = [];
}

export const isShowing = () => !!current;
export const currentId = () => current?.id ?? null;

/**
 * Show a treasure on this screen. Resolves when it closes.
 * @param {object} t                   the treasure (generator.mjs)
 * @param {object} [opts]
 * @param {boolean} [opts.host]        the GM who revealed it: "Fechar para todos"
 * @param {Function} [opts.onClose]    called once when this screen closes (by the button, Esc or remotely)
 * @param {boolean} [opts.skipDice]    straight to the result
 * @param {object} [opts.vars]         CSS variables for this screen only (the look window's preview)
 * @param {object} [opts.look]         a look (theme.mjs) instead of the saved one: layout and effects (the preview)
 */
export function playTreasure(t, opts = {}) {
  closeTreasure(null, { instant: true });
  const look = normLook(opts.look ?? getLook());
  const family = familyOf(look.layout);
  const tidy = family === "quadro";
  const neat = family === "tinta";
  const seed = seedOf(t.id);
  const reduced = reducedMotion();
  const still = reduced || look.efeitos === "nenhum";
  const intense = !still && look.efeitos === "intensos";
  const quick = quickMode() || reduced || !!opts.skipDice;
  const root = document.createElement("div");
  root.id = ROOT_ID;
  root.className = `tsr-screen tsr-phase-dice tsr-layout-${look.layout} tsr-fx-${look.efeitos}${tidy ? " is-tidy" : ""}${neat ? " is-neat" : ""}${reduced ? " tsr-reduced" : ""}${isEmpty(t) ? " is-empty" : ""}`;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Tesouro");
  const groups = Math.max(1, displayGroups(t).filter(g => g.kind !== "moedas").length);
  const step = tidy ? (groups > 10 ? 45 : groups > 5 ? 60 : 80)
    : neat ? (groups > 10 ? 55 : groups > 5 ? 75 : 100)
    : (groups > 10 ? 70 : groups > 5 ? 90 : 120);
  root.style.setProperty("--t0", still ? "0ms" : `${tidy ? TIDY.t0 : neat ? NEAT.t0 : PILLS_T0}ms`);
  root.style.setProperty("--step", still ? "0ms" : `${step}ms`);
  root.style.setProperty("--n", String(groups));
  for ( const [k, v] of Object.entries(opts.vars ?? {}) ) root.style.setProperty(k, v);
  const host = !!opts.host;
  const result = tidy ? tidyHTML(t, look.layout, { host, still }) : neat ? neatHTML(t, look.layout, { host, still }) : resultHTML(t, seed, host, still);
  root.innerHTML = `${INK_DEFS}
    <div class="tsr-veil"></div>
    <div class="tsr-stage tsr-dice-stage">${diceHTML(t, seed)}</div>
    ${reduced ? "" : entranceHTML(entranceOf(look), seed)}
    <div class="tsr-stage tsr-result-stage">${result}</div>
    <p class="tsr-hint">Clique para pular</p>`;
  // Intensos: ink runs down from the top, behind the content (after the paper, when there is one).
  if ( intense ) {
    const stage = root.querySelector(".tsr-result-stage");
    const paper = stage.querySelector(".tsr-bg, .tsr-n-bg");
    if ( paper ) paper.after(dripsHTML(seed));
    else stage.prepend(dripsHTML(seed));
  }
  document.body.append(root);

  const state = {
    id: t.id, t, root, host, onClose: opts.onClose ?? null, onResult: opts.onResult ?? null, quick, reduced,
    look, family, tidy, neat, still, intense, seed, timers: [], intervals: [], anims: [], phase: "dice", done: false, resolve: null
  };
  current = state;
  const done = new Promise(resolve => { state.resolve = resolve; });

  root.addEventListener("click", ev => {
    if ( ev.target.closest("[data-tsr=continue]") ) return finish(state, true);
    if ( state.phase === "dice" ) showResult(state);
  });
  state.onKey = ev => {
    if ( !["Escape", "Enter", " "].includes(ev.key) ) return;
    ev.preventDefault();
    ev.stopPropagation();
    if ( state.phase === "dice" ) showResult(state);
    else if ( state.phase === "result" ) finish(state, true);
  };
  document.addEventListener("keydown", state.onKey, true);

  requestAnimationFrame(() => {
    root.classList.add("is-in");
    if ( quick ) quickDice(state);
    else throwDice(state);
  });
  return done;
}

/** Close the screen (this client). `id` null closes whatever is open. */
export function closeTreasure(id = null, { instant = false } = {}) {
  if ( !current || (id && current.id !== id) ) return;
  const state = current;
  current = null;
  state.done = true;
  clearAll(state);
  state.anims.forEach(a => { try { a.cancel(); } catch { /* gone */ } });
  document.removeEventListener("keydown", state.onKey, true);
  state.root.removeAttribute("id");
  if ( instant ) state.root.remove();
  else {
    state.root.classList.add("is-out");
    setTimeout(() => state.root.remove(), 420);
  }
  state.resolve?.();
}

function finish(state, byUser) {
  if ( state.done ) return;
  const cb = state.onClose;
  closeTreasure(state.id);
  if ( byUser && cb ) {
    try {
      cb();
    } catch ( err ) {
      console.error(`${MODULE_ID} |`, err);
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Phase 1: dice                                                      */
/* ------------------------------------------------------------------ */

function randomFace(kind) {
  return kind === "tens" ? String(Math.floor(Math.random() * 10) * 10).padStart(2, "0") : String(Math.floor(Math.random() * 10));
}

function land(el) {
  el.querySelector(".tsr-die-face").textContent = el.dataset.final;
  el.classList.add("is-landed");
}

function throwDice(state) {
  const dice = [...state.root.querySelectorAll(".tsr-die")];
  const vh = window.innerHeight;
  let last = 0;
  dice.forEach((el, i) => {
    const body = el.querySelector(".tsr-die-body");
    const face = el.querySelector(".tsr-die-face");
    const rect = el.getBoundingClientRect();
    const dx = -(rect.left + rect.width + 60 + Math.random() * 220);
    const dy = vh * (0.2 + Math.random() * 0.12);
    const apex = vh * (0.22 + Math.random() * 0.12);
    const r0 = -(560 + Math.random() * 420);
    const rf = (Math.random() - 0.5) * 26;
    const dur = 1200 + Math.random() * 220;
    const delay = 120 + i * 105;
    const anim = body.animate([
      { transform: `translate(${dx}px, ${dy}px) rotate(${r0}deg) scale(.8)`, easing: "cubic-bezier(.15,.55,.35,1)" },
      { offset: 0.36, transform: `translate(${dx * 0.42}px, ${-apex}px) rotate(${r0 * 0.5}deg) scale(1.1)`, easing: "cubic-bezier(.55,0,.95,.45)" },
      { offset: 0.62, transform: `translate(${dx * 0.1}px, 0px) rotate(${r0 * 0.16}deg) scale(1)`, easing: "cubic-bezier(.2,.7,.4,1)" },
      { offset: 0.76, transform: `translate(${dx * 0.035}px, -46px) rotate(${rf - 28}deg) scale(1.02)`, easing: "cubic-bezier(.6,0,.9,.5)" },
      { offset: 0.88, transform: `translate(0px, 0px) rotate(${rf - 6}deg) scale(1)`, easing: "ease-out" },
      { offset: 0.94, transform: `translate(0px, -8px) rotate(${rf - 2}deg) scale(1)`, easing: "ease-in" },
      { transform: `translate(0px, 0px) rotate(${rf}deg) scale(1)` }
    ], { duration: dur, delay, fill: "both" });
    state.anims.push(anim);
    // Faces spin while the die is in the air.
    schedule(state, delay, () => {
      const id = setInterval(() => { face.textContent = randomFace(el.dataset.kind); }, 55);
      state.intervals.push(id);
      schedule(state, dur * 0.88, () => {
        clearInterval(id);
        land(el);
      });
    });
    schedule(state, delay + dur * 0.62, () => sfx.clack(1));
    schedule(state, delay + dur * 0.88, () => sfx.clack(0.45));
    last = Math.max(last, delay + dur);
  });
  schedule(state, last + 100, () => showLabels(state));
}

function quickDice(state) {
  for ( const el of state.root.querySelectorAll(".tsr-die") ) land(el);
  state.root.classList.add("is-quick");
  schedule(state, 60, () => showLabels(state, true));
}

function showLabels(state, quick = false) {
  const groups = [...state.root.querySelectorAll(".tsr-dgroup")];
  groups.forEach((g, i) => schedule(state, i * (quick ? 60 : 160), () => {
    g.classList.add("is-labeled");
    if ( !quick ) sfx.thud();
  }));
  const hold = quick ? 650 : 1150 + groups.length * 160;
  schedule(state, hold, () => showResult(state));
}

/* ------------------------------------------------------------------ */
/*  Phase 2: result                                                    */
/* ------------------------------------------------------------------ */

function showResult(state) {
  if ( state.phase !== "dice" || state.done ) return;
  state.phase = "result";
  clearAll(state);
  for ( const a of state.anims ) { try { a.finish(); } catch { /* ok */ } }
  for ( const el of state.root.querySelectorAll(".tsr-die") ) land(el);
  const root = state.root;
  root.classList.remove("tsr-phase-dice");
  root.classList.add("tsr-phase-result");
  sfx.splat();
  if ( state.onResult ) {
    try {
      state.onResult();
    } catch ( err ) {
      console.error(`${MODULE_ID} |`, err);
    }
  }
  const fx = state.look.efeitos;
  const still = state.still;
  const intense = state.intense;
  const sparks = !state.reduced && lively(fx);
  if ( sparks && state.family === "manchas" ) flingDrops(root, intense ? 40 : 26);
  if ( intense ) schedule(state, 120, () => shake(state, 1));

  const t0 = parseFloat(root.style.getPropertyValue("--t0")) || 0;
  const step = parseFloat(root.style.getPropertyValue("--step")) || 0;
  // The money counts up, one number after the other (a still screen has them in place already).
  if ( !still ) {
    const c = state.tidy ? TIDY : state.neat ? NEAT : { count0: STATS_T0 + 120, countStep: STATS_STEP, countDur: 750 };
    const counts = [...root.querySelectorAll(".tsr-result-stage .tsr-count")];
    counts.forEach((el, i) => countUp(state, el, Number(el.dataset.to) || 0, c.count0 + i * c.countStep, c.countDur));
    // Intensos: coins rain while the numbers count.
    if ( intense && counts.some(el => Number(el.dataset.to) > 0) ) coinRain(state, c.count0, c.countDur + (counts.length - 1) * c.countStep);
  }
  // The best thing: a fanfare (or a chime) and, with full effects, sparks.
  const spot = state.tidy ? root.querySelector(".tsr-tidy") : state.neat ? root.querySelector(".tsr-neat") : root.querySelector(".tsr-spot");
  if ( spot ) {
    const rank = Number(spot.dataset.rank) || 0;
    const art = state.tidy ? root.querySelector(".tsr-t-spot .tsr-t-icon, .is-best .tsr-t-icon")
      : state.neat ? root.querySelector(".tsr-n-spot-art") ?? spot
      : spot.querySelector(".tsr-spot-art") ?? spot;
    schedule(state, still ? 0 : state.tidy ? t0 + 150 : state.neat ? NEAT.spot : SPOT_T0 + 250, () => {
      if ( rank >= 4 ) sfx.fanfare(rank);
      else sfx.chime(0, rank);
      if ( sparks && art ) burst(art, Math.max(rank, 3) + (intense ? 2 : 0));
      if ( intense && rank >= 5 ) shake(state, 0.6);
    });
  }
  // The spoils, one chime each (a still screen plays only the one above); Intensos: an ink splat each.
  const items = [...root.querySelectorAll(".tsr-pill, .tsr-t-item, .tsr-t-card, .tsr-n-item")];
  if ( !still ) {
    items.forEach((el, i) => schedule(state, t0 + i * step + 100, () => {
      sfx.chime(i + 1, Number(el.dataset.rank) || 0);
      if ( intense ) splatAt(state, el, i);
    }));
  }
  schedule(state, t0 + items.length * step + 300, () => root.querySelector(".tsr-continue")?.focus({ preventScroll: true }));
}

/** The result shakes on impact (Efeitos intensos). */
function shake(state, strength = 1) {
  const stage = state.root.querySelector(".tsr-result-stage");
  if ( !stage?.animate ) return;
  const a = Math.max(5, window.innerHeight * 0.011) * strength;
  const k = [[0, 0], [-1, 0.6], [0.9, -0.8], [-0.7, 0.9], [0.6, -0.4], [-0.3, 0.3], [0, 0]];
  state.anims.push(stage.animate(k.map(([x, y], i) => ({
    transform: `translate(${(x * a).toFixed(1)}px, ${(y * a).toFixed(1)}px) scale(${i && i < k.length - 1 ? 1.012 : 1})`
  })), { duration: 380 + 120 * strength, easing: "ease-out" }));
  sfx.thud();
}

/** Coins falling over the screen while the money counts (Efeitos intensos). */
function coinRain(state, delay, dur) {
  schedule(state, delay, () => {
    const layer = document.createElement("div");
    layer.className = "tsr-coinrain";
    state.root.append(layer);
    const w = window.innerWidth, h = window.innerHeight;
    const n = Math.min(42, 18 + Math.round(dur / 60));
    for ( let i = 0; i < n; i++ ) {
      const c = document.createElement("i");
      c.className = "tsr-coin-drop";
      const size = Math.max(10, h * (0.018 + Math.random() * 0.018));
      c.style.cssText = `left:${(Math.random() * w).toFixed(0)}px;width:${size.toFixed(0)}px;height:${size.toFixed(0)}px`;
      layer.append(c);
      const spin = 2 + Math.floor(Math.random() * 4);
      c.animate([
        { transform: `translateY(${-size * 2}px) rotate(0deg) scaleX(1)`, opacity: 1 },
        { transform: `translateY(${(h * 0.55).toFixed(0)}px) rotate(${spin * 90}deg) scaleX(0.25)`, opacity: 1, offset: 0.5 },
        { transform: `translateY(${(h + size * 2).toFixed(0)}px) rotate(${spin * 180}deg) scaleX(1)`, opacity: 0.9 }
      ], { duration: 900 + Math.random() * 700, delay: Math.random() * Math.max(200, dur), easing: "cubic-bezier(.45,0,.8,.6)", fill: "both" });
    }
    setTimeout(() => layer.remove(), dur + 1900);
  });
}

/** An ink splat that pops behind a reward as it lands (Efeitos intensos). */
function splatAt(state, el, i) {
  const r = el.getBoundingClientRect();
  if ( !r.width ) return;
  const blot = getComputedStyle(el).getPropertyValue("--blot").trim();
  const s = document.createElement("span");
  s.className = "tsr-splat";
  const size = Math.min(Math.max(r.height * 2.6, 60), window.innerHeight * 0.22);
  s.style.cssText = `left:${(r.left + Math.min(r.width * 0.15, size * 0.5)).toFixed(0)}px;top:${(r.top + r.height / 2).toFixed(0)}px;width:${size.toFixed(0)}px;color:${blot || "var(--tsr-red)"}`;
  s.innerHTML = splashSVG(state.seed + 500 + i, { fingers: 9, reach: 0.7, drops: 12, holes: 0 });
  state.root.append(s);
  s.animate([
    { transform: "translate(-50%, -50%) scale(0.15) rotate(-30deg)", opacity: 0.95 },
    { transform: "translate(-50%, -50%) scale(1) rotate(0deg)", opacity: 0.85, offset: 0.35 },
    { transform: "translate(-50%, -50%) scale(1.08) rotate(4deg)", opacity: 0 }
  ], { duration: 650, easing: "cubic-bezier(.2,.9,.3,1)", fill: "forwards" });
  setTimeout(() => s.remove(), 700);
}

function countUp(state, el, to, delay, dur) {
  schedule(state, delay, () => {
    const start = performance.now();
    let lastPing = 0;
    const tick = now => {
      if ( state.done ) return;
      const k = Math.min(1, (now - start) / dur);
      const e = 1 - (1 - k) ** 3;
      el.textContent = fmt(Math.round(to * e * 10) / 10);
      if ( now - lastPing > 85 && k < 1 ) {
        lastPing = now;
        sfx.coin();
      }
      if ( k < 1 ) requestAnimationFrame(tick);
      else el.classList.add("is-done");
    };
    requestAnimationFrame(tick);
  });
}

/** Black droplets flung from the middle when the splash lands. */
function flingDrops(root, count = 26) {
  const layer = document.createElement("div");
  layer.className = "tsr-flecks";
  root.append(layer);
  const cx = window.innerWidth * 0.74, cy = window.innerHeight * 0.42;
  for ( let i = 0; i < count; i++ ) {
    const s = document.createElement("span");
    s.className = `tsr-fleck ${i % 5 === 0 ? "is-red" : ""}`;
    const size = 4 + Math.random() * 14;
    s.style.cssText = `left:${cx}px;top:${cy}px;width:${size * (1 + Math.random())}px;height:${size}px`;
    layer.append(s);
    const a = Math.random() * Math.PI * 2;
    const d = 180 + Math.random() * Math.max(window.innerWidth, window.innerHeight) * 0.55;
    s.animate([
      { transform: `translate(-50%,-50%) rotate(${(a * 180) / Math.PI}deg) scale(.4)`, opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) rotate(${(a * 180) / Math.PI}deg) scale(1)`, opacity: 1, offset: 0.7 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * d * 1.05}px), calc(-50% + ${Math.sin(a) * d * 1.05}px)) rotate(${(a * 180) / Math.PI}deg) scale(.9)`, opacity: 0 }
    ], { duration: 650 + Math.random() * 500, easing: "cubic-bezier(.1,.8,.3,1)", fill: "forwards" });
  }
  setTimeout(() => layer.remove(), 1400);
}

/** Gold sparks out of an element (the spotlight art). */
function burst(el, rank) {
  const r = el.getBoundingClientRect();
  const layer = document.createElement("div");
  layer.className = "tsr-flecks";
  el.closest(".tsr-screen")?.append(layer);
  const n = rank >= 7 ? 44 : rank >= 5 ? 32 : 18;
  for ( let i = 0; i < n; i++ ) {
    const s = document.createElement("span");
    s.className = `tsr-spark ${i % 4 === 0 ? "is-red" : ""}`;
    const size = 3 + Math.random() * 6;
    s.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;width:${size}px;height:${size}px`;
    layer.append(s);
    const a = Math.random() * Math.PI * 2;
    const d = r.width * 0.35 + Math.random() * r.width * 0.9;
    s.animate([
      { transform: "translate(-50%,-50%) scale(1)", opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(0)`, opacity: 0 }
    ], { duration: 700 + Math.random() * 600, easing: "cubic-bezier(.1,.9,.3,1)", fill: "forwards" });
  }
  setTimeout(() => layer.remove(), 1500);
}

/* ------------------------------------------------------------------ */
/*  Player prompt ("O mestre pede que você role o tesouro")            */
/* ------------------------------------------------------------------ */

let promptState = null;

/**
 * Ask this player to roll. `onRoll` must return a Promise (the query to the GM); `onDismiss` when they say no.
 */
export function showPrompt({ requestId, nd, mode, title, gmName }, { onRoll, onDismiss } = {}) {
  hidePrompt();
  const seed = seedOf(requestId);
  const look = getLook();
  const tidy = familyOf(look.layout) === "quadro";
  const rebel = look.layout === "rebelde";
  const root = document.createElement("div");
  root.id = PROMPT_ID;
  root.className = `tsr-screen tsr-prompt tsr-layout-${look.layout} tsr-fx-${look.efeitos}${tidy ? " is-tidy" : ""}`;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Rolar o tesouro");
  const sub = [`ND ${nd}`, MODES[mode]?.label, title].filter(Boolean).join(" · ");
  root.innerHTML = rebel ? `
    <div class="tsr-veil"></div>
    <div class="tsr-x-pshards"><i class="a"></i><i class="b"></i></div>
    <div class="tsr-x-prompt">
      <p class="tsr-x-pkicker">${escapeHTML(gmName || "O mestre")} pede que você role</p>
      <h2 class="tsr-x-title">${ransomHTML("O TESOURO!", seed)}</h2>
      <p class="tsr-x-psub">${escapeHTML(sub)}</p>
      <button type="button" class="tsr-x-roll" data-tsr="roll"><span class="tsr-roll-die">${D10_SVG}</span> Rolar os dados</button>
      <button type="button" class="tsr-later" data-tsr="later">Agora não</button>
    </div>` : tidy ? `
    <div class="tsr-veil"></div>
    <div class="tsr-t-prompt">
      <p class="tsr-t-kicker">${escapeHTML(gmName || "O mestre")} pede que você role</p>
      <h2 class="tsr-t-title">O tesouro!</h2>
      <p class="tsr-t-prompt-sub">${escapeHTML(sub)}</p>
      <button type="button" class="tsr-t-roll" data-tsr="roll"><span class="tsr-roll-die">${D10_SVG}</span> Rolar os dados</button>
      <button type="button" class="tsr-later" data-tsr="later">Agora não</button>
    </div>` : `${INK_DEFS}
    <div class="tsr-veil"></div>
    <div class="tsr-ink tsr-ink-red">${splashSVG(seed + 2, { fingers: 9, reach: 1, drops: 18 })}</div>
    <div class="tsr-ink tsr-ink-black">${splashSVG(seed + 3, { fingers: 12, reach: 0.8, drops: 24, holes: 4 })}</div>
    <div class="tsr-prompt-box">
      <p class="tsr-kicker">${escapeHTML(gmName || "O mestre")} pede que você role</p>
      <h2 class="tsr-prompt-title">O TESOURO!</h2>
      <p class="tsr-prompt-sub">${escapeHTML(sub)}</p>
      <button type="button" class="tsr-roll-btn" data-tsr="roll">
        <span class="tsr-continue-brush">${brushSVG(seed + 5, { w: 600, h: 110, dry: 0.3, bristles: 11 })}</span>
        <span class="tsr-continue-text"><span class="tsr-roll-die">${D10_SVG}</span> Rolar os dados</span>
      </button>
      <button type="button" class="tsr-later" data-tsr="later">Agora não</button>
    </div>`;
  document.body.append(root);
  requestAnimationFrame(() => root.classList.add("is-in"));
  promptState = { requestId, root };
  root.addEventListener("click", async ev => {
    const btn = ev.target.closest("[data-tsr]");
    if ( !btn ) return;
    if ( btn.dataset.tsr === "later" ) {
      hidePrompt(requestId);
      onDismiss?.();
      return;
    }
    if ( btn.disabled ) return;
    btn.disabled = true;
    root.classList.add("is-rolling");
    try {
      await onRoll?.();
      hidePrompt(requestId);
    } catch ( err ) {
      btn.disabled = false;
      root.classList.remove("is-rolling");
      console.error(`${MODULE_ID} |`, err);
      globalThis.ui?.notifications?.warn(`Tesorito: ${err?.message ?? err}`);
    }
  });
  root.querySelector("[data-tsr=roll]")?.focus({ preventScroll: true });
}

export function hidePrompt(requestId = null) {
  if ( !promptState || (requestId && promptState.requestId !== requestId) ) return;
  const { root } = promptState;
  promptState = null;
  root.removeAttribute("id");
  root.classList.add("is-out");
  setTimeout(() => root.remove(), 380);
}
