/**
 * Tesorito: entry point.
 *
 * The GM opens the window from the "Tesorito" button in the Token controls, a keybinding (no key by default)
 * or `game.modules.get("tesorito").api.open()`. Players never open it: they see the dice and the treasure
 * screen when the GM reveals one, and a "Rolar os dados" screen when the GM asks them to roll.
 */
import { MODULE_ID, MODULE_TITLE, QUERY_ROLL } from "./constants.mjs";
import { registerSettings } from "./store.mjs";
import { watchUncaught } from "./errors.mjs";
import { TesoritoApp } from "./janela-mestre.mjs";
import { LookApp } from "./look.mjs";
import { CUSTOM_FONTS_SETTING, applyTheme, preloadFonts } from "./theme.mjs";
import { askPlayer, closeForAll, handleRollQuery, listenSocket, revealToAll, rollTreasure } from "./net.mjs";
import { closeTreasure, playTreasure } from "./screen.mjs";
import { postChat } from "./chat.mjs";
import * as tables from "./tables.mjs";

Hooks.once("init", () => {
  console.info(`${MODULE_ID} | ${MODULE_TITLE} ${game.modules.get(MODULE_ID)?.version ?? ""} carregado`);
  watchUncaught();
  registerSettings();
  game.settings.registerMenu(MODULE_ID, "aparenciaMenu", {
    name: "Aparência",
    label: "Cores e fontes",
    hint: "Paleta da tinta (prontas ou suas cores), fontes e tamanho dos títulos da tela do tesouro. Vale para todos.",
    icon: "fa-solid fa-palette",
    type: LookApp,
    restricted: true
  });
  CONFIG.queries ??= {};
  CONFIG.queries[QUERY_ROLL] = handleRollQuery;
  game.keybindings.register(MODULE_ID, "open", {
    name: "Abrir o Tesorito",
    hint: "Só o mestre.",
    editable: [],
    restricted: true,
    onDown: () => {
      TesoritoApp.open();
      return true;
    }
  });
});

Hooks.once("ready", () => {
  applyTheme();
  listenSocket();
  const module = game.modules.get(MODULE_ID);
  if ( !module ) return;
  const gmOnly = () => {
    if ( !game.user.isGM ) throw new Error(`${MODULE_TITLE}: só o mestre.`);
  };
  module.api = {
    /** Open the GM window. */
    open: () => TesoritoApp.open(),
    /** Open the look window (palette, fonts). */
    aparencia: () => LookApp.open(),
    /**
     * Roll a treasure without showing it. params: { nd: "1/4"|"1/2"|"1".."20", mode: "padrao"|"metade"|"dobro",
     * columns: { dinheiro, itens }, title }. Returns the treasure object.
     */
    gerar: (params = {}) => rollTreasure({ nd: "1", ...params }),
    /** Roll and reveal to everybody. Resolves when the GM's screen closes. */
    rolar: (params = {}) => {
      gmOnly();
      return revealToAll(rollTreasure({ nd: "1", ...params }));
    },
    /** Reveal a treasure already generated (api.gerar). */
    revelar: (treasure, options = {}) => {
      gmOnly();
      return revealToAll(treasure, options);
    },
    /** Ask a player (user id) to roll. Returns the request id. */
    pedir: (userId, params = {}) => askPlayer(userId, { nd: "1", ...params }),
    /** Show a treasure only on this screen. */
    mostrar: (treasure, options = {}) => playTreasure(treasure, options),
    /** Close the treasure screen (everyone, when called by the GM). */
    fechar: () => (game.user.isGM ? closeForAll() : closeTreasure()),
    /** Post a treasure to the chat. */
    chat: treasure => postChat(treasure, { force: true }),
    /** The tables from the spreadsheet. */
    tabelas: tables
  };
});

Hooks.on(`${MODULE_ID}.changed`, () => TesoritoApp.refresh());
Hooks.on("userConnected", () => TesoritoApp.refresh());
/* Fonts added in Foundry's font settings show up in the look window's lists. */
Hooks.on("closeFontConfig", () => LookApp.refresh());
/* So do the ones saved in StarDust's Custom Fonts (a world setting: these hooks run on every client). */
const onCustomFonts = setting => {
  if ( setting?.key !== CUSTOM_FONTS_SETTING ) return;
  LookApp.refresh();
  setTimeout(() => preloadFonts(), 0);
};
Hooks.on("createSetting", onCustomFonts);
Hooks.on("updateSetting", onCustomFonts);

/* v13: controls is a record of controls, each with a record of tools. GM only. */
Hooks.on("getSceneControlButtons", controls => {
  const tokens = controls?.tokens;
  if ( !tokens?.tools || !game.user?.isGM ) return;
  tokens.tools.tesorito = {
    name: "tesorito",
    title: MODULE_TITLE,
    icon: "fa-solid fa-gem",
    order: Object.keys(tokens.tools).length,
    button: true,
    visible: true,
    onChange: () => TesoritoApp.open()
  };
});
