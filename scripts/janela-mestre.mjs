/**
 * Tesorito: the GM window. Pick the ND, Padrão / Metade / Dobro and the columns, then either
 *  - "Rolar e revelar": roll and show it to everybody at once, or
 *  - "Gerar prévia": see the result first, re-roll a column or an item, pick the 2D type, then reveal;
 *  - or ask a player to roll (the player gets a "Rolar os dados" screen).
 * Plain ApplicationV2 (HTML built here, no Handlebars).
 */
import { COLUMNS, MODES, MODULE_ID, MODULE_TITLE, TYPES, escapeHTML, fmt, random } from "./constants.mjs";
import { ND_LIST, allEntries, chooseType, coinTotals, displayGroups, rerollCheck, rerollEntry, totalValue } from "./generator.mjs";
import { rollLine, rollText } from "./dice.mjs";
import { iconSVG, splashSVG } from "./ink.mjs";
import { getHistory, historyItem, loadForm, saveForm } from "./store.mjs";
import { askPlayer, cancelAsk, closeForAll, pendingAsks, revealToAll, rollTreasure } from "./net.mjs";
import { playTreasure } from "./screen.mjs";
import { postChat } from "./chat.mjs";
import { LookApp } from "./look.mjs";
import { guardActions } from "./errors.mjs";

const { ApplicationV2 } = foundry.applications.api;
const APP_ID = `${MODULE_ID}-app`;

export class TesoritoApp extends ApplicationV2 {
  constructor(options = {}) {
    super(options);
    this.choices = loadForm();
    this.draft = null;
  }

  static DEFAULT_OPTIONS = {
    id: APP_ID,
    classes: ["tesorito-app"],
    window: { title: "Tesorito: tesouro por ND", icon: "fa-solid fa-gem", resizable: true },
    position: { width: 640, height: 740 },
    actions: guardActions({
      mode: TesoritoApp.#onMode,
      generate: TesoritoApp.#onGenerate,
      revealNow: TesoritoApp.#onRevealNow,
      reveal: TesoritoApp.#onReveal,
      previewMe: TesoritoApp.#onPreviewMe,
      discard: TesoritoApp.#onDiscard,
      rerollCheck: TesoritoApp.#onRerollCheck,
      rerollEntry: TesoritoApp.#onRerollEntry,
      choose: TesoritoApp.#onChoose,
      ask: TesoritoApp.#onAsk,
      cancelAsk: TesoritoApp.#onCancelAsk,
      replay: TesoritoApp.#onReplay,
      replayChat: TesoritoApp.#onReplayChat,
      replayMe: TesoritoApp.#onReplayMe,
      closeAll: TesoritoApp.#onCloseAll,
      look: () => LookApp.open()
    })
  };

  static open() {
    if ( !game.user.isGM ) {
      ui.notifications.warn(`${MODULE_TITLE}: só o mestre gera tesouros.`);
      return null;
    }
    const existing = foundry.applications.instances.get(APP_ID);
    if ( existing ) {
      existing.render({ force: true });
      existing.bringToFront?.();
      return existing;
    }
    const app = new TesoritoApp();
    app.render({ force: true });
    return app;
  }

  static refresh() {
    const app = foundry.applications.instances.get(APP_ID);
    if ( app?.rendered ) app.render();
  }

