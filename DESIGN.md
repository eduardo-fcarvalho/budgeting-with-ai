---
name: Ecoa
description: Diário financeiro pessoal guiado por voz — precisão silenciosa de fintech moderna com clareza mobile-first, alto contraste WCAG AA e zero ruído bancário.
colors:
  cobalt-primary: "#494fdf"
  cobalt-hover: "#3a40c4"
  cobalt-text-dark: "#8f95ff"
  cobalt-tint-light: "#ebecfb"
  cobalt-tint-dark: "#242743"
  canvas-light: "#f4f4f6"
  surface-light: "#ffffff"
  surface-soft-light: "#eef0f6"
  border-light: "#e4e5ec"
  field-border-light: "#7a808f"
  ink-light: "#191c1f"
  ink-muted-light: "#5b6470"
  canvas-dark: "#000000"
  surface-dark: "#16181c"
  surface-soft-dark: "#22252c"
  border-dark: "#2b2f38"
  field-border-dark: "#6c7280"
  ink-dark: "#ffffff"
  ink-muted-dark: "#b0b5c0"
  hero-deep: "#101218"
  hero-surface: "#171a26"
  hero-ink: "#ffffff"
  hero-muted: "#c6cad6"
  positive-light: "#007a5c"
  positive-dark: "#1ec99b"
  danger-primary: "#c61f30"
  danger-text-dark: "#ff7a87"
  danger-tint-light: "#fbeaec"
  danger-tint-dark: "#372429"
  warning-ink-light: "#6b4700"
  warning-bg-light: "#fff4d5"
  warning-ink-dark: "#f3dfa9"
  warning-bg-dark: "#473720"
  focus-light: "#2d33b8"
  focus-dark: "#a5aaff"
  tone-0: "#007a5c"
  tone-1: "#494fdf"
  tone-2: "#b85600"
  tone-3: "#c91c43"
  tone-4: "#0069a6"
  tone-5: "#247340"
  tone-6: "#7434cc"
  tone-7: "#8f5b08"
typography:
  display-stat:
    fontFamily: "Inter, system-ui, -apple-system, sans-serif"
    fontSize: "2.5rem"
    fontWeight: 600
    lineHeight: 1.08
    letterSpacing: "-0.04em"
    fontFeature: "'tnum' 1"
  headline:
    fontFamily: "Inter, system-ui, -apple-system, sans-serif"
    fontSize: "1.35rem"
    fontWeight: 600
    lineHeight: 1.22
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Inter, system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Inter, system-ui, -apple-system, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "0em"
  expense-amount:
    fontFamily: "Inter, system-ui, -apple-system, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
    fontFeature: "'tnum' 1"
  input:
    fontFamily: "Inter, system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0em"
  label:
    fontFamily: "Inter, system-ui, -apple-system, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0em"
  meta:
    fontFamily: "Inter, system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "0em"
rounded:
  sm: "8px"
  md: "12px"
  card: "20px"
  hero: "22px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.cobalt-primary}"
    textColor: "{colors.hero-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "12px 20px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.cobalt-hover}"
    textColor: "{colors.hero-ink}"
  button-secondary:
    backgroundColor: "{colors.surface-soft-light}"
    textColor: "{colors.ink-light}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "12px 18px"
    height: "44px"
  button-danger:
    backgroundColor: "{colors.danger-tint-light}"
    textColor: "{colors.danger-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "10px 16px"
    height: "44px"
  button-fab-mic:
    backgroundColor: "{colors.cobalt-primary}"
    textColor: "{colors.hero-ink}"
    rounded: "{rounded.pill}"
    size: "56px"
  input-field:
    backgroundColor: "{colors.canvas-light}"
    textColor: "{colors.ink-light}"
    typography: "{typography.input}"
    rounded: "{rounded.md}"
    padding: "10px 14px"
    height: "44px"
  chip-filter:
    backgroundColor: "{colors.surface-soft-light}"
    textColor: "{colors.ink-light}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "10px 14px"
    height: "44px"
  chip-filter-active:
    backgroundColor: "{colors.cobalt-primary}"
    textColor: "{colors.hero-ink}"
    rounded: "{rounded.pill}"
  card-surface:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.card}"
    padding: "16px"
  card-hero:
    backgroundColor: "{colors.hero-deep}"
    textColor: "{colors.hero-ink}"
    rounded: "{rounded.hero}"
    padding: "20px"
