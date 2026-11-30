/**
 * Tesorito: the treasure generator. Pure: tables + a random source in, a plain object out (it goes through
 * the socket and into the chat as is). Follows the spreadsheet "Geração de Tesouros em Tormenta20":
 *
 *  - one d% in the Dinheiro column and one in the Itens column, on the ND row (Dobro: two of each);
 *  - Metade halves the money (coins and the value of riquezas);
 *  - "+%": +20 on the d% that picks the riqueza or the potion (riquezas stop at 100, potions go to 120);
 *  - "2D": the type of equipment or magic item is rolled with 2d6 and one of the two is chosen
 *    (here: the higher die by default; the GM can switch before revealing);
 *  - Superior: base item + one roll per improvement; "*" counts as two, "**" special material (1d6);
 *  - Mágico: 1d6 type; weapons, armour and esoterics get 1/2/3 enchantments (menor/médio/maior) on their base item,
 *    "específico" replaces the item; accessories come from their own column.
 *
 * Re-rolls the tables ask for (repeated improvement, an enchantment that does not fit, one that counts as two
 * when there is no room) are done here. Whether an improvement makes sense for the exact item is left to the GM.
 */
import { ACESSORIOS, DIVERSOS, EQUIPAMENTOS, MAGICOS, ND_ORDER, ND_TABLE, POCOES, RIQUEZAS, SUPERIORES } from "./tables.mjs";
import { COINS, EQUIP_TYPE, MAGIC_TYPE, MATERIALS, MODES, RARITY_RANK, TIERS, TYPES, cap, fmt, isShield, uid } from "./constants.mjs";
import { d100, die, pickRow, roll } from "./dice.mjs";

export const ND_LIST = ND_ORDER;

const refText = row => (row?.book ? `${row.book}${row.page ? `, p. ${row.page}` : ""}` : "");
const TS = " T$";

/* ------------------------------------------------------------------ */
/*  Types (1d6 or 2D)                                                  */
/* ------------------------------------------------------------------ */

/**
 * The type of an equipment or magic item. `keep` = { dice, forced } re-uses dice already rolled
 * (so the GM can switch a 2D choice without rolling again).
 */
function typeOf(map, twoD, rand, keep = null) {
  if ( !twoD ) {
    const d = keep?.dice?.length === 1 ? keep.dice[0] : die(6, rand);
    return { type: map(d), dice: [d], roll: { label: "Tipo", formula: "1d6", faces: 6, results: [d], bonus: 0, total: d }, choice: null };
  }
  const dice = keep?.dice?.length === 2 ? keep.dice : [die(6, rand), die(6, rand)];
  const options = [...new Set(dice.map(map))];
  const best = map(Math.max(...dice));
  const chosen = keep?.forced && options.includes(keep.forced) ? keep.forced : best;
  return {
    type: chosen,
    dice,
    roll: { label: "Tipo (2D)", formula: "2d6", faces: 6, results: dice, bonus: 0, total: dice[0] + dice[1] },
    choice: options.length > 1 ? { options, chosen } : null
  };
}

/* ------------------------------------------------------------------ */
/*  One entry of each kind                                             */
/* ------------------------------------------------------------------ */

function money(spec, mode, rand) {
  const r = roll(spec.dice, rand, "Moedas");
  const full = r.total * spec.mult;
  const halved = mode === "metade";
  const amount = halved ? Math.floor(full / 2) : full;
  const coin = COINS[spec.coin] ?? COINS["T$"];
  return {
    kind: "moedas", icon: "moedas", rarity: "moedas",
    amount, coin: spec.coin, mult: spec.mult,
    name: `${fmt(amount)} ${coin.label}`,
    detail: `${cap(coin.name)}${halved ? " (metade)" : ""}`,
    value: amount * coin.ts,
    halved,
    rolls: [r]
  };
}

