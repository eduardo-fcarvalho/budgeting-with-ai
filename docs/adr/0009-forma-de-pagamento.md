# Forma de pagamento nos gastos

Para distinguir gastos à vista e parcelados por meio de pagamento sem invalidar o histórico anterior,
a migração aditiva `V5__payment_method.sql` adiciona a coluna anulável `payment_method` na tabela
`expense` aceitando os valores `pix`, `credit`, `debit` e `cash`. Registros antigos permanecem com
`payment_method` nulo até serem editados, e restrições `CHECK` no banco garantem que apenas valores
permitidos sejam gravados e que gastos parcelados (`installment_group` não nulo) tenham
obrigatoriamente `payment_method = 'credit'`.

A API exige `paymentMethod` (`pix`, `credit`, `debit` ou `cash`) em `POST /api/expenses`,
`PUT /api/expenses/{id}` e `POST /api/expenses/installments`. Em `POST /api/expenses/installments`,
qualquer valor diferente de `credit` é rejeitado com `400` e `X-Budgeting-Error: installments-require-credit`.
`GET /api/expenses` aceita o filtro opcional `?paymentMethod=` em SQL, preservando a listagem completa
quando omitido para a sincronização offline da PWA.

Para converter um gasto antigo à vista (com ou sem `payment_method`) em parcelado no crédito,
`PUT /api/expenses/{id}/installments` executa em transação: reaproveita o `id` original do gasto como
a parcela `1` do novo grupo, grava `payment_method = 'credit'` e cria as demais parcelas (`2..N`) com
divisão exata em centavos e datas mensais via `plusMonths(i - 1)`. A operação é idempotente por
`(owner, groupId, number)` (respondendo `409` com `X-Budgeting-Error: expense-retry-conflict` em
caso de divergência).

Nos rascunhos por voz (`Voice.java`), o schema estruturado inclui o campo opcional `paymentMethod`
(`pix`, `credit`, `debit` ou `cash`). Após a desserialização, a normalização remove eventuais menções
entre parênteses da forma de pagamento em `description`, descarta (`null`) `installments` quando a
forma identificada for `pix`, `debit` ou `cash`, e infere `paymentMethod = credit` quando houver
`installments` válido sem forma explícita.

Na PWA, o editor de gastos exibe um seletor obrigatório de forma de pagamento (`Pix`, `Crédito`,
`Débito` ou `Dinheiro`). Ao digitar na descrição, a interface reconhece automaticamente indicações
de forma de pagamento para pré-selecionar o campo, e as opções de parcelamento ficam visíveis apenas
quando `Crédito` está selecionado. [Roteiro do piloto](../versoes/piloto.md#entregue) ·
[ADR 0005](0005-voz-google-genai.md) · [ADR 0008](0008-parcelamento-mensal.md) · [Issue #50](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/50)

## Atualização na Issue #62

Com a introdução de **entradas de dinheiro** (`expense.kind = 'income'`, `V7__entry_kind.sql`),
`paymentMethod` passou a ser obrigatório apenas para gastos (`expense`, retornando `400` com
`X-Budgeting-Error: payment-method-required` quando ausente). Para entradas (`income`), a forma de
recebimento é opcional (`null` permitido), parcelamentos são bloqueados
(`400 income-cannot-be-installment`) e os rascunhos por voz nunca inferem `credit` automaticamente.
Consulte a [ADR 0011](0011-entradas-saldo-e-atalho-manual.md) e a
[Issue #62](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/62).
