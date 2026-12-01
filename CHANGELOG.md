# Changelog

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