---

# Design System: Ecoa

## Overview

**Creative North Star: "A Caderneta Cobalto"**

O Ecoa combina a disciplina limpa e de alto contraste de um app financeiro moderno com a leveza de um diário pessoal guiado por voz. A interface existe para que registrar uma despesa na rua leve segundos com uma mão — sem cara de banco burocrático, sem planilhas frias e sem ornamento que dispute atenção com o valor gasto.

No modo claro, cartões brancos nítidos descansam sobre um cinza-gelo silencioso; no modo escuro, o preto puro abre espaço para cartões grafite elevados por luminosidade. O **Cobalto Ecoa** aparece com parcimônia para apontar o gesto principal do produto: o microfone de captura por voz, os filtros ativos e a confirmação do rascunho. Todo o restante recua para neutros calmos, ícones pessoais de categoria e números tabulares cristalinos.

Rejeitamos explicitamente vestígios bancários que não pertencem a um diário pessoal — como prefixar cada gasto individual com sinal negativo (`-R$`), manter um selo verde `Online` aceso permanentemente quando a conexão está normal, ou forçar carrosséis horizontais de filtros no celular.

**Key Characteristics:**
- Voz em primeiro plano com atalho manual direto: o botão primário carrega o ícone de microfone e abre direto a gravação, acompanhado de um botão secundário `+` para lançamento manual em 1 toque.
- Alto contraste garantido em claro e escuro (WCAG 2.1 AA em textos, ícones, chips e bordas de campo).
- Plano por padrão com camadas tonais; sombras reservadas apenas a elementos flutuantes (barra inferior, FAB e diálogos nativos).
- Pílulas precisas (`9999px`) em botões, abas e chips; cartões suaves (`20px`) e campos contidos (`12px`).
- Ícones vetoriais locais por categoria pessoal (escolhidos pela IA na criação e ajustáveis manualmente), 100% offline e compatíveis com CSP estrito (`style-src 'self'`).

## Colors

Uma paleta neutra de alto contraste ancorada por um único acento cobalto e oito tons semânticos acessíveis para categorias pessoais.

### Primary
- **Cobalto Ecoa** (`cobalt-primary`): Cor exclusiva de ação principal — botão de microfone (FAB), confirmação de gasto/rascunho, chips selecionados e aba de período ativa. Mantém contraste acima de 6:1 com texto branco tanto no claro quanto no escuro.
- **Cobalto Profundo** (`cobalt-hover`): Estado de hover e foco pressionado dos botões primários.
- **Cobalto Luminoso** (`cobalt-text-dark`): Links, ações de texto (`Ver tudo`, `Ver mais`, `Limpar filtro`) e texto sobre tintas suaves no modo escuro, assegurando leitura confortável sobre grafite.
- **Névoa Cobalto** (`cobalt-tint-light` / `cobalt-tint-dark`): Fundo de destaque leve para categoria filtrada no painel, prévia de parcelamento e banner de sugestão de ícone pela IA.

### Neutral
- **Gelo Silencioso / Preto Puro** (`canvas-light` / `canvas-dark`): Fundo base da página, dando contraste imediato aos cartões.
- **Papel Limpo / Grafite Elevado** (`surface-light` / `surface-dark`): Superfície dos cartões de conteúdo, extrato, navegação e diálogos.
- **Nuvem Neutra / Grafite Suave** (`surface-soft-light` / `surface-soft-dark`): Fundos de chips inativos, botões secundários, selo de parcela (`1/3`) e hover de linhas.
- **Linha Hairline** (`border-light` / `border-dark`): Divisores de 1px entre cartões, dias e itens do extrato.
- **Traço de Campo** (`field-border-light` / `field-border-dark`): Borda de inputs e seletores com contraste mínimo de 3:1 contra a superfície para clareza imediata de área editável.
- **Tinta Carvão / Branco Puro** (`ink-light` / `ink-dark`): Texto principal, títulos e valores de gasto.
- **Ardósia Neutra / Prata Suave** (`ink-muted-light` / `ink-muted-dark`): Metadados, subtítulos, datas, subtotais diários e rótulos de eixo dos gráficos.
- **Noite Profunda** (`hero-deep` / `hero-surface`): Cartão Hero do saldo do período no Início (com totais de Entradas e Gastos), criando âncora visual imediata no topo da tela.