function riqueza(spec, mode, rand) {
  const base = d100(rand, spec.plus ? "d% (+20%)" : "d%");
  const value = Math.min(100, base.total + (spec.plus ? 20 : 0));
  base.total = value;
  const row = RIQUEZAS.find(r => r[spec.tier] && value >= r[spec.tier][0] && value <= r[spec.tier][1]);
  if ( !row ) throw new Error(`Riqueza ${spec.tier} sem linha para ${value}.`);
  const vr = roll(row.value.dice, rand, "Valor");
  const full = vr.total * row.value.mult;
  const halved = mode === "metade";
  const worth = halved ? Math.floor(full / 2) : full;
  const group = row.examples[Math.floor(rand() * row.examples.length)];
  let item = group.items[Math.floor(rand() * group.items.length)];
  const lead = /^(\d+d\d+(?:\+\d+)?)\s+/i.exec(item);
  if ( lead ) item = `${roll(lead[1], rand).total} ${item.slice(lead[0].length)}`;
  const single = group.spaces === "1" || group.spaces === "0,5";
  const spaces = group.spaces === "—" ? "não ocupa espaço" : `${group.spaces} ${single ? "espaço" : "espaços"}`;
  return {
    kind: "riqueza", icon: "riqueza", rarity: "riqueza", tier: spec.tier,
    name: cap(item),
    detail: `Riqueza ${TIERS[spec.tier].label} · ${spaces}${halved ? " · valor pela metade" : ""}`,
    value: worth,
    valueAvg: row.value.avg,
    mult: row.value.mult,
    halved,
    rolls: [base, vr]
  };
}

function diverso(spec, mode, rand) {
  const r = d100(rand);
  const row = pickRow(DIVERSOS, r.total);
  return { kind: "diverso", icon: "diverso", rarity: "comum", name: row.name, detail: "Item diverso", ref: refText(row), value: null, rolls: [r] };
}

function equipamento(spec, mode, rand, keep) {
  const t = typeOf(EQUIP_TYPE, spec.twoD, rand, keep);
  const r = d100(rand);
  const row = pickRow(EQUIPAMENTOS[t.type], r.total);
  return {
    kind: "equipamento", icon: t.type, rarity: "comum", type: t.type,
    name: row.name, detail: `Equipamento · ${TYPES[t.type].label.toLowerCase()}`, ref: refText(row), value: null,
    typeDice: t.dice, choice: t.choice, twoD: !!spec.twoD,
    rolls: [t.roll, r]
  };
}

function pocao(spec, mode, rand) {
  const base = d100(rand, spec.plus ? "d% (+20%)" : "d%");
  base.total += spec.plus ? 20 : 0;
  const row = pickRow(POCOES, base.total);
  return {
    kind: "pocao", icon: "pocao", rarity: "pocao",
    name: row.name, detail: "Poção · " + fmt(row.price) + TS, ref: refText(row), value: row.price, rolls: [base]
  };
}

/** Improvements of a superior item. Returns { parts, rolls }. */
function improvements(type, n, rand) {
  const table = SUPERIORES[type];
  const parts = [];
  const rolls = [];
  let slots = n;
  for ( let tries = 0; slots > 0 && tries < 80; tries++ ) {
    const r = d100(rand, "Melhoria");
    const row = pickRow(table, r.total);
    rolls.push(r);
    if ( parts.some(p => p.base === row.name) ) continue;
    const cost = row.double ? 2 : 1;
    if ( cost > slots ) continue;
    let name = row.name;
    if ( row.material ) {
      const m = die(6, rand);
      rolls.push({ label: "Material", formula: "1d6", faces: 6, results: [m], bonus: 0, total: m });
      name = `${row.name} (${MATERIALS[m - 1]})`;
    }
    parts.push({ base: row.name, name, ref: refText(row), double: !!row.double });
    slots -= cost;
  }
  return { parts, rolls };
}

function superior(spec, mode, rand, keep) {
  const t = typeOf(EQUIP_TYPE, spec.twoD, rand, keep);
  const r = d100(rand, "Item");
  const row = pickRow(EQUIPAMENTOS[t.type], r.total);
  const imp = improvements(t.type, spec.n, rand);
  const names = imp.parts.map(p => (p.double ? `${p.name} (conta como 2)` : p.name));
  return {
    kind: "superior", icon: t.type, rarity: "superior", type: t.type,
    name: row.name,
    detail: `Superior (${spec.n} ${spec.n === 1 ? "melhoria" : "melhorias"}) · ${names.join(", ")}`,
    ref: refText(row), parts: imp.parts, value: null,
    typeDice: t.dice, choice: t.choice, twoD: !!spec.twoD,
    rolls: [t.roll, r, ...imp.rolls]
  };
}

/** Enchantments of a magic weapon, armour or esoteric. Returns { parts, specific, rolls }. */
function enchantments(type, count, shield, rand) {
  const table = MAGICOS[type].encantos;
  const parts = [];
  const rolls = [];
  let slots = count;
  for ( let tries = 0; slots > 0 && tries < 80; tries++ ) {
    const r = d100(rand, "Encanto");
    const row = pickRow(table, r.total);
    rolls.push(r);
    if ( row.specific ) {
      const s = d100(rand, "Específico");
      rolls.push(s);
      const item = pickRow(MAGICOS[type].especificos, s.total);
      return { parts: [], specific: { name: item.name, ref: refText(item) }, rolls };
    }
    if ( parts.some(p => p.name === row.name) ) continue;
    if ( row.onlyArmor && shield ) continue;
    if ( row.onlyShield && !shield ) continue;
    if ( row.needsTwo && count < 2 ) continue;
    const cost = row.double ? 2 : 1;
    if ( cost > slots ) continue;
    parts.push({ name: row.name, ref: refText(row), double: !!row.double });
    slots -= cost;
  }
  return { parts, specific: null, rolls };
}

