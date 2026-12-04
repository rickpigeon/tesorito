/**
 * Tesorito: the look of the treasure screen. World setting "aparencia", set by the GM in "Aparência".
 *
 *  - A palette: one of PALETTES, or "personalizada" with the GM's own five colours (COLOR_ROLES).
 *  - Fonts for titles and numbers, and for texts: the font embedded in the module (Playfair Display) or any
 *    font Foundry knows, including the ones the GM adds in Foundry's own font settings.
 *  - A size for the titles, for fonts that run wider or narrower than Playfair.
 *  - How the result is organized (LAYOUTS) and how much movement it has (EFFECTS).
 *
 * The dark and light shades, and the colour of text on each ink, are derived here and set as CSS variables
 * in one <style> element, on every client (the setting's onChange runs everywhere).
 */
import { MODULE_ID } from "./constants.mjs";

export const SETTING = "aparencia";
export const CUSTOM = "personalizada";
export const EMBEDDED_FONT = "Tesorito Display";
export const DEFAULT_BODY_FONT = "Signika";
export const SCALE = { min: 70, max: 130, step: 5 };
const STYLE_ID = `${MODULE_ID}-theme`;
const SCOPE = ".tsr-screen, .tesorito-app, .tesorito-chat, .tesorito-look";

/**
 * How the result screen is organized, in three families (screen.mjs):
 *  - "manchas": the ink spread over the whole screen (resultHTML);
 *  - "tinta": ink screens with the rewards in a grid (neatHTML): Faixas, Respingos, Rebelde;
 *  - "quadro": one tidy panel in the middle of the screen, no ink (tidyHTML): Painel, Lista, Cartas.
 * `entrada` is the entrance the layout uses when the GM leaves it on "Automática".
 */
export const LAYOUTS = {
  manchas: { family: "manchas", entrada: "explosao", label: "Manchas", hint: "Tinta espalhada pela tela inteira: título girado, dinheiro em escada, destaque e espólios em faixas." },
  faixas: { family: "tinta", entrada: "pincelada", label: "Faixas", hint: "Tinta com tudo alinhado: título numa pincelada preta, dinheiro em faixas à esquerda, destaque e espólios por tipo à direita." },
  respingos: { family: "tinta", entrada: "gotas", label: "Respingos", hint: "Cada recompensa num respingo da cor da raridade, em grade. O dinheiro e o total ficam numa linha no alto." },
  rebelde: { family: "tinta", entrada: "corte", label: "Rebelde", hint: "Vermelho, preto e branco: letras recortadas, cortes em ângulo, espólios numerados e o total numa explosão. Escolher este arranjo também escolhe a paleta Rebelde (dá para trocar depois)." },
  painel: { family: "quadro", entrada: "nenhuma", label: "Painel", hint: "Um quadro no centro: dinheiro e valor total à esquerda, destaque e itens à direita." },
  lista: { family: "quadro", entrada: "nenhuma", label: "Lista", hint: "Uma coluna só, de cima para baixo, com os valores alinhados e o total no fim." },
  cartas: { family: "quadro", entrada: "nenhuma", label: "Cartas", hint: "Cada item numa carta, em grade, com o dinheiro e o total no alto." }
};

/** The families, in the order the look window shows them. */
export const FAMILIES = {
  tinta: { label: "Com tinta", layouts: ["manchas", "faixas", "respingos", "rebelde"] },
  quadro: { label: "Quadro limpo", layouts: ["painel", "lista", "cartas"] }
};

export const familyOf = layout => LAYOUTS[layout]?.family ?? "manchas";

/** How much the result screen moves. The dice keep their own setting (Animação dos dados). */
export const EFFECTS = {
  intensos: { label: "Intensos", hint: "Tudo dos Completos e mais: a tela treme no impacto, a tinta escorre, cada recompensa chega com um respingo, chovem moedas enquanto o valor conta e um brilho passa pelo destaque." },
  completos: { label: "Completos", hint: "Respingos, faíscas e entradas com impacto." },
  discretos: { label: "Discretos", hint: "Sem respingos nem faíscas: tudo entra com um esmaecer suave e o valor conta." },
  nenhum: { label: "Nenhum", hint: "O resultado aparece pronto, parado, com um único som." }
};

