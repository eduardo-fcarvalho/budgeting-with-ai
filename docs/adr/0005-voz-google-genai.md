# Google GenAI como único provedor de voz no piloto

O piloto substitui completamente o provedor OpenAI pelo Google GenAI
(`spring-ai-google-genai` e `spring-ai-google-genai-transcription` do `spring-ai-bom:2.1.0`, além de `com.google.genai`)
para reduzir o tamanho do JAR e preservar folga de memória na instância de 512 MB.
A autenticação usa a Gemini Developer API via `GEMINI_API_KEY` em nível pago
(créditos do Google Developer Program, sem uso das entradas para treino). Se a
chave estiver em branco, o registro manual de gastos e o histórico offline
continuam ativos e a rota de voz responde `503`.

A variável `VOICE_PATH` escolhe entre dois caminhos para propor um rascunho de
gasto com descrição, valor em centavos, data, categoria pessoal, forma de pagamento
(`paymentMethod`, ver [ADR 0009](0009-forma-de-pagamento.md)) e número opcional
de parcelas (`installments`, ver [ADR 0008](0008-parcelamento-mensal.md)). O padrão
inicial é `direct`, com `gemini-3.5-flash-lite` recebendo o áudio `audio/wav`
inline, saída estruturada por JSON Schema (`application/json`), temperatura baixa
(`temperature=0.1`) e raciocínio mínimo (`thinkingLevel=MINIMAL`), reservando
5.000 milionésimos de dólar (US$ 0,005) por tentativa. O caminho `transcription`
executa duas etapas para comparação: transcrição com `gemini-3.5-transcribe`
(dica `pt-BR`) e extração JSON com o mesmo `gemini-3.5-flash-lite`, reservando
25.000 milionésimos de dólar (US$ 0,025).

O teto fixo de US$ 5 por mês UTC permanece na tabela `voice_budget` do
PostgreSQL. Cada tentativa faz reserva atômica antes da chamada ao provedor e
reconcilia o custo real pela contagem de tokens de `Usage` nas etapas envolvidas;
em falha ou ausência de uso reportado, a reserva integral é mantida.
`VoiceContractTest` verifica o formato das requisições, os modelos e a cobrança
offline com servidor HTTP local. [Roteiro do piloto](../versoes/piloto.md#antes-da-publicação) ·
[Issue #29](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/29) ·
[Issue #42](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/42) ·
[Issue #46](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/46) ·
[Issue #48](https://github.com/eduardo-fcarvalho/budgeting-with-ai/issues/48)
