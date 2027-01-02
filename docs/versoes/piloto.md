# Piloto

Em 24 de novembro de 2026, os PRs de preparação e implementação foram mesclados.
Eduardo aprovou o visual do [redesenho do diário](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/7)
na avaliação local. O uso da PWA nos dois celulares ainda precisa ser validado.
[Preparação #2](https://github.com/eduardo-fcarvalho/budgeting-with-ai/pull/2) · [Piloto #4](https://github.com/eduardo-fcarvalho/budgeting-with-ai/pull/4) · [Card #3](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/3)

## Entregue

- Entradas de dinheiro, cálculo de saldo do período e atalho manual ([V7__entry_kind.sql](../../src/main/resources/db/migration/V7__entry_kind.sql),
  [ADR 0011](../adr/0011-entradas-saldo-e-atalho-manual.md), [Issue #62](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/62)):
  coluna `expense.kind` (`'expense' | 'income'`, padrão `'expense'`) preservando registros existentes
  e cópias offline, restrição impedindo parcelamento em entradas, `paymentMethod` obrigatório apenas em
  `expense` (`400 payment-method-required`), bloqueio de parcelamento em `income`
  (`400 income-cannot-be-installment`), filtro `?kind=expense|income` em `GET /api/expenses`,
  reconhecimento de `kind` nos rascunhos por voz (`Voice.java`, limpando `installments` e sem inferir
  `credit` em `income`) e palavras-chave de entrada com matching por início de palavra em `CategoryIcons.java`.
  Na PWA, Hero com **Saldo do período** (`Entradas − Gastos`) + totais de **Entradas** e **Gastos**,
  par de botões manual (`+` / `Novo manual`) + voz (`mic` / `Novo por voz`, colapsando para manual único
  quando a voz está desativada), alternador `Gastos | Entradas` no gráfico por categoria, filtro
  `Todos | Gastos | Entradas` no Histórico com evolução dupla e selo textual `Entrada` (WCAG 1.4.1).
- Redesenho da interface **Ecoa** ("A Caderneta Cobalto", [DESIGN.md](../../DESIGN.md), [Issue #54](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/54)):
  paleta neutra de alto contraste WCAG AA (claro e escuro) com acento Cobalto (`#494fdf`),
  navegação consolidada em 3 abas (**Início**, **Histórico** e **Ajustes**) + FAB circular de microfone
  que abre direto a captura por voz em 1 toque (com alternativa manual discreta, entrada direta manual quando
  a voz está desativada e modo somente leitura offline), ocultação do selo `Online` quando conectado, gráficos SVG interativos
  (Donut/Barras por categoria com agrupamento top 5 + `Outras`, e Evolução em linhas e pontos no Histórico),
  extrato em cartão único com subtotal diário e expansão por toque, filtros de categoria com quebra de linha
  (`Todas` + 3 + `Ver mais (+N)`) e gaveta recolhível de filtros avançados, confirmação explícita ao sair
  e bloco recolhido **Sobre o Ecoa** em **Ajustes** — tudo sem `style` inline (CSP `style-src 'self'`).
- Ícones vetoriais locais nas categorias pessoais (`V6__category_icon.sql`, catálogo offline de 30 ícones):
  `GET /api/categories` retorna `{name, icon}` com fallback determinístico para categorias antigas,
  `POST /api/categories` usa Gemini Flash-Lite dentro do `VoiceBudget` mensal compartilhado para escolher o
  ícone automaticamente (sem bloquear o cadastro em caso de indisponibilidade ou teto atingido) e
  `PUT /api/categories/{name}` permite troca manual em **Ajustes**.
  [ADR 0010](../adr/0010-icones-de-categoria.md) · [Issue #54](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/54)
- Identidade visual **Ecoa** na PWA (`manifest.webmanifest`, `index.html`, cabeçalho `Brand`, tela inicial e login)
  com ícones `icon-192.png` e `icon-512.png` refinados na paleta **Caderneta Cobalto** (recibo minimalista com onda de voz em `#494fdf` e `#ffffff`).
  [Issue #52](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/52) · [Issue #58](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/58)
- Instruções para agentes, fluxo de revisão, guardrails, glossário, briefing e decisão sobre o isolamento
  dos históricos. A [PoC](../../poc/README.md) preserva o backend anterior, o Compose com MySQL e os materiais dos testes.
- PWA React com login por sessão e dados separados por titular. O diário permite criar, editar e excluir
  gastos em reais (à vista ou em parcelas mensais de `2` a `48`), consultar por mês e somar por categoria pessoal.
  O histórico sincronizado fica disponível para consulta offline e durante falhas temporárias do servidor.
  O logout limpa a cópia local.
- Parcelamento mensal de gastos (`V4__installments.sql`) com divisão exata em centavos (resto nas primeiras
  parcelas) e datas avançadas mês a mês via `plusMonths(i - 1)`. `POST /api/expenses/installments` grava o
  grupo em transação com UUID determinístico e idempotência (`409 expense-retry-conflict` em divergência),
  `DELETE /api/expenses/installments/{groupId}` exclui o parcelamento inteiro e `PUT /api/expenses/{id}`
  edita uma parcela preservando os metadados do grupo. O rascunho por voz extrai `installments` (`2..48`)
  com valor total em centavos em `amount`, sem repetir o número de parcelas na descrição.
  [ADR 0008](../adr/0008-parcelamento-mensal.md) · [Issue #48](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/48)
- Categorias pessoais gerenciadas manualmente em **Ajustes** (`POST` e `DELETE /api/categories`), com resposta `409`
  para duplicidade ou categoria pessoal com gastos vinculados, e validação em `POST`/`PUT /api/expenses`
  exigindo categoria pessoal cadastrada (`400 category-not-found`). O rascunho por voz só propõe categorias
  pessoais já cadastradas pelo titular (retornando `null` quando nenhuma corresponde), e o editor exige seleção
  de categoria existente antes da confirmação do gasto. O teto de IA é de US$ 5 por mês UTC para o conjunto
  das contas e dos experimentos.
  [ADR 0006](../adr/0006-categorias-manuais-e-filtros.md) · [Issue #31](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/31)
- Forma de pagamento (`V5__payment_method.sql`) com coluna anulável `payment_method` (`pix`, `credit`,
  `debit`, `cash`), preservando registros antigos com `NULL` até edição e impedindo parcelas fora de
  `credit`. `paymentMethod` é obrigatório em `POST /api/expenses`, `PUT /api/expenses/{id}` e
  `POST /api/expenses/installments` (`400 installments-require-credit` quando diferente de `credit`).
  `PUT /api/expenses/{id}/installments` converte gasto antigo à vista em parcelado no crédito em
  transação, com idempotência e reaproveitamento do `id` original como parcela `1`. O rascunho por
  voz (`Voice.java`) extrai `paymentMethod` (limpando parênteses da descrição, zerando `installments`
  para `pix`/`debit`/`cash` e inferindo `credit` quando houver parcelas sem forma), e a PWA exibe
  seletor com reconhecimento automático na descrição e parcelamento condicional ao crédito.
  [ADR 0009](../adr/0009-forma-de-pagamento.md) · [Issue #50](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/50)
- `GET /api/expenses` aceita filtros opcionais em SQL (`from`, `to`, `category`, `paymentMethod`, `q`, `minAmount`, `maxAmount`)
  e preserva a listagem completa sem parâmetros para a sincronização offline da PWA.
  [ADR 0006](../adr/0006-categorias-manuais-e-filtros.md) · [Issue #31](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/31)
- API Spring com PostgreSQL e migrações Flyway. A imagem Docker serve a PWA e a API na mesma origem.
  O roteiro de recuperação tem scripts de backup e restauração.
- Limites públicos de login e consulta de sessão aplicados antes de acessar o PostgreSQL.
  Durante o limite de sessão, a PWA permite consultar a cópia válida da mesma sessão.
- Links temporários de convite de uso único gerados pela CLI (`--budget.invite=create`, padrão 7 dias,
  `--budget.invite=revoke-all` para cancelar pendentes) com fragmento `/#convite=<token>` limpo em memória,
  resgate público em `POST /api/invites/redeem` (CSRF e cota) e sessão/cookie `SESSION` estendidos para 90 dias
  (`Max-Age=7776000`). [ADR 0007](../adr/0007-convite-temporario-e-sessao.md) ·
  [Issue #44](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/44)
- O Diário confirma criações, edições e exclusões aceitas pelo servidor mesmo se a consulta seguinte falhar.
  Quando o histórico precisar sincronizar, **Tentar sincronizar** repete a consulta. [Card #12](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/12)

## Validado

- A PoC foi avaliada com Java 25. O teste de contexto falhou sem MySQL. Na entrega do piloto,
  os jobs de guardrails, API e PWA passaram no CI. O teste da API usou PostgreSQL real e um
  provedor HTTP simulado para validar os dois caminhos de voz e a reserva do orçamento.
  [CI do piloto](https://github.com/eduardo-fcarvalho/budgeting-with-ai/actions/runs/45303774695)
- Na imagem Docker, o Chromium com viewport de celular confirmou o isolamento entre duas contas,
  a consulta offline, a limpeza da cópia local no logout e a persistência após reinício.
- A restauração em um PostgreSQL vazio recuperou valor, data e categoria de um gasto. As sessões antigas
  ficaram fora do backup. Após a recuperação, a voz fica indisponível até o mês UTC seguinte para evitar
  liberar orçamento já gasto. O lançamento manual continua disponível.
- O benchmark pré-merge comparou as operações equivalentes das duas APIs e mediu a PWA no Chromium
  com banco local. As amostras, os resultados e o script de repetição ficam no histórico privado do clone.
- A prévia em [localhost:8080](http://localhost:8080) foi iniciada no projeto Docker `budgeting-preview`, com
  dados fictícios de dois meses. Login e navegação entre os meses foram confirmados. A voz está desativada
  nesta instância.

## Antes da publicação

1. Eduardo revisa o PR do redesenho e decide se a interface está pronta para ser publicada.
   O [README](../../README.md#rodar-o-piloto) registra como iniciar a aplicação localmente.
2. Com a interface aprovada, escolher a hospedagem com endereço HTTPS incluído e configurar o PostgreSQL
   e o backup externo. Na publicação, confirmar a instalação e o uso da PWA nos dois celulares.
   [Pesquisa de hospedagem](../pesquisa-piloto.md)
3. A escolha definitiva do caminho e do modelo de voz depende do ensaio com `GEMINI_API_KEY`
   (padrão inicial `VOICE_PATH=direct` com `gemini-3.5-flash-lite`, comparado com
   `VOICE_PATH=transcription` via `gemini-3.5-transcribe` e `gemini-3.5-flash-lite`). Medir acerto em
   português, latência e custo por rascunho correto dentro do teto compartilhado.
   [Ensaio de voz](../../README.md#voz-e-experimento-pago) · [ADR 0005](../adr/0005-voz-google-genai.md) · [Issue #29](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/29)

## Limites de login e sessão

| Rota | Por IP | Por instância | Janela |
| --- | ---: | ---: | ---: |
| `GET` e `HEAD /api/session` combinados | 30 | 60 | 10 minutos |
| `POST /api/login` | 6 | 12 | 5 minutos |
| `POST /api/invites/redeem` | 6 | 12 | 5 minutos |

A primeira requisição admitida abre a janela da rota. O excesso recebe `429` com
`Retry-After` em segundos até a renovação, `Cache-Control: no-store` e
`X-Budgeting-Error: auth-rate-limited`. Aguarde a janela para tentar entrar de novo ou
toque em **Atualizar** para consultar a sessão. Os contadores reiniciam com o processo
e foram dimensionados para uma única instância.

Por padrão, vale o IP da conexão direta. No [card #6](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/6),
verifique os IPs dos proxies que chegam diretamente à aplicação no Fly.io antes de habilitar
`AUTH_TRUSTED_PROXIES`. Configure somente esses endereços IPv4 ou IPv6 literais, separados
por vírgulas, e mantenha `server.forward-headers-strategy=none` para preservar o IP da conexão.
O aplicativo aceita um único IP literal em `Fly-Client-IP` quando o IP da conexão está na
lista. Se a lista estiver vazia ou o cabeçalho estiver ausente ou inválido, vale o IP da conexão.
Na validação do deploy, confira que clientes diferentes atrás do proxy recebem cotas por IP
independentes. [Cabeçalhos do Fly Proxy](https://docs.fly.io/networking/request-headers/)

## Cobertura e CI

| Verificação | O que cobre |
| --- | --- |
| Guardrails | Regras dos hooks e proteção das migrações Flyway existentes na base do PR. |
| API | Sessões e isolamento (incluindo cookie `Max-Age=7776000`), convites temporários (`POST /api/invites/redeem` com CSRF e cota), cabeçalhos HTTP de segurança (`CSP`, `HSTS` quando `COOKIE_SECURE=true`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options`), cadastro, atualização de ícone e exclusão manual de categorias pessoais (`GET/POST/PUT/DELETE /api/categories`, `409` duplicada/em uso, `400 invalid-category-icon` e `400` inexistente em gastos, escolha automática de ícone por IA sob `VoiceBudget` com fallback determinístico — incluindo entradas e matching por início de palavra — e cobertura de `X-Account-ID` em `/api/categories/**`), entradas e gastos em `GET /api/expenses` (filtros SQL incluindo `kind` e `paymentMethod`), compatibilidade retroativa sem `kind`, `paymentMethod` obrigatório apenas em `expense` (`400 payment-method-required`), bloqueio de parcelamento em `income` (`400 income-cannot-be-installment`), `POST /api/expenses/installments` (`400 installments-require-credit`), parcelamento mensal (divisão de centavos, idempotência e `409 expense-retry-conflict`, conversão via `PUT /api/expenses/{id}/installments` reaproveitando o `id` original como parcela `1`, `DELETE /api/expenses/installments/{groupId}`, edição individual preservando metadados do grupo e isolamento por titular), cotas públicas de login e sessão, checagem de prontidão (`/readyz` com `200`, `503` sem PostgreSQL e `401` em `HEAD`), limites em centavos, repetição e rollback, contrato de voz restrito a categorias pessoais cadastradas com extração de `kind` (`expense | income`), `paymentMethod` e `installments` (`2..48`, zerado em `income`) em provedor simulado e reserva concorrente no PostgreSQL. |
| PWA | Tela **Criar conta** aberta por `#convite=<token>` (com limpeza do fragmento da barra de endereços), navegação em 3 abas (**Início**, **Histórico**, **Ajustes**) com par manual (`+` `48×48px` / `Novo manual`) + voz (`mic` `52×52px` / `Novo por voz`, colapsando para manual único quando `voice === false`) e selo `Online` oculto quando conectado, Hero de **Saldo do período** com totais de **Entradas** e **Gastos**, gráficos SVG interativos (Donut/Barras por categoria com alternador `Gastos | Entradas` e Evolução em linhas/pontos com séries duplas `Gastos`/`Entradas` e teclado), extrato com `+R$` em esmeralda + selo textual `Entrada`, subtotal diário inteligente e expansão por toque, filtro `Todos | Gastos | Entradas`, chips de categoria com `Ver mais (+N)`, gaveta recolhível **Filtros** (incluindo `Parcelamento`) e `Limpar filtros`, gestão de categorias pessoais com ícones SVG locais e seletor manual em **Ajustes** (zero `style` inline no DOM), bloco **Sobre o Ecoa**, confirmação explícita de saída (inclusive offline), instalação da PWA (**Adicionar à tela inicial** em **Ajustes** e na barra lateral desktop com prompt nativo, instruções iOS e ocultação em modo standalone), seleção estrita no editor manual (com seletor `Gasto | Entrada`, travado em parcelados) e em rascunhos de voz (incluindo `kind: "income"`), seletor de forma de pagamento/recebimento com reconhecimento automático na descrição e exibição condicional de parcelas apenas para gastos no crédito, criação e conferência de parcelamento mensal (edição individual preservando o grupo e exclusão de uma parcela ou do parcelamento inteiro), modo manual quando a voz está desativada (Início, **Novo lançamento**, editor e atalho sem microfone), valores e períodos, edição e rascunhos, consulta offline e recuperação após falhas HTTP ou limite de sessão, logout e revogação de sessão na reconexão ou com falha na limpeza local. |
| Imagem | Login, criação manual de categoria pessoal e registro de gasto persistidos, zero violações de CSP, consulta offline e troca de conta no mesmo navegador com a aplicação empacotada. A checagem de prontidão `/readyz` acompanha a disponibilidade do PostgreSQL durante a pausa e a recuperação do banco. |
| Recuperação sob demanda | Backup de dados fictícios, restauração em banco vazio, exclusão das sessões e dos convites (`invite`) e teto de voz esgotado no mês UTC. |
| Deploy Fly.io | Publicação automatizada em `budgeting-eduardo-piloto` após o CI verde em `main` (ou disparo manual via `workflow_dispatch`), restrita ao repositório original e ao environment `production` com `FLY_API_TOKEN`, build local no runner (`--ha=false --local-only`) e checagem de `/readyz`. |

Os quatro checks de PR devem estar verdes antes do merge. A recuperação sob demanda
usa a mesma imagem com um banco de origem e outro de restauração, ambos descartáveis.
A instalação, o microfone e a consulta offline nos dois celulares fazem parte do aceite
antes da publicação. O ensaio pago de voz continua manual.

## Interface e análise por categoria

- As categorias pessoais são listadas, criadas (com ícone SVG escolhido pela IA ou fallback local), ajustadas manualmente quanto ao ícone e excluídas (quando sem gastos) na aba **Ajustes**.
- A navegação é composta por três abas (**Início**, **Histórico** e **Ajustes**) e pelo par de botões `+` (**Novo lançamento manual**) e microfone Cobalto (**Novo lançamento por voz**), que abrem diretamente o editor manual ou a captura por voz em um toque (no desktop, **Novo por voz** e **Novo manual**; sem voz configurada, apenas o botão manual; offline, consulta somente leitura). O editor permite alternar entre **Gasto** e **Entrada** e exige escolher uma categoria pessoal
  cadastrada (por seletor ou atalhos); sem categorias pessoais, orienta e leva a **Ajustes** (**Gerenciar categorias**),
  e rascunhos de voz sem categoria correspondente retornam `null` para escolha manual antes de confirmar.
  [Design System do Ecoa](../../DESIGN.md) ·
  [ADR 0006](../adr/0006-categorias-manuais-e-filtros.md) ·
  [ADR 0010](../adr/0010-icones-de-categoria.md) ·
  [ADR 0011](../adr/0011-entradas-saldo-e-atalho-manual.md) · [Issue #62](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/62)
- O resumo começa no mês corrente. Os períodos diário, semanal, mensal e anual controlam os totais
  por categoria e o histórico. A semana começa na segunda-feira. Selecionar uma categoria no painel
  filtra o histórico.
- O tema segue a preferência do sistema até que a pessoa escolha claro ou escuro. A escolha fica
  salva no aparelho.
- Quando a PWA ainda não está instalada, **Ajustes** (e a barra lateral no desktop) exibem
  **Adicionar à tela inicial**, acionando o prompt nativo no Android ou instruções curtas no iOS.
- Nas instalações que exibem atalhos no ícone da PWA, **Gravar gasto** abre a tela de voz.
  A captura começa ao tocar em **Gravar gasto**, inclusive quando a permissão já está
  concedida. É possível cancelar a gravação antes do envio. O rascunho segue para
  conferência antes da confirmação.
- Sem chave de IA configurada no servidor, `GET /api/session` sinaliza a indisponibilidade de voz
  e todos os pontos de entrada (Início, **Novo lançamento**, editor e atalho **Gravar gasto**) orientam
  diretamente ao preenchimento manual sem solicitar o microfone.