/** True when the effects level plays the big moves (respingos, entradas). */
export const lively = efeitos => efeitos === "completos" || efeitos === "intensos";

/**
 * How the result arrives after the dice (only with Completos or Intensos). "auto" is the layout's own
 * (LAYOUTS[layout].entrada).
 */
export const ENTRANCES = {
  auto: { label: "Automática", hint: "Cada organização usa a sua: Manchas explode, Faixas passa uma pincelada, Respingos pinga, Rebelde corta; os quadros limpos só aparecem." },
  explosao: { label: "Explosão", hint: "Uma mancha explode do meio e cobre a tela." },
  corte: { label: "Corte", hint: "Dois cortes em diagonal, vermelho e preto, atravessam a tela com um clarão." },
  pincelada: { label: "Pincelada", hint: "Uma pincelada enorme varre a tela de um lado ao outro." },
  gotas: { label: "Gotas", hint: "Gotas de tinta caem do alto e se espalham." },
  nenhuma: { label: "Nenhuma", hint: "O resultado aparece sem transição." }
};

/** The entrance that plays for a look (auto resolved; none when the effects are calm). */
export function entranceOf(look) {
  if ( !lively(look?.efeitos) ) return "nenhuma";
  const e = look?.entrada;
  if ( e && e !== "auto" && ENTRANCES[e] ) return e;
  return LAYOUTS[look?.layout]?.entrada ?? "explosao";
}

/** The five colours the GM can change, in the order the window shows them. */
export const COLOR_ROLES = {
  main: { label: "Tinta principal", hint: "A mancha grande, o valor total, os botões e o dado das dezenas." },
  accent: { label: "Destaque", hint: "Etiquetas, fita do título e o melhor item." },
  stroke: { label: "Pinceladas", hint: "As faixas do dinheiro e dos espólios." },
  ink: { label: "Tinta escura", hint: "A mancha dos espólios e os textos sobre o papel." },
  bg: { label: "Papel", hint: "O fundo da tela do tesouro." }
};

/**
 * Ready palettes. `fixed` pins a derived shade (Rubi keeps the exact look the screen was drawn with).
 */
export const PALETTES = {
  rubi: {
    label: "Rubi",
    hint: "O padrão: vermelho, dourado e turquesa.",
    colors: { main: "#cf1236", accent: "#e2b545", stroke: "#2cb9a8", ink: "#110d0c", bg: "#e8ebe9" },
    fixed: {
      "red-dark": "#6e0816", "red-light": "#e3233f", "gold-dark": "#a87a1c", "gold-hi": "#f1d27a", "gold-light": "#ffe3a0",
      "on-gold": "#241a04", "teal-dark": "#1a8f82", "teal-light": "#3fcab8", "teal-deep": "#0f2b28", "on-teal-val": "#fff3c4",
      "on-ink": "#f4f1ea", "ink-soft": "#2a2220", "bg-shade": "#d6dcda", "bg-tint-rgb": "170, 182, 180", slash: "#f7f5f1",
      paper: "#f2e8d3", "paper-2": "#ddcdaa", "glow-rgb": "40, 18, 14", "deep-rgb": "6, 4, 4"
    }
  },
  safira: {
    label: "Safira",
    hint: "Azul, âmbar e coral.",
    colors: { main: "#1f4fd1", accent: "#f4b63f", stroke: "#e8506a", ink: "#0b1230", bg: "#e7ebf2" }
  },
  esmeralda: {
    label: "Esmeralda",
    hint: "Verde, amarelo e violeta.",
    colors: { main: "#0e9a5a", accent: "#f2c94c", stroke: "#7c4ddb", ink: "#0a1a12", bg: "#e6ede8" }
  },
  ametista: {
    label: "Ametista",
    hint: "Roxo, dourado e ciano.",
    colors: { main: "#8b2fd1", accent: "#f5c451", stroke: "#1fb2c2", ink: "#160b22", bg: "#ebe7f0" }
  },
  brasa: {
    label: "Brasa",
    hint: "Laranja, amarelo e azul.",
    colors: { main: "#e0521b", accent: "#ffd166", stroke: "#2856c4", ink: "#1c0e08", bg: "#efe7dd" }
  },
  tormenta: {
    label: "Tormenta",
    hint: "Carmim, rosa e púrpura.",
    colors: { main: "#b0102a", accent: "#ff9fb2", stroke: "#5c2a8a", ink: "#14050c", bg: "#e5dbdf" }
  },
  uivantes: {
    label: "Uivantes",
    hint: "Azul, gelo e anil.",
    colors: { main: "#1e7fd0", accent: "#bfe6ff", stroke: "#2f467f", ink: "#0a1622", bg: "#edf2f6" }
  },
  nanquim: {
    label: "Nanquim",
    hint: "Preto, carimbo vermelho e cinza.",
    colors: { main: "#1c1c1c", accent: "#c8102e", stroke: "#66737c", ink: "#0b0b0b", bg: "#efebe2" }
  },
  pergaminho: {
    label: "Pergaminho",
    hint: "Ferrugem, ocre e oliva no papel antigo.",
    colors: { main: "#8e2c15", accent: "#d9a54a", stroke: "#5d7d4b", ink: "#2a1c11", bg: "#eadcc0" },
    fixed: { paper: "#f3e7cc" }
  },
  arcano: {
    label: "Arcano",
    hint: "Magenta, amarelo e ciano.",
    colors: { main: "#ff2d87", accent: "#ffe14d", stroke: "#00b8c9", ink: "#140c26", bg: "#ebe8f2" }
  },
  rebelde: {
    label: "Rebelde",
    hint: "Vermelho vivo, preto e branco. Feita para o arranjo Rebelde.",
    colors: { main: "#e8101c", accent: "#ffffff", stroke: "#1e1e1e", ink: "#0a0a0a", bg: "#f6f4f0" }
  }
};

