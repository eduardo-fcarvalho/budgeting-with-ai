# Parcelamento mensal de gastos

Para registrar compras parceladas sem misturar projeções virtuais com o histórico, cada parcela
passa a ser um gasto confirmado na tabela `expense`, ligado às demais por um grupo. A migração
aditiva `V4__installments.sql` adiciona três colunas anuláveis (`installment_group`,
`installment_number` e `installment_total`), a restrição `expense_installments_check` (ou todas
nulas, ou `installment_total` entre `2` e `48` com `installment_number` entre `1` e o total) e o
índice único parcial `expense_installment_slot` em `(owner, installment_group, installment_number)`
quando `installment_group` não é nulo.

A divisão de centavos usa quociente inteiro (`total / count`) e soma `1` centavo às primeiras
`total % count` parcelas, preservando exatamente o valor total. A data de cada parcela avança com
`plusMonths(i - 1)`, a partir da data informada.

`POST /api/expenses/installments` executa em transação (`201`), exige `paymentMethod = credit`
(`400` com `X-Budgeting-Error: installments-require-credit` caso contrário, ver
[ADR 0009](0009-forma-de-pagamento.md)), valida a categoria pessoal do
titular (`400` com `X-Budgeting-Error: category-not-found`) e rejeita com `400` quando o total em
centavos é menor que o número de parcelas ou quando a última parcela ultrapassa o ano `9999`. Cada
parcela recebe um UUID determinístico gerado a partir de `(owner, groupId, number)` para isolar
titulares e garantir idempotência: repetições com os mesmos dados devolvem o grupo salvo, enquanto
divergências respondem `409` com `X-Budgeting-Error: expense-retry-conflict`.
`DELETE /api/expenses/installments/{groupId}` remove todas as parcelas do grupo pertencentes ao
titular (`204`, ou `404` se inexistente).

A edição individual via `PUT /api/expenses/{id}` altera descrição, valor, data, categoria
pessoal e forma de pagamento, preservando `installment_group`, `installment_number` e
`installment_total`. Para converter um gasto à vista já existente em parcelado no crédito,
`PUT /api/expenses/{id}/installments` reaproveita o `id` original como parcela `1` em transação
([ADR 0009](0009-forma-de-pagamento.md)). Na PWA, a pessoa pode excluir uma parcela isolada
(`DELETE /api/expenses/{id}`) ou o parcelamento inteiro (`DELETE /api/expenses/installments/{groupId}`).

Nos rascunhos por voz (`Voice.java`), o schema estruturado inclui o campo opcional `installments`
(`2..48`), mantendo o valor total em centavos em `amount` e evitando repetir o número de parcelas
em `description`. Após a desserialização, `cleanInstallments` descarta valores fora de `2..48` ou
maiores que `amount` (e também zera `installments` para `pix`, `debit` ou `cash`, enquanto infere
`paymentMethod = credit` quando há parcelas sem forma explícita, ver
[ADR 0009](0009-forma-de-pagamento.md)), retornando `null` para conferência manual antes de confirmar o gasto.
[Roteiro do piloto](../versoes/piloto.md#entregue) ·
[Issue #48](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/48)
