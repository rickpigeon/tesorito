/**
 * Converts the tabs of the treasure spreadsheet (exported as CSV into tools/planilha/) into scripts/tables.mjs.
 *
 *   node tools/build-tables.mjs
 *
 * The spreadsheet: "Geração de Tesouros em Tormenta20" (Guilherme Dei Svaldi; riquezas adicionais: Rafael Dei Svaldi),
 * https://docs.google.com/spreadsheets/d/18n22comQYq8L1QSucDbIecWnNsrjJb-paQUoU0FkX5Y
 * To refresh it, export each tab as CSV (File > Download > CSV, or .../export?format=csv&gid=<tab>) with the names below.
 * Every table is checked: its d% ranges must cover 1..max with no gap or overlap, or the build stops.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHEETS = path.join(ROOT, "tools", "planilha");
const OUT = path.join(ROOT, "scripts", "tables.mjs");

/* ---------- CSV ---------- */
function parseCSV(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for ( let i = 0; i < text.length; i++ ) {
    const c = text[i];
    if ( quoted ) {
      if ( c === "\"" ) {
        if ( text[i + 1] === "\"" ) { field += "\""; i++; }
        else quoted = false;
      }
      else field += c;
    }
    else if ( c === "\"" ) quoted = true;
    else if ( c === "," ) { row.push(field); field = ""; }
    else if ( c === "\n" ) { row.push(field); rows.push(row); row = []; field = ""; }
    else if ( c !== "\r" ) field += c;
  }
  row.push(field);
  rows.push(row);
  return rows.map(r => r.map(v => v.trim()));
}
const read = name => parseCSV(fs.readFileSync(path.join(SHEETS, `${name}.csv`), "utf8"));

/* ---------- small parsers ---------- */
const RANGE = /^(\d{1,3})(?:\s*-\s*(\d{1,3}))?$/;
function range(text) {
  const m = RANGE.exec(String(text ?? "").trim());
  if ( !m ) return null;
  const min = Number(m[1]);
  return [min, m[2] ? Number(m[2]) : min];
}
const brNumber = text => Number(String(text).replace(/\./g, "").replace(",", "."));
const page = text => (/^\d+$/.test(text) ? Number(text) : null);

/** "2d6+1x100" → { dice: "2d6+1", mult: 100 } ; "4d4" → { dice: "4d4", mult: 1 } */
function diceTimes(text) {
  const m = /^(\d+d\d+(?:[+-]\d+)?)\s*(?:x\s*([\d.]+))?$/i.exec(text.trim());
  if ( !m ) throw new Error(`Fórmula não reconhecida: "${text}"`);
  return { dice: m[1].toLowerCase(), mult: m[2] ? brNumber(m[2]) : 1 };
}

/** Strips the trailing asterisks of a name and returns how many there were. */
function stars(name) {
  const m = /^(.*?)(\*+)\s*$/.exec(name);
  return m ? { name: m[1].trim(), stars: m[2].length } : { name: name.trim(), stars: 0 };
}

const TIER = { menor: "menor", menores: "menor", "média": "media", "médias": "media", maior: "maior", maiores: "maior" };

/** A cell of the "Dinheiro" column. */
function moneySpec(raw) {
  const text = raw.replace(/\s+/g, " ").trim();
  if ( text === "—" || text === "-" ) return { kind: "nada" };
  let m = /^(\d+d\d+(?:\+\d+)?)\s*x\s*([\d.]+)\s*(TC|T\$|TO)$/i.exec(text);
  if ( m ) return { kind: "moedas", dice: m[1].toLowerCase(), mult: brNumber(m[2]), coin: m[3].toUpperCase() === "T$" ? "T$" : m[3].toUpperCase() };
  m = /^(\d+d\d+(?:\+\d+)?|\d+)\s*riquezas?\s+(menor|menores|média|médias|maior|maiores)\s*(\+%)?$/i.exec(text);
  if ( m ) return { kind: "riqueza", count: m[1].toLowerCase(), tier: TIER[m[2].toLowerCase()], plus: !!m[3] };
  throw new Error(`Dinheiro não reconhecido: "${raw}"`);
}

