package com.eduardo.budgeting;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.*;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.time.Duration;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.convention.TestBean;
import tools.jackson.databind.ObjectMapper;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "GEMINI_API_KEY=local-contract-test", "VOICE_PATH=transcription", "server.servlet.session.cookie.secure=false"
})
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@DirtiesContext
class VoiceContractTest {
    private static final String SCHEMA = "voice_test_" + UUID.randomUUID().toString().replace("-", "");
    private static final AtomicLong TIME = new AtomicLong();
    private static final Duration SESSION_WINDOW = Duration.ofMinutes(10);
    private static HttpServer server;
    private static final List<RecordedRequest> requests = new CopyOnWriteArrayList<>();
    private static final String DEFAULT_DRAFT_JSON = "{\"kind\":\"expense\",\"amount\":4290,\"category\":\"Restaurantes\",\"date\":\"2026-11-22\",\"description\":\"Almoço\",\"paymentMethod\":null,\"installments\":null}";
    private static final String DEFAULT_ICON_JSON = "{\"icon\":\"utensils\"}";
    private static final ObjectMapper PROVIDER_JSON = new ObjectMapper();
    private static final AtomicBoolean failExtraction = new AtomicBoolean();
    private static final AtomicBoolean failIcon = new AtomicBoolean();
    private static final AtomicBoolean omitUsage = new AtomicBoolean();
    private static final AtomicReference<String> extractionPayload = new AtomicReference<>(DEFAULT_DRAFT_JSON);
    private static final AtomicReference<String> iconPayload = new AtomicReference<>(DEFAULT_ICON_JSON);
    @LocalServerPort int port;
    @Autowired JdbcClient db;
    @Autowired PasswordEncoder encoder;
    @Autowired ObjectMapper json;
    @Autowired Voice voice;
    @Autowired VoiceBudget budget;
    @TestBean AuthRateLimit authRateLimit;

    static AuthRateLimit authRateLimit() {
        return new AuthRateLimit("", TIME::get);
    }

    record RecordedRequest(String path, String body) {}

