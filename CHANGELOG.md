# Changelog

## 1.4.0

- Corrige uma falha de segurança: um jogador podia mandar um tesouro forjado com código dentro para a tela do mestre. Atualize se os seus jogadores têm acesso ao console do navegador.
- Dois jogadores que rolam quase juntos agora têm os tesouros mostrados um depois do outro: o próximo começa quando o mestre fecha o atual. Antes o segundo apagava o primeiro no meio dos dados.
- O registro no chat sai sempre, mesmo se a tela for fechada antes do resultado.
- Ícones novos em todas as janelas.
- Textos pequenos maiores e com mais contraste, foco visível no teclado e respeito a "reduzir movimento" também nas janelas.
- A prévia e o chat escrevem "nada" na coluna vazia, e uma quantidade fixa não aparece mais como "1: + 1 = 1".
- Entradas sem o efeito de mola.

## 1.3.0

**Fontes do StarDust's Custom Fonts**
- Com o módulo [StarDust's Custom Fonts](https://github.com/kagangtuya-star/foundry-custom-fonts) ativo no mundo, as fontes cadastradas nele entram nas listas de fontes da janela Aparência, num grupo próprio acima das fontes do Foundry. As que não têm arquivo ficam de fora.
- Sincronizado: uma fonte salva no Custom Fonts aparece na hora, mesmo com a janela Aparência aberta, sem perder o que você já tinha mudado.
- A janela ganha um link para abrir as fontes do Custom Fonts.
- A fonte escolhida é carregada antes de o tesouro aparecer, para a tela não trocar de fonte no meio da animação.
- Se a fonte for apagada no Custom Fonts, a lista mostra "(não encontrada)" e a tela usa a Playfair.
- Sem esse módulo, ou com ele desativado, nada muda.

## 1.2.0

**Três organizações novas com tinta** (Aparência)
- **Faixas**: o título numa pincelada preta no alto, o dinheiro em faixas à esquerda com o valor total embaixo e, à direita, o destaque e os espólios separados por tipo (mágicos, superiores, poções, riquezas, equipamento). Com muitos itens, a lista passa para duas colunas.
- **Respingos**: cada recompensa num respingo da cor da sua raridade, em grade. O dinheiro e o valor total ficam numa linha no alto, cada um no seu respingo, e o melhor item ganha o respingo maior.
- **Rebelde**: vermelho, preto e branco, com o título em letras recortadas, cortes em ângulo, espólios numerados e o valor total dentro de uma explosão. A tela "O tesouro!" do jogador também muda para esse estilo. Escolher Rebelde escolhe a paleta Rebelde junto; trocar de organização devolve a paleta que estava antes.
- Na janela, as organizações ficam em dois grupos, **Com tinta** (Manchas, Faixas, Respingos, Rebelde) e **Quadro limpo** (Painel, Lista, Cartas), com uma frase explicando a escolhida.
- Nenhum item sai da tela: com muitos espólios as linhas ficam compactas, e em telas 4:3 as colunas se rearrumam.

**Efeitos: Intensos**
- Tudo dos Completos e mais: a tela treme no impacto, a tinta escorre do alto, chovem moedas enquanto o valor conta, cada recompensa chega com um respingo e um brilho passa pelo destaque.

**Entrada do resultado**
- Nova escolha na janela: **Automática**, **Explosão**, **Corte**, **Pincelada**, **Gotas** ou **Nenhuma**.
- Na Automática, cada organização usa a sua: Manchas explode, Faixas passa uma pincelada, Respingos pinga, Rebelde corta, e os quadros limpos aparecem sem transição.
- Com efeitos Discretos ou Nenhum não há entrada; a escolha fica guardada para quando os efeitos voltarem.

**Paleta Rebelde**: vermelho vivo, branco, preto e papel claro.

## 1.1.0

**Organização da tela do tesouro** (Aparência, vale para todos)
- **Manchas**: a tela de antes, com a tinta espalhada.
- **Painel**: um quadro no centro, com o dinheiro e o valor total à esquerda e o destaque e os itens à direita.
- **Lista**: uma coluna só, com os valores alinhados por pontilhado e o total no fim.
- **Cartas**: uma carta por item, em grade, com o dinheiro e o total no alto.
- Nos três arranjos novos, a tela do jogador ("O tesouro!") também vira um quadro simples, e o d% dos dados aparece num retângulo liso.
- O melhor item vem primeiro e marcado. Com muitos itens, as linhas ficam mais compactas para caber na tela.

**Efeitos**
- **Completos**: respingos, faíscas e entradas com impacto, como antes.
- **Discretos**: sem respingos, faíscas nem a explosão de tinta entre os dados e o resultado. Tudo entra com um esmaecer suave e o valor conta.
- **Nenhum**: o resultado aparece pronto, parado, com um único som.
- Os dados continuam com a opção "Animação dos dados" de cada um.

A prévia da janela Aparência mostra a organização escolhida, e "Ver na tela" usa a organização e os efeitos do rascunho.

## 1.0.1

- Corrige o erro "Cannot set property form" ao abrir a janela do mestre no Foundry v13.
- Os arquivos de script mudaram de nome, para que o navegador não use a cópia antiga guardada em cache.
- As mensagens de erro mostram a versão do módulo ("Tesorito 1.0.1: …").

## 1.0.0

Primeira versão, para Foundry v13.

**Tabelas**
- As 9 abas da planilha "Geração de Tesouros em Tormenta20" entram no módulo: Tesouro por ND, Riquezas, Itens Diversos, Equipamentos, Poções, Superiores, Mágicos e Acessórios.
- Todas as faixas de d% foram conferidas.

**Gerador**
- Padrão, Metade e Dobro.
- Colunas Dinheiro e Itens.
- Regras +% e 2D.
- Superior com melhorias.
- Mágico com encantos, itens específicos e acessórios.
- Rola de novo os resultados repetidos ou que não servem, como a planilha manda.

**Janela do mestre**
- Rolar e revelar na hora.
- Prévia: rolar de novo uma coluna ou um item, escolher o tipo do 2D, ver só para si.
- Pedir para um jogador rolar.
- Os 10 últimos tesouros, com mostrar de novo e mandar ao chat.
- Fechar a tela do tesouro em todos.

**Tela para todos**
- Dados percentuais rolando até o resultado real, com o d% e a linha da tabela de cada coluna.
- Tela de tesouro em papel claro, com manchas e pinceladas de tinta desenhadas pelo módulo:
  - título girado com fita dourada;
  - dinheiro em escada sobre pinceladas turquesa, contando, com etiquetas douradas;
  - melhor item em destaque sobre a mancha vermelha;
  - espólios em faixas turquesa.
- Quando não sai nada, as cores somem.
- Fonte Playfair Display (OFL) embutida para títulos e números.
- Sons sintetizados.
- Animação rápida opcional. Respeita "reduzir movimento".

**Aparência** (o mestre escolhe, vale para todos)
- 10 paletas prontas: Rubi (padrão), Safira, Esmeralda, Ametista, Brasa, Tormenta, Uivantes, Nanquim, Pergaminho e Arcano.
- Paleta personalizada com 5 cores. Os tons e a cor do texto sobre cada tinta são calculados, e a janela avisa quando falta contraste.
- Fonte dos títulos e números e fonte dos textos, entre as fontes do Foundry (inclusive as adicionadas pelo mestre).
- Tamanho dos títulos.
- Prévia ao vivo e "Ver na tela" com um tesouro de exemplo.

**Chat**
- Registro com ícones, valores e as rolagens. Pode ir para todos, só para o mestre ou não sair.
- Sai quando a tela do mestre chega ao resultado.

**API**: `open`, `aparencia`, `gerar`, `rolar`, `revelar`, `pedir`, `mostrar`, `fechar`, `chat`, `tabelas`.
