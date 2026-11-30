/**
 * Tesorito: "Aparência" window (GM). Pick a ready palette or five colours of your own, the fonts and the
 * size of the titles. The preview at the top follows every change; "Ver na tela" plays a sample treasure
 * on this screen only; "Salvar para todos" stores it in the world setting, and every client restyles.
 * Plain ApplicationV2 (HTML built here, no Handlebars). Opens from the module settings or the GM window.
 */
import { MODULE_TITLE, RARITY_RANK, escapeHTML, rng } from "./constants.mjs";
import {
  COLOR_ROLES, CUSTOM, EMBEDDED_FONT, DEFAULT_BODY_FONT, PALETTES, SCALE,
  defaultLook, fontChoices, getLook, isHex, lookWarnings, normLook, saveLook, themeVars, varsStyle
} from "./theme.mjs";
import { brushSVG, iconSVG, splashSVG } from "./ink.mjs";
import { bestEntry, displayGroups, generateTreasure } from "./generator.mjs";
import { playTreasure } from "./screen.mjs";
import { guard, guardActions } from "./errors.mjs";

const { ApplicationV2 } = foundry.applications.api;

export class LookApp extends ApplicationV2 {
  constructor(options = {}) {
    super(options);
    this.draft = getLook();
  }

  static DEFAULT_OPTIONS = {
    classes: ["tesorito-look"],
    window: { title: "Tesorito: aparência", icon: "fa-solid fa-palette", resizable: true },
    position: { width: 620, height: 780 },
    actions: guardActions({
      palette: LookApp.#onPalette,
      reset: LookApp.#onReset,
      preview: LookApp.#onPreview,
      save: LookApp.#onSave,
      fonts: LookApp.#onFonts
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
          <p class="tsl-hint">Fontes mais largas ou mais estreitas que a Playfair pedem um ajuste no tamanho. Para usar outra fonte, adicione-a nas <a data-action="fonts">fontes do Foundry</a>: ela aparece nas listas acima. Todos os jogadores precisam ter a fonte; quem não tiver vê a Playfair.</p>
        </div>
      </div>
      <footer class="tsl-foot">
        <button type="button" data-action="reset" data-tooltip="Volta para a paleta Rubi e as fontes do módulo (salve para valer)"><i class="fa-solid fa-rotate-left"></i> Padrão</button>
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

  /* ---------------- actions ---------------- */

  static async #onPalette(event, target) {
    const id = target.dataset.palette;
    if ( id === CUSTOM ) this.draft = normLook({ ...this.draft, paleta: CUSTOM });
    else if ( PALETTES[id] ) this.draft = normLook({ ...this.draft, paleta: id });
    this.render();
  }

  static async #onReset() {
    this.draft = defaultLook();
    this.render();
  }

  static async #onPreview() {
    playTreasure(sampleTreasure(), { vars: themeVars(this.draft) });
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

function fontOptions(current, first, firstLabel) {
  const known = fontChoices().filter(n => n !== first);
  const names = current && current !== first && !known.includes(current) ? [current, ...known] : known;
  const opt = (value, label) => `<option value="${escapeHTML(value)}"${value === current ? " selected" : ""}>${escapeHTML(label)}</option>`;
  return [opt(first, firstLabel), ...names.map(n => opt(n, known.includes(n) ? n : `${n} (não encontrada)`))].join("");
}

const warningsHTML = L => lookWarnings(L).map(w => `<li><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHTML(w)}</li>`).join("");

/** A small still of the treasure screen, drawn with the same inks. */
function previewHTML(L) {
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

/** A treasure with a bit of everything, the same every time, for "Ver na tela". */
function sampleTreasure() {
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
