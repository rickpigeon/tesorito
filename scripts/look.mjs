/**
 * Tesorito: "Aparência" window (GM). Pick how the result is organized and how much it moves, how it comes in,
 * a ready palette or five colours of your own, the fonts and the size of the titles. The preview at the top follows every
 * change; "Ver na tela" plays a sample treasure on this screen only; "Salvar para todos" stores it in the
 * world setting, and every client restyles.
 * Plain ApplicationV2 (HTML built here, no Handlebars). Opens from the module settings or the GM window.
 */
import { MODULE_TITLE, RARITY_RANK, escapeHTML, rng } from "./constants.mjs";
import {
  COLOR_ROLES, CUSTOM, CUSTOM_FONTS_ID, EFFECTS, EMBEDDED_FONT, DEFAULT_BODY_FONT, ENTRANCES, FAMILIES, LAYOUTS, PALETTES, SCALE,
  customFonts, customFontsModule, defaultLook, entranceOf, familyOf, fontChoices, getLook, isHex, lively, lookWarnings, normLook, saveLook, themeVars, varsStyle
} from "./theme.mjs";
import { INK_DEFS, brushSVG, burstSVG, iconSVG, splashSVG } from "./ink.mjs";
import { bestEntry, displayGroups, generateTreasure } from "./generator.mjs";
import { neatHTML, playTreasure, tidyHTML } from "./screen.mjs";
import { guard, guardActions } from "./errors.mjs";

const { ApplicationV2 } = foundry.applications.api;
/* The virtual screen of the tidy previews (scaled down to the preview box). */
const PV_W = 960;
const PV_H = 540;

export class LookApp extends ApplicationV2 {
  constructor(options = {}) {
    super(options);
    this.draft = getLook();
  }

  /** Keeps the tidy preview scaled to its box when the window is resized. */
  #resize = null;

  /** The palette in use before the Rebelde layout switched to its own (given back when leaving it). */
  #paletteBeforeRebel = null;

  static DEFAULT_OPTIONS = {
    classes: ["tesorito-look"],
    window: { title: "Tesorito: aparência", icon: "fa-solid fa-palette", resizable: true },
    position: { width: 660, height: 820 },
    actions: guardActions({
      layout: LookApp.#onLayout,
      effects: LookApp.#onEffects,
      entry: LookApp.#onEntry,
      palette: LookApp.#onPalette,
      reset: LookApp.#onReset,
      preview: LookApp.#onPreview,
      save: LookApp.#onSave,
      fonts: LookApp.#onFonts,
      customFonts: LookApp.#onCustomFonts
    })
  };

