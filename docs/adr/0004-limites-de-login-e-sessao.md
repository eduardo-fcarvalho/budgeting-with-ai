# Cotas de login e sessão na instância do piloto

A consulta pública de sessão pode criar uma linha no PostgreSQL para guardar o token
CSRF. O login também pode consultar a conta e verificar a senha. O piloto roda com
duas contas em uma máquina de 512 MB, antes da escolha definitiva da hospedagem.

Aplicamos as cotas em um filtro da aplicação antes do Spring Session e do Spring Security.
Cada rota tem uma janela própria. A consulta de sessão admite 30 requisições por IP e
60 por instância em 10 minutos. O login admite 6 por IP e 12 por instância em 5 minutos.
A primeira requisição admitida abre a janela. Toda admissão consome as duas cotas,
inclusive se a autenticação falhar. A cota global também limita quantos IPs ficam no mapa.

Os contadores ficam em memória e reiniciam com o processo. Essa decisão evita carregar
o PostgreSQL para decidir se uma requisição pode chegar a ele. Antes de operar com várias
instâncias, reavalie a necessidade de uma cota compartilhada.

Usamos o IP da conexão direta. Só aceitamos `Fly-Client-IP` de conexões abertas por um
endereço explicitamente confiável. A configuração começa vazia e depende da verificação
de rede no deploy. [Roteiro do piloto](../versoes/piloto.md#limites-de-login-e-sessão) ·
[Issue #13](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/13)
