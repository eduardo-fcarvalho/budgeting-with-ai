# Navegação do diário por fragmentos locais

O diário precisa de destinos distintos no celular e no desktop, com suporte
ao botão de voltar e à reabertura offline. A base do piloto serve uma PWA de
página única. Usamos fragmentos fixos para Início, Histórico, Análises e
Ajustes. A navegação só registra o destino e funciona com o mesmo shell
precacheado. Datas, filtros, buscas, rascunhos e dados da conta ficam na
instância do diário associada à sessão.

O atalho do manifesto conserva a URL de gravação, que abre o modo de voz.
O comando na própria tela inicia a captura, inclusive com permissão já
concedida. O limite, a interpretação e a confirmação continuam no fluxo
existente. [BG-07](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/7)

## Atualização na Issue #54

No redesenho da PWA ([Issue #54](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/54),
[DESIGN.md](../../DESIGN.md)), a aba redundante **Análises** foi consolidada
em **Início** (resumo do período + gráfico por categoria) e **Histórico**
(gráfico de evolução + filtros + extrato completo). A navegação fixa passou a
três destinos (**Início** `""`, **Histórico** `#historico` e **Ajustes**
`#ajustes`), acompanhados do botão principal de captura por voz em um toque
(FAB circular no celular e ação pílula na barra lateral do desktop). O
fragmento legado `#analises` redireciona para **Início**.

## Atualização na Issue #62

Para atender quem prefere lançar sem voz, a navegação ganhou um atalho manual direto ao lado do
botão de voz: `+` (`48×48px`) ao lado do microfone (`52×52px`) no celular, e **Novo manual** abaixo
de **Novo por voz** no desktop (colapsando para um único botão manual quando `voice === false`).
Consulte a [ADR 0011](0011-entradas-saldo-e-atalho-manual.md) e a
[Issue #62](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/62).
