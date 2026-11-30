/**
 * Tesorito: the chat record of a treasure (after the reveal). Font Awesome icons, no inline SVG.
 */
import { COLUMNS, MODES, MODULE_ID, escapeHTML, fmt } from "./constants.mjs";
import { coinTotals, displayGroups, isEmpty, totalValue } from "./generator.mjs";
import { rollLine, rollText } from "./dice.mjs";
import { ICON_FA } from "./ink.mjs";

export function chatHTML(t) {
  const groups = displayGroups(t);
  const total = totalValue(t);
  const coins = Object.entries(coinTotals(t)).map(([k, v]) => `${fmt(v)} ${k}`).join(" · ");
  const sub = [`ND ${t.nd}`, MODES[t.mode]?.label, t.title, t.rolledBy ? `rolado por ${t.rolledBy}` : ""].filter(Boolean).join(" · ");
  const items = isEmpty(t)
    ? `<p class="tc-empty">Nada desta vez: só poeira e teias.</p>`
    : `<ul>${groups.map(g => {
      const value = typeof g.value === "number" && g.value > 0 ? `<span class="tc-val">${fmt(g.value)} T$</span>` : "<span></span>";
      const qty = g.qty > 1 ? `${g.qty}× ` : "";
      return `<li class="tsr-r-${escapeHTML(g.rarity)}"><i class="${ICON_FA[g.icon] ?? ICON_FA.diverso}"></i><span><b>${qty}${escapeHTML(g.name)}</b><small>${escapeHTML(g.detail ?? "")}${g.ref ? ` · ${escapeHTML(g.ref)}` : ""}</small></span>${value}</li>`;
    }).join("")}</ul>`;
  const rolls = t.checks.map(c => {
    const head = `<b>${escapeHTML(COLUMNS[c.column]?.label ?? c.column)}</b>: d% ${c.roll} → ${escapeHTML(c.raw)}${c.count ? ` (${escapeHTML(rollText(c.count))})` : ""}`;
    const inner = c.entries.map(e => `${escapeHTML(e.name)}: ${e.rolls.map(r => escapeHTML(rollLine(r, { mult: r.label === "Moedas" || r.label === "Valor" ? e.mult ?? 1 : 1 }))).join("; ")}`);
    return `<p>${head}${inner.length ? `<br>${inner.join("<br>")}` : ""}</p>`;
  }).join("");
  return `<div class="tesorito-chat">
    <header><strong>Tesouro!</strong><small>${escapeHTML(sub)}</small></header>
    ${items}
    <footer>
      ${total > 0 ? `Valor conhecido: <strong>${fmt(total)} T$</strong>${coins ? ` (${escapeHTML(coins)} em moedas)` : ""}` : "Sem valor de tabela."}
      <details><summary>Rolagens</summary>${rolls}</details>
    </footer>
  </div>`;
}

/** Post the record, following the "chat" setting. */
export async function postChat(t, { force = false } = {}) {
  const mode = game.settings.get(MODULE_ID, "chat");
  if ( mode === "nenhum" && !force ) return null;
  const cls = globalThis.ChatMessage?.implementation ?? CONFIG.ChatMessage.documentClass;
  const data = {
    content: chatHTML(t),
    speaker: { alias: "Tesorito" },
    flags: { [MODULE_ID]: { treasureId: t.id } }
  };
  if ( mode === "mestre" ) data.whisper = game.users.filter(u => u.isGM).map(u => u.id);
  return cls.create(data);
}