function magico(spec, mode, rand, keep) {
  const tier = spec.tier;
  const tierLabel = TIERS[tier].label;
  const rarity = `magico-${tier}`;
  const t = typeOf(MAGIC_TYPE, spec.twoD, rand, keep);
  const common = { kind: "magico", icon: t.type, rarity, tier, type: t.type, typeDice: t.dice, choice: t.choice, twoD: !!spec.twoD };
  if ( t.type === "acessorio" ) {
    const r = d100(rand, "Acessório");
    const row = pickRow(ACESSORIOS[tier], r.total);
    return {
      ...common, name: row.name, detail: "Acessório " + tierLabel + " · " + fmt(row.price) + TS,
      ref: refText(row), value: row.price, rolls: [t.roll, r]
    };
  }
  const r = d100(rand, "Item");
  const base = pickRow(EQUIPAMENTOS[t.type], r.total);
  const ench = enchantments(t.type, TIERS[tier].count, isShield(base.name), rand);
  if ( ench.specific ) {
    const what = { arma: "Arma específica", armadura: isShield(base.name) ? "Escudo específico" : "Armadura específica", esoterico: "Esotérico específico" }[t.type];
    return {
      ...common, name: ench.specific.name, detail: `${what} · mágico ${tierLabel}`,
      ref: ench.specific.ref, specific: true, value: null, rolls: [t.roll, r, ...ench.rolls]
    };
  }
  const names = ench.parts.map(p => (p.double ? `${p.name} (conta como 2)` : p.name));
  return {
    ...common, name: base.name, detail: `Mágico ${tierLabel} · ${TYPES[t.type].label.toLowerCase()} · ${names.join(", ")}`,
    ref: refText(base), parts: ench.parts, value: null, rolls: [t.roll, r, ...ench.rolls]
  };
}

const MAKERS = { moedas: money, riqueza, diverso, equipamento, pocao, superior, magico };

/** One entry from a table cell (spec). `keep` re-uses the type dice of a 2D roll. */
export function makeEntry(spec, mode, rand, keep = null) {
  const make = MAKERS[spec.kind];
  if ( !make ) throw new Error(`Tipo de resultado desconhecido: ${spec.kind}`);
  return { id: uid("e"), spec, ...make(spec, mode, rand, keep) };
}

/* ------------------------------------------------------------------ */
/*  Column rolls                                                       */
/* ------------------------------------------------------------------ */

/** One d% in a column of the ND row, with every entry it produces. `value` forces the d% (tests, manual). */
export function rollColumn(nd, column, mode, rand, value = null) {
  const rows = ND_TABLE[nd]?.[column];
  if ( !rows ) throw new Error(`ND inválido: ${nd}`);
  const check = value ? { label: "d%", formula: "1d%", faces: 100, results: [value], bonus: 0, total: value } : d100(rand);
  const row = pickRow(rows, check.total);
  const spec = row.spec;
  const out = { id: uid("c"), column, roll: check.total, dice: check, raw: row.raw, spec, count: null, entries: [] };
  if ( spec.kind === "nada" ) return out;
  if ( spec.kind === "riqueza" || spec.kind === "pocao" ) {
    const c = roll(spec.count, rand, spec.kind === "riqueza" ? "Quantas riquezas" : "Quantas poções");
    out.count = c;
    for ( let i = 0; i < c.total; i++ ) out.entries.push(makeEntry(spec, mode, rand));
    return out;
  }
  out.entries.push(makeEntry(spec, mode, rand));
  return out;
}

/**
 * A whole treasure.
 * @param {object} o
 * @param {string} o.nd             "1/4", "1/2", "1".."20"
 * @param {string} [o.mode]         padrao | metade | dobro
 * @param {object} [o.columns]      { dinheiro: true, itens: true }
 * @param {string} [o.title]        where it came from ("Covil do necromante")
 * @param {Function} o.rand         () => [0, 1)
 */