### Semantic & Category Tones
- **Esmeralda Calma** (`positive-light` / `positive-dark`): Valores de entrada (`+R$ ...`), variação favorável no comparativo mensal (ex.: gasto menor que o mês anterior) e confirmações positivas.
- **Carmim de Alerta** (`danger-primary` / `danger-text-dark` com `danger-tint-light` / `danger-tint-dark`): Exclusão de gasto/parcelamento, saída de sessão e mensagens de erro de formulário.
- **Âmbar de Aviso** (`warning-ink-light` / `warning-bg-light` e equivalentes escuros): Aviso de modo offline, sincronização pendente ou voz indisponível.
- **Oito Tons de Categoria** (`tone-0` a `tone-7`): Aplicados exclusivamente via classes CSS (`data-tone="0..7"`) nos círculos de ícone do extrato, chips e séries de gráficos — todos calibrados para contraste legível com ícone branco e sem depender de `style="..."` inline.

### Named Rules
**The One Voice Rule.** O Cobalto Ecoa ocupa no máximo 10% da área visível da tela — reservado ao microfone, ao botão de confirmação e ao estado ativo de filtro/período. Sua raridade é o que guia o olho sem esforço.

**The Zero-Banking-Noise Rule.** Gastos individuais continuam limpos sem `-` (`R$ 38,50`, nunca `-R$ 38,50`). Entradas exibem prefixo `+` em Esmeralda Calma (`+R$ 2.500,00`) e selo textual `Entrada` nos metadados para não depender só de cor (WCAG 1.4.1). O **Saldo** no Hero e o **subtotal líquido de dias mistos** usam sinal explícito (`-R$ ...` quando negativo, `+R$ ...` quando positivo no extrato). O indicador de rede segue oculto quando conectado — o badge de status só aparece em `Offline` ou `Atualizando…`.

## Typography

**Display & Body Font:** Inter (fallback `system-ui, -apple-system, sans-serif`, zero fontes remotas para manter CSP e carga instantânea offline).

**Character:** Uma única família grotesca limpa com pesos contidos (`400` a `600`) e algarismos tabulares (`font-variant-numeric: tabular-nums`), evitando pesos exagerados e garantindo alinhamento perfeito de valores em reais.

### Hierarchy
- **Display Stat** (`600`, `2.5rem` / `40px`, altura `1.08`, tracking `-0.04em`, tabular): Exclusivo para o saldo do período no Hero do Início (com totais compactos de Entradas e Gastos logo abaixo).
- **Headline** (`600`, `1.35rem`, altura `1.22`, tracking `-0.025em`): Títulos de tela em Histórico e Ajustes (no Início, o `<h1>` é `sr-only` para não competir com o Hero).
- **Title** (`600`, `1rem` / `16px`, altura `1.3`, tracking `-0.015em`): Títulos de cartões (`Por categoria`, `Evolução no período`, `Gastos recentes`, cabeçalho de diálogos).
- **Body & Expense Amount** (`400` na descrição, `600` no valor; `0.9375rem` / `15px`, altura `1.3–1.45`, tabular no valor): Linhas do extrato e textos explicativos, garantindo leitura sem esforço na rua.
- **Input** (`400`, `1rem` / `16px`, altura `1.4`): Todos os campos de texto, busca, valor e data usam no mínimo `16px` para impedir zoom automático no iOS Safari.
- **Label** (`600`, `0.8125rem` / `13px`, altura `1.3`): Botões, chips de filtro, abas de navegação e rótulos de formulário.
- **Meta** (`500`, `0.75rem` / `12px`, altura `1.35`): Subtítulos de categoria/pagamento na linha do extrato, datas de eixo em gráficos e notas discretas. Nunca usar texto abaixo de `12px`.

