/**
 * Node checks of the generator (no Foundry):  node tools/test-generator.mjs
 * Rolls thousands of treasures for every ND and mode and checks the rules the spreadsheet states.
 */
import { ND_TABLE, POCOES, MAGICOS, SUPERIORES } from "../scripts/tables.mjs";
import { ND_LIST, allEntries, bestEntry, chooseType, coinTotals, displayGroups, generateTreasure, rerollCheck, rerollEntry, rollColumn, totalValue } from "../scripts/generator.mjs";
import { percentileFaces, rollText } from "../scripts/dice.mjs";
import { rng, TIERS } from "../scripts/constants.mjs";

let fails = 0, checks = 0;
const ok = (cond, msg) => { checks++; if ( !cond ) { fails++; console.log(`FAIL ${msg}`); } };

const rand = rng(20261130);
const stats = { kinds: {}, specific: 0, materials: 0, doubles: 0, twoDchoices: 0, potionOver100: 0 };

for ( const nd of ND_LIST ) {
  for ( const mode of ["padrao", "metade", "dobro"] ) {
    for ( let i = 0; i < 700; i++ ) {
      const t = generateTreasure({ nd, mode, rand });
      ok(t.checks.length === (mode === "dobro" ? 4 : 2), `${nd}/${mode}: número de rolagens`);
      for ( const c of t.checks ) {
        const row = ND_TABLE[nd][c.column].find(r => c.roll >= r.min && c.roll <= r.max);
        ok(row && row.raw === c.raw, `${nd}: d% ${c.roll} na linha certa`);
        if ( c.spec.kind === "nada" ) ok(c.entries.length === 0, "nada sem entradas");
        if ( c.count ) ok(c.entries.length === c.count.total, `${c.raw}: quantidade ${c.count.total}`);
      }
      for ( const e of allEntries(t) ) {
        stats.kinds[e.kind] = (stats.kinds[e.kind] ?? 0) + 1;
        ok(typeof e.name === "string" && e.name.length > 0, `${e.kind}: sem nome`);
        ok(!/undefined|NaN/.test(`${e.name} ${e.detail}`), `${e.kind}: texto quebrado "${e.name} · ${e.detail}"`);
        if ( e.kind === "moedas" ) {
          ok(Number.isInteger(e.amount) && e.amount >= 0, "moedas inteiras");
          if ( mode === "metade" ) ok(e.halved, "metade marcada");
        }
        if ( e.kind === "riqueza" ) ok(e.value > 0 && e.rolls[0].total <= 100, "riqueza com valor e d% ≤ 100");
        if ( e.kind === "pocao" ) {
          ok(e.rolls[0].total >= 1 && e.rolls[0].total <= 120, "poção d% 1..120");
          if ( e.rolls[0].total > 100 ) stats.potionOver100++;
        }
        if ( e.kind === "superior" ) {
          const slots = e.parts.reduce((s, p) => s + (p.double ? 2 : 1), 0);
          ok(slots === e.spec.n, `superior: ${slots} de ${e.spec.n} melhorias (${e.detail})`);
          ok(new Set(e.parts.map(p => p.base)).size === e.parts.length, "superior: melhoria repetida");
          stats.materials += e.parts.filter(p => /\(/.test(p.name)).length;
          stats.doubles += e.parts.filter(p => p.double).length;
        }
        if ( e.kind === "magico" ) {
          if ( e.type === "acessorio" ) ok(e.value > 0, "acessório com preço");
          else if ( e.specific ) stats.specific++;
          else {
            const slots = e.parts.reduce((s, p) => s + (p.double ? 2 : 1), 0);
            ok(slots === TIERS[e.tier].count, `mágico ${e.tier}: ${slots} encantos (${e.name}: ${e.detail})`);
            const shield = /^(escudo|broquel)/i.test(e.name);
            for ( const p of e.parts ) {
              const row = MAGICOS[e.type].encantos.find(r => r.name === p.name);
              if ( row?.onlyArmor ) ok(!shield, `${p.name} só armadura, saiu em ${e.name}`);
              if ( row?.onlyShield ) ok(shield, `${p.name} só escudo, saiu em ${e.name}`);
              if ( row?.needsTwo ) ok(TIERS[e.tier].count >= 2, `${p.name} pede 2 encantos`);
            }
          }
        }
        if ( e.choice ) {
          stats.twoDchoices++;
          ok(e.choice.options.length === 2 && e.choice.options.includes(e.type), "2D: escolha válida");
        }
      }
      ok(Number.isFinite(totalValue(t)), "valor total");
      displayGroups(t);
      bestEntry(t);
    }
  }
}

/* Forced rows. */
const r1 = rollColumn("20", "itens", "padrao", rand, 100);
ok(r1.spec.kind === "magico" && r1.spec.tier === "maior" && r1.spec.twoD, "ND 20 itens 100 = Mágico (maior) 2D");
const r2 = rollColumn("1/4", "dinheiro", "padrao", rand, 30);
ok(r2.spec.kind === "nada" && r2.entries.length === 0, "ND 1/4 dinheiro 30 = nada");
const r3 = rollColumn("12", "itens", "padrao", rand, 50);
ok(r3.spec.kind === "pocao" && r3.spec.plus && r3.count.formula === "1d3+1", "ND 12 itens 50 = 1d3+1 poções +%");

/* Editing. */
let t = generateTreasure({ nd: "15", mode: "dobro", rand });
const before = JSON.stringify(t);
const c0 = t.checks[0];
t = rerollCheck(t, c0.id, rand);
ok(t.checks[0].id !== c0.id && t.checks.length === 4, "rerollCheck troca só uma coluna");
ok(JSON.parse(before).checks[1].id === t.checks[1].id, "rerollCheck mantém as outras");
let twoD = null;
for ( let i = 0; i < 400 && !twoD; i++ ) {
  const x = generateTreasure({ nd: "19", rand });
  const e = allEntries(x).find(y => y.choice);
  if ( e ) twoD = { t: x, e };
}
ok(!!twoD, "achou um 2D com escolha");
if ( twoD ) {
  const other = twoD.e.choice.options.find(o => o !== twoD.e.type);
  const t2 = chooseType(twoD.t, twoD.e.id, other, rand);
  const e2 = allEntries(t2).find(y => y.choice && JSON.stringify(y.typeDice) === JSON.stringify(twoD.e.typeDice));
  ok(e2 && e2.type === other && e2.choice.chosen === other, `chooseType troca para ${other}`);
  const t3 = rerollEntry(t2, e2.id, rand);
  ok(allEntries(t3).length === allEntries(t2).length, "rerollEntry mantém a quantidade");
}

/* Dice helpers. */
ok(JSON.stringify(percentileFaces(47)) === '["40","7"]', "d% 47 → 40 e 7");
ok(JSON.stringify(percentileFaces(100)) === '["00","0"]', "d% 100 → 00 e 0");
ok(JSON.stringify(percentileFaces(5)) === '["00","5"]', "d% 5 → 00 e 5");
ok(rollText({ formula: "3d8", results: [4, 7, 2], bonus: 0, total: 13 }, { mult: 10 }) === "3d8×10: 4 + 7 + 2 = 13", "rollText");

/* Sample output. */
const sample = generateTreasure({ nd: "9", mode: "dobro", title: "Covil do necromante", rand: rng(7) });
console.log(`\nExemplo ND 9 dobro:`);
for ( const c of sample.checks ) console.log(`  ${c.column} d% ${c.roll} → ${c.raw}${c.count ? ` (${c.count.formula} = ${c.count.total})` : ""}`);
for ( const g of displayGroups(sample) ) console.log(`   ${g.qty > 1 ? `${g.qty}× ` : ""}${g.name} — ${g.detail}${g.ref ? ` [${g.ref}]` : ""}${typeof g.value === "number" ? ` = ${g.value} T$` : ""}`);
console.log(`  moedas:`, coinTotals(sample), `valor: ${totalValue(sample)} T$`);

console.log(`\nEstatísticas:`, stats);
console.log(fails ? `\n${fails} falha(s) em ${checks} checagens` : `\ntudo ok (${checks} checagens)`);
process.exit(fails ? 1 : 0);
