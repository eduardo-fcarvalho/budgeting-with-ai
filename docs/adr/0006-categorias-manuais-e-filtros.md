# Gestão manual de categorias pessoais e filtros de gastos

Substituímos a criação implícita de categorias pessoais ao salvar um gasto pela gestão
manual explícita em **Ajustes**. `POST /api/categories` cadastra uma categoria pessoal do
titular (`201` com `{"name": "..."}`) e responde `409` com `X-Budgeting-Error:
category-already-exists` em duplicidade normalizada (insensível a maiúsculas e espaços nas
pontas). `DELETE /api/categories/{name}` exclui categorias sem uso (`204`), responde `404`
quando ausente para o titular e `409` com `X-Budgeting-Error: category-in-use` quando já
existem gastos vinculados. `POST /api/expenses` e `PUT /api/expenses/{id}` rejeitam
categorias não cadastradas com `400` (`X-Budgeting-Error: category-not-found`).

Nenhuma migração Flyway nova é necessária: o esquema em `V1__diario.sql` já garante a
integridade por titular com `primary key (owner, normalized)` em `category` e `foreign key
(owner, category_key) references category(owner, normalized)` em `expense`.

Nos rascunhos por voz (`Voice.java`), o modelo só pode propor uma categoria pessoal já
cadastrada pelo titular; se nenhuma for compatível ou a lista estiver vazia, o campo
`category` retorna `null` e uma verificação no servidor após a desserialização descarta
qualquer valor fora dessa lista para que a pessoa selecione ou crie a categoria
manualmente antes de confirmar o gasto.

`GET /api/expenses` passa a aceitar filtros opcionais em SQL por titular (`from`, `to`,
`category`, `q`, `minAmount`, `maxAmount`), retornando `400` para limites inválidos. Sem
parâmetros, a rota preserva a resposta completa do histórico para manter a sincronização
offline da PWA. [Roteiro do piloto](../versoes/piloto.md#entregue) ·
[Issue #31](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/31)