### Named Rules
**The Tabular Clarity Rule.** Todo número monetário, percentual, contagem de parcelas (`1/3`) e cronômetro de voz usa `tabular-nums` e nunca é arredondado silenciosamente de forma contraditória sem unidade `R$`.

## Layout

O Ecoa é desenhado primeiro para celular de **390×844px** com uso em uma mão, expandindo para grade de duas colunas a partir de `768px` e barra lateral fixa de `220px` a partir de `1024px`, sempre contido em largura máxima de `75rem` (`1200px`) para impedir que gráficos e tabelas estiquem demais em telas largas.

- **Arquitetura de 3 abas + Captura (Manual e Voz):** `Início` (Hero com Saldo, Entradas e Gastos + Por categoria + Recentes), `Histórico` (Seletor de mês + Evolução em linhas/pontos + Busca e filtros com `Todos / Gastos / Entradas` + Extrato completo) e `Ajustes` (Categorias pessoais com ícones + Aparência + Instalar PWA + Sessão + bloco recolhido `Sobre o Ecoa`). A antiga aba redundante *Análises* é eliminada.
- **Ritmo de espaçamento:** Escala de `4 / 8 / 12 / 16 / 24 / 32px`; cartões usam padding interno de `16px` no celular (`20px` no Hero e no desktop) com espaçamento de `12px–16px` entre blocos.
- **Zona do polegar e alvos de toque:** Todo botão, chip, seta de mês, linha expansível, botão de fechar e input respeita área clicável mínima de **44×44px** (no mobile com voz ativa, botão manual circular **48×48px** e FAB de microfone **52×52px**; com voz desabilitada, FAB manual único de **56×56px**).
- **Fluxo de filtros sem rolagem horizontal:** Chips de categoria no Histórico quebram linha naturalmente (`flex-wrap`), exibindo `Todas` + 3 categorias mais usadas + botão `Ver mais (+N)`.

## Elevation & Depth

O sistema adota **camadas tonais planas por padrão**. A separação entre fundo, cartões e controles nasce da diferença de luminosidade e de bordas hairline de `1px` — nunca de sombras decorativas em cada cartão. Sombras ficam restritas exclusivamente a elementos que flutuam sobre o conteúdo rolável.

### Shadow Vocabulary
- **Floating Bar** (`box-shadow: 0 8px 24px rgba(16, 18, 24, 0.12)` no claro; `0 8px 24px rgba(0, 0, 0, 0.45)` no escuro): Pílula de navegação inferior no celular.
- **Floating Mic FAB** (`box-shadow: 0 10px 26px rgba(73, 79, 223, 0.34)`): Botão flutuante de microfone no celular.
- **Dialog Sheet** (`box-shadow: 0 16px 48px rgba(10, 14, 24, 0.28)`): Diálogos nativos (`<dialog>`) de captura por voz, editor manual e confirmações.

### Named Rules
**The Flat-By-Default Rule.** Cartões, linhas de extrato e painéis de filtro são planos em repouso. Sombras só existem em superfícies que flutuam acima do fluxo de rolagem (barra inferior, FAB e `<dialog>`).

## Shapes

A linguagem formal contrapõe **contêineres macios** e **ações em pílula**:
- **Pílulas (`9999px`):** Botões primários, secundários, destrutivos, chips de filtro, abas de período, barra inferior mobile e círculos de ícones de categoria.
- **Cartões (`20px`, Hero `22px`):** Contêineres de dados com borda de `1px` (`border-light` / `border-dark`), sem cantos vivos nem excesso de arredondamento aninhado.
- **Campos de entrada (`12px`):** Inputs e selects mantêm cantos médios (`12px`) para se diferenciarem imediatamente das pílulas clicáveis.
- **Diálogos no celular:** Folhas ancoradas na base com `20px 20px 0 0` e respeito a `env(safe-area-inset-bottom)`.

## Components

Precisos e contidos — cada controle comunica seu papel pelo contraste e forma, nunca por ornamento extra.