  /** The open window, if any (registerMenu creates its own instance, so instances are looked up by class). */
  static #find() {
    return [...foundry.applications.instances.values()].find(a => a instanceof LookApp && a.rendered) ?? null;
  }

  static open() {
    if ( !game.user.isGM ) {
      ui.notifications.warn(`${MODULE_TITLE}: só o mestre muda a aparência.`);
      return null;
    }
    const existing = LookApp.#find();
    if ( existing ) {
      existing.bringToFront?.();
      return existing;
    }
    const app = new LookApp();
    app.render({ force: true });
    return app;
  }

  /** Re-render (keeping the draft), e.g. after fonts were added in Foundry's font settings. */
  static refresh() {
    const app = LookApp.#find();
    if ( app ) app.render();
  }

  /* ---------------- render ---------------- */

  async _renderHTML() {
    const L = this.draft;
    return `<div class="tsl" style="${escapeHTML(varsStyle(themeVars(L)))}">
      ${previewHTML(L)}
      <div class="tsl-body">
        <h3>Organização</h3>
        ${Object.values(FAMILIES).map(f => `<p class="tsl-family">${escapeHTML(f.label)}</p>
        <div class="tsl-layouts">${f.layouts.map(id => `
          <button type="button" class="tsl-lay${L.layout === id ? " is-on" : ""}" data-action="layout" data-layout="${id}" data-tooltip="${escapeHTML(LAYOUTS[id].hint)}" aria-pressed="${L.layout === id}">
            ${layoutArtHTML(id)}<b>${escapeHTML(LAYOUTS[id].label)}</b>
          </button>`).join("")}
        </div>`).join("")}
        <p class="tsl-hint tsl-lay-hint">${escapeHTML(LAYOUTS[L.layout].hint)}</p>
        <h3>Efeitos</h3>
        <div class="tsl-fx" role="group" aria-label="Efeitos">${Object.entries(EFFECTS).map(([id, x]) => `
          <button type="button" class="${L.efeitos === id ? "is-on" : ""}" data-action="effects" data-fx="${id}" aria-pressed="${L.efeitos === id}">${escapeHTML(x.label)}</button>`).join("")}
        </div>
        <p class="tsl-hint tsl-fx-hint">${escapeHTML(EFFECTS[L.efeitos].hint)} Os dados rolam do mesmo jeito; para eles aparecerem já parados, cada um escolhe "Animação dos dados: rápida" nas configurações do módulo.</p>
        <h3>Entrada do resultado</h3>
        ${entryHTML(L)}
        <h3>Paleta</h3>
        <div class="tsl-palettes">${Object.entries(PALETTES).map(([id, p]) => paletteHTML(id, p.label, p.hint, p.colors, L.paleta === id)).join("")}
          ${paletteHTML(CUSTOM, "Personalizada", "As cores que você escolher abaixo.", L.cores, L.paleta === CUSTOM)}</div>
        <h3>Cores</h3>
        <p class="tsl-hint">Mudar qualquer cor passa para a paleta Personalizada, a partir das cores atuais.</p>
        <div class="tsl-colors">${Object.entries(COLOR_ROLES).map(([role, r]) => `
          <label class="tsl-color">
            <input type="color" data-role="${role}" value="${L.cores[role]}">
            <span class="tsl-color-txt"><b>${escapeHTML(r.label)}</b><small>${escapeHTML(r.hint)}</small></span>
            <input type="text" class="tsl-hex" data-role="${role}" value="${L.cores[role]}" maxlength="7" spellcheck="false" aria-label="${escapeHTML(r.label)} (hexadecimal)">
          </label>`).join("")}
        </div>
        <ul class="tsl-warn">${warningsHTML(L)}</ul>
        <h3>Fontes</h3>
        <div class="tsl-fonts">
          <label class="tsl-font">
            <span>Títulos e números</span>
            <select data-font="titulo">${fontOptions(L.titulo, EMBEDDED_FONT, "Playfair Display (vem no módulo)")}</select>
            <span class="tsl-sample tsl-sample-display">Tesouro 12.345 T$</span>
          </label>
          <label class="tsl-font">
            <span>Textos</span>
            <select data-font="texto">${fontOptions(L.texto, DEFAULT_BODY_FONT, "Signika (a do Foundry)")}</select>
            <span class="tsl-sample tsl-sample-body">Espólios · rolado por Ana · d% 87</span>
          </label>
          <label class="tsl-font tsl-scale">
            <span>Tamanho dos títulos</span>
            <input type="range" data-scale min="${SCALE.min}" max="${SCALE.max}" step="${SCALE.step}" value="${L.escala}">
            <output>${L.escala}%</output>
          </label>
          <p class="tsl-hint tsl-font-hint">${fontHintHTML()}</p>
        </div>
      </div>
      <footer class="tsl-foot">
        <button type="button" data-action="reset" data-tooltip="Volta para Manchas, efeitos completos, entrada automática, a paleta Rubi e as fontes do módulo (salve para valer)"><i class="fa-solid fa-rotate-left"></i> Padrão</button>
        <button type="button" data-action="preview" data-tooltip="Um tesouro de exemplo com esta aparência, só na sua tela"><i class="fa-solid fa-eye"></i> Ver na tela</button>
        <button type="button" class="tsl-primary" data-action="save"><i class="fa-solid fa-floppy-disk"></i> Salvar para todos</button>
      </footer>
    </div>`;
  }

  _replaceHTML(result, content) {
    const scroll = content.querySelector(".tsl-body")?.scrollTop ?? 0;
    content.innerHTML = result;
    const body = content.querySelector(".tsl-body");
    if ( body ) body.scrollTop = scroll;
  }

  async _onRender(context, options) {
    await super._onRender?.(context, options);
    const root = this.element;
    // The tidy preview is a real panel on a virtual screen, scaled to fit its box.
    this.#resize?.disconnect();
    this.#resize = null;
    const pv = root.querySelector(".tsl-preview.is-tidy");
    if ( pv ) {
      const fit = () => {
        const s = Math.min(pv.clientWidth / PV_W, pv.clientHeight / PV_H);
        pv.style.setProperty("--pv-scale", String(s > 0 ? s : 0.5));
      };
      fit();
      if ( typeof ResizeObserver === "function" ) {
        this.#resize = new ResizeObserver(fit);
        this.#resize.observe(pv);
      }
    }
    for ( const el of root.querySelectorAll("input[type=color][data-role]") ) {
      el.addEventListener("input", guard(() => this.#setColor(el.dataset.role, el.value), "cor"));
    }
    for ( const el of root.querySelectorAll("input.tsl-hex") ) {
      el.addEventListener("change", guard(() => {
        let v = el.value.trim().toLowerCase();
        if ( /^[0-9a-f]{6}$/.test(v) ) v = `#${v}`;
        if ( /^#?[0-9a-f]{3}$/.test(v) ) v = `#${v.replace("#", "").split("").map(c => c + c).join("")}`;
        if ( !isHex(v) ) {
          el.value = this.draft.cores[el.dataset.role];
          ui.notifications.warn("Cor inválida: use o formato #rrggbb.");
          return;
        }
        this.#setColor(el.dataset.role, v);
      }, "cor"));
    }
    for ( const el of root.querySelectorAll("select[data-font]") ) {
      el.addEventListener("change", guard(() => {
        this.draft[el.dataset.font] = el.value;
        this.#update();
      }, "fonte"));
    }
    const range = root.querySelector("input[data-scale]");
    range?.addEventListener("input", guard(() => {
      this.draft.escala = Number(range.value);
      range.nextElementSibling.textContent = `${range.value}%`;
      this.#update();
    }, "tamanho"));
  }

  /** A colour changed: the look becomes "personalizada", starting from the colours on screen. */
  #setColor(role, value) {
    if ( !COLOR_ROLES[role] || !isHex(value) ) return;
    this.draft = normLook({ ...this.draft, paleta: CUSTOM, cores: { ...this.draft.cores, [role]: value.toLowerCase() } });
    this.#update();
  }

  /** Restyle in place (keeps the colour picker open while dragging). */
  #update() {
    const root = this.element?.querySelector(".tsl");
    if ( !root ) return;
    const L = this.draft;
    for ( const [k, v] of Object.entries(themeVars(L)) ) root.style.setProperty(k, v);
    for ( const el of root.querySelectorAll("[data-role]") ) {
      if ( el.value !== L.cores[el.dataset.role] && document.activeElement !== el ) el.value = L.cores[el.dataset.role];
    }
    for ( const b of root.querySelectorAll(".tsl-pal") ) b.classList.toggle("is-on", b.dataset.palette === L.paleta);
    const custom = root.querySelector(`.tsl-pal[data-palette="${CUSTOM}"]`);
    if ( custom ) for ( const [k, v] of Object.entries(swatchVars(L.cores)) ) custom.style.setProperty(k, v);
    const warn = root.querySelector(".tsl-warn");
    if ( warn ) warn.innerHTML = warningsHTML(L);
  }

  _onClose(options) {
    this.#resize?.disconnect();
    this.#resize = null;
    super._onClose?.(options);
  }

  /* ---------------- actions ---------------- */

  /**
   * Rebelde comes with its own palette: picking it switches to the Rebelde palette (unless the colours are the
   * GM's own), and leaving it gives the earlier palette back if Rebelde is still the one in use.
   */
  static async #onLayout(event, target) {
    const layout = target.dataset.layout;
    if ( !LAYOUTS[layout] || layout === this.draft.layout ) return;
    const next = { ...this.draft, layout };
    if ( layout === "rebelde" && this.draft.paleta !== CUSTOM && this.draft.paleta !== "rebelde" ) {
      this.#paletteBeforeRebel = this.draft.paleta;
      next.paleta = "rebelde";
    }
    else if ( this.draft.layout === "rebelde" && this.draft.paleta === "rebelde" ) {
      next.paleta = this.#paletteBeforeRebel ?? "rubi";
      this.#paletteBeforeRebel = null;
    }
    this.draft = normLook(next);
    this.render();
  }

  static async #onEffects(event, target) {
    if ( !EFFECTS[target.dataset.fx] ) return;
    this.draft = normLook({ ...this.draft, efeitos: target.dataset.fx });
    this.render();
  }

  static async #onEntry(event, target) {
    if ( !ENTRANCES[target.dataset.entry] ) return;
    this.draft = normLook({ ...this.draft, entrada: target.dataset.entry });
    this.render();
  }

  static async #onPalette(event, target) {
    const id = target.dataset.palette;
    if ( id === CUSTOM ) this.draft = normLook({ ...this.draft, paleta: CUSTOM });
    else if ( PALETTES[id] ) this.draft = normLook({ ...this.draft, paleta: id });
    this.render();
  }

  static async #onReset() {
    this.draft = defaultLook();
    this.#paletteBeforeRebel = null;
    this.render();
  }

  static async #onPreview() {
    playTreasure(sampleTreasure(), { vars: themeVars(this.draft), look: this.draft });
  }

  static async #onSave() {
    await saveLook(this.draft);
    ui.notifications.info(`${MODULE_TITLE}: aparência salva para todos.`);
    this.close();
  }

  static async #onFonts() {
    const FontConfig = foundry.applications.settings?.menus?.FontConfig;
    if ( !FontConfig ) throw new Error("Esta versão do Foundry não tem a janela de fontes.");
    new FontConfig().render({ force: true });
  }

  /** Open StarDust's Custom Fonts' own window (a FormApplication registered as a settings menu). */
  static async #onCustomFonts() {
    const mod = customFontsModule();
    if ( !mod ) throw new Error("O módulo Custom Fonts não está ativo neste mundo.");
    const menu = game.settings.menus?.get?.(`${CUSTOM_FONTS_ID}.fontSettings`);
    if ( typeof menu?.type !== "function" ) throw new Error(`Não achei a janela de fontes do ${mod.title}.`);
    new menu.type().render(true);
  }
}