  /* ---------------- render ---------------- */

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const players = game.users.filter(u => !u.isGM).map(u => ({ id: u.id, name: u.name, active: u.active }));
    if ( this.choices.who !== "gm" && !players.some(p => p.id === this.choices.who) ) this.choices.who = "gm";
    return Object.assign(context, {
      form: this.choices,
      players,
      draft: this.draft,
      pending: pendingAsks(),
      history: getHistory()
    });
  }

  async _renderHTML(context) {
    return `<div class="tsa">${this.#setupHTML(context)}<div class="tsa-body">${this.#bodyHTML(context)}</div></div>`;
  }

  _replaceHTML(result, content) {
    const scroll = content.querySelector(".tsa-body")?.scrollTop ?? 0;
    content.innerHTML = result;
    const body = content.querySelector(".tsa-body");
    if ( body ) body.scrollTop = scroll;
  }

  async _onRender(context, options) {
    await super._onRender?.(context, options);
    const root = this.element;
    const read = () => {
      const q = s => root.querySelector(s);
      this.choices.nd = q("select[name=nd]")?.value ?? this.choices.nd;
      this.choices.dinheiro = !!q("input[name=dinheiro]")?.checked;
      this.choices.itens = !!q("input[name=itens]")?.checked;
      this.choices.title = q("input[name=title]")?.value ?? "";
      this.choices.who = q("select[name=who]")?.value ?? "gm";
      saveForm(this.choices);
    };
    for ( const el of root.querySelectorAll(".tsa-setup select, .tsa-setup input[type=checkbox]") ) {
      el.addEventListener("change", () => {
        read();
        this.render();
      });
    }
    root.querySelector("input[name=title]")?.addEventListener("change", read);
  }

  #setupHTML({ form, players, pending }) {
    const nds = ND_LIST.map(nd => `<option value="${nd}" ${nd === form.nd ? "selected" : ""}>${nd}</option>`).join("");
    const modes = Object.entries(MODES).map(([k, m]) => `<button type="button" data-action="mode" data-mode="${k}" class="${k === form.mode ? "is-on" : ""}" data-tooltip="${escapeHTML(m.hint)}">${m.label}</button>`).join("");
    const who = [`<option value="gm">Eu, o mestre</option>`, ...players.map(p => `<option value="${p.id}" ${p.id === form.who ? "selected" : ""} ${p.active ? "" : "disabled"}>${escapeHTML(p.name)}${p.active ? "" : " (desconectado)"}</option>`)].join("");
    const byPlayer = form.who !== "gm";
    const noColumn = !form.dinheiro && !form.itens;
    const actions = byPlayer
      ? `<button type="button" class="tsa-primary" data-action="ask" ${noColumn ? "disabled" : ""}><i class="fa-solid fa-hand-point-right"></i> Pedir para rolar</button>`
      : `<button type="button" class="tsa-primary" data-action="revealNow" ${noColumn ? "disabled" : ""}><i class="fa-solid fa-dice-d20"></i> Rolar e revelar</button>
         <button type="button" data-action="generate" ${noColumn ? "disabled" : ""}><i class="fa-solid fa-eye"></i> Gerar prévia</button>`;
    const waiting = pending.map(p => `<div class="tsa-pending"><i class="fa-solid fa-spinner fa-spin"></i><span>Esperando <b>${escapeHTML(p.name)}</b> rolar (ND ${escapeHTML(p.params.nd)}, ${escapeHTML(MODES[p.params.mode]?.label ?? "")})</span><button type="button" data-action="cancelAsk" data-request="${p.requestId}">Cancelar</button></div>`).join("");
    return `<section class="tsa-setup">
      <span class="tsa-setup-splash">${splashSVG(91, { fingers: 9, reach: 0.9, drops: 16 })}</span>
      <div class="tsa-line">
        <label class="tsa-field"><span>ND</span><select name="nd">${nds}</select></label>
        <span class="tsa-seg" role="group" aria-label="Tesouro">${modes}</span>
        <label class="tsa-check"><input type="checkbox" name="dinheiro" ${form.dinheiro ? "checked" : ""}> Dinheiro</label>
        <label class="tsa-check"><input type="checkbox" name="itens" ${form.itens ? "checked" : ""}> Itens</label>
      </div>
      <div class="tsa-line">
        <label class="tsa-field is-wide"><span>Origem</span><input type="text" name="title" maxlength="120" value="${escapeHTML(form.title)}" placeholder="Opcional. Ex.: covil do necromante"></label>
        <label class="tsa-field"><span>Quem rola</span><select name="who">${who}</select></label>
      </div>
      <p class="tsa-hint">${escapeHTML(MODES[form.mode].hint)}${noColumn ? " Marque ao menos uma coluna." : ""}${byPlayer ? " O jogador vê uma tela para rolar; o resultado aparece para todos." : ""}</p>
      <div class="tsa-line tsa-actions">${actions}
        <span style="flex:1"></span>
        <button type="button" class="tsa-icon-btn" data-action="look" data-tooltip="Aparência: cores da tinta e fontes"><i class="fa-solid fa-palette"></i></button>
        <button type="button" class="tsa-icon-btn" data-action="closeAll" data-tooltip="Fechar a tela do tesouro em todos"><i class="fa-solid fa-xmark"></i></button>
      </div>
      ${waiting}
    </section>`;
  }

  #bodyHTML({ draft, history }) {
    const preview = draft ? this.#draftHTML(draft) : `<p class="tsa-empty">Gere uma prévia para conferir antes de revelar, ou role e revele direto.</p>`;
    const hist = history.length ? `<section class="tsa-history"><h4>Últimos tesouros</h4><ol>${history.map(t => {
      const n = allEntries(t).length;
      const when = new Date(t.created).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      const summary = `ND ${t.nd} · ${MODES[t.mode]?.label ?? ""} · ${n ? `${n} ${n === 1 ? "resultado" : "resultados"}` : "nada"}${totalValue(t) ? ` · ${fmt(totalValue(t))} T$` : ""}${t.title ? ` · ${t.title}` : ""}${t.rolledBy ? ` · ${t.rolledBy}` : ""}`;
      return `<li><span title="${escapeHTML(summary)}">${when} · ${escapeHTML(summary)}</span>
        <button type="button" class="tsa-icon-btn" data-action="replayMe" data-id="${t.id}" data-tooltip="Ver de novo (só você)"><i class="fa-solid fa-eye"></i></button>
        <button type="button" class="tsa-icon-btn" data-action="replay" data-id="${t.id}" data-tooltip="Mostrar de novo para todos"><i class="fa-solid fa-repeat"></i></button>
        <button type="button" class="tsa-icon-btn" data-action="replayChat" data-id="${t.id}" data-tooltip="Mandar ao chat de novo"><i class="fa-solid fa-comment"></i></button>
      </li>`;
    }).join("")}</ol></section>` : "";
    return preview + hist;
  }

  #draftHTML(t) {
    const cards = t.checks.map(c => {
      const count = c.count ? `<span class="tsa-count">${escapeHTML(rollText(c.count))}</span>` : "";
      const entries = c.entries.length
        ? `<ul class="tsa-entries">${c.entries.map(e => this.#entryHTML(e)).join("")}</ul>`
        : `<div class="tsa-nothing">Nada nesta coluna.</div>`;
      return `<article class="tsa-check-card">
        <header class="tsa-check-head">
          <span class="tsa-col">${escapeHTML(COLUMNS[c.column]?.label ?? c.column)}</span>
          <span class="tsa-d" data-tooltip="d% rolado">${c.roll}</span>
          <span class="tsa-raw">${escapeHTML(c.raw)}</span>${count}
          <span class="tsa-spacer"></span>
          <button type="button" class="tsa-icon-btn" data-action="rerollCheck" data-check="${c.id}" data-tooltip="Rolar esta coluna de novo"><i class="fa-solid fa-rotate"></i></button>
        </header>
        ${entries}
      </article>`;
    }).join("");
    const total = totalValue(t);
    const coins = Object.entries(coinTotals(t)).map(([k, v]) => `${fmt(v)} ${k}`).join(" · ");
    const groups = displayGroups(t).length;
    return `<div class="tsa-head"><h3>Prévia</h3><small>ND ${escapeHTML(t.nd)} · ${escapeHTML(MODES[t.mode]?.label ?? "")}${t.title ? ` · ${escapeHTML(t.title)}` : ""} · ${groups} ${groups === 1 ? "linha" : "linhas"} na tela</small></div>
      ${cards}
      <div class="tsa-total">Valor conhecido: <strong>${fmt(total)} T$</strong>${coins ? `<small>(${escapeHTML(coins)} em moedas)</small>` : ""}
        <span class="tsa-spacer"></span>
        <button type="button" data-action="previewMe"><i class="fa-solid fa-eye"></i> Ver só eu</button>
        <button type="button" data-action="discard"><i class="fa-solid fa-trash"></i> Descartar</button>
        <button type="button" class="tsa-primary" data-action="reveal"><i class="fa-solid fa-wand-magic-sparkles"></i> Revelar para todos</button>
      </div>
      <p class="tsa-note">As melhorias e os encantos seguem as regras de rolar de novo da planilha (repetidos, "conta como 2", só armadura/só escudo). Se algum não fizer sentido para o item, role o item de novo.</p>`;
  }

  #entryHTML(e) {
    const value = typeof e.value === "number" && e.value > 0 ? `<span class="tsa-entry-value">${fmt(e.value)} T$</span>` : "";
    const rolls = (e.rolls ?? []).map(r => rollLine(r, { mult: r.label === "Moedas" || r.label === "Valor" ? e.mult ?? 1 : 1 })).join(" · ");
    const choice = e.choice ? `<div class="tsa-choice">2D (${e.typeDice.join(" e ")}):
      ${e.choice.options.map(o => `<button type="button" data-action="choose" data-entry="${e.id}" data-type="${o}" class="${o === e.type ? "is-on" : ""}">${escapeHTML(TYPES[o]?.label ?? o)}</button>`).join("")}</div>` : "";
    return `<li class="tsa-entry tsr-r-${escapeHTML(e.rarity)}">
      ${iconSVG(e.icon)}
      <div class="tsa-entry-main">
        <span class="tsa-entry-name">${escapeHTML(e.name)}</span>
        <span class="tsa-entry-detail">${escapeHTML(e.detail ?? "")}</span>
        ${e.ref ? `<span class="tsa-entry-ref">${escapeHTML(e.ref)}</span>` : ""}
        <span class="tsa-entry-rolls">${escapeHTML(rolls)}</span>
        ${choice}
      </div>
      <div class="tsa-entry-side">${value}
        <button type="button" class="tsa-icon-btn" data-action="rerollEntry" data-entry="${e.id}" data-tooltip="Rolar este item de novo"><i class="fa-solid fa-dice"></i></button>
      </div>
    </li>`;
  }

  /* ---------------- actions ---------------- */

  #params() {
    if ( !this.choices.dinheiro && !this.choices.itens ) throw new Error("Marque ao menos uma coluna (Dinheiro ou Itens).");
    return {
      nd: this.choices.nd,
      mode: this.choices.mode,
      columns: { dinheiro: this.choices.dinheiro, itens: this.choices.itens },
      title: this.choices.title.trim()
    };
  }

  static async #onMode(event, target) {
    this.choices.mode = MODES[target.dataset.mode] ? target.dataset.mode : "padrao";
    saveForm(this.choices);
    this.render();
  }

  static async #onGenerate() {
    this.draft = rollTreasure(this.#params());
    this.render();
  }

  static async #onRevealNow() {
    const t = rollTreasure(this.#params());
    this.draft = null;
    this.render();
    revealToAll(t);
  }

  static async #onReveal() {
    if ( !this.draft ) return;
    const t = { ...this.draft, created: Date.now() };
    this.draft = null;
    this.render();
    revealToAll(t);
  }

  static async #onPreviewMe() {
    if ( this.draft ) playTreasure(this.draft);
  }

  static async #onDiscard() {
    this.draft = null;
    this.render();
  }

  static async #onRerollCheck(event, target) {
    if ( !this.draft ) return;
    this.draft = rerollCheck(this.draft, target.dataset.check, random);
    this.render();
  }

  static async #onRerollEntry(event, target) {
    if ( !this.draft ) return;
    this.draft = rerollEntry(this.draft, target.dataset.entry, random);
    this.render();
  }

  static async #onChoose(event, target) {
    if ( !this.draft ) return;
    this.draft = chooseType(this.draft, target.dataset.entry, target.dataset.type, random);
    this.render();
  }

  static async #onAsk() {
    const params = this.#params();
    askPlayer(this.choices.who, params);
    const name = game.users.get(this.choices.who)?.name ?? "o jogador";
    ui.notifications.info(`${MODULE_TITLE}: pedido enviado para ${name}.`);
  }

  static async #onCancelAsk(event, target) {
    cancelAsk(target.dataset.request);
  }

  static async #onReplay(event, target) {
    const t = historyItem(target.dataset.id);
    if ( !t ) throw new Error("Esse tesouro saiu do histórico.");
    revealToAll(t, { chat: false, history: false });
  }

  static async #onReplayMe(event, target) {
    const t = historyItem(target.dataset.id);
    if ( !t ) throw new Error("Esse tesouro saiu do histórico.");
    playTreasure(t, { skipDice: true });
  }

  static async #onReplayChat(event, target) {
    const t = historyItem(target.dataset.id);
    if ( !t ) throw new Error("Esse tesouro saiu do histórico.");
    await postChat(t, { force: true });
  }

  static async #onCloseAll() {
    closeForAll();
  }
}