### Buttons
- **Shape:** Pílula total (`9999px`), altura mínima `44px`, transição de `140ms cubic-bezier(0.2, 0.8, 0.2, 1)` (desativada em `prefers-reduced-motion: reduce`).
- **Primary:** Fundo `cobalt-primary`, texto branco, `padding: 12px 20px`, hover `cobalt-hover`, `:active` com `scale(0.98)`.
- **Secondary:** Fundo `surface-soft`, texto `ink`, hover elevando levemente o tom neutro.
- **Danger:** Em ações secundárias destrutivas (`Excluir`, `Sair`), fundo `danger-tint` + texto `danger-primary` (`danger-text-dark` no escuro); em confirmação crítica (`Excluir todas (N)`), fundo sólido `danger-primary` com texto branco.
- **Focus:** Anel externo `:focus-visible` de `3px solid` (`focus-light` / `focus-dark`) com `outline-offset: 2px` em todo controle interativo.

### Chips
- **Style:** Pílula `9999px`, altura mínima `44px` (ou `min-height: 44px` com padding interno compacto), fundo `surface-soft` em repouso.
- **State:** Selecionado usa `cobalt-primary` com texto e ícone brancos e `aria-pressed="true"`; nunca usa rolagem horizontal — sempre `flex-wrap` com expansão progressiva `Ver mais (+N)`.

### Cards / Containers
- **Corner Style:** `20px` (`22px` no Hero).
- **Background:** `surface-light` / `surface-dark` com borda hairline de `1px`.
- **Shadow Strategy:** Planos (sem sombra).
- **Internal Padding:** `16px` no celular, `20px` no desktop.

### Inputs / Fields
- **Style:** Raio `12px`, altura mínima `44px`, texto `16px` (`1rem`), borda `1px solid` (`field-border-light` / `field-border-dark`) sobre fundo `canvas`.
- **Focus:** Borda muda para `cobalt-primary` + anel `:focus-visible`.
- **Error:** Mensagem inline logo abaixo do campo em `danger-primary` (`danger-text-dark` no escuro) ligada via `aria-describedby` e `aria-invalid="true"`.

### Navigation
- **Mobile (`< 1024px`):** Pílula flutuante fixa na base com **3 abas** (`Início`, `Histórico`, `Ajustes`) com ícone + rótulo (`aria-current="page"`) à esquerda + par compacto à direita com botão secundário circular (`+`, `48×48px`, manual, superfície `surface` com borda `1px` hairline) e botão primário circular Cobalto (`mic`, `52×52px`, voz). Quando a voz não está configurada no servidor (`voice === false`), colapsa para um único botão primário circular Cobalto (`+`, `56×56px`).
- **Desktop (`>= 1024px`):** Barra lateral fixa de `220px` com marca **Ecoa**, as 3 abas em pílula horizontal, botão pílula cobalto `Novo por voz` (ícone de microfone) seguido do botão secundário `Novo manual` (ícone `+`) — ou apenas `Novo lançamento` quando `voice === false` — e ação discreta `Adicionar à tela inicial` no rodapé quando disponível.

### Voice Capture & Statement Row (Signature Components)
- **Captura em 1 toque (voz ou manual):** Tocar no FAB de microfone abre diretamente o `<dialog>` de gravação pronto para ouvir (com timer de 30s, exemplo discreto de fala para gasto ou entrada e botão secundário `Preencher manualmente` no rodapé). Tocar no botão `+` abre diretamente o editor manual com seletor segmentado `Gasto | Entrada`. Sem voz configurada no servidor (`voice === false`), exibe apenas o botão manual; em modo offline, a consulta segue somente leitura com as ações de novo lançamento desabilitadas. Após transcrever/interpretar, transita na mesma folha para o **Rascunho** editável (`Tipo`, `Valor`, `Data`, `Descrição`, `Forma de pagamento/recebimento`, `Parcelas` quando Gasto no Crédito, `Categoria pessoal`) com ações claras (`Confirmar gasto` / `Confirmar entrada` e `Descartar rascunho`).
- **Extrato com subtotal diário:** Cartão único agrupado por data (ex.: `Hoje · 28 dez` à esquerda e subtotal do dia à direita — soma limpa para dias só com gastos, `+R$ ...` em esmeralda para dias só com entradas, ou saldo líquido com sinal explícito em dias mistos). Cada linha (`min-height: 48px`, `aria-expanded`) exibe círculo de `40px` com **ícone SVG da categoria** (`data-tone="0..7"`), descrição em `15px`, metadados em `12px` (`Categoria · Pix · 1/3` em gastos; selo `Entrada` + categoria + forma opcional em entradas) e valor em `15px` (sem `-` em gastos; `+R$ ...` em Esmeralda Calma em entradas). Tocar na linha expande `Editar` (abre `<dialog>` intitulado `Editar gasto` ou `Editar entrada`) e `Excluir` (bifurca `Só esta` vs `Todas (N)` em parcelados, seguido de confirmação visual).