export const defaultLook = () => ({
  layout: "manchas",
  efeitos: "completos",
  entrada: "auto",
  paleta: "rubi",
  cores: { ...PALETTES.rubi.colors },
  titulo: EMBEDDED_FONT,
  texto: DEFAULT_BODY_FONT,
  escala: 100
});

/* ---------------- colour maths (sRGB, WCAG contrast) ---------------- */

const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = v => typeof v === "string" && HEX.test(v);
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const toHex = arr => `#${arr.map(n => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0")).join("")}`;
const rgbStr = hex => rgb(hex).join(", ");
/** a → b by t (0..1). */
export const mix = (a, b, t) => {
  const x = rgb(a);
  const y = rgb(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * t));
};
export const luminance = hex => {
  const [r, g, b] = rgb(hex).map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/**
 * Text colour on an ink: light when it reads (big bold text needs less contrast, so light text on
 * a mid tone is kept when `preferLight`), otherwise a very dark shade of the ink itself.
 */
function onColor(hex, preferLight, light = "#ffffff") {
  const dark = mix(hex, "#000000", 0.86);
  const cl = contrast(hex, light);
  if ( preferLight && cl >= 2.3 ) return light;
  return cl >= contrast(hex, dark) ? light : dark;
}

/* ---------------- fonts ---------------- */

const cleanFont = name => String(name ?? "").replace(/["'\\;{}<>\r\n]/g, "").trim().slice(0, 80);

/** The fonts Foundry knows (core, OS fonts it lists, and the ones added in its font settings). */
export function fontChoices() {
  let names = [];
  try {
    names = foundry.applications.settings.menus.FontConfig.getAvailableFonts() ?? [];
  } catch {
    names = [];
  }
  if ( !names.length ) names = Object.keys(globalThis.CONFIG?.fontDefinitions ?? {});
  const list = names.map(cleanFont).filter(n => n && n !== EMBEDDED_FONT);
  return [...new Set(list)].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/*
 * StarDust's Custom Fonts (github.com/kagangtuya-star/foundry-custom-fonts) keeps its fonts in the world setting
 * "foundry-custom-fonts.fontFiles" ([{ family, path, weight, style, format }]) and writes an @font-face for each one on
 * every client. It does not add them to Foundry's font list, so we read its setting: the names are enough, the
 * fonts themselves are already loaded by that module for everybody.
 */
export const CUSTOM_FONTS_ID = "foundry-custom-fonts";
export const CUSTOM_FONTS_SETTING = `${CUSTOM_FONTS_ID}.fontFiles`;

/** The custom-fonts module, when it is installed and active in this world. */
export function customFontsModule() {
  const mod = globalThis.game?.modules?.get(CUSTOM_FONTS_ID);
  return mod?.active ? mod : null;
}

/** The fonts added in StarDust's Custom Fonts (only the ones it can load: a name and a file). */
export function customFonts() {
  if ( !customFontsModule() ) return [];
  let raw;
  try {
    raw = game.settings.get(CUSTOM_FONTS_ID, "fontFiles");
  } catch {
    return [];
  }
  if ( typeof raw === "string" ) {
    try {
      raw = JSON.parse(raw || "[]");
    } catch {
      raw = [];
    }
  }
  if ( !Array.isArray(raw) ) return [];
  const list = raw.filter(e => e?.family && String(e.path ?? "").trim())
    .map(e => cleanFont(String(e.family).replace(/^['"]+|['"]+$/g, "")))
    .filter(n => n && n !== EMBEDDED_FONT);
  return [...new Set(list)].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/**
 * Ask the browser for the chosen fonts ahead of time, so the treasure screen does not swap fonts in the middle of its
 * animation. A font nobody declared resolves to nothing, which is fine.
 */
export function preloadFonts(look = getLook()) {
  const fonts = globalThis.document?.fonts;
  if ( !fonts?.load ) return;
  for ( const name of [look.titulo, look.texto].map(cleanFont) ) {
    if ( !name || name === EMBEDDED_FONT || name === DEFAULT_BODY_FONT ) continue;
    for ( const spec of [`1em "${name}"`, `700 1em "${name}"`] ) fonts.load(spec).catch(() => null);
  }
}

export function fontStack(name, kind) {
  const n = cleanFont(name);
  if ( kind === "display" ) {
    const base = `"${EMBEDDED_FONT}", "Playfair Display", Georgia, serif`;
    return !n || n === EMBEDDED_FONT ? base : `"${n}", ${base}`;
  }
  const base = `"${DEFAULT_BODY_FONT}", "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
  return !n || n === DEFAULT_BODY_FONT ? base : `"${n}", ${base}`;
}

/* ---------------- the setting ---------------- */

/** A clean look from anything stored (missing or broken parts fall back to the default). */
export function normLook(raw) {
  const d = defaultLook();
  const r = raw && typeof raw === "object" ? raw : {};
  const paleta = r.paleta === CUSTOM || PALETTES[r.paleta] ? r.paleta : d.paleta;
  const from = PALETTES[paleta]?.colors ?? d.cores;
  const cores = {};
  for ( const k of Object.keys(COLOR_ROLES) ) {
    const v = r.cores?.[k];
    cores[k] = paleta === CUSTOM && isHex(v) ? v.toLowerCase() : paleta === CUSTOM ? d.cores[k] : from[k];
  }
  const escala = Number(r.escala);
  return {
    layout: LAYOUTS[r.layout] ? r.layout : d.layout,
    efeitos: EFFECTS[r.efeitos] ? r.efeitos : d.efeitos,
    entrada: ENTRANCES[r.entrada] ? r.entrada : d.entrada,
    paleta,
    cores,
    titulo: cleanFont(r.titulo) || d.titulo,
    texto: cleanFont(r.texto) || d.texto,
    escala: Number.isFinite(escala) ? Math.min(SCALE.max, Math.max(SCALE.min, Math.round(escala))) : 100
  };
}

export function getLook() {
  try {
    return normLook(game.settings.get(MODULE_ID, SETTING));
  } catch {
    return defaultLook();
  }
}

export function registerLookSetting() {
  game.settings.register(MODULE_ID, SETTING, {
    name: "Aparência",
    scope: "world",
    config: false,
    type: Object,
    default: defaultLook(),
    onChange: value => applyTheme(normLook(value))
  });
}

export const saveLook = look => game.settings.set(MODULE_ID, SETTING, normLook(look));

/* ---------------- CSS variables ---------------- */

/** Every CSS variable of the screen for a look: { "--tsr-red": "#cf1236", ... }. */
export function themeVars(look) {
  const L = normLook(look);
  const { main, accent, stroke, ink, bg } = L.cores;
  const fx = (L.paleta !== CUSTOM && PALETTES[L.paleta]?.fixed) || {};
  const out = {};
  const set = (key, value) => {
    out[`--tsr-${key}`] = fx[key] ?? value;
  };
  const light = hex => luminance(hex) > 0.4;

  set("red", main);
  set("red-dark", mix(main, "#000000", 0.47));
  set("red-light", mix(main, "#ffffff", 0.12));
  set("red-rgb", rgbStr(main));
  set("on-red", onColor(main, true));

  set("gold", accent);
  set("gold-dark", mix(accent, "#000000", 0.26));
  set("gold-hi", mix(accent, "#ffffff", 0.38));
  set("gold-light", mix(accent, "#ffffff", 0.58));
  set("gold-rgb", rgbStr(accent));
  set("on-gold", onColor(accent, false));

  const onTeal = onColor(stroke, true);
  set("teal", stroke);
  set("teal-dark", mix(stroke, "#000000", 0.22));
  set("teal-light", mix(stroke, "#ffffff", 0.12));
  set("teal-deep", mix(stroke, "#000000", 0.78));
  set("on-teal", onTeal);
  set("on-teal-rgb", rgbStr(onTeal));
  set("on-teal-val", light(onTeal) ? mix(accent, "#ffffff", 0.72) : onTeal);

  set("ink", ink);
  set("ink-soft", mix(ink, "#ffffff", 0.1));
  set("ink-rgb", rgbStr(ink));
  set("on-ink", onColor(ink, true, "#f4f1ea"));

  set("bg", bg);
  set("bg-shade", mix(bg, ink, 0.08));
  set("bg-tint-rgb", rgbStr(mix(bg, ink, 0.27)));
  set("slash", mix(bg, "#ffffff", 0.7));
  set("text", contrast(ink, bg) >= 3 ? ink : onColor(bg, false));
  const paper = fx.paper ?? (light(bg) ? mix(bg, "#fff4dc", 0.55) : "#f2e8d3");
  set("paper", paper);
  set("paper-2", mix(paper, ink, 0.12));
  set("glow-rgb", rgbStr(mix(ink, main, 0.14)));
  set("deep-rgb", rgbStr(mix(ink, "#000000", 0.6)));

  out["--tsr-display"] = fontStack(L.titulo, "display");
  out["--tsr-body"] = fontStack(L.texto, "body");
  out["--tsr-fscale"] = String(L.escala / 100);
  return out;
}

/** `style` attribute text for a look (the preview in the window and "Ver na tela"). */
export const varsStyle = vars => Object.entries(vars).map(([k, v]) => `${k}: ${v}`).join("; ");

/** Put the look on this client. */
export function applyTheme(look = getLook()) {
  const vars = themeVars(look);
  let el = document.getElementById(STYLE_ID);
  if ( !el ) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    document.head.append(el);
  }
  el.textContent = `${SCOPE} {\n${Object.entries(vars).map(([k, v]) => `  ${k}: ${v};`).join("\n")}\n}\n`;
  // After the other modules' "ready" (Custom Fonts writes its @font-face rules there).
  setTimeout(() => preloadFonts(look), 0);
}

/** Plain-language warnings when a colour nearly disappears or text gets hard to read. */
export function lookWarnings(look) {
  const { main, accent, stroke, ink, bg } = normLook(look).cores;
  const v = themeVars(look);
  const out = [];
  if ( contrast(v["--tsr-text"], bg) < 3 ) out.push("Os números e o título ficam difíceis de ler sobre o papel.");
  if ( contrast(main, bg) < 1.5 ) out.push("A tinta principal quase some no papel.");
  if ( contrast(stroke, bg) < 1.35 ) out.push("As pinceladas quase somem no papel.");
  if ( contrast(ink, bg) < 1.8 ) out.push("A tinta escura quase some no papel.");
  if ( contrast(accent, main) < 1.3 ) out.push("O destaque se confunde com a tinta principal (etiqueta do melhor item).");
  if ( contrast(v["--tsr-on-teal"], stroke) < 2.3 ) out.push("O texto das faixas fica difícil de ler.");
  return out;
}
