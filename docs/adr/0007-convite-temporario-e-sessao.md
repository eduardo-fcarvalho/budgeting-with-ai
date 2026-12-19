# Convite temporário de uso único e sessão de 90 dias

Para facilitar o cadastro das pessoas no piloto sem manter uma rota aberta de criação de
contas, adicionamos links temporários de convite gerados pela CLI com
`--budget.invite=create`. A validade padrão é de 7 dias, ajustável entre 1 e 30 dias via
`--budget.invite.days`. O comando `--budget.invite=revoke-all` cancela todos os convites
pendentes.

O link usa o fragmento `/#convite=<token>` em vez de caminho ou query string para evitar
que o token vaze em logs HTTP, proxies ou no cabeçalho `Referer`. O frontend lê o valor em
memória e limpa a barra de endereços imediatamente com `history.replaceState`.

Cada token tem 256 bits gerados com `SecureRandom` em Base64 URL-safe, mas apenas o hash
SHA-256 é gravado na tabela `invite` (`V3__invites.sql`). A tabela `invite` fica fora dos
backups (`scripts/backup.sh`) para que restaurações não reativem convites antigos.

A rota pública `POST /api/invites/redeem` exige token CSRF e entra na cota do
`AuthRateLimit` (6 requisições por IP e 12 por instância em 5 minutos), conforme o modelo
definido no [ADR 0004](0004-limites-de-login-e-sessao.md). O resgate consome o convite de
forma atômica antes de validar e-mail e senha, evitando enumeração de contas. Se houver
erro de validação (`400` com `invalid-email` ou `invalid-password`) ou duplicidade (`409`
com `email-already-exists`), a transação faz rollback e preserva o convite para nova
tentativa.

A sessão autenticada e o cookie `SESSION` passam de 14 para 90 dias (`7776000` segundos,
`Max-Age=7776000`). Continuam valendo `HttpOnly`, `SameSite=Strict`, `Secure` em produção
e revogação imediata no logout (`Max-Age=0`) e no `--budget.account=reset`.
[ADR 0004](0004-limites-de-login-e-sessao.md) ·
[Roteiro do piloto](../versoes/piloto.md#entregue) ·
[Issue #44](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/44)