/** A cell of the "Itens" column. */
function itemSpec(raw) {
  let text = raw.replace(/\s+/g, " ").trim();
  if ( text === "—" || text === "-" ) return { kind: "nada" };
  const twoD = /\s*2D$/.test(text);
  text = text.replace(/\s*2D$/, "");
  const plus = /\s*\+%$/.test(text);
  text = text.replace(/\s*\+%$/, "");
  if ( /^Item diverso$/i.test(text) ) return { kind: "diverso" };
  if ( /^Equipamento$/i.test(text) ) return { kind: "equipamento", twoD };
  let m = /^(\d+d\d+(?:\+\d+)?|\d+)\s*poç(?:ão|ões)$/i.exec(text);
  if ( m ) return { kind: "pocao", count: m[1].toLowerCase(), plus };
  m = /^Superior \((\d) melhorias?\)$/i.exec(text);
  if ( m ) return { kind: "superior", n: Number(m[1]), twoD };
  m = /^Mágico \((menor|médio|maior)\)$/i.exec(text);
  if ( m ) return { kind: "magico", tier: { menor: "menor", "médio": "medio", maior: "maior" }[m[1].toLowerCase()], twoD };
  throw new Error(`Item não reconhecido: "${raw}"`);
}

/* ---------- coverage check ---------- */
function checkCoverage(label, rows, max = 100) {
  const sorted = [...rows].sort((a, b) => a.min - b.min);
  let next = 1;
  for ( const r of sorted ) {
    if ( r.min !== next ) throw new Error(`${label}: esperava começar em ${next}, achou ${r.min}-${r.max}`);
    if ( r.max < r.min ) throw new Error(`${label}: faixa invertida ${r.min}-${r.max}`);
    next = r.max + 1;
  }
  if ( next - 1 !== max ) throw new Error(`${label}: termina em ${next - 1}, esperava ${max}`);
}

/* ---------- column groups (several tables side by side) ---------- */
const isTitle = text => !!text && /[A-ZÀ-Ý]/.test(text) && text === text.toUpperCase() && !RANGE.test(text) && text !== "D%";

/** Rows of a column group, split by the ALL-CAPS titles. Returns { TITLE: [cells...] }. */
function groupSections(rows, col, width) {
  const out = {};
  let current = null;
  for ( const r of rows ) {
    const first = r[col] ?? "";
    if ( isTitle(first) ) { current = first; out[current] = []; continue; }
    if ( !current ) continue;
    const span = range(first);
    if ( span ) out[current].push({ span, cells: r.slice(col, col + width) });
  }
  return out;
}

/* ---------- Tesouro por ND ---------- */
function buildND() {
  const rows = read("nd");
  const table = {};
  const order = [];
  let nd = null;
  for ( const r of rows.slice(1) ) {
    if ( /^(\+%|2D)/.test(r[0]) ) break;
    if ( r[0] && /^(1\/4|1\/2|\d+)$/.test(r[0]) ) {
      nd = r[0];
      order.push(nd);
      table[nd] = { dinheiro: [], itens: [] };
    }
    if ( !nd ) continue;
    const mSpan = range(r[1]);
    if ( mSpan && r[2] ) table[nd].dinheiro.push({ min: mSpan[0], max: mSpan[1], raw: r[2].replace(/\s+/g, " "), spec: moneySpec(r[2]) });
    const iSpan = range(r[4]);
    if ( iSpan && r[5] ) table[nd].itens.push({ min: iSpan[0], max: iSpan[1], raw: r[5].replace(/\s+/g, " "), spec: itemSpec(r[5]) });
  }
  for ( const nd of order ) {
    checkCoverage(`ND ${nd} Dinheiro`, table[nd].dinheiro);
    checkCoverage(`ND ${nd} Itens`, table[nd].itens);
  }
  return { order, table };
}

/* ---------- Riquezas ---------- */
function splitExamples(line) {
  // Split on commas outside parentheses; "…, como canela, gorad, pimenta ou sal" stays one item.
  const parts = [];
  let depth = 0, cur = "";
  for ( const ch of line ) {
    if ( ch === "(" ) depth++;
    if ( ch === ")" ) depth = Math.max(0, depth - 1);
    if ( ch === "," && depth === 0 ) { parts.push(cur.trim()); cur = ""; continue; }
    cur += ch;
  }
  if ( cur.trim() ) parts.push(cur.trim());
  const items = [];
  let glue = false;
  for ( const p of parts ) {
    if ( glue || (/^como\s/i.test(p) && items.length) ) {
      items[items.length - 1] += `, ${p}`;
      glue = true;
      continue;
    }
    items.push(p);
  }
  return items.map(s => s.replace(/[;.]+$/, "").trim()).filter(Boolean);
}

