# Hospedagem e ditado para o piloto

Consulta em 23/11/2026. Os valores abaixo são preços públicos recorrentes. Eduardo decide a contratação. A comparação de modelos é documental e o ensaio com áudio ainda precisa ser medido.

## Quanto custa hospedar as duas contas?

Eduardo adiou a escolha do host. As duas cotações usam o endereço HTTPS fornecido pela plataforma, um único contêiner com o aplicativo Java e os arquivos da PWA, um PostgreSQL novo e um backup externo. Valores em dólares, para um mês inteiro, sem tributos, câmbio nem créditos promocionais.

| Item mensal | Render Hobby, Virgínia | DigitalOcean App Platform, Nova York |
| --- | --- | --- |
| Aplicação sempre ligada | US$ 7, 512 MB RAM | US$ 10, 1 GiB RAM, plano fixo |
| PostgreSQL gerenciado | US$ 6, 256 MB RAM, mais US$ 0,30 por 1 GB de disco | US$ 15,15, 1 GiB RAM e 10 GiB de disco |
| Endereço e certificado | US$ 0 em `*.onrender.com` | US$ 0 em `*.ondigitalocean.app` |
| Tarefa diária de backup | US$ 1, mínimo mensal do cron | Até US$ 0,30 reservados para 30 execuções curtas |
| Armazenamento externo B2 | US$ 0 nas condições abaixo | US$ 0 nas mesmas condições |
| **Infraestrutura estimada** | **US$ 14,30/mês** | **US$ 25,45/mês** |
| Planejamento com o teto de US$ 5 de IA | US$ 19,30/mês | US$ 30,45/mês |

