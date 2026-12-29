export function parseDice(text) {
  const t = String(text ?? "").trim().toLowerCase();
  if ( /^\d+$/.test(t) ) return { count: 0, faces: 0, bonus: Number(t) };
  const m = /^(\d+)d(\d+)\s*([+-]\s*\d+)?$/.exec(t);
  if ( !m ) throw new Error(`Fórmula de dados inválida: "${text}"`);
  return { count: Number(m[1]), faces: Number(m[2]), bonus: m[3] ? Number(m[3].replace(/\s+/g, "")) : 0 };
}

export const die = (faces, rand) => Math.floor(rand() * faces) + 1;

export function roll(formula, rand, label = "") {
  const p = parseDice(formula);
  const results = Array.from({ length: p.count }, () => die(p.faces, rand));
  const total = results.reduce((s, v) => s + v, 0) + p.bonus;
  return { label, formula: String(formula).toLowerCase(), faces: p.faces, results, bonus: p.bonus, total };
}

export function d100(rand, label = "d%") {
  const v = die(100, rand);
  return { label, formula: "1d%", faces: 100, results: [v], bonus: 0, total: v };
}

export function pickRow(rows, value) {
  const row = rows.find(r => value >= r.min && value <= r.max);
  if ( !row ) throw new Error(`Nenhuma linha da tabela cobre ${value}.`);
  return row;
}

export function percentileFaces(value) {
  const v = Number(value) % 100;
  return [String(Math.floor(v / 10) * 10).padStart(2, "0"), String(v % 10)];
}

const thousands = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

export function rollText(r, { mult = 1 } = {}) {
  if ( !r ) return "";
  if ( r.formula === "1d%" ) return `d% ${r.results[0]}${r.total !== r.results[0] ? ` (+20% = ${r.total})` : ""}`;
  const dice = r.results.join(" + ");
  const bonus = r.bonus ? ` ${r.bonus > 0 ? "+" : "−"} ${Math.abs(r.bonus)}` : "";
  const sum = r.results.length > 1 || r.bonus ? ` = ${r.total}` : "";
  return `${r.formula}${mult !== 1 ? `×${thousands(mult)}` : ""}: ${dice}${bonus}${sum}`;
}

export function rollLine(r, opts = {}) {
  const text = rollText(r, opts);
  return r?.label && !r.label.startsWith("d%") ? `${r.label} ${text}` : text;
}
