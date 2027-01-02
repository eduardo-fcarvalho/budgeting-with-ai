# Entradas de dinheiro, cálculo de saldo e atalho manual

Para suportar **entradas de dinheiro** junto aos gastos sem quebrar o histórico existente no
PostgreSQL nem as cópias offline em IndexedDB, estendemos a tabela `expense` em vez de criar uma
tabela paralela. A migração aditiva `V7__entry_kind.sql` adiciona a coluna
`kind varchar(16) not null default 'expense'` com duas restrições `CHECK`:
- `expense_kind_check`: limita `kind` a `'expense'` ou `'income'`.
- `expense_income_no_installments_check`: garante que `income` nunca pertença a um grupo de
  parcelamento (`kind = 'expense' or installment_group is null`).

Essa escolha preserva o isolamento por `owner`, a chave estrangeira para `category` (entradas e
gastos compartilham as categorias pessoais), os índices de histórico e o contrato de sincronização
offline da PWA. Todos os registros anteriores permanecem intactos e passam a ser lidos como
`expense`.

Na API (`Expenses.java`), `EntryKind` (`expense | income`) entra no payload de `Expense` com
padrão `expense` quando omitido para compatibilidade retroativa. As regras de integridade passam a
ser validadas por tipo:
- `paymentMethod` deixa de ter `@NotNull` no record e passa a ser obrigatório apenas para
  `expense` (`400 Bad Request` com `X-Budgeting-Error: payment-method-required` quando ausente).
  Para `income`, `paymentMethod` é opcional (`null`, `pix`, `debit`, `cash` ou `credit`).
- `GET /api/expenses` aceita o filtro opcional `?kind=expense|income` em SQL.
- `POST /api/expenses` grava `kind` e `payment_method` (anulável) e inclui `kind` na verificação de
  idempotência (`expense-retry-conflict`).
- `PUT /api/expenses/{id}` rejeita com `400` e `X-Budgeting-Error: income-cannot-be-installment`
  quando uma parcela existente tenta mudar para `income`, e `PUT /api/expenses/{id}/installments`
  aplica o mesmo erro caso o lançamento existente seja `income`.
- `POST /api/expenses/installments` grava explicitamente `kind = 'expense'`.

Nos rascunhos por voz (`Voice.java`), o schema estruturado do Gemini adiciona `kind` (`expense` ou
`income`) e o prompt orienta o reconhecimento de recebimentos (salário, freelance, reembolso,
estorno, dividendos, venda, Pix recebido), limpando verbos de entrada na descrição. A sanitização
determinística (`cleanKind`) aceita variações em inglês e português (`income`, `entrada`, `receita`
→ `income`; `expense`, `gasto`, `despesa`, `saida` → `expense`). Quando `kind = income`,
`installments` é forçado para `null` e `PaymentMethod.credit` nunca é inferido automaticamente.
`CategoryIcons.java` também passa a contemplar palavras-chave de entrada no fallback determinístico.

Na PWA, o Hero do Início passa a destacar o **Saldo do período** (`Entradas − Gastos`) com os
totais de **Entradas** e **Gastos** logo abaixo. Para atender quem prefere lançar sem voz, a barra
inferior no celular exibe um par compacto de botões à direita das 3 abas (`+` manual secundário e
microfone Cobalto principal); no desktop, a barra lateral exibe `Novo por voz` e `Novo manual`.
Quando a voz não está configurada no servidor (`voice === false`), ambos os layouts colapsam para um
único botão manual. [Roteiro do piloto](../versoes/piloto.md#entregue) ·
[ADR 0005](0005-voz-google-genai.md) · [ADR 0008](0008-parcelamento-mensal.md) ·
[ADR 0009](0009-forma-de-pagamento.md) · [ADR 0010](0010-icones-de-categoria.md) ·
[Issue #62](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/62)