/* ---------------- pieces ---------------- */

const swatchVars = c => ({ "--p-main": c.main, "--p-accent": c.accent, "--p-stroke": c.stroke, "--p-ink": c.ink, "--p-bg": c.bg });

function paletteHTML(id, label, hint, colors, on) {
  const seed = [...id].reduce((s, ch) => s + ch.charCodeAt(0), 0);
  return `<button type="button" class="tsl-pal${on ? " is-on" : ""}" data-action="palette" data-palette="${id}" data-tooltip="${escapeHTML(hint)}" aria-pressed="${on}" style="${escapeHTML(varsStyle(swatchVars(colors)))}">
    <span class="tsl-pal-art" aria-hidden="true">
      <span class="tsl-pal-stroke">${brushSVG(seed, { w: 400, h: 60, dry: 0.3, bristles: 8, spatter: 2 })}</span>
      <span class="tsl-pal-main">${splashSVG(seed + 1, { fingers: 9, reach: 0.6, drops: 6, holes: 0 })}</span>
      <span class="tsl-pal-ink">${splashSVG(seed + 2, { fingers: 7, reach: 0.5, drops: 4, holes: 0 })}</span>
      <span class="tsl-pal-accent"></span>
    </span>
    <b>${escapeHTML(label)}</b>
  </button>`;
}

