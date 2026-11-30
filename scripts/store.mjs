/**
 * Tesorito: settings and the history of revealed treasures.
 */
import { MODULE_ID, MODES } from "./constants.mjs";
import { ND_LIST } from "./generator.mjs";
import { registerLookSetting } from "./theme.mjs";

export const CHAT_MODES = {
  publico: "Mensagem para todos",
  mestre: "Só para o mestre (sussurro)",
  nenhum: "Não registrar no chat"
};

const HISTORY_SIZE = 10;

export function registerSettings() {
  game.settings.register(MODULE_ID, "chat", {
    name: "Registro no chat",
    hint: "Depois da revelação, o tesouro fica registrado no chat com as rolagens.",
    scope: "world",
    config: true,
    type: String,
    choices: CHAT_MODES,
    default: "publico"
  });
  game.settings.register(MODULE_ID, "animacao", {
    name: "Animação dos dados",
    hint: "Na rápida, os dados aparecem já parados e a tela do tesouro vem logo depois. Vale só para esta tela.",
    scope: "client",
    config: true,
    type: String,
    choices: { completa: "Completa (dados rolando)", rapida: "Rápida (direto aos números)" },
    default: "completa"
  });
  game.settings.register(MODULE_ID, "sons", {
    name: "Sons do Tesorito",
    hint: "Dados, tinta, moedas e fanfarra (volume da interface do Foundry). Vale só para esta tela.",
    scope: "client",
    config: true,
    type: Boolean,
    default: true
  });
  registerLookSetting();
  game.settings.register(MODULE_ID, "historico", { scope: "world", config: false, type: Object, default: { list: [] } });
  game.settings.register(MODULE_ID, "ultimo", { scope: "client", config: false, type: Object, default: {} });
}

/* ---------- the GM's last choices in the window ---------- */

export function loadForm() {
  const raw = (() => {
    try {
      return game.settings.get(MODULE_ID, "ultimo") ?? {};
    } catch {
      return {};
    }
  })();
  return {
    nd: ND_LIST.includes(String(raw.nd)) ? String(raw.nd) : "1",
    mode: MODES[raw.mode] ? raw.mode : "padrao",
    dinheiro: raw.dinheiro !== false,
    itens: raw.itens !== false,
    title: typeof raw.title === "string" ? raw.title.slice(0, 120) : "",
    who: typeof raw.who === "string" ? raw.who : "gm"
  };
}

export function saveForm(form) {
  return game.settings.set(MODULE_ID, "ultimo", { ...form }).catch(err => console.error(`${MODULE_ID} |`, err));
}

/* ---------- history ---------- */

export function getHistory() {
  try {
    const v = game.settings.get(MODULE_ID, "historico");
    return Array.isArray(v?.list) ? v.list : [];
  } catch {
    return [];
  }
}

export async function pushHistory(t) {
  if ( !game.user.isGM ) return;
  const list = [t, ...getHistory().filter(x => x?.id !== t.id)].slice(0, HISTORY_SIZE);
  await game.settings.set(MODULE_ID, "historico", { list });
}

export const historyItem = id => getHistory().find(t => t?.id === id) ?? null;