function buildRiquezas() {
  const rows = read("riquezas");
  const out = [];
  let spaces = null;
  for ( const r of rows.slice(2) ) {
    if ( r[0] === "ESPAÇOS DAS RIQUEZAS" ) break;
    const menor = range(r[0]), media = range(r[1]), maior = range(r[2]);
    if ( !menor && !media && !maior ) continue;
    const vm = /^(.+?)\s*\(([\d.]+)\)$/.exec(r[3]);
    if ( !vm ) throw new Error(`Valor de riqueza não reconhecido: "${r[3]}"`);
    const examples = [];
    for ( const line of r[4].split(/\n/).map(s => s.trim()).filter(Boolean) ) {
      const lm = /^(—|[\d,]+\s*espaços?)\s*:\s*(.+)$/i.exec(line);
      if ( !lm ) throw new Error(`Linha de exemplos não reconhecida: "${line}"`);
      const sp = lm[1] === "—" ? "—" : lm[1].replace(/\s*espaços?/i, "").trim();
      examples.push({ spaces: sp, items: splitExamples(lm[2]) });
    }
    out.push({ menor, media, maior, value: { ...diceTimes(vm[1]), avg: brNumber(vm[2]) }, examples });
  }
  for ( const tier of ["menor", "media", "maior"] ) {
    checkCoverage(`Riquezas ${tier}`, out.filter(r => r[tier]).map(r => ({ min: r[tier][0], max: r[tier][1] })));
  }
  // Optional 1d20 "Espaços das riquezas" table.
  const start = rows.findIndex(r => r[0] === "ESPAÇOS DAS RIQUEZAS");
  spaces = [];
  for ( const r of rows.slice(start + 2) ) {
    const m = /^(\d+)(?:\s*a\s*(\d+))?$/.exec(r[0]);
    if ( !m ) continue;
    spaces.push({ min: Number(m[1]), max: Number(m[2] ?? m[1]), spaces: r[1], text: r[2] });
  }
  checkCoverage("Espaços das riquezas", spaces, 20);
  return { list: out, spaces };
}

/* ---------- simple d% lists ---------- */
function simpleList(label, sections, title, map, max = 100) {
  const rows = sections[title];
  if ( !rows ) throw new Error(`${label}: seção "${title}" não encontrada`);
  const list = rows.map(({ span, cells }) => ({ min: span[0], max: span[1], ...map(cells) }));
  checkCoverage(label, list, max);
  return list;
}
const ref = (book, pg) => ({ book, page: page(pg) });

function buildDiversos() {
  const rows = read("diversos");
  const list = [];
  for ( const r of rows.slice(1) ) {
    const span = range(r[0]);
    if ( span ) list.push({ min: span[0], max: span[1], name: r[1], ...ref(r[2], r[3]) });
  }
  checkCoverage("Itens diversos", list);
  return list;
}

function buildEquipamentos() {
  const rows = read("equipamentos");
  const pick = (col, title, label) => simpleList(label, groupSections(rows, col, 4), title, c => ({ name: c[1], ...ref(c[2], c[3]) }));
  return {
    arma: pick(0, "ARMAS", "Equipamentos: armas"),
    armadura: pick(5, "ARMADURAS & ESCUDOS", "Equipamentos: armaduras e escudos"),
    esoterico: pick(10, "ESOTÉRICOS", "Equipamentos: esotéricos")
  };
}

function buildPocoes() {
  const rows = read("pocoes");
  const list = [];
  for ( const r of rows.slice(1) ) {
    const span = range(r[0]);
    if ( span ) list.push({ min: span[0], max: span[1], name: r[1], price: brNumber(r[2]), ...ref(r[3], r[4]) });
  }
  checkCoverage("Poções", list, 120);
  return list;
}

function buildSuperiores() {
  const rows = read("superiores");
  const map = c => {
    const s = stars(c[1]);
    return { name: s.name, double: s.stars === 1, material: s.stars === 2, ...ref(c[2], c[3]) };
  };
  return {
    arma: simpleList("Superiores: armas", groupSections(rows, 0, 4), "MELHORIAS DE ARMAS", map),
    armadura: simpleList("Superiores: armaduras", groupSections(rows, 5, 4), "MELHORIAS DE ARMADURAS & ESCUDOS", map),
    esoterico: simpleList("Superiores: esotéricos", groupSections(rows, 10, 4), "MELHORIAS DE ESOTÉRICOS", map)
  };
}