/** The font list: the module's own font first, then the Custom Fonts ones (if that module is active), then Foundry's. */
function fontOptions(current, first, firstLabel) {
  const custom = customFonts().filter(n => n !== first);
  const core = fontChoices().filter(n => n !== first && !custom.includes(n));
  const opt = (value, label) => `<option value="${escapeHTML(value)}"${value === current ? " selected" : ""}>${escapeHTML(label)}</option>`;
  const group = (label, names) => !names.length ? "" : !label ? names.map(n => opt(n, n)).join("")
    : `<optgroup label="${escapeHTML(label)}">${names.map(n => opt(n, n)).join("")}</optgroup>`;
  const missing = current && current !== first && !custom.includes(current) && !core.includes(current) ? opt(current, `${current} (não encontrada)`) : "";
  const mod = customFontsModule();
  return [
    opt(first, firstLabel),
    missing,
    mod ? group(`${mod.title ?? "Custom Fonts"}`, custom) : "",
    group(custom.length ? "Fontes do Foundry" : "", core)
  ].join("");
}

/** The line under the font lists: where to add more fonts. */
function fontHintHTML() {
  const mod = customFontsModule();
  const where = mod
    ? `nas <a data-action="fonts">fontes do Foundry</a> ou no <a data-action="customFonts">${escapeHTML(mod.title ?? "Custom Fonts")}</a>`
    : `nas <a data-action="fonts">fontes do Foundry</a>`;
  return `Fontes mais largas ou mais estreitas que a Playfair pedem um ajuste no tamanho. Para usar outra fonte, adicione-a ${where}: ela aparece nas listas acima assim que for salva. Se a fonte faltar em algum computador, ali aparece a Playfair.`;
}

const warningsHTML = L => lookWarnings(L).map(w => `<li><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHTML(w)}</li>`).join("");