### Charts & Category Icons (Signature Components)
- **Por categoria (Início):** Alternador compacto `Gastos | Entradas` (foco em `Gastos` por padrão) ao lado do botão único circular de ícone (`44×44px`, sem texto e sem slide, `aria-pressed` + `aria-label`) no canto superior direito alternando entre **Donut SVG** e **Barras verticais SVG** (top 5 categorias + `Outras`, sempre com nome legível e valor em `R$`).
- **Evolução no período (Histórico):** Gráfico de **linhas e pontos SVG** que acompanha o filtro `Todos / Gastos / Entradas`: em `Todos` com ambos os tipos presentes e sem categoria filtrada, plota `Gastos` (cobalto contínuo) e `Entradas` (esmeralda tracejado) com legenda explícita; nos demais casos, exibe 1 linha do total por padrão (4–6 rótulos de eixo X sem colisão, margem esquerda `>= 52` unidades para `R$` sem corte, sem quedas artificiais a zero) ou séries por categoria ao filtrar (até 3–4 com legenda e pontos acessíveis via toque e teclado).
- **Catálogo de ícones de categoria:** ~30 ícones SVG vetoriais embutidos no bundle (100% offline). Ao criar uma categoria em *Ajustes*, a IA sugere automaticamente o ícone mais adequado (com fallback local determinístico para gastos e entradas) e permite troca manual.

## Do's and Don'ts

### Do:
- **Do** garantir contraste mínimo de `4.5:1` em textos e `3:1` em bordas/ícones nos modos claro e escuro usando exclusivamente os tokens do frontmatter.
- **Do** manter área mínima de toque de `44×44px` em todo controle interativo e `font-size: 1rem` (`16px`) em todos os `<input>` e `<select>`.
- **Do** renderizar Donut, Barras, Linhas e cores de categoria via **SVG e classes CSS (`data-tone="0..7"`)** — respeitando o CSP estrito `style-src 'self'` sem atributos `style="..."` inline.
- **Do** usar `<dialog>` nativo para modais e folhas (com fechamento por `Esc`, focus trap e restauração de foco) e manter um `<h1>` por tela (`sr-only` no Início).
- **Do** oferecer saída clara em estados vazios (`Limpar filtros`) e confirmação explícita em ações destrutivas (`Excluir`, `Sair`).

### Don't:
- **Don't** prefixar gastos individuais com sinal negativo (`-R$`) nem manter um badge `Online` fixo no cabeçalho quando a rede está normal (use `+R$` em esmeralda + selo textual `Entrada` para entradas, e sinal explícito apenas no Saldo do Hero e em subtotais líquidos mistos).
- **Don't** usar rolagem horizontal em chips de filtro de categoria; quebre em linhas com `flex-wrap` e `Ver mais (+N)`.
- **Don't** plotar 6+ linhas coloridas simultâneas sem legenda ou barras sem nome textual da categoria.
- **Don't** exigir múltiplos menus antes de começar a gravar um gasto por voz quando o usuário toca no botão Microfone.
- **Don't** adicionar fontes web externas, bibliotecas de ícones via CDN ou estilos inline dinâmicos que quebrem o modo offline ou o CSP.