export function generateTreasure({ nd, mode = "padrao", columns = { dinheiro: true, itens: true }, title = "", rand }) {
  if ( !ND_TABLE[nd] ) throw new Error(`ND inválido: ${nd}`);
  const m = MODES[mode] ? mode : "padrao";
  const times = m === "dobro" ? 2 : 1;
  const checks = [];
  for ( const column of ["dinheiro", "itens"] ) {
    if ( columns?.[column] === false ) continue;
    for ( let i = 0; i < times; i++ ) checks.push(rollColumn(nd, column, m, rand));
  }
  return {
    v: 1, id: uid("t"), nd: String(nd), mode: m,
    columns: { dinheiro: columns?.dinheiro !== false, itens: columns?.itens !== false },
    title: String(title ?? "").slice(0, 120), rolledBy: "", created: Date.now(), checks
  };
}

/* ------------------------------------------------------------------ */
/*  Editing a generated treasure (GM preview)                          */
/* ------------------------------------------------------------------ */

const clone = t => JSON.parse(JSON.stringify(t));

/** Roll one column again (new d%). */
export function rerollCheck(treasure, checkId, rand) {
  const t = clone(treasure);
  const i = t.checks.findIndex(c => c.id === checkId);
  if ( i < 0 ) return t;
  t.checks[i] = rollColumn(t.nd, t.checks[i].column, t.mode, rand);
  return t;
}

/** Roll one entry again (same column result, new item). */
export function rerollEntry(treasure, entryId, rand) {
  const t = clone(treasure);
  for ( const c of t.checks ) {
    const i = c.entries.findIndex(e => e.id === entryId);
    if ( i >= 0 ) c.entries[i] = makeEntry(c.entries[i].spec, t.mode, rand);
  }
  return t;
}

/** Switch the type of a 2D entry (keeps the 2d6, rolls the item of the other type). */
export function chooseType(treasure, entryId, type, rand) {
  const t = clone(treasure);
  for ( const c of t.checks ) {
    const i = c.entries.findIndex(e => e.id === entryId);
    if ( i < 0 ) continue;
    const e = c.entries[i];
    if ( !e.choice?.options?.includes(type) || e.type === type ) return t;
    c.entries[i] = makeEntry(e.spec, t.mode, rand, { dice: e.typeDice, forced: type });
  }
  return t;
}

/* ------------------------------------------------------------------ */
/*  Reading a treasure                                                 */
/* ------------------------------------------------------------------ */

export const allEntries = t => t.checks.flatMap(c => c.entries);

/** Value of everything that has a price in the tables (coins, riquezas, potions, accessories), in T$. */
export function totalValue(t) {
  return allEntries(t).reduce((s, e) => s + (typeof e.value === "number" ? e.value : 0), 0);
}

/** Coins added up by kind of coin: { "T$": 120, TO: 35 }. */
export function coinTotals(t) {
  const out = {};
  for ( const e of allEntries(t) ) if ( e.kind === "moedas" ) out[e.coin] = (out[e.coin] ?? 0) + e.amount;
  return out;
}

/**
 * Entries grouped for display: same kind + name + detail → one line "×N". Coins stay one line per coin.
 * Sorted: best rarity first, coins last (they get their own counter on the result screen).
 */
export function displayGroups(t) {
  const groups = [];
  const index = new Map();
  for ( const e of allEntries(t) ) {
    const key = e.kind === "moedas" ? `moedas|${e.coin}` : `${e.kind}|${e.name}|${e.detail}`;
    const g = index.get(key);
    if ( g ) {
      g.qty += 1;
      g.ids.push(e.id);
      if ( e.kind === "moedas" ) {
        g.amount += e.amount;
        g.value += e.value;
        g.qty = 1;
        g.name = `${fmt(g.amount)} ${COINS[e.coin].label}`;
      }
      else if ( typeof e.value === "number" ) g.value = (g.value ?? 0) + e.value;
      continue;
    }
    const copy = { ...e, qty: 1, ids: [e.id] };
    index.set(key, copy);
    groups.push(copy);
  }
  return groups.sort((a, b) => (a.kind === "moedas") - (b.kind === "moedas") || (RARITY_RANK[b.rarity] ?? 0) - (RARITY_RANK[a.rarity] ?? 0));
}

/** The best entry of a treasure (the spotlight), or null. */
export function bestEntry(t) {
  let best = null;
  for ( const e of allEntries(t) ) {
    if ( e.kind === "moedas" ) continue;
    const rank = RARITY_RANK[e.rarity] ?? 0;
    const br = best ? RARITY_RANK[best.rarity] ?? 0 : -1;
    if ( rank > br || (rank === br && (e.value ?? 0) > (best.value ?? 0)) ) best = e;
  }
  return best;
}

export const isEmpty = t => allEntries(t).length === 0;
