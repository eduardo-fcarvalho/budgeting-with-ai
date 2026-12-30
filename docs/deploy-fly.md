# Piloto no Fly.io Free

## Custo e disponibilidade

Use a organização pessoal no plano Free com **US$ 5 mensais ativos**. A configuração do Git pede uma `shared-cpu-1x` de 512 MB em Ashburn (`iad`), sempre ligada, com um volume de 2 GB e HTTPS no endereço `fly.dev`. O PostgreSQL escuta em `127.0.0.1` e o volume recebe três dias de snapshots.

| Item | Estimativa em 30 dias |
| --- | ---: |
| Uma máquina de 512 MB | US$ 3,69 |
| Volume de 2 GB | US$ 0,30 |
| 3 GB de saída para backup, a US$ 0,02/GB | US$ 0,06 |
| **Total antes do tráfego dos celulares** | **US$ 4,05** |

O cálculo assume 30 backups de até 100 MB e snapshots dentro da franquia compartilhada de 10 GB. O armazenamento externo cabe na franquia do B2 se o uso total da conta ficar em até 10 GB. A IA é cobrada à parte. Em um mês de 31 dias, a máquina custa cerca de US$ 3,81.

Confira o uso total da organização em **Billing**, inclusive outros aplicativos. O Free avisa quando resta US$ 1. Ao consumir os US$ 5, a organização migra para Pay As You Go e o mês é cobrado integralmente. A franquia é da organização, e o tráfego dos celulares varia. Use uma única máquina e o IPv4 compartilhado. [Fly.io Free](https://docs.fly.io/about/free-plan) · [Preços e franquias](https://docs.fly.io/about/pricing) · [Backblaze B2](https://www.backblaze.com/cloud-storage/transaction-pricing)

Se a projeção se aproximar dos US$ 5, pause a máquina antes do limite. Use o ID retornado por `flyctl machine list` e rode `flyctl machine cordon ID` antes de `flyctl machine stop ID`. Isso retira a máquina do roteamento antes de parar. O volume e o armazenamento da máquina parada continuam na conta. Para voltar, rode `flyctl machine start ID` e `flyctl machine uncordon ID`. [Custo de máquinas paradas](https://docs.fly.io/about/pricing) · [Desativar o roteamento](https://docs.fly.io/flyctl/machine-cordon/)

## Preparar o destino do backup

Crie um bucket B2 privado e uma chave de aplicação com escopo limitado ao bucket e ao prefixo `budgeting/`. O `rclone` precisa listar o bucket, verificar a existência de objetos e gravar nesse prefixo para repetir um envio com segurança. A chave privada do `age` fica com quem administra a recuperação.

Para o prefixo `budgeting/`, configure o bucket para ocultar cada cópia 29 dias após o envio e excluí-la um dia depois. Assim, o limite aproxima a retenção total de 30 dias. Gere uma chave com `age-keygen` e mantenha a chave privada de recuperação fora do Fly.io e do bucket. [Regras de retenção do B2](https://www.backblaze.com/docs/cloud-storage-lifecycle-rules) · [Configuração B2 no rclone](https://rclone.org/b2/)

| Segredo do app | Valor |
| --- | --- |
| `POSTGRES_PASSWORD` | Senha nova do banco do piloto, gerada para esta instalação |
| `BACKUP_AGE_RECIPIENT` | Chave pública `age1…` |
| `BACKUP_DEST` | `budgeting:<bucket>/budgeting` |
| `RCLONE_CONFIG_BUDGETING_TYPE` | `b2` |
| `RCLONE_CONFIG_BUDGETING_ACCOUNT` | ID da chave de aplicação B2 |
| `RCLONE_CONFIG_BUDGETING_KEY` | Chave de aplicação B2 |
| `GEMINI_API_KEY` | Opcional durante a validação manual ([ADR 0005](adr/0005-voz-google-genai.md)) |

## Publicar uma máquina

Use o `flyctl` autenticado e o Docker local. Antes de criar a aplicação, confira o plano e a margem em **Billing**. Use o nome de `fly.toml` ou ajuste-o caso já esteja ocupado.

```bash
flyctl orgs list
flyctl apps create budgeting-eduardo-piloto --org personal
```

Use o slug da sua organização pessoal se for diferente de `personal`.

Cadastre os segredos pela tela **Secrets** do aplicativo ou via `flyctl secrets import --stage` usando stdin protegido. Na raiz do repositório, rode:

```bash
flyctl config validate --strict
flyctl deploy --ha=false --local-only --wait-timeout 5m
flyctl machine list
flyctl volumes list
flyctl checks list
```

O primeiro deploy cria o volume de 2 GB se necessário. Confirme uma máquina em `iad`, 512 MB e um volume ligado a ela. Confira em `flyctl checks list` se a checagem está passando. Use o endereço HTTPS retornado pelo deploy para confirmar `200`, corpo vazio e `Cache-Control: no-store`.

```bash
curl -i https://budgeting-eduardo-piloto.fly.dev/readyz
```

A aplicação responde à checagem com `200` quando o PostgreSQL está acessível e `503` quando está indisponível. As duas respostas têm corpo vazio e `Cache-Control: no-store`. Na máquina única do piloto, uma falha nessa checagem retira a máquina do roteamento até o PostgreSQL voltar a responder e a checagem passar. Durante a falha, o proxy pode responder pelo endereço público. Acompanhe o estado da checagem em `flyctl checks list`. [Health checks do Fly.io](https://docs.fly.io/reference/health-checks)

### Proxy confiável e cotas por IP antes do acesso público

Antes de liberar o acesso público e distribuir o endereço aos dois celulares, verifique e configure `AUTH_TRUSTED_PROXIES` conforme exigido em [Limites de login e sessão](versoes/piloto.md#limites-de-login-e-sessão):

1. Mantenha `server.forward-headers-strategy=none` (padrão da aplicação) para preservar o IP da conexão TCP direta. Por padrão, `AUTH_TRUSTED_PROXIES` inicia vazio e o aplicativo contabiliza as cotas pelo IP da conexão direta, o que faria clientes diferentes atrás do Fly Proxy compartilharem a mesma cota por IP.
2. Inspecione os endereços IP de origem dos proxies do Fly.io que chegam diretamente à aplicação na porta `8080` (por exemplo, observando as conexões recebidas no container durante um acesso de teste ao endereço `fly.dev`).
3. Configure `AUTH_TRUSTED_PROXIES` apenas com esses endereços IPv4 ou IPv6 literais, separados por vírgulas (sem colchetes, porta ou escopo de zona IPv6):

```bash
flyctl secrets set AUTH_TRUSTED_PROXIES="<ip-proxy-1>,<ip-proxy-2>"
```

4. Valide após a reinicialização que clientes distintos atrás do proxy recebem cotas independentes via `Fly-Client-IP`: a partir de dois IPs públicos diferentes (por exemplo, Wi-Fi e rede móvel), esgote o limite de `POST /api/login` no primeiro cliente até receber `429` (`X-Budgeting-Error: auth-rate-limited`, `Retry-After` e `Cache-Control: no-store`) e confirme que o segundo cliente mantém sua cota por IP independente dentro do limite global da instância. [ADR 0004](adr/0004-limites-de-login-e-sessao.md) · [Cabeçalhos do Fly Proxy](https://docs.fly.io/networking/request-headers/)

Para criar cada conta do piloto, execute o comando no terminal da máquina com o `flyctl`:

```bash
flyctl ssh console --pty -C 'gosu 10001:10001 /opt/java/openjdk/bin/java -Xmx64m -jar /app/app.jar --spring.main.web-application-type=none --budget.account=create'
```

O comando solicita a senha com entrada oculta. Crie e valide uma conta por vez. Em cada celular, registre um gasto fictício, confira o histórico da própria conta e teste o acesso offline antes de registrar gastos reais. O Java e o PostgreSQL reiniciam juntos durante um deploy.

Para gerar um link temporário de convite de uso único (com `PUBLIC_URL` configurado em `fly.toml`), rode:

```bash
flyctl ssh console --app budgeting-eduardo-piloto -C 'gosu 10001:10001 /opt/java/openjdk/bin/java -Xmx64m -jar /app/app.jar --spring.main.web-application-type=none --budget.invite=create'
```

Por padrão, o convite expira em 7 dias. Use `--budget.invite.days=N` (de 1 a 30) para ajustar a validade. Para cancelar todos os convites pendentes, execute:

```bash
flyctl ssh console --app budgeting-eduardo-piloto -C 'gosu 10001:10001 /opt/java/openjdk/bin/java -Xmx64m -jar /app/app.jar --spring.main.web-application-type=none --budget.invite=revoke-all'
```

[ADR 0007](adr/0007-convite-temporario-e-sessao.md)

## Deploy automatizado via GitHub Actions

O workflow `.github/workflows/deploy.yaml` publica automaticamente no Fly.io sempre que o workflow **CI** concluir com sucesso em `push` para `main` (e também aceita disparo manual em **Actions → Deploy Fly.io → Run workflow**).

Para habilitar uma única vez:

1. Gere um token restrito exclusivamente ao aplicativo do piloto:
   ```bash
   flyctl tokens create deploy --app budgeting-eduardo-piloto --name github-actions-deploy
   ```
2. No GitHub, abra **Settings → Environments**, crie o environment `production` restrito à branch `main`, habilite **Required reviewers** (mantendo a publicação como decisão separada do merge com aprovação em 1 clique, conforme [processo.md](processo.md)) e cadastre o secret `FLY_API_TOKEN` com o valor gerado. Caso deseje publicação totalmente automática a cada merge verde em `main`, basta omitir *Required reviewers*.

O workflow executa apenas no repositório original (`eduardo-fcarvalho/budgeting-with-ai`), nunca em PRs ou forks, faz o build Docker localmente no runner do GitHub (`--ha=false --local-only --yes`, mantendo 1 única máquina e sem custo extra no Fly.io) e verifica `GET /readyz` (`200`) ao final. Os segredos da aplicação (`POSTGRES_PASSWORD`, `GEMINI_API_KEY`, backup B2) permanecem somente no Fly.io.

## Conferir e recuperar backups

Após o app responder, o agendador faz uma cópia por dia UTC. Se falhar, tenta de novo em 15 minutos. O log `Backup diário confirmado` registra o envio. Para testar uma cópia com as duas contas já criadas, rode um backup adicional com um nome distinto:

```bash
flyctl ssh console -C '/app/backup-daily.sh validacao-inicial'
```

Baixe `diario-validacao-inicial.dump.age` fora da máquina. Descriptografe com a chave de recuperação, use `scripts/restore.sh` em um PostgreSQL 18 vazio e confira as contas, os gastos e as categorias pessoais. Confira também se as sessões antigas (`spring_session`) e os convites (`invite`) ficaram fora da restauração. Depois do ensaio, apague a cópia de validação conforme a retenção do bucket. O [procedimento de recuperação](../README.md#deploy-e-recuperação) descreve a reserva de voz após uma restauração.

No ensaio local com 512 MB, 0,5 vCPU e sem swap, o pico foi de 386,7 MB durante o uso simultâneo das duas contas e um backup. A cópia criptografada foi restaurada em um banco vazio, e as duas contas recuperaram os gastos após reiniciar. O ensaio usou um destino local para o backup e um provedor de voz simulado. Em um teste adicional, a criação interativa de duas contas, uma por vez, ficou abaixo de 512 MB.
