# Ícones vetoriais locais e escolha automática por IA nas categorias pessoais

Para dar identidade visual imediata às categorias pessoais no extrato, nos filtros e em *Ajustes*
sem depender de fontes de ícones externas (respeitando modo offline e CSP estrito `style-src 'self'`),
a migração aditiva `V6__category_icon.sql` adiciona a coluna anulável `icon varchar(32)` à tabela
`category` com restrição `CHECK` limitada a um catálogo fechado de 30 identificadores SVG embutidos
no bundle da PWA (`utensils`, `coffee`, `cart`, `car`, `bus`, `fuel`, `home`, `bolt`, `wifi`, `heart`,
`pill`, `dumbbell`, `bag`, `shirt`, `film`, `music`, `gamepad`, `book`, `graduation`, `plane`, `paw`,
`gift`, `baby`, `wrench`, `phone`, `laptop`, `briefcase`, `bank`, `receipt` e `tag`).

Categorias antigas permanecem com `icon` nulo no banco até serem editadas manualmente, evitando
reescrita de dados na migração. Em `GET /api/categories`, a API retorna objetos `{name, icon}` com
resolução determinística local (`CategoryIcons.resolve`) quando `icon` estiver nulo, sem custo de
IA na leitura.

Ao criar uma categoria em `POST /api/categories`:
- Se o cliente não informar `icon` e a chave `GEMINI_API_KEY` estiver configurada, o backend grava a
  categoria com o ícone de fallback determinístico e consulta o Gemini Flash-Lite (`gemini-3.5-flash-lite`,
  `thinkingLevel=MINIMAL`, schema JSON restrito ao enum de 30 ícones) usando uma pequena reserva
  (`1.000` micro-USD) controlada pelo mesmo `VoiceBudget` mensal de US$ 5,00, liquidando o custo real
  pelo `usageMetadata` devolvido.
- Qualquer indisponibilidade da IA, estouro de teto (`429`) ou resposta fora do catálogo nunca bloqueia
  a criação da categoria: o fallback determinístico permanece salvo e o nome da categoria nunca é
  registrado em logs.
- Se `icon` for informado explicitamente em `POST /api/categories`, o valor é validado contra o catálogo
  (erro `400` com `X-Budgeting-Error: invalid-category-icon` se inválido) sem chamada de IA.

O usuário pode alterar manualmente o ícone de qualquer categoria pessoal a qualquer momento via
`PUT /api/categories/{name}` (escopado por `owner` e protegido pelo interceptor de `X-Account-ID`
em `/api/categories/**`). [Roteiro do piloto](../versoes/piloto.md#entregue) ·
[ADR 0005](0005-voz-google-genai.md) · [ADR 0006](0006-categorias-manuais-e-filtros.md) ·
[Issue #54](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/54)
