import { MODULE_ID, MODULE_TITLE, QUERY_ROLL, SOCKET, random, uid } from "./constants.mjs";
import { generateTreasure } from "./generator.mjs";
import { closeTreasure, currentId, hidePrompt, playTreasure, showPrompt } from "./screen.mjs";
import { postChat } from "./chat.mjs";
import { pushHistory } from "./store.mjs";

const pending = new Map();

const changed = () => Hooks.callAll(`${MODULE_ID}.changed`);

function emit(msg) {
  game.socket.emit(SOCKET, { ...msg, from: game.user.id });
}

const isFromGM = (msg, senderId) => !!(game.users.get(senderId) ?? game.users.get(msg.from))?.isGM;

let reveals = Promise.resolve();

export function listenSocket() {
  game.socket.on(SOCKET, (msg, senderId) => {
    if ( !msg || typeof msg !== "object" || !isFromGM(msg, senderId) ) return;
    switch ( msg.action ) {
      case "reveal":
        if ( msg.treasure?.checks ) playTreasure(msg.treasure);
        break;
      case "close":
        closeTreasure(msg.id ?? null);
        break;
      case "prompt":
        if ( msg.to === game.user.id ) {
          showPrompt(msg, {
            onRoll: () => answerPrompt(msg, false),
            onDismiss: () => answerPrompt(msg, true).catch(() => {})
          });
        }
        break;
      case "cancelPrompt":
        if ( !msg.to || msg.to === game.user.id ) hidePrompt(msg.requestId);
        break;
    }
  });
}

export async function revealToAll(t, { chat = true, history = true } = {}) {
  if ( !game.user.isGM ) throw new Error("Só o mestre revela tesouros.");
  const shown = reveals.then(() => reveal(t, { chat, history }));
  reveals = shown.catch(() => {});
  return shown;
}

async function reveal(t, { chat, history }) {
  if ( history ) {
    await pushHistory(t);
    changed();
  }
  let posted = !chat;
  const post = () => {
    if ( posted ) return;
    posted = true;
    postChat(t).catch(err => console.error(`${MODULE_ID} |`, err));
  };
  emit({ action: "reveal", treasure: t });
  await playTreasure(t, { host: true, onResult: post, onClose: () => emit({ action: "close", id: t.id }) });
  post();
}

export function closeForAll() {
  if ( !game.user.isGM ) return;
  emit({ action: "close", id: null });
  closeTreasure(currentId());
}

export function rollTreasure(params) {
  return generateTreasure({ ...params, rand: random });
}

export function askPlayer(userId, params) {
  if ( !game.user.isGM ) throw new Error("Só o mestre pede rolagens.");
  const user = game.users.get(userId);
  if ( !user ) throw new Error("Jogador não encontrado.");
  if ( !user.active ) throw new Error(`${user.name} não está conectado.`);
  for ( const [id, p] of pending ) if ( p.userId === userId ) cancelAsk(id);
  const requestId = uid("r");
  pending.set(requestId, { userId, params: { ...params }, created: Date.now() });
  emit({ action: "prompt", to: userId, requestId, nd: params.nd, mode: params.mode, title: params.title ?? "", gmName: game.user.name });
  changed();
  return requestId;
}

export function cancelAsk(requestId) {
  const p = pending.get(requestId);
  if ( !p ) return;
  pending.delete(requestId);
  emit({ action: "cancelPrompt", to: p.userId, requestId });
  changed();
}

export const pendingAsks = () => [...pending.entries()].map(([requestId, p]) => ({
  requestId, userId: p.userId, name: game.users.get(p.userId)?.name ?? "?", params: p.params, created: p.created
}));

export async function handleRollQuery(data) {
  const p = pending.get(data?.requestId);
  if ( !p ) return { ok: false, reason: "Esse pedido de rolagem não vale mais." };
  if ( p.userId !== data.userId ) return { ok: false, reason: "Esse pedido é de outro jogador." };
  pending.delete(data.requestId);
  changed();
  const name = game.users.get(p.userId)?.name ?? "O jogador";
  if ( data.decline ) {
    ui.notifications.info(`${MODULE_TITLE}: ${name} deixou a rolagem para depois.`);
    return { ok: true };
  }
  const t = rollTreasure(p.params);
  t.rolledBy = name;
  revealToAll(t).catch(err => console.error(`${MODULE_ID} |`, err));
  return { ok: true };
}

async function answerPrompt(msg, decline) {
  const gm = game.users.get(msg.from);
  if ( !gm?.active ) throw new Error("O mestre que pediu a rolagem não está mais conectado.");
  const res = await gm.query(QUERY_ROLL, { requestId: msg.requestId, userId: game.user.id, decline }, { timeout: 15000 });
  if ( !res?.ok ) throw new Error(res?.reason ?? "O mestre não recebeu a rolagem.");
  return res;
}
