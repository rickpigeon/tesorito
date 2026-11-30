/**
 * Tesorito: constants and small helpers. Labels are Portuguese (no lang files). No Foundry calls at import time.
 */
export const MODULE_ID = "tesorito";
export const MODULE_TITLE = "Tesorito";
export const SOCKET = `module.${MODULE_ID}`;
export const QUERY_ROLL = `${MODULE_ID}.rolar`;

/** How much treasure the creature carries (Tormenta20, "Tesouro" in the creature stats; spreadsheet intro). */
export const MODES = {
  padrao: { label: "Padrão", hint: "Tesouro típico: uma rolagem em cada coluna." },
  metade: { label: "Metade", hint: "Uma rolagem em cada coluna; o dinheiro (moedas e riquezas) cai pela metade." },
  dobro: { label: "Dobro", hint: "Duas rolagens em cada coluna." }
};

export const COLUMNS = {
  dinheiro: { label: "Dinheiro", short: "Dinheiro" },
  itens: { label: "Itens", short: "Itens" }
};

/** Coins of Arton and their worth in tibares (T$). */
export const COINS = {
  TC: { label: "TC", name: "tibares de cobre", ts: 0.1 },
  "T$": { label: "T$", name: "tibares de prata", ts: 1 },
  TO: { label: "TO", name: "tibares de ouro", ts: 10 }
};

/** Type of equipment from 1d6 (spreadsheet: 1-3 arma, 4-5 armadura, 6 esotérico). */
export const EQUIP_TYPE = d => (d <= 3 ? "arma" : d <= 5 ? "armadura" : "esoterico");
/** Type of magic item from 1d6 (spreadsheet: 1-2 arma, 3 armadura, 4 esotérico, 5-6 acessório). */
export const MAGIC_TYPE = d => (d <= 2 ? "arma" : d === 3 ? "armadura" : d === 4 ? "esoterico" : "acessorio");

export const TYPES = {
  arma: { label: "Arma", magic: "Arma mágica", superior: "Arma superior" },
  armadura: { label: "Armadura ou escudo", magic: "Armadura mágica", superior: "Armadura superior" },
  esoterico: { label: "Esotérico", magic: "Esotérico mágico", superior: "Esotérico superior" },
  acessorio: { label: "Acessório", magic: "Acessório", superior: "Acessório" }
};

export const TIERS = {
  menor: { label: "menor", count: 1 },
  media: { label: "média", count: 1 },
  medio: { label: "médio", count: 2 },
  maior: { label: "maior", count: 3 }
};

/** Special materials (Superiores, footnote **: 1d6). */
export const MATERIALS = ["aço-rubi", "adamante", "gelo eterno", "madeira Tollon", "matéria vermelha", "mitral"];

/** Shields among the "Armaduras & Escudos" equipment (decide the * / ** magic restrictions). */
export const isShield = name => /^(escudo|broquel)/i.test(String(name ?? "").trim());

/** Display rank of each rarity (the best item of a treasure gets the spotlight). */
export const RARITY_RANK = {
  nada: 0, moedas: 1, comum: 2, riqueza: 3, pocao: 3, superior: 4, "magico-menor": 5, "magico-medio": 6, "magico-maior": 7
};

export const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, c => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]
));

/** 12345.5 → "12.345,5" (pt-BR). */
export function fmt(n) {
  const v = Number(n) || 0;
  const int = Math.trunc(v);
  const frac = Math.round(Math.abs(v - int) * 10);
  const s = String(Math.abs(int)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${v < 0 ? "-" : ""}${s}${frac ? `,${frac}` : ""}`;
}

export const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/** Deterministic random numbers (mulberry32). */
export function rng(seed) {
  let a = (Number(seed) || 1) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Foundry's dice randomness when it is there (MersenneTwister), Math.random otherwise. */
export function random() {
  const fn = globalThis.CONFIG?.Dice?.randomUniform;
  return typeof fn === "function" ? fn() : Math.random();
}

export function uid(prefix = "t") {
  const r = globalThis.foundry?.utils?.randomID?.(12) ?? Math.random().toString(36).slice(2, 14);
  return `${prefix}${r}`;
}

export const wait = ms => new Promise(r => setTimeout(r, ms));
