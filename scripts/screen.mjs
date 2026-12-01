/**
 * Tesorito: the full-screen show. Two phases:
 *   1. dice: the percentile d10s of each column roll are thrown in, bounce and land on the result
 *      (the faces are the real ones of the treasure), then the table row of each roll shows;
 *   2. result: an ink splash takes the screen, the title slams in, the loot comes in on brush strokes,
 *      the known value counts up and the best item gets the spotlight.
 * The same treasure object plays on every client (it comes from the GM through the socket).
 */
import { COINS, COLUMNS, MODES, MODULE_ID, RARITY_RANK, escapeHTML, fmt } from "./constants.mjs";
import { allEntries, bestEntry, coinTotals, displayGroups, isEmpty, totalValue } from "./generator.mjs";
import { percentileFaces } from "./dice.mjs";
import { D10_SVG, INK_DEFS, brushSVG, iconSVG, splashSVG } from "./ink.mjs";
import { getLook, normLook } from "./theme.mjs";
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
  const tidy = look.layout !== "manchas";
  const seed = seedOf(t.id);
  const reduced = reducedMotion();
  const still = reduced || look.efeitos === "nenhum";
  const quick = quickMode() || reduced || !!opts.skipDice;
  const root = document.createElement("div");
  root.id = ROOT_ID;
  root.className = `tsr-screen tsr-phase-dice tsr-layout-${look.layout} tsr-fx-${look.efeitos}${tidy ? " is-tidy" : ""}${reduced ? " tsr-reduced" : ""}${isEmpty(t) ? " is-empty" : ""}`;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Tesouro");
  const groups = Math.max(1, displayGroups(t).filter(g => g.kind !== "moedas").length);
  const step = tidy ? (groups > 10 ? 45 : groups > 5 ? 60 : 80) : (groups > 10 ? 70 : groups > 5 ? 90 : 120);
  root.style.setProperty("--t0", still ? "0ms" : `${tidy ? TIDY.t0 : PILLS_T0}ms`);
  root.style.setProperty("--step", still ? "0ms" : `${step}ms`);
  root.style.setProperty("--n", String(groups));
  for ( const [k, v] of Object.entries(opts.vars ?? {}) ) root.style.setProperty(k, v);
  const result = tidy ? tidyHTML(t, look.layout, { host: !!opts.host, still }) : resultHTML(t, seed, !!opts.host, still);
  root.innerHTML = `${INK_DEFS}
    <div class="tsr-veil"></div>
    <div class="tsr-stage tsr-dice-stage">${diceHTML(t, seed)}</div>
    ${tidy ? "" : `<div class="tsr-wipe">${splashSVG(seed + 51, { fingers: 14, reach: 0.9, drops: 30 })}</div>`}
    <div class="tsr-stage tsr-result-stage">${result}</div>
    <p class="tsr-hint">Clique para pular</p>`;
  document.body.append(root);

  const state = {
    id: t.id, t, root, host: !!opts.host, onClose: opts.onClose ?? null, onResult: opts.onResult ?? null, quick, reduced,
    look, tidy, still, timers: [], intervals: [], anims: [], phase: "dice", done: false, resolve: null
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
  const sparks = !state.reduced && fx === "completos";
  if ( sparks && !state.tidy ) flingDrops(root);

  const t0 = parseFloat(root.style.getPropertyValue("--t0")) || 0;
  const step = parseFloat(root.style.getPropertyValue("--step")) || 0;
  // The money counts up, one number after the other (a still screen has them in place already).
  if ( !still ) {
    const c = state.tidy ? TIDY : { count0: STATS_T0 + 120, countStep: STATS_STEP, countDur: 750 };
    [...root.querySelectorAll(".tsr-result-stage .tsr-count")].forEach((el, i) => {
      countUp(state, el, Number(el.dataset.to) || 0, c.count0 + i * c.countStep, c.countDur);
    });
  }
  // The best thing: a fanfare (or a chime) and, with full effects, sparks.
  const spot = state.tidy ? root.querySelector(".tsr-tidy") : root.querySelector(".tsr-spot");
  if ( spot ) {
    const rank = Number(spot.dataset.rank) || 0;
    const art = state.tidy ? root.querySelector(".tsr-t-spot .tsr-t-icon, .is-best .tsr-t-icon") : spot.querySelector(".tsr-spot-art") ?? spot;
    schedule(state, still ? 0 : state.tidy ? t0 + 150 : SPOT_T0 + 250, () => {
      if ( rank >= 4 ) sfx.fanfare(rank);
      else sfx.chime(0, rank);
      if ( sparks && art ) burst(art, Math.max(rank, 3));
    });
  }
  // The spoils, one chime each (a still screen plays only the one above).
  const items = [...root.querySelectorAll(".tsr-pill, .tsr-t-item, .tsr-t-card")];
  if ( !still ) items.forEach((el, i) => schedule(state, t0 + i * step + 100, () => sfx.chime(i + 1, Number(el.dataset.rank) || 0)));
  schedule(state, t0 + items.length * step + 300, () => root.querySelector(".tsr-continue")?.focus({ preventScroll: true }));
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
function flingDrops(root) {
  const layer = document.createElement("div");
  layer.className = "tsr-flecks";
  root.append(layer);
  const cx = window.innerWidth * 0.74, cy = window.innerHeight * 0.42;
  for ( let i = 0; i < 26; i++ ) {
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
  const tidy = look.layout !== "manchas";
  const root = document.createElement("div");
  root.id = PROMPT_ID;
  root.className = `tsr-screen tsr-prompt tsr-layout-${look.layout} tsr-fx-${look.efeitos}${tidy ? " is-tidy" : ""}`;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Rolar o tesouro");
  const sub = [`ND ${nd}`, MODES[mode]?.label, title].filter(Boolean).join(" · ");
  root.innerHTML = tidy ? `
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