/** The entrance picker (only with Completos or Intensos: the calm effects have no transition). */
function entryHTML(L) {
  if ( !lively(L.efeitos) ) {
    return `<p class="tsl-hint">Com efeitos ${escapeHTML(EFFECTS[L.efeitos].label.toLowerCase())}, o resultado aparece sem transição. Escolha Completos ou Intensos para ter uma entrada.</p>`;
  }
  const now = L.entrada === "auto" ? ` Com ${escapeHTML(LAYOUTS[L.layout].label)}, a automática é: ${escapeHTML(ENTRANCES[entranceOf(L)].label)}.` : "";
  return `<div class="tsl-fx tsl-entry" role="group" aria-label="Entrada do resultado">${Object.entries(ENTRANCES).map(([id, x]) => `
      <button type="button" class="${L.entrada === id ? "is-on" : ""}" data-action="entry" data-entry="${id}" data-tooltip="${escapeHTML(x.hint)}" aria-pressed="${L.entrada === id}">${escapeHTML(x.label)}</button>`).join("")}
    </div>
    <p class="tsl-hint tsl-fx-hint">${escapeHTML(ENTRANCES[L.entrada].hint)}${now} Use "Ver na tela" para ver a entrada.</p>`;
}

/** A small drawing of each layout for its card (colours of the draft). */
function layoutArtHTML(id) {
  const rows = k => Array.from({ length: k }, (_, i) => `<i class="a-row${i === 0 ? " is-best" : ""}" style="--r:${i}"></i>`).join("");
  if ( id === "faixas" ) {
    return `<span class="tsl-lay-art tsl-lay-faixas" aria-hidden="true">
      <i class="a-band">${brushSVG(44, { w: 400, h: 60, dry: 0.2, bristles: 9, spatter: 2 })}</i><i class="a-title"></i>
      <i class="a-coin" style="--r:0"></i><i class="a-coin" style="--r:1"></i><i class="a-total"></i>
      <i class="a-spot"></i>${rows(3)}
    </span>`;
  }
  if ( id === "respingos" ) {
    const tiles = ["var(--tsr-gold)", "#9047d8", "#3a8fd0", "#3aa36b", "#8a7a66"]
      .map((c, i) => `<i class="a-tile${i === 0 ? " is-best" : ""}" style="--c:${i};color:${c}">${splashSVG(50 + i, { fingers: 7, reach: 0.4, drops: 4, holes: 0 })}</i>`).join("");
    return `<span class="tsl-lay-art tsl-lay-respingos" aria-hidden="true">
      <i class="a-title">${splashSVG(45, { fingers: 9, reach: 0.5, drops: 5, holes: 0 })}</i>
      <i class="a-coin" style="--r:0">${splashSVG(46, { fingers: 6, reach: 0.3, drops: 2, holes: 0 })}</i>
      <i class="a-coin" style="--r:1">${splashSVG(47, { fingers: 6, reach: 0.3, drops: 2, holes: 0 })}</i>
      <i class="a-total">${splashSVG(48, { fingers: 8, reach: 0.4, drops: 3, holes: 0 })}</i>
      ${tiles}
    </span>`;
  }
  if ( id === "rebelde" ) {
    const bars = Array.from({ length: 4 }, (_, i) => `<i class="a-bar${i === 0 ? " is-best" : ""}" style="--r:${i}"></i>`).join("");
    return `<span class="tsl-lay-art tsl-lay-rebelde" aria-hidden="true">
      <i class="a-wedge"></i><i class="a-letters"><b></b><b></b><b></b><b></b></i>
      <i class="a-money"></i><i class="a-star">${burstSVG(49, { spikes: 12, inner: 0.68 })}</i>
      <i class="a-spot"></i>${bars}
    </span>`;
  }
  if ( id === "manchas" ) {
    return `<span class="tsl-lay-art tsl-lay-manchas" aria-hidden="true">
      <i class="a-red">${splashSVG(41, { fingers: 9, reach: 0.6, drops: 6, holes: 0 })}</i>
      <i class="a-stroke"></i>
      <i class="a-ink">${splashSVG(42, { fingers: 7, reach: 0.5, drops: 4, holes: 0 })}</i>
      <i class="a-title"></i>
    </span>`;
  }
  if ( id === "painel" ) {
    return `<span class="tsl-lay-art tsl-lay-painel" aria-hidden="true"><i class="a-box"><i class="a-head"></i><i class="a-left"><i class="a-total"></i></i>${rows(4)}</i></span>`;
  }
  if ( id === "lista" ) {
    return `<span class="tsl-lay-art tsl-lay-lista" aria-hidden="true"><i class="a-box"><i class="a-head"></i>${rows(5)}<i class="a-total"></i></i></span>`;
  }
  const cards = Array.from({ length: 8 }, (_, i) => `<i class="a-card${i === 0 ? " is-best" : ""}" style="--c:${i % 4};--row:${Math.floor(i / 4)}"></i>`).join("");
  return `<span class="tsl-lay-art tsl-lay-cartas" aria-hidden="true"><i class="a-box"><i class="a-head"></i><i class="a-total"></i>${cards}</i></span>`;
}

