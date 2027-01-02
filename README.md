# Ecoa (Budgeting)

Diário financeiro pessoal em reais (gastos e entradas), com cálculo de saldo, conferência de lançamentos ditados, atalho manual em um toque e consulta offline no celular.

O piloto (**Ecoa**, com logo de recibo minimalista + onda de voz em `#494fdf` e `#ffffff`, [Issue #52](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/52) · [Issue #58](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/58)) está em avaliação local. Eduardo aprovou o visual do redesenho.
A consulta do histórico durante falhas temporárias foi validada em navegador.
O Diário confirma gastos salvos ou excluídos mesmo quando a atualização do histórico falha.
As categorias pessoais passam a ser criadas e removidas manualmente antes do registro de lançamentos.
Gastos exigem forma de pagamento (`Pix`, `Crédito`, `Débito` ou `Dinheiro`), com parcelamento mensal (`2` a `48` parcelas) exclusivo para compras no `Crédito` e reconhecimento automático na descrição e nos rascunhos por voz, além de edição e conversão de gastos antigos.
O diário também suporta **entradas de dinheiro** (`V7__entry_kind.sql`, `expense.kind = 'expense' | 'income'`, [Issue #62](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/62)), com forma de recebimento opcional, sem parcelamento, reconhecimento pela voz e cálculo do **saldo do período** (`Entradas − Gastos`).
O piloto limita as consultas de sessão e as tentativas de login, gera convites temporários via CLI, mantém a sessão logada por 90 dias e aplica cabeçalhos HTTP de segurança (`CSP`, `HSTS`, `Referrer-Policy` e `Permissions-Policy`).
A configuração do Fly.io verifica se o piloto consegue acessar o PostgreSQL.
A validação nos dois celulares e a decisão de publicação seguem pendentes.
Consulte o [registro do piloto](docs/versoes/piloto.md), o [briefing](docs/briefing.md), a
[decisão sobre categorias manuais e filtros](docs/adr/0006-categorias-manuais-e-filtros.md), a
[decisão sobre convite temporário e sessão](docs/adr/0007-convite-temporario-e-sessao.md), a
[decisão sobre parcelamento mensal](docs/adr/0008-parcelamento-mensal.md), a
[decisão sobre forma de pagamento](docs/adr/0009-forma-de-pagamento.md) ([Issue #50](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/50)), a
[decisão sobre ícones de categoria](docs/adr/0010-icones-de-categoria.md), a
[decisão sobre entradas, saldo e atalho manual](docs/adr/0011-entradas-saldo-e-atalho-manual.md) ([Issue #62](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/62)) e o
[Design System do Ecoa](DESIGN.md) ([Issue #54](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/54)).

No celular, a navegação traz três abas (**Início**, **Histórico** e **Ajustes**) acompanhadas pelo par de botões `+` (**Novo lançamento manual**) e microfone Cobalto (**Novo lançamento por voz**), que abrem diretamente o editor manual ou a captura por voz em um toque (sem voz configurada no servidor, colapsa para um único botão manual; offline, o histórico permanece em consulta somente leitura com as ações de novo lançamento desabilitadas). No desktop, a barra lateral exibe **Novo por voz** e **Novo manual**. **Ajustes** gerencia as categorias pessoais (`GET`, `POST`, `PUT` e `DELETE /api/categories`) com ícones SVG locais escolhidos automaticamente pela IA (sob o teto compartilhado de IA) e ajustáveis manualmente, além da confirmação de saída e do bloco **Sobre o Ecoa**. O editor permite escolher entre **Gasto** e **Entrada**, exige categoria cadastrada, forma de pagamento apenas para gastos e suporta parcelamento mensal no crédito (edição individual preservando o grupo, conversão de gasto antigo à vista em parcelado e exclusão da parcela ou do parcelamento inteiro). **Início** exibe o **Saldo do período** com totais de **Entradas** e **Gastos** e o gráfico interativo por categoria (Donut ou Barras SVG) com alternador `Gastos | Entradas`; **Histórico** reúne a evolução em linhas e pontos SVG (com séries duplas `Gastos` e `Entradas` no modo `Todos`), filtro `Todos | Gastos | Entradas`, chips de categoria com quebra de linha (`Ver mais (+N)`), filtros avançados recolhíveis (incluindo `Parcelamento`) e extrato com subtotal diário inteligente e expansão por toque, mantendo a carga completa sem parâmetros em `GET /api/expenses` (e filtro opcional `?kind=`) para a cópia offline. O tema pode ser claro ou escuro. Quando a PWA ainda não está instalada,
**Ajustes** (e a barra lateral no desktop) exibem **Adicionar à tela inicial**, com prompt nativo no Android
e instruções curtas no iOS.

## Rodar o piloto

Use Docker Compose e defina `POSTGRES_PASSWORD` no ambiente ou em uma cópia local de
`.env.example`. Para testar no computador, execute
`GEMINI_API_KEY= COOKIE_SECURE=false docker compose up --build -d` e abra http://localhost:8080.
Essa configuração permite avaliar o diário manual e a consulta offline sem chamadas de voz.
A primeira inicialização cria as tabelas com Flyway. O volume PostgreSQL é exclusivo do piloto.
A [PoC e seu Compose MySQL](poc/README.md) estão preservados com a documentação original.

Para criar cada conta, execute no terminal
`docker compose exec app java -jar /app/app.jar --spring.main.web-application-type=none --budget.account=create`.
O comando solicita e-mail e senha com entrada de senha oculta. Use `--budget.account=reset`
para redefinir a senha e revogar as sessões no servidor. Para gerar um link temporário de convite
de uso único (válido por 7 dias por padrão), use `--budget.invite=create`; para cancelar os
convites pendentes, use `--budget.invite=revoke-all` ([ADR 0007](docs/adr/0007-convite-temporario-e-sessao.md)).
A sessão autenticada dura 90 dias e é revogada imediatamente no logout ou no reset da senha.
Sem conexão ou durante falhas temporárias
do servidor, a cópia já sincronizada permanece disponível para consulta enquanto o aparelho mantiver
a sessão local. Use **Atualizar** quando o serviço voltar.
Ao tocar em **Sair**, o histórico some de todas as abas. Com conexão, a sessão é
encerrada no servidor mesmo se a limpeza da cópia local precisar ser repetida.

## Verificar

O CI do piloto verifica em cada PR os guardrails, a API, a PWA e a imagem Docker.
O [registro do piloto](docs/versoes/piloto.md#cobertura-e-ci) detalha os cenários e o ensaio de recuperação.

- Com Java 25 e PostgreSQL **descartável**, defina `DATABASE_URL` (URL JDBC),
  `POSTGRES_USER` e `POSTGRES_PASSWORD` e execute `./mvnw -B clean verify`.
  Os testes criam contas fictícias. O servidor HTTP simulado verifica os modelos
  realmente enviados pelo Spring AI e a cobrança registrada. O contrato OpenAPI é servido em
  `/v3/api-docs` com a sessão autenticada.
- Em `frontend/`, use Node 24 e rode `npm ci`, `npm test`, `npm run build`,
  `npx playwright install --with-deps chromium` e `npm run test:browser`.
- Execute `python3 -m unittest discover -s scripts/guardrails` para os hooks.
- Com Docker Compose 2.24.4 ou mais recente, rode `bash scripts/test-pilot.sh recovery` na raiz
  para ensaiar a recuperação. Com o Chromium do Playwright já instalado, rode
  `bash scripts/test-pilot.sh image` para checar a imagem. Ambos criam um projeto e um volume
  descartáveis, com a aplicação em uma porta local aleatória. O ensaio também roda sob
  demanda em **Actions → CI → Run workflow**, com a opção de recuperação.

## Voz e experimento pago

Sem `GEMINI_API_KEY`, a sessão sinaliza a voz desativada e todos os pontos de entrada orientam
diretamente ao preenchimento manual, sem solicitar o microfone. Com a chave no servidor,
a configuração inicial (`VOICE_PATH=direct`) usa `gemini-3.5-flash-lite` em chamada
única multimodal (`audio/wav` inline), saída estruturada em JSON Schema e raciocínio
mínimo (`thinkingLevel=MINIMAL`). O próprio servidor valida o cabeçalho PCM e o limite de 30 segundos.
`VOICE_PATH=transcription` seleciona o caminho em duas etapas para comparação, com
`gemini-3.5-transcribe` (dica `pt-BR`) seguido de extração com `gemini-3.5-flash-lite`.

Os valores são registrados em milionésimos de dólar por mês UTC, com teto mensal de US$ 5
na tabela `voice_budget`. A reserva é atômica no PostgreSQL e compartilhada pelas contas
e pelo experimento. Uma falha de custo desconhecido mantém a reserva. O caminho `direct`
reserva US$ 0,005 (5.000 milionésimos de dólar) por tentativa e o caminho `transcription`
reserva US$ 0,025 (25.000 milionésimos de dólar), devolvendo o excedente após receber a
contagem de tokens de entrada e saída (`gemini-3.5-flash-lite`: US$ 0,30/1M entrada e
US$ 2,50/1M saída; `gemini-3.5-transcribe`: US$ 3,50/1M entrada e US$ 21,00/1M saída).
A tabela de preços e os limites de entrada/saída usados no código devem ser revistos juntos
quando o modelo mudar.

Para o ensaio, use Java 25, Python 3 e FFmpeg. Aponte `DATABASE_URL`, usuário e senha **para o mesmo banco que
controla o orçamento de IA**. Prepare os nove clipes com `python3 scripts/prepare-benchmark.py`.
Execute apenas `RUN_PAID_BENCHMARK=yes ./mvnw -Dtest=VoiceBenchmarkIT test` com a chave no ambiente.
Cada tentativa informa o caso, o método e a latência. A comparação registra acerto por campo,
incluindo termos esperados na descrição, e calcula o custo por rascunho correto quando o consumo de todas as
tentativas é conhecido. Falhas são registradas por código, e cada método continua enquanto couber no saldo. Os três WAVs adicionais são falas sintéticas
sobre centavos e data relativa, categoria ausente na lista (esperando abstenção `null`) e valor ambíguo. O caso recording-2 fica fora da pontuação de valor,
pois os dois gabaritos históricos discordam. A seleção definitiva do modelo depende dos resultados.
Consulte a [comparação de preços e o protocolo](docs/pesquisa-piloto.md) e a [decisão sobre Google GenAI](docs/adr/0005-voz-google-genai.md).

## Deploy e recuperação

O [roteiro do Fly.io Free](docs/deploy-fly.md) reúne a configuração de uma máquina de 512 MB,
o orçamento estimado, os segredos necessários e o caminho de recuperação do backup diário.

A imagem Docker serve PWA e API na mesma origem, usa a porta de `PORT` (8080 por padrão)
e inicia como usuário sem privilégios. Na plataforma escolhida, publique o Dockerfile com
HTTPS do endereço fornecido, defina a conexão privada do PostgreSQL e mantenha
`COOKIE_SECURE=true`. O nome de usuário usa `POSTGRES_USER` (padrão budgeting).
Para um PostgreSQL gerenciado, use a URL JDBC e o modo TLS exigido pelo provedor.
O Compose local expõe apenas a aplicação no loopback. Para uma VPS, encaminhe o HTTPS
para essa porta. A publicação e o teste nos dois celulares aguardam a escolha do host.
Consulte as [cotas e a configuração de proxy](docs/versoes/piloto.md#limites-de-login-e-sessão)
antes de publicar.

Para backup, use os utilitários cliente da versão do PostgreSQL do servidor. Exporte
`PGHOST`, `PGUSER`, `PGDATABASE` e configure a autenticação do cliente.
Rode `scripts/backup.sh /caminho/novo/piloto.dump`. Agende diariamente na hospedagem
escolhida e envie a cópia criptografada ao armazenamento externo; a chave de recuperação
deve ficar disponível fora do servidor. Para testar a recuperação, crie um banco vazio,
aponte as variáveis para esse banco e execute `scripts/restore.sh /caminho/piloto.dump`.
Confira contas, categorias e gastos antes de trocar a conexão da aplicação. Sessões antigas e convites (`invite`) ficam fora do dump.

A restauração encerra o orçamento de voz do mês UTC em curso, pois o dump pode anteceder
chamadas já cobradas. O diário manual continua disponível e o orçamento volta no primeiro dia do mês seguinte.