**Render.** O workspace Hobby custa US$ 0. O PostgreSQL pago inclui recuperação para um instante dos últimos três dias. A cotação inclui explicitamente 1 GB de armazenamento no preço de US$ 0,30/GB publicado no guia de custos. O cron pode superar seu mínimo mensal conforme o tempo de execução. A transferência de saída deve caber nos 5 GB do workspace. Antes de contratar, medir a memória de inicialização da JVM e a carga das duas pessoas para avaliar o contêiner de 512 MB. [Preços Render](https://render.com/pricing) · [Cálculo do armazenamento](https://render.com/articles/how-much-does-cloud-application-hosting-cost-for-small-businesses) · [Cron](https://render.com/docs/cronjobs) · [Backup e recuperação](https://render.com/docs/postgresql-backups) · [HTTPS e endereço incluídos](https://render.com/docs/tls)

**DigitalOcean.** O contêiner de 1 GiB inclui 100 GiB/mês de saída. O banco tem um único nó. Para o cron no contêiner de US$ 5/mês, a plataforma cobra pelo tempo ativo. A reserva supõe até um centavo por execução diária, com duração de até um minuto. É uma margem de cálculo, e a fatura depende da duração real. [App Platform](https://docs.digitalocean.com/products/app-platform/details/pricing/) · [Nós PostgreSQL](https://www.digitalocean.com/pricing/managed-databases) · [Cron](https://docs.digitalocean.com/products/app-platform/how-to/manage-jobs/) · [Endereço do app](https://docs.digitalocean.com/products/app-platform/how-to/manage-domains/) · [HTTPS](https://docs.digitalocean.com/products/app-platform/details/limits/)

Os dois provedores aceitam imagens de contêiner. Nas regiões cotadas, a aplicação e o PostgreSQL ficam nos EUA. Brasil não consta das listas de regiões desses produtos. A latência a partir das redes dos dois celulares ainda precisa ser medida. [Contêineres no Render](https://render.com/hosting/docker) · [Regiões Render](https://render.com/docs/regions) · [Regiões DigitalOcean](https://docs.digitalocean.com/platform/regional-availability/)

Para a cópia externa, 30 dumps diários de até 100 MB comprimidos e criptografados somam cerca de 3 GB. A franquia B2 comporta 10 GB e saída de até três vezes o volume médio armazenado por mês. A estimativa de US$ 0 pressupõe operações dentro das franquias, remoção das versões expiradas e restaurações ocasionais. A região B2 US East fica na Virgínia e é definida na abertura da conta. A chave de restauração deve estar disponível independentemente da hospedagem. O aceite exige recuperar uma cópia externa em PostgreSQL vazio e conferir os dados. [Franquias B2](https://www.backblaze.com/cloud-storage/pricing) · [Regiões B2](https://www.backblaze.com/docs/en/cloud-storage-data-regions)

## Qual caminho avaliar para o ditado em português brasileiro?

O piloto usa exclusivamente o Google GenAI (`spring-ai-google-genai` e `spring-ai-google-genai-transcription` do `spring-ai-bom:2.1.0`, além de `com.google.genai`) via Gemini Developer API com `GEMINI_API_KEY` em nível pago (créditos do Google Developer Program, sem uso das entradas para treino). O fluxo `VOICE_PATH=direct` (padrão inicial) entrega o áudio `audio/wav` diretamente ao modelo multimodal e pede o rascunho de gasto em JSON Schema. O fluxo `VOICE_PATH=transcription` recebe o arquivo curto, transcreve com dica `pt-BR` e usa o texto para propor o rascunho. Nos dois casos a pessoa revisa o rascunho (descrição, valor em reais, data e categoria pessoal) antes de confirmar o gasto. A categoria proposta limita-se às categorias pessoais já cadastradas pelo titular (retornando `null` quando nenhuma corresponde), e a pessoa seleciona uma categoria existente ou cria uma nova em **Ajustes** antes de confirmar.

| Caminho | Modelo | Preço padrão em US$ | Configuração e reserva |
| --- | --- | --- | --- |
| Áudio direto para rascunho (`direct`, padrão) | `gemini-3.5-flash-lite` | 0,30/1M tokens de entrada e 2,50/1M de saída | Chamada multimodal única com `audio/wav` inline, Structured Output (`application/json` com JSON Schema), `maxOutputTokens(512)` e raciocínio mínimo (`thinkingLevel=MINIMAL`). Reserva US$ 0,005 (5.000 milionésimos de dólar). |
| Transcrição de arquivo (`transcription`, etapa 1) | `gemini-3.5-transcribe` | 3,50/1M tokens de entrada e 21,00/1M de saída | Transcrição dedicada com dica `pt-BR` e `maxOutputTokens(512)`. |
| Extração de texto (`transcription`, etapa 2) | `gemini-3.5-flash-lite` | 0,30/1M tokens de entrada e 2,50/1M de saída | Extração estruturada do texto transcrito com JSON Schema, `maxOutputTokens(512)` e raciocínio mínimo (`thinkingLevel=MINIMAL`). O caminho em duas etapas reserva US$ 0,025 (25.000 milionésimos de dólar) no total. |

Os dois caminhos usam bytes WAV PCM mono 16 kHz reais validados no servidor. No Spring AI 2.1.0, `GoogleGenAiChatModel` suporta `audio/wav` inline, `responseSchema` em JSON e `thinkingLevel(GoogleGenAiThinkingLevel.MINIMAL)`, enquanto `GoogleGenAiTranscriptionModel` expõe a contagem de tokens (`Usage`) na resposta de transcrição para reconciliar o custo real de ambas as etapas na tabela `voice_budget`.

**Cenário de custo, sem chamada paga.** Para comparar ordens de grandeza antes do ensaio: no caminho `direct`, 1.000 tokens de entrada (áudio + instruções) e 100 tokens de saída somam US$ 0,00030 + US$ 0,00025 = US$ 0,00055 por rascunho. No caminho `transcription`, 1.000 tokens de entrada e 50 de saída na transcrição (US$ 0,00350 + US$ 0,00105 = US$ 0,00455) somados a 500 tokens de entrada e 100 de saída na extração (US$ 0,00015 + US$ 0,00025 = US$ 0,00040) resultam em US$ 0,00495 por rascunho. A quantidade exata de tokens vem do `Usage` retornado pela API. Para aplicar o teto mensal de US$ 5 UTC, o servidor reserva o valor máximo antes da chamada (US$ 0,005 em `direct`; US$ 0,025 em `transcription`), reconcilia o consumo real de todas as tentativas e mantém a reserva integral quando o custo for desconhecido. [ADR 0005](adr/0005-voz-google-genai.md) · [Teto do piloto](briefing.md) · [Issue #29](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/29)

## Ensaio pareado proposto

1. Preparar clipes fictícios em pt-BR, curtos, com gabarito independente. Cobrir centavos, nomes locais, data explícita e relativa, categoria fora da lista cadastrada (caso `nova`, esperando `null` para escolha ou criação manual pela pessoa) e valor ausente. Incluir os dois celulares, com e sem ruído ambiente. Fixar o dia de referência, o fuso e as categorias pessoais disponíveis.
2. Para cada clipe, usar o mesmo WAV nos dois caminhos, com as mesmas instruções de extração. Alternar a ordem para diminuir o efeito da rede. Medir do envio ao rascunho disponível, contando preparação do áudio, respostas inválidas e erros. Fixar modelos e versão das instruções.
3. Comparar centavos e data exatos, escolha correta entre as categorias pessoais disponíveis (incluindo abstenção `null` quando nenhuma corresponder, como no caso `nova`) e descrição, abstenção em campo ausente, validade do rascunho, mediana e p95 de latência, custo por tentativa e por rascunho válido. Publicar numerador e denominador por campo. Custo e latência incluem ambas as chamadas do fluxo em duas etapas.
4. Guardar somente identificador do caso, modelos, duração, contagens de tokens, custo, tempos, acertos por campo e códigos de falha. Áudio e texto ditado ficam fora dos logs. Executar o ensaio no mesmo orçamento do piloto, fora do CI. A disponibilidade documentada permite testar os dois caminhos. A escolha por qualidade em pt-BR depende dos resultados nos aparelhos.