/** The preview: a still of the Manchas screen, or the real screen of the other layouts on a small virtual screen. */
function previewHTML(L) {
  if ( L.layout !== "manchas" ) {
    const t = sampleTreasure();
    const inner = familyOf(L.layout) === "quadro"
      ? `<div class="tsr-veil"></div>${tidyHTML(t, L.layout, { still: true })}`
      : `${INK_DEFS}${neatHTML(t, L.layout, { still: true })}`;
    return `<section class="tsl-preview is-tidy" aria-label="Prévia">
      <div class="tsl-pv-screen">${inner}</div>
    </section>`;
  }
  return `<section class="tsl-preview" aria-label="Prévia">
    <div class="tsl-pv-bg"></div>
    <span class="tsl-pv tsl-pv-red">${splashSVG(71, { fingers: 14, reach: 0.9, drops: 22, holes: 3 })}</span>
    <span class="tsl-pv tsl-pv-slash">${brushSVG(72, { w: 1000, h: 140, dry: 0.25, bristles: 12, spatter: 4, arc: 0.02 })}</span>
    <span class="tsl-pv tsl-pv-teal tsl-pv-teal-1">${brushSVG(73, { w: 1000, h: 150, dry: 0.4, bristles: 14, spatter: 6, arc: 0.03 })}</span>
    <span class="tsl-pv tsl-pv-teal tsl-pv-teal-2">${brushSVG(74, { w: 1000, h: 110, dry: 0.45, bristles: 11, spatter: 5, arc: 0.03 })}</span>
    <span class="tsl-pv tsl-pv-black">${splashSVG(75, { fingers: 12, reach: 0.8, drops: 18, holes: 3 })}</span>
    <div class="tsl-pv-head"><b class="tsl-pv-title">TESOURO</b><span class="tsl-pv-ribbon">ND 12 · Covil</span></div>
    <div class="tsl-pv-stat"><span class="tsl-pv-num">12.345<em>T$</em></span><span class="tsl-pv-tag">Dobro ×2</span></div>
    <div class="tsl-pv-spot">
      <span class="tsl-pv-art"><span class="tsl-pv-blot">${splashSVG(76, { fingers: 9, reach: 0.5, drops: 6, holes: 0 })}</span>${iconSVG("arma")}</span>
      <span class="tsl-pv-rar">Mágico maior</span>
      <b class="tsl-pv-name">Espada longa</b>
    </div>
    <div class="tsl-pv-spoils">
      <b class="tsl-pv-h">Espólios</b>
      <span class="tsl-pv-pill">${iconSVG("pocao")}<span>Poção de cura</span><i>×2</i></span>
      <span class="tsl-pv-pill is-best">${iconSVG("arma")}<span>Espada longa</span><i>×1</i></span>
    </div>
  </section>`;
}

/** A treasure with a bit of everything, the same every time, for the preview and "Ver na tela". */
let sample = null;
function sampleTreasure() {
  sample ??= findSample();
  return foundry.utils.deepClone?.(sample) ?? structuredClone(sample);
}

function findSample() {
  for ( let s = 1; s < 4000; s++ ) {
    const t = generateTreasure({ nd: "12", mode: "dobro", title: "Prévia da aparência", rand: rng(s) });
    const g = displayGroups(t);
    if ( g.length >= 4 && g.length <= 6 && g.some(x => x.kind === "moedas") && (RARITY_RANK[bestEntry(t)?.rarity] ?? 0) >= 5 ) {
      t.id = `aparencia${s}`;
      return t;
    }
  }
  const t = generateTreasure({ nd: "12", mode: "dobro", title: "Prévia da aparência", rand: rng(7) });
  t.id = "aparencia7";
  return t;
}