function buildMagicos() {
  const rows = read("magicos");
  const specificName = /específic[oa]$/i;
  const enchant = flags => c => {
    const s = stars(c[1]);
    const specific = specificName.test(s.name) && !page(c[3]);
    return { name: s.name, ...flags(s.stars), ...(specific ? { specific: true } : {}), ...(specific ? {} : ref(c[2], c[3])) };
  };
  const plain = c => ({ name: c[1], ...ref(c[2], c[3]) });
  const g0 = groupSections(rows, 0, 4), g5 = groupSections(rows, 5, 4), g10 = groupSections(rows, 10, 4);
  return {
    arma: {
      encantos: simpleList("Mágicos: encantos de armas", g0, "ARMAS", enchant(n => (n === 1 ? { double: true } : {}))),
      especificos: simpleList("Mágicos: armas específicas", g0, "ARMAS ESPECÍFICAS", plain)
    },
    armadura: {
      encantos: simpleList("Mágicos: encantos de armaduras", g5, "ARMADURAS & ESCUDOS",
        enchant(n => ({ 1: { onlyArmor: true }, 2: { onlyShield: true }, 3: { double: true } }[n] ?? {}))),
      especificos: simpleList("Mágicos: armaduras específicas", g5, "ARMADURAS & ESCUDOS ESPECÍFICOS", plain)
    },
    esoterico: {
      encantos: simpleList("Mágicos: encantos de esotéricos", g10, "ESOTÉRICOS", enchant(n => (n === 1 ? { needsTwo: true } : {}))),
      especificos: simpleList("Mágicos: esotéricos específicos", g10, "ESOTÉRICOS ESPECÍFICOS", plain)
    }
  };
}

function buildAcessorios() {
  const rows = read("acessorios");
  const map = c => ({ name: c[1], price: brNumber(c[2]), ...ref(c[3], c[4]) });
  return {
    menor: simpleList("Acessórios menores", groupSections(rows, 0, 5), "ACESSÓRIOS MENORES", map),
    medio: simpleList("Acessórios médios", groupSections(rows, 6, 5), "ACESSÓRIOS MÉDIOS", map),
    maior: simpleList("Acessórios maiores", groupSections(rows, 12, 5), "ACESSÓRIOS MAIORES", map)
  };
}

/* ---------- write ---------- */
const nd = buildND();
const riquezas = buildRiquezas();
const data = {
  ND_ORDER: nd.order,
  ND_TABLE: nd.table,
  RIQUEZAS: riquezas.list,
  ESPACOS_RIQUEZA: riquezas.spaces,
  DIVERSOS: buildDiversos(),
  EQUIPAMENTOS: buildEquipamentos(),
  POCOES: buildPocoes(),
  SUPERIORES: buildSuperiores(),
  MAGICOS: buildMagicos(),
  ACESSORIOS: buildAcessorios()
};

const header = `/**
 * Tesorito: tabelas de tesouro. ARQUIVO GERADO por tools/build-tables.mjs, não edite à mão.
 *
 * Fonte: planilha "Geração de Tesouros em Tormenta20" (atualização da Tabela 8-1 do livro básico com
 * Ameaças de Arton, Deuses de Arton e Heróis de Arton).
 * Criação da planilha: Guilherme Dei Svaldi. Riquezas adicionais: Rafael Dei Svaldi.
 * Tormenta é uma criação de Leonel Caldela, Marcelo Cassaro, Guilherme Dei Svaldi, Rafael Dei Svaldi e J. M. Trevisan.
 * Para mais informações, consulte jamboeditora.com.br.
 */
`;
const body = Object.entries(data).map(([k, v]) => `export const ${k} = ${JSON.stringify(v)};\n`).join("\n");
fs.writeFileSync(OUT, `${header}\n${body}`);

const count = (o) => (Array.isArray(o) ? o.length : Object.values(o).reduce((s, v) => s + count(v), 0));
console.log(`tables.mjs escrito (${fs.statSync(OUT).size} bytes)`);
console.log(`ND: ${nd.order.join(" ")}`);
for ( const [k, v] of Object.entries(data) ) if ( k !== "ND_ORDER" && k !== "ND_TABLE" ) console.log(`  ${k}: ${count(v)} linhas`);
