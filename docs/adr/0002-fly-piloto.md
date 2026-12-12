# Uma máquina Fly.io para o piloto

O piloto de duas pessoas usa uma única máquina Fly.io de 512 MB em Ashburn para manter o Java e o PostgreSQL ligados dentro da franquia de US$ 5. O PostgreSQL escuta em loopback, grava em um volume de 2 GB e recebe backup diário criptografado fora da Fly.io. Uma falha dessa máquina interrompe o acesso até a volta do serviço ou a restauração em outro host.

[Roteiro do Fly.io](../deploy-fly.md) · [BG-06](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/6)

O Fly Proxy encaminha tráfego à máquina enquanto a checagem de prontidão confirma acesso ao PostgreSQL pelo pool JDBC do piloto. [Card #14](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/14)
