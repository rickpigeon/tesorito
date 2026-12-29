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
    icon: "tsr-ic tsr-ic-palette",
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
    open: () => TesoritoApp.open(),
    aparencia: () => LookApp.open(),
    gerar: (params = {}) => rollTreasure({ nd: "1", ...params }),
    rolar: (params = {}) => {
      gmOnly();
      return revealToAll(rollTreasure({ nd: "1", ...params }));
    },
    revelar: (treasure, options = {}) => {
      gmOnly();
      return revealToAll(treasure, options);
    },
    pedir: (userId, params = {}) => askPlayer(userId, { nd: "1", ...params }),
    mostrar: (treasure, options = {}) => playTreasure(treasure, options),
    fechar: () => (game.user.isGM ? closeForAll() : closeTreasure()),
    chat: treasure => postChat(treasure, { force: true }),
    tabelas: tables
  };
});

Hooks.on(`${MODULE_ID}.changed`, () => TesoritoApp.refresh());
Hooks.on("userConnected", () => TesoritoApp.refresh());
Hooks.on("closeFontConfig", () => LookApp.refresh());
const onCustomFonts = setting => {
  if ( setting?.key !== CUSTOM_FONTS_SETTING ) return;
  LookApp.refresh();
  setTimeout(() => preloadFonts(), 0);
};
Hooks.on("createSetting", onCustomFonts);
Hooks.on("updateSetting", onCustomFonts);

Hooks.on("getSceneControlButtons", controls => {
  const tokens = controls?.tokens;
  if ( !tokens?.tools || !game.user?.isGM ) return;
  tokens.tools.tesorito = {
    name: "tesorito",
    title: MODULE_TITLE,
    icon: "tsr-ic tsr-ic-gem",
    order: Object.keys(tokens.tools).length,
    button: true,
    visible: true,
    onChange: () => TesoritoApp.open()
  };
});