    @DynamicPropertySource static void provider(DynamicPropertyRegistry registry) throws IOException {
        registry.add("spring.datasource.hikari.schema", () -> SCHEMA);
        registry.add("spring.flyway.schemas", () -> SCHEMA);
        registry.add("spring.flyway.default-schema", () -> SCHEMA);
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1beta/", exchange -> {
            String path = exchange.getRequestURI().getPath();
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            requests.add(new RecordedRequest(path, body));
            boolean transcription = path.contains("gemini-3.5-transcribe");
            boolean iconRequest = !transcription && body.contains("\"icon\"");
            boolean failure = iconRequest ? failIcon.get() : (!transcription && failExtraction.get());
            String usageJson = omitUsage.get() ? "" : transcription
                    ? ",\"usageMetadata\":{\"promptTokenCount\":1000,\"candidatesTokenCount\":20,\"totalTokenCount\":1020}"
                    : ",\"usageMetadata\":{\"promptTokenCount\":100,\"candidatesTokenCount\":50,\"totalTokenCount\":150}";
            String escapedPayload = PROVIDER_JSON.writeValueAsString(iconRequest ? iconPayload.get() : extractionPayload.get());
            String response = failure ? "{\"error\":{\"code\":502,\"message\":\"upstream failure\"}}" : transcription
                    ? "{\"candidates\":[{\"content\":{\"role\":\"model\",\"parts\":[{\"text\":\"Ontem paguei 42,90 no restaurante\"}]},\"finishReason\":\"STOP\"}],\"modelVersion\":\"gemini-3.5-transcribe\"" + usageJson + "}"
                    : "{\"candidates\":[{\"content\":{\"role\":\"model\",\"parts\":[{\"text\":" + escapedPayload + "}]},\"finishReason\":\"STOP\"}],\"modelVersion\":\"gemini-3.5-flash-lite\"" + usageJson + "}";
            byte[] bytes = response.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(failure ? 502 : 200, bytes.length);
            try (var stream = exchange.getResponseBody()) {
                stream.write(bytes);
            }
        });
        server.start();
        registry.add("budget.voice.base-url", () -> "http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterAll void cleanUp() {
        try {
            db.sql("drop schema if exists " + SCHEMA + " cascade").update();
        } finally {
            if (server != null) server.stop(0);
        }
    }

    @BeforeEach void resetProvider() {
        TIME.addAndGet(SESSION_WINDOW.toNanos());
        requests.clear();
        failExtraction.set(false);
        failIcon.set(false);
        omitUsage.set(false);
        extractionPayload.set(DEFAULT_DRAFT_JSON);
        iconPayload.set(DEFAULT_ICON_JSON);
    }

    @AfterEach void clearBudget() {
        db.sql("delete from " + SCHEMA + ".voice_budget").update();
    }

    private static byte[] wav() {
        var audio = ByteBuffer.allocate(32044).order(ByteOrder.LITTLE_ENDIAN);
        audio.put("RIFF".getBytes()).putInt(32036).put("WAVEfmt ".getBytes()).putInt(16)
                .putShort((short) 1).putShort((short) 1).putInt(16000).putInt(32000)
                .putShort((short) 2).putShort((short) 16).put("data".getBytes()).putInt(32000);
        return audio.array();
    }

    @Test void modelsReceiveSameWavAndOnlyReturnDraft() throws Exception {
        byte[] audio = wav();
        String base64Audio = Base64.getEncoder().encodeToString(audio);

        var transcriptionResult = voice.interpret(audio, LocalDate.of(2026, 11, 23), List.of("Restaurantes"), Voice.Path.transcription);
        assertThat(transcriptionResult.draft().amount()).isEqualTo(4290);
        assertThat(transcriptionResult.microUsd()).isEqualTo(4075);

        var directResult = voice.interpret(audio, LocalDate.of(2026, 11, 23), List.of("Restaurantes"), Voice.Path.direct);
        assertThat(directResult.draft().amount()).isEqualTo(4290);
        assertThat(directResult.microUsd()).isEqualTo(155);

        assertThat(requests).hasSize(3);

        var transcribeReq = requests.get(0);
        assertThat(transcribeReq.path()).contains("/models/gemini-3.5-transcribe:generateContent");
        var transcribeJson = json.readTree(transcribeReq.body());
        var transcribeInline = transcribeJson.at("/contents/0/parts/0/inlineData");
        assertThat(transcribeInline.get("mimeType").asString()).isEqualTo("audio/wav");
        assertThat(transcribeInline.get("data").asString()).isEqualTo(base64Audio);
        assertThat(transcribeReq.body()).contains("pt-BR");
        assertThat(transcribeJson.at("/generationConfig/maxOutputTokens").asInt()).isEqualTo(512);

        var extractReq = requests.get(1);
        assertThat(extractReq.path()).contains("/models/gemini-3.5-flash-lite:generateContent");
        var extractJson = json.readTree(extractReq.body());
        assertThat(extractReq.body()).contains("42,90");
        String extractPrompt = extractJson.at("/systemInstruction/parts/0/text").asString();
        assertThat(extractPrompt)
                .contains("lançamento financeiro (gasto ou entrada)")
                .contains("título curto e natural do lançamento em português (até 240 caracteres)")
                .contains("Não inclua valor, moeda, data, forma de pagamento, número de parcelas nem verbos como \"gastei\", \"paguei\", \"comprei\", \"recebi\", \"ganhei\" ou \"entrou\"")
                .contains("paymentMethod")
                .contains("installments")
                .contains("Use sempre null para entradas (income)")
                .contains("Em compras parceladas, informe sempre o valor total da compra")
                .contains("\"description\":\"Tênis\",\"amount\":30000")
                .contains("\"paymentMethod\":\"credit\",\"installments\":3")
                .contains("Recebi 2500 de salário no Pix")
                .contains("Entrou 450 reais de freelance")
                .doesNotContain("(crédito)")
                .doesNotContain("(Pix)")
                .contains("escolha somente uma categoria da lista Categorias pessoais, associando o lançamento por significado")
                .contains("Se nenhuma categoria da lista tiver relação com o lançamento ou a lista estiver vazia, use null em category.")
                .contains("Data de referência: 2026-11-23 (segunda-feira).")
                .doesNotContain("proponha uma nova");
        assertThat(extractJson.at("/generationConfig/temperature").asDouble()).isCloseTo(0.1, within(1e-6));
        assertThat(extractJson.at("/generationConfig/responseMimeType").asString()).isEqualTo("application/json");
        assertThat(extractJson.at("/generationConfig/maxOutputTokens").asInt()).isEqualTo(512);
        assertThat(extractJson.at("/generationConfig/thinkingConfig/thinkingLevel").asString()).isEqualTo("MINIMAL");
        assertThat(extractJson.at("/generationConfig/thinkingConfig/thinkingBudget").isMissingNode()).isTrue();
        var extractSchema = extractJson.at("/generationConfig/responseJsonSchema/properties");
        assertThat(extractSchema.has("kind")).isTrue();
        assertThat(extractSchema.get("kind").get("nullable").asBoolean()).isTrue();
        assertThat(extractSchema.get("kind").get("enum")).hasSize(2);
        assertThat(extractSchema.has("description")).isTrue();
        assertThat(extractSchema.has("amount")).isTrue();
        assertThat(extractSchema.has("date")).isTrue();
        assertThat(extractSchema.has("category")).isTrue();
        assertThat(extractSchema.has("paymentMethod")).isTrue();
        assertThat(extractSchema.get("paymentMethod").get("nullable").asBoolean()).isTrue();
        assertThat(extractSchema.get("paymentMethod").get("enum")).hasSize(4);
        assertThat(extractSchema.has("installments")).isTrue();

        var directReq = requests.get(2);
        assertThat(directReq.path()).contains("/models/gemini-3.5-flash-lite:generateContent");
        var directJson = json.readTree(directReq.body());
        var directInline = directJson.at("/contents/0/parts/1/inlineData");
        assertThat(directInline.get("mimeType").asString()).isEqualTo("audio/wav");
        assertThat(directInline.get("data").asString()).isEqualTo(base64Audio);
        assertThat(directJson.at("/systemInstruction/parts/0/text").asString()).isEqualTo(extractPrompt);
        assertThat(directJson.at("/generationConfig/temperature").asDouble()).isCloseTo(0.1, within(1e-6));
        assertThat(directJson.at("/generationConfig/responseMimeType").asString()).isEqualTo("application/json");
        assertThat(directJson.at("/generationConfig/maxOutputTokens").asInt()).isEqualTo(512);
        assertThat(directJson.at("/generationConfig/thinkingConfig/thinkingLevel").asString()).isEqualTo("MINIMAL");
        assertThat(directJson.at("/generationConfig/thinkingConfig/thinkingBudget").isMissingNode()).isTrue();
        var directSchema = directJson.at("/generationConfig/responseJsonSchema/properties");
        assertThat(directSchema.has("kind")).isTrue();
        assertThat(directSchema.get("kind").get("nullable").asBoolean()).isTrue();
        assertThat(directSchema.get("kind").get("enum")).hasSize(2);
        assertThat(directSchema.has("description")).isTrue();
        assertThat(directSchema.has("amount")).isTrue();
        assertThat(directSchema.has("date")).isTrue();
        assertThat(directSchema.has("category")).isTrue();
        assertThat(directSchema.has("paymentMethod")).isTrue();
        assertThat(directSchema.get("paymentMethod").get("nullable").asBoolean()).isTrue();
        assertThat(directSchema.get("paymentMethod").get("enum")).hasSize(4);
        assertThat(directSchema.has("installments")).isTrue();
    }

    @Test void spendingCapBlocksNextReservationAndRefundsUnusedBalance() {
        var month = budget.reserve(4900000);
        assertThatThrownBy(() -> budget.reserve(100001))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        budget.settle(month, 4900000, 1000);
        assertThat(budget.reserve(4999000)).isEqualTo(month);
    }

    @Test void missingUsageKeepsFullReservationAndActualAboveMaximumNeverIssuesNegativeRefund() {
        omitUsage.set(true);
        var result = voice.interpret(wav(), LocalDate.of(2026, 11, 23), List.of("Restaurantes"), Voice.Path.direct);
        assertThat(result.draft().amount()).isEqualTo(4290);
        assertThat(result.microUsd()).isNull();
        assertThat(db.sql("select micro_usd from voice_budget").query(Integer.class).single()).isEqualTo(5_000);

        db.sql("delete from " + SCHEMA + ".voice_budget").update();
        var month = budget.reserve(5_000);
        budget.settle(month, 5_000, 7_500);
        assertThat(db.sql("select micro_usd from voice_budget where month=?").param(month)
                .query(Integer.class).single()).isEqualTo(7_500);
    }

    private DiaryTest.Browser login() throws Exception {
        var account = UUID.randomUUID();
        var browser = new DiaryTest.Browser(port, json);
        browser.login(DiaryTest.seedAccount(db, encoder, account), "test-password", account);
        return browser;
    }

    private static HttpResponse<String> draft(DiaryTest.Browser browser, byte[] audio) throws Exception {
        String boundary = "fixture-boundary";
        var body = HttpRequest.BodyPublishers.concat(
                HttpRequest.BodyPublishers.ofString("--" + boundary + "\r\n"
                        + "Content-Disposition: form-data; name=\"date\"\r\n\r\n2026-11-23\r\n"
                        + "--" + boundary + "\r\n"
                        + "Content-Disposition: form-data; name=\"audio\"; filename=\"gasto.wav\"\r\n"
                        + "Content-Type: audio/wav\r\n\r\n"),
                HttpRequest.BodyPublishers.ofByteArray(audio),
                HttpRequest.BodyPublishers.ofString("\r\n--" + boundary + "--\r\n"));
        return browser.request("POST", "/api/drafts", "multipart/form-data; boundary=" + boundary, body, null);
    }

    @Test void draftEndpointDoesNotWriteAnExpenseOrCategory() throws Exception {
        var browser = login();
        var unregistered = draft(browser, wav());
        assertThat(unregistered.statusCode()).isEqualTo(200);
        var unregisteredResult = json.readTree(unregistered.body());
        assertThat(unregisteredResult.get("amount").asLong()).isEqualTo(4290);
        assertThat(unregisteredResult.get("category").isNull()).isTrue();
        assertThat(browser.read("/api/expenses")).isEqualTo("[]");
        assertThat(browser.read("/api/categories")).isEqualTo("[]");

        assertThat(browser.request("POST", "/api/categories", "application/json",
                json.writeValueAsString(new Expenses.CategoryInput("Restaurantes")), null).statusCode()).isEqualTo(201);
        var response = draft(browser, wav());
        assertThat(response.statusCode()).isEqualTo(200);
        var result = json.readTree(response.body());
        assertThat(result.get("amount").asLong()).isEqualTo(4290);
        assertThat(result.get("category").asString()).isEqualTo("Restaurantes");
        assertThat(requests).hasSize(5);
        assertThat(browser.read("/api/expenses")).isEqualTo("[]");
        var categories = json.readTree(browser.read("/api/categories"));
        assertThat(categories.size()).isEqualTo(1);
        assertThat(categories.get(0).get("name").asString()).isEqualTo("Restaurantes");
        assertThat(categories.get(0).get("icon").asString()).isEqualTo("utensils");
    }

    @Test void categoryCreationUsesAiIconUnderBudgetAndFallsBackSafely() throws Exception {
        var browser = login();
        iconPayload.set("{\"icon\":\"coffee\"}");
        var aiChosen = browser.request("POST", "/api/categories", "application/json",
                json.writeValueAsString(new Expenses.CategoryInput("Lanchinho da tarde")), null);
        assertThat(aiChosen.statusCode()).isEqualTo(201);
        assertThat(json.readTree(aiChosen.body()).get("icon").asString()).isEqualTo("coffee");
        assertThat(requests).hasSize(1);
        var iconReqJson = json.readTree(requests.get(0).body());
        assertThat(iconReqJson.at("/generationConfig/responseJsonSchema/properties/icon/enum")).hasSize(30);
        assertThat(iconReqJson.at("/generationConfig/thinkingConfig/thinkingLevel").asString()).isEqualTo("MINIMAL");
        assertThat(db.sql("select micro_usd from voice_budget").query(Integer.class).single()).isEqualTo(155);

        // Explicit icon skips AI completely.
        var explicit = browser.request("POST", "/api/categories", "application/json",
                json.writeValueAsString(new Expenses.CategoryInput("Personalizada", "paw")), null);
        assertThat(explicit.statusCode()).isEqualTo(201);
        assertThat(json.readTree(explicit.body()).get("icon").asString()).isEqualTo("paw");
        assertThat(requests).hasSize(1);

        // Provider failure never blocks category creation and keeps deterministic fallback.
        failIcon.set(true);
        var failedAi = browser.request("POST", "/api/categories", "application/json",
                json.writeValueAsString(new Expenses.CategoryInput("Farmácia")), null);
        assertThat(failedAi.statusCode()).isEqualTo(201);
        assertThat(json.readTree(failedAi.body()).get("icon").asString()).isEqualTo("pill");
        assertThat(requests).hasSize(2);

        // Exhausted budget skips AI completely and keeps deterministic fallback.
        failIcon.set(false);
        db.sql("delete from " + SCHEMA + ".voice_budget").update();
        budget.reserve(5_000_000);
        var capped = browser.request("POST", "/api/categories", "application/json",
                json.writeValueAsString(new Expenses.CategoryInput("Uber")), null);
        assertThat(capped.statusCode()).isEqualTo(201);
        assertThat(json.readTree(capped.body()).get("icon").asString()).isEqualTo("car");
        assertThat(requests).hasSize(2);
    }

    @Test void draftCategoryMatchesCaseInsensitivelyOrFallsBackToNull() {
        var outOfList = voice.interpret(wav(), LocalDate.of(2026, 11, 23), List.of("Mercado"), Voice.Path.direct);
        assertThat(outOfList.draft().category()).isNull();

        var emptyList = voice.interpret(wav(), LocalDate.of(2026, 11, 23), List.of(), Voice.Path.direct);
        assertThat(emptyList.draft().category()).isNull();

        var canonicalMatch = voice.interpret(wav(), LocalDate.of(2026, 11, 23), List.of("  restaurantes  "), Voice.Path.direct);
        assertThat(canonicalMatch.draft().category()).isEqualTo("  restaurantes  ");

        var caseMatch = voice.interpret(wav(), LocalDate.of(2026, 11, 23), List.of("RESTAURANTES"), Voice.Path.direct);
        assertThat(caseMatch.draft().category()).isEqualTo("RESTAURANTES");
    }

    @Test void matchCategoryHandlesAccentsExtraSpacesAndAmbiguity() {
        assertThat(Voice.matchCategory("Alimentacao", List.of("Alimentação", "Transporte")))
                .isEqualTo("Alimentação");
        assertThat(Voice.matchCategory("  Alimentacao  ", List.of("Alimentação")))
                .isEqualTo("Alimentação");
        assertThat(Voice.matchCategory("  Saude   pessoal ", List.of("Saúde pessoal")))
                .isEqualTo("Saúde pessoal");
        assertThat(Voice.matchCategory("Cafe", List.of("Café", "Cafê"))).isNull();
        assertThat(Voice.matchCategory("Café", List.of("Café", "Cafê"))).isEqualTo("Café");
        assertThat(Voice.matchCategory("   ", List.of("Alimentação"))).isNull();
        assertThat(Voice.matchCategory(null, List.of("Alimentação"))).isNull();
        assertThat(Voice.matchCategory("Alimentação", null)).isNull();
    }

    @Test void cleanInstallmentsEnforcesRangeAndMinimumTotal() {
        assertThat(Voice.cleanInstallments(null, 30000L)).isNull();
        assertThat(Voice.cleanInstallments(1, 30000L)).isNull();
        assertThat(Voice.cleanInstallments(0, 30000L)).isNull();
        assertThat(Voice.cleanInstallments(49, 30000L)).isNull();
        assertThat(Voice.cleanInstallments(3, 2L)).isNull();
        assertThat(Voice.cleanInstallments(3, 30000L)).isEqualTo(3);
        assertThat(Voice.cleanInstallments(3, null)).isEqualTo(3);
    }

    @Test void draftReturnsValidInstallmentsAndDropsOutOfRangeValues() throws Exception {
        extractionPayload.set("{\"amount\":30000,\"category\":\"Roupas\",\"date\":\"2026-11-23\",\"description\":\"Tênis\",\"paymentMethod\":\"credit\",\"installments\":3}");
        var valid = voice.interpret(wav(), LocalDate.of(2026, 11, 23), List.of("Roupas"), Voice.Path.direct);
        assertThat(valid.draft().description()).isEqualTo("Tênis");
        assertThat(valid.draft().amount()).isEqualTo(30000L);
        assertThat(valid.draft().category()).isEqualTo("Roupas");
        assertThat(valid.draft().paymentMethod()).isEqualTo(PaymentMethod.credit);
        assertThat(valid.draft().installments()).isEqualTo(3);

        var browser = login();
        assertThat(browser.request("POST", "/api/categories", "application/json",
                json.writeValueAsString(new Expenses.CategoryInput("Roupas")), null).statusCode()).isEqualTo(201);
        var endpointValid = draft(browser, wav());
        assertThat(endpointValid.statusCode()).isEqualTo(200);
        assertThat(json.readTree(endpointValid.body()).get("paymentMethod").asString()).isEqualTo("credit");
        assertThat(json.readTree(endpointValid.body()).get("installments").asInt()).isEqualTo(3);

        extractionPayload.set("{\"amount\":30000,\"category\":\"Roupas\",\"date\":\"2026-11-23\",\"description\":\"Tênis\",\"paymentMethod\":\"credit\",\"installments\":49}");
        var outOfRange = voice.interpret(wav(), LocalDate.of(2026, 11, 23), List.of("Roupas"), Voice.Path.direct);
        assertThat(outOfRange.draft().installments()).isNull();
        var endpointInvalid = draft(browser, wav());
        assertThat(endpointInvalid.statusCode()).isEqualTo(200);
        assertThat(json.readTree(endpointInvalid.body()).get("installments").isNull()).isTrue();

        extractionPayload.set("{\"amount\":4500,\"category\":\"Roupas\",\"date\":\"2026-11-23\",\"description\":\"Livro\",\"paymentMethod\":\"boleto\",\"installments\":null}");
        var endpointResilient = draft(browser, wav());
        assertThat(endpointResilient.statusCode()).isEqualTo(200);
        var resilientNode = json.readTree(endpointResilient.body());
        assertThat(resilientNode.get("description").asString()).isEqualTo("Livro");
        assertThat(resilientNode.get("paymentMethod").isNull()).isTrue();
        assertThat(resilientNode.get("installments").isNull()).isTrue();
    }

    @Test void cleanPaymentMethodNormalizesVariantsAndDropsUnknownValues() {
        assertThat(Voice.cleanPaymentMethod("pix")).isEqualTo(PaymentMethod.pix);
        assertThat(Voice.cleanPaymentMethod("  PIX  ")).isEqualTo(PaymentMethod.pix);
        assertThat(Voice.cleanPaymentMethod("credit")).isEqualTo(PaymentMethod.credit);
        assertThat(Voice.cleanPaymentMethod("Crédito")).isEqualTo(PaymentMethod.credit);
        assertThat(Voice.cleanPaymentMethod("  Cartão  de   crédito ")).isEqualTo(PaymentMethod.credit);
        assertThat(Voice.cleanPaymentMethod("debit")).isEqualTo(PaymentMethod.debit);
        assertThat(Voice.cleanPaymentMethod("Débito")).isEqualTo(PaymentMethod.debit);
        assertThat(Voice.cleanPaymentMethod("cartao de debito")).isEqualTo(PaymentMethod.debit);
        assertThat(Voice.cleanPaymentMethod("cash")).isEqualTo(PaymentMethod.cash);
        assertThat(Voice.cleanPaymentMethod("Dinheiro")).isEqualTo(PaymentMethod.cash);
        assertThat(Voice.cleanPaymentMethod("espécie")).isEqualTo(PaymentMethod.cash);
        assertThat(Voice.cleanPaymentMethod("boleto")).isNull();
        assertThat(Voice.cleanPaymentMethod("")).isNull();
        assertThat(Voice.cleanPaymentMethod(null)).isNull();
    }

    @Test void cleanKindNormalizesEnglishAndPortugueseVariants() {
        assertThat(Voice.cleanKind("income")).isEqualTo(EntryKind.income);
        assertThat(Voice.cleanKind("  INCOME ")).isEqualTo(EntryKind.income);
        assertThat(Voice.cleanKind("entrada")).isEqualTo(EntryKind.income);
        assertThat(Voice.cleanKind("Receita")).isEqualTo(EntryKind.income);
        assertThat(Voice.cleanKind("expense")).isEqualTo(EntryKind.expense);
        assertThat(Voice.cleanKind("gasto")).isEqualTo(EntryKind.expense);
        assertThat(Voice.cleanKind("Despesa")).isEqualTo(EntryKind.expense);
        assertThat(Voice.cleanKind("saída")).isEqualTo(EntryKind.expense);
        assertThat(Voice.cleanKind("desconhecido")).isEqualTo(EntryKind.expense);
        assertThat(Voice.cleanKind(null)).isEqualTo(EntryKind.expense);
    }

    @Test void draftReturnsIncomeKindClearsInstallmentsAndDoesNotInferCredit() throws Exception {
        extractionPayload.set("{\"kind\":\"income\",\"amount\":250000,\"category\":\"Salário\",\"date\":\"2026-11-23\",\"description\":\"Salário\",\"paymentMethod\":null,\"installments\":3}");
        var income = voice.interpret(wav(), LocalDate.of(2026, 11, 23), List.of("Salário"), Voice.Path.direct);
        assertThat(income.draft().kind()).isEqualTo(EntryKind.income);
        assertThat(income.draft().description()).isEqualTo("Salário");
        assertThat(income.draft().amount()).isEqualTo(250000L);
        assertThat(income.draft().paymentMethod()).isNull();
        assertThat(income.draft().installments()).isNull();

        extractionPayload.set("{\"kind\":\"entrada\",\"amount\":45000,\"category\":null,\"date\":\"2026-11-23\",\"description\":\"Freelance\",\"paymentMethod\":\"pix\",\"installments\":2}");
        var browser = login();
        var endpointRes = draft(browser, wav());
        assertThat(endpointRes.statusCode()).isEqualTo(200);
        var node = json.readTree(endpointRes.body());
        assertThat(node.get("kind").asString()).isEqualTo("income");
        assertThat(node.get("description").asString()).isEqualTo("Freelance");
        assertThat(node.get("amount").asLong()).isEqualTo(45000L);
        assertThat(node.get("paymentMethod").asString()).isEqualTo("pix");
        assertThat(node.get("installments").isNull()).isTrue();
    }

    @Test void draftClearsInstallmentsForNonCreditInfersCreditAndSurvivesUnknownPaymentMethod() {
        for (String method : List.of("pix", "debit", "cash")) {
            extractionPayload.set("{\"amount\":30000,\"category\":\"Roupas\",\"date\":\"2026-11-23\",\"description\":\"Tênis\",\"paymentMethod\":\"" + method + "\",\"installments\":3}");
            var result = voice.interpret(wav(), LocalDate.of(2026, 11, 23), List.of("Roupas"), Voice.Path.direct);
            assertThat(result.draft().paymentMethod()).isEqualTo(PaymentMethod.valueOf(method));
            assertThat(result.draft().installments()).isNull();
        }

        extractionPayload.set("{\"amount\":30000,\"category\":\"Roupas\",\"date\":\"2026-11-23\",\"description\":\"Tênis\",\"paymentMethod\":null,\"installments\":3}");
        var inferred = voice.interpret(wav(), LocalDate.of(2026, 11, 23), List.of("Roupas"), Voice.Path.direct);
        assertThat(inferred.draft().paymentMethod()).isEqualTo(PaymentMethod.credit);
        assertThat(inferred.draft().installments()).isEqualTo(3);

        extractionPayload.set("{\"amount\":4500,\"category\":\"Roupas\",\"date\":\"2026-11-23\",\"description\":\"Livro\",\"paymentMethod\":\"boleto\",\"installments\":null}");
        var resilient = voice.interpret(wav(), LocalDate.of(2026, 11, 23), List.of("Roupas"), Voice.Path.direct);
        assertThat(resilient.draft().description()).isEqualTo("Livro");
        assertThat(resilient.draft().paymentMethod()).isNull();
        assertThat(resilient.draft().installments()).isNull();
    }

    @Test void cleanDescriptionTrimsBlanksAndLimitsTo240Chars() {
        assertThat(Voice.cleanDescription("  Almoço na padaria  ")).isEqualTo("Almoço na padaria");
        assertThat(Voice.cleanDescription("Uber (Pix)")).isEqualTo("Uber");
        assertThat(Voice.cleanDescription("Tênis (crédito)")).isEqualTo("Tênis");
        assertThat(Voice.cleanDescription("Mercado (cartao de credito)")).isEqualTo("Mercado");
        assertThat(Voice.cleanDescription("Farmácia (débito)")).isEqualTo("Farmácia");
        assertThat(Voice.cleanDescription("Padaria (dinheiro)")).isEqualTo("Padaria");
        assertThat(Voice.cleanDescription("Feira (espécie)")).isEqualTo("Feira");
        assertThat(Voice.cleanDescription("Livro (Capa dura)")).isEqualTo("Livro (Capa dura)");
        assertThat(Voice.cleanDescription("(Pix)")).isNull();
        assertThat(Voice.cleanDescription(null)).isNull();
        assertThat(Voice.cleanDescription("")).isNull();
        assertThat(Voice.cleanDescription("   \t\n  ")).isNull();

        String exact = "a".repeat(240);
        assertThat(Voice.cleanDescription(exact)).isEqualTo(exact);
        assertThat(Voice.cleanDescription("b".repeat(250))).hasSize(240).isEqualTo("b".repeat(240));
        assertThat(Voice.cleanDescription("  " + "c".repeat(238) + "   extra")).isEqualTo("c".repeat(238));
    }

    @Test void invalidAudioAndExhaustedBudgetNeverReachTheProvider() throws Exception {
        var browser = login();
        assertThat(draft(browser, new byte[44]).statusCode()).isEqualTo(400);
        assertThat(db.sql("select count(*) from voice_budget").query(Integer.class).single()).isZero();
        budget.reserve(5_000_000);
        assertThat(draft(browser, wav()).statusCode()).isEqualTo(429);
        assertThat(requests).isEmpty();
    }

    @Test void sessionReportsVoiceEnabledOnlyWhenAuthenticatedWithoutExposingKey() throws Exception {
        var anonymous = new DiaryTest.Browser(port, json);
        var guestBody = anonymous.read("/api/session");
        var guest = json.readTree(guestBody);
        assertThat(guest.get("user").isNull()).isTrue();
        assertThat(guest.get("voice").asBoolean()).isFalse();
        assertThat(guestBody).doesNotContain("local-contract-test");

        var browser = login();
        var sessionBody = browser.read("/api/session");
        var session = json.readTree(sessionBody);
        assertThat(session.get("voice").asBoolean()).isTrue();
        assertThat(session.propertyNames()).containsExactlyInAnyOrder("user", "csrf", "voice");
        assertThat(sessionBody).doesNotContain("local-contract-test");

        budget.reserve(5_000_000);
        var exhausted = json.readTree(browser.read("/api/session"));
        assertThat(exhausted.get("voice").asBoolean()).isTrue();
    }

    @Test void concurrentRequestsShareTheCapAndUnknownCostKeepsTheReservation() throws Exception {
        var first = login();
        var second = login();
        failExtraction.set(true);
        var month = budget.reserve(4_975_000);
        var gate = new CyclicBarrier(2);
        try (var executor = Executors.newFixedThreadPool(2)) {
            Callable<Integer> firstDraft = () -> {
                gate.await(5, TimeUnit.SECONDS);
                return draft(first, wav()).statusCode();
            };
            var firstResult = executor.submit(firstDraft);
            var secondResult = executor.submit(() -> {
                gate.await(5, TimeUnit.SECONDS);
                return draft(second, wav()).statusCode();
            });
            assertThat(List.of(firstResult.get(15, TimeUnit.SECONDS), secondResult.get(15, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(429, 502);
        }
        assertThat(requests).hasSize(2);
        assertThat(db.sql("select micro_usd from voice_budget where month=?").param(month)
                .query(Integer.class).single()).isEqualTo(5_000_000);
    }
}
