# Budgeting

Diário pessoal de gastos em reais, com conferência de lançamentos ditados e consulta offline no celular.

O piloto está em avaliação local. Eduardo aprovou o visual do redesenho do Diário de gastos.
A consulta do histórico durante falhas temporárias foi validada em navegador.
O Diário confirma gastos salvos ou excluídos mesmo quando a atualização do histórico falha.
O piloto limita as consultas de sessão e as tentativas de login.
A configuração do Fly.io verifica se o piloto consegue acessar o PostgreSQL.
A validação nos dois celulares e a decisão de publicação seguem pendentes.
Consulte o [registro do piloto](docs/versoes/piloto.md) e o [briefing](docs/briefing.md).

No celular, **Novo gasto** oferece registro manual e por voz. O painel mostra os totais por categoria pessoal
no dia, semana, mês ou ano selecionado e permite filtrar o histórico. O tema pode ser claro ou escuro.

## Rodar o piloto

Use Docker Compose e defina `POSTGRES_PASSWORD` no ambiente ou em uma cópia local de
`.env.example`. Para testar no computador, execute
`OPENAI_API_KEY= COOKIE_SECURE=false docker compose up --build -d` e abra http://localhost:8080.
Essa configuração permite avaliar o diário manual e a consulta offline sem chamadas de voz.
A primeira inicialização cria as tabelas com Flyway. O volume PostgreSQL é exclusivo do piloto.
A [PoC e seu Compose MySQL](poc/README.md) estão preservados com a documentação original.

Para criar cada conta, execute no terminal
`docker compose exec app java -jar /app/app.jar --spring.main.web-application-type=none --budget.account=create`.
O comando solicita e-mail e senha com entrada de senha oculta. Use `--budget.account=reset`
para redefinir a senha e revogar as sessões no servidor. Sem conexão ou durante falhas temporárias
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

Sem `OPENAI_API_KEY`, o diário manual continua disponível. Com a chave no servidor,
a configuração inicial usa `gpt-transcribe` e `gpt-6-luna`. A transcrição usa
detecção automática de idioma e resposta JSON. A extração instrui o modelo em português.
O próprio servidor valida o cabeçalho PCM e o limite de 30 segundos.
`VOICE_PATH=direct` seleciona o candidato de áudio direto para comparação.

Os valores são registrados em milionésimos de dólar por mês UTC. A reserva é atômica
no PostgreSQL e compartilhada pelas contas e pelo experimento. Uma falha de custo desconhecido
mantém a reserva. O candidato direto reserva até US$ 4,10112 por tentativa e devolve o excedente
após receber a contagem de tokens. Com pouco saldo ele pode ficar indisponível antes do caminho em duas etapas.
A tabela de preços e os limites de entrada/saída usados no código devem ser revistos juntos quando o modelo mudar.

Para o ensaio, use Java 25, Python 3 e FFmpeg. Aponte `DATABASE_URL`, usuário e senha **para o mesmo banco que
controla o orçamento de IA**. Prepare os nove clipes com `python3 scripts/prepare-benchmark.py`.
Execute apenas `RUN_PAID_BENCHMARK=yes ./mvnw -Dtest=VoiceBenchmarkIT test` com a chave no ambiente.
Cada tentativa informa o caso, o método e a latência. A comparação registra acerto por campo,
incluindo termos esperados na descrição, e calcula o custo por rascunho correto quando o consumo de todas as
tentativas é conhecido. Falhas são registradas por código, e cada método continua enquanto couber no saldo. Os três WAVs adicionais são falas sintéticas
sobre centavos e data relativa, categoria nova e valor ambíguo. O caso recording-2 fica fora da pontuação de valor,
pois os dois gabaritos históricos discordam. A seleção definitiva do modelo depende dos resultados.
Consulte a [comparação de preços e o protocolo](docs/pesquisa-piloto.md).

## Deploy e recuperação

O [roteiro do Fly.io Free](docs/deploy-fly.md) reúne a configuração de uma máquina de 512 MB,
o orçamento estimado, os segredos necessários e o caminho de recuperação do backup diário.

A imagem Docker serve PWA e API na mesma origem, usa a porta de `PORT` (8080 por padrão)
e inicia como usuário sem privilégios. Na plataforma escolhida, publique o Dockerfile com
HTTPS do endereço fornecido, defina a conexão privada do PostgreSQL e mantenha
`COOKIE_SECURE=true`. O nome de usuário usa `POSTGRES_USER` (padrão budgeting).
Para um PostgreSQL gerenciado, use a URL JDBC e o modo TLS exigido pelo provedor.
O Compose local expõe apenas a aplicação no loopback. Para uma VPS, encaminhe o HTTPS
para essa porta. A validação nos dois celulares será feita na prévia HTTPS do piloto.
Consulte as [cotas e a configuração de proxy](docs/versoes/piloto.md#limites-de-login-e-sessão)
antes de publicar.

Para backup, use os utilitários cliente da versão do PostgreSQL do servidor. Exporte
`PGHOST`, `PGUSER`, `PGDATABASE` e configure a autenticação do cliente.
Rode `scripts/backup.sh /caminho/novo/piloto.dump`. Agende diariamente na hospedagem
escolhida e envie a cópia criptografada ao armazenamento externo; a chave de recuperação
deve ficar disponível fora do servidor. Para testar a recuperação, crie um banco vazio,
aponte as variáveis para esse banco e execute `scripts/restore.sh /caminho/piloto.dump`.
Confira contas, categorias e gastos antes de trocar a conexão da aplicação. Sessões antigas ficam fora do dump.

A restauração encerra o orçamento de voz do mês UTC em curso, pois o dump pode anteceder
chamadas já cobradas. O diário manual continua disponível e o orçamento volta no primeiro dia do mês seguinte.
