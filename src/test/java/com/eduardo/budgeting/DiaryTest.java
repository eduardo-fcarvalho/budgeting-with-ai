package com.eduardo.budgeting;

import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.*;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;
import org.springframework.test.context.bean.override.convention.TestBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties="server.servlet.session.cookie.secure=false")
class DiaryTest {
    private static final AtomicLong TIME = new AtomicLong();
    private static final Duration LOGIN_WINDOW = Duration.ofMinutes(5);
    private static final Duration SESSION_WINDOW = Duration.ofMinutes(10);

    @LocalServerPort int port;
    @MockitoSpyBean JdbcClient db;
    @MockitoSpyBean PasswordEncoder encoder;
    @MockitoSpyBean JdbcIndexedSessionRepository sessionRepository;
    @TestBean AuthRateLimit authRateLimit;
    @Autowired ObjectMapper json;
    @Autowired TransactionTemplate transactions;

    static AuthRateLimit authRateLimit() {
        return new AuthRateLimit("", TIME::get);
    }

    @BeforeEach void startWithFreshQuotas() {
        TIME.addAndGet(SESSION_WINDOW.toNanos());
    }

    static final class Browser {
        final HttpClient http = HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();
        final int port;
        final ObjectMapper json;
        String token;

        Browser(int port, ObjectMapper json) {
            this.port = port;
            this.json = json;
        }

        HttpResponse<String> request(String method,String path,String type,String body,String expected) throws Exception {
            return request(method, path, type, HttpRequest.BodyPublishers.ofString(body), expected);
        }

        HttpResponse<String> request(String method, String path, String type, HttpRequest.BodyPublisher body,
                                     String expected) throws Exception {
            var req=HttpRequest.newBuilder(URI.create("http://localhost:"+port+path))
                    .timeout(Duration.ofSeconds(10)).header("Content-Type",type).method(method,body);
            if (token!=null) req.header("X-CSRF-TOKEN",token);
            if (expected!=null) req.header("X-Account-ID",expected);
            return http.send(req.build(),HttpResponse.BodyHandlers.ofString());
        }
        String read(String path) throws Exception {
            var res=request("GET",path,"application/json","",null);
            assertThat(res.statusCode()).isEqualTo(200);
            return res.body();
        }
        int authenticate(String email, String password) throws Exception {
            token=json.readTree(read("/api/session")).get("csrf").asString();
            return request("POST","/api/login","application/x-www-form-urlencoded",
                    "username="+email+"&password="+password,null).statusCode();
        }

        void login(String email, String password, UUID id) throws Exception {
            assertThat(authenticate(email, password)).isEqualTo(204);
            var session=json.readTree(read("/api/session"));
            assertThat(session.get("user").asString()).isEqualTo(id.toString());
            token=session.get("csrf").asString();
        }
    }

    static String seedAccount(JdbcClient db, PasswordEncoder encoder, UUID id) {
        String email = id + "@example.test";
        db.sql("insert into account values(?,?,?)").params(id,email,encoder.encode("test-password")).update();
        return email;
    }

    private Browser login(UUID account) throws Exception {
        var browser = new Browser(port, json);
        browser.login(seedAccount(db, encoder, account), "test-password", account);
        return browser;
    }

    private void createCategory(Browser browser, String name) throws Exception {
        String body = json.writeValueAsString(new Expenses.CategoryInput(name));
        assertThat(browser.request("POST", "/api/categories", "application/json", body, null).statusCode())
                .isEqualTo(201);
    }

    private List<String> categoryNames(String body) {
        var tree = json.readTree(body);
        var names = new ArrayList<String>();
        for (int i = 0; i < tree.size(); i++) {
            names.add(tree.get(i).get("name").asString());
        }
        return names;
    }

    private static String encodePath(String segment) {
        return URLEncoder.encode(segment, StandardCharsets.UTF_8).replace("+", "%20");
    }

    @Test void twoPeopleCanOnlyManageTheirOwnDiary() throws Exception {
        var anonymous = new Browser(port, json);
        UUID first=UUID.randomUUID(), second=UUID.randomUUID(), entry=UUID.randomUUID();
        String url="/api/expenses", item=url+"/"+entry;
        String expense=json.writeValueAsString(new Expenses.Expense(entry,"Almoço",4290L,LocalDate.now(),"Restaurantes",PaymentMethod.pix));
        assertThat(anonymous.request("GET",url,"application/json","",null).statusCode()).isEqualTo(401);
        var a = login(first);
        var b = login(second);
        assertThat(a.read("/v3/api-docs")).contains("/api/drafts");
        var mismatch = a.request("GET",url,"application/json","",second.toString());
        assertThat(mismatch.statusCode()).isEqualTo(409);
        assertThat(mismatch.headers().firstValue("X-Budgeting-Error")).contains("account-mismatch");
        var token=a.token;
        a.token=null;
        assertThat(a.request("POST",url,"application/json",expense,null).statusCode()).isEqualTo(403);
        a.token=token;
        createCategory(a, "Restaurantes");
        for(int retry=0; retry<2; retry++)
            assertThat(a.request("POST",url,"application/json",expense,null).statusCode()).isEqualTo(201);
        assertThat(json.readTree(a.read(url)).size()).isEqualTo(1);
        assertThat(a.read("/api/categories")).contains("Restaurantes");
        assertThat(b.read(url)).isEqualTo("[]");
        assertThat(b.request("PUT",item,"application/json",expense,null).statusCode()).isEqualTo(404);
        assertThat(b.read("/api/categories")).isEqualTo("[]");
        assertThat(b.request("DELETE",item,"application/json","",null).statusCode()).isEqualTo(404);
        assertThat(a.request("PUT",item,"application/json",expense.replace("4290","4500"),null).body()).contains("4500");
        assertThat(a.request("DELETE",item,"application/json","",null).statusCode()).isEqualTo(204);
        assertThat(a.read(url)).isEqualTo("[]");
        assertThat(a.request("POST","/api/logout","application/json","",null).statusCode()).isEqualTo(204);
        assertThat(a.request("GET",url,"application/json","",null).statusCode()).isEqualTo(401);
    }

    @Test void accountsFromTheSameIpCanReadTheirOwnHistoriesConcurrently() throws Exception {
        try (var workers = Executors.newVirtualThreadPerTaskExecutor()) {
            var first = workers.submit(() -> createAndReadExpense("Primeiro gasto fictício"));
            var second = workers.submit(() -> createAndReadExpense("Segundo gasto fictício"));
            assertThat(first.get()).contains("Primeiro gasto fictício").doesNotContain("Segundo gasto fictício");
            assertThat(second.get()).contains("Segundo gasto fictício").doesNotContain("Primeiro gasto fictício");
        }
    }

    private String createAndReadExpense(String description) throws Exception {
        var browser = login(UUID.randomUUID());
        createCategory(browser, "Mercado");
        String body = json.writeValueAsString(new Expenses.Expense(
                UUID.randomUUID(), description, 100L, LocalDate.now(), "Mercado", PaymentMethod.debit));
        assertThat(browser.request("POST", "/api/expenses", "application/json", body, null).statusCode())
                .isEqualTo(201);
        return browser.read("/api/expenses");
    }

    @Test void rateLimitedRequestsStopBeforeSessionsAndAuthentication() throws Exception {
        String email = seedAccount(db, encoder, UUID.randomUUID());
        var browser = new Browser(port, json);
        assertThat(browser.authenticate(email, "senha-incorreta")).isEqualTo(401);
        var anonymous = new Browser(port, json);
        for (int i = 0; i < 5; i++) {
            assertThat(anonymous.request("POST", "/api/login", "application/x-www-form-urlencoded", "", null)
                    .statusCode()).isEqualTo(403);
        }

        assertThat(anonymous.request("HEAD", "/api/session", "application/json", "", null).statusCode())
                .isEqualTo(200);
        for (int i = 0; i < 28; i++) {
            anonymous.read("/api/session");
        }
        int sessions = sessionCount();
        clearInvocations(db, encoder, sessionRepository);

        assertRateLimited(browser.request("POST", "/api/login", "application/x-www-form-urlencoded",
                "username=" + email + "&password=test-password", null), "300");
        assertRateLimited(browser.request("HEAD", "/api/session", "application/json", "", null), "600");
        var fresh = new Browser(port, json);
        assertRateLimited(fresh.request("GET", "/api/%73ession", "application/json", "", null), "600");
        verifyNoInteractions(db, encoder);
        verify(sessionRepository, never()).findById(anyString());
        verify(sessionRepository, never()).createSession();
        assertThat(sessionCount()).isEqualTo(sessions);

        TIME.addAndGet(LOGIN_WINDOW.toNanos());
        assertThat(browser.request("POST", "/api/login", "application/x-www-form-urlencoded",
                "username=" + email + "&password=test-password", null).statusCode()).isEqualTo(204);
        assertRateLimited(fresh.request("GET", "/api/session", "application/json", "", null), "300");
        TIME.addAndGet(LOGIN_WINDOW.toNanos());
        fresh.read("/api/session");
        assertThat(sessionCount()).isEqualTo(sessions + 1);
    }

    private int sessionCount() {
        return db.sql("select count(*) from spring_session").query(Integer.class).single();
    }

    private static void assertRateLimited(HttpResponse<String> response, String retryAfter) {
        assertThat(response.statusCode()).isEqualTo(429);
        assertThat(response.headers().firstValue("Retry-After")).contains(retryAfter);
        assertThat(response.headers().firstValue("Cache-Control")).contains("no-store");
        assertThat(response.headers().firstValue("X-Budgeting-Error")).contains("auth-rate-limited");
        assertThat(response.headers().allValues("Set-Cookie")).isEmpty();
    }

    @Test void passwordResetRevokesEverySessionOfThatAccount() throws Exception {
        var command = new AccountCommand(db, encoder);
        String email = UUID.randomUUID() + "@example.test";
        String previous = "senha-ficticia-1";
        String replacement = "senha-ficticia-2";
        transactions.executeWithoutResult(tx -> command.updateAccount("create", email, previous.toCharArray()));
        UUID account = db.sql("select id from account where email=?").param(email).query(UUID.class).single();
        assertThat(new Browser(port, json).authenticate(email, "senha-incorreta")).isEqualTo(401);

        var first = new Browser(port, json);
        var second = new Browser(port, json);
        first.login(email, previous, account);
        second.login(email, previous, account);
        var other = login(UUID.randomUUID());

        transactions.executeWithoutResult(tx -> command.updateAccount("reset", email, replacement.toCharArray()));

        for (var revoked : List.of(first, second)) {
            assertThat(revoked.request("GET", "/api/expenses", "application/json", "", null).statusCode())
                    .isEqualTo(401);
        }
        assertThat(other.read("/api/expenses")).isEqualTo("[]");
        assertThat(new Browser(port, json).authenticate(email, previous)).isEqualTo(401);
        new Browser(port, json).login(email, replacement, account);
    }

    @ParameterizedTest
    @ValueSource(longs = {0, 100_000_000_000L})
    void invalidAmountsDoNotCreateExpensesOrCategories(long amount) throws Exception {
        var browser = login(UUID.randomUUID());
        String body = json.writeValueAsString(
                new Expenses.Expense(UUID.randomUUID(), "Gasto fictício", amount, LocalDate.now(), "Mercado", PaymentMethod.cash));
        assertThat(browser.request("POST", "/api/expenses", "application/json", body, null).statusCode())
                .isEqualTo(400);
        assertThat(browser.read("/api/expenses")).isEqualTo("[]");
        assertThat(browser.read("/api/categories")).isEqualTo("[]");
    }

    @Test void conflictingRetryLeavesTheFirstExpenseAndPreCreatedCategories() throws Exception {
        var browser = login(UUID.randomUUID());
        createCategory(browser, "Mercado");
        createCategory(browser, "Outro");
        UUID id = UUID.randomUUID();
        LocalDate date = LocalDate.now();
        String original = json.writeValueAsString(new Expenses.Expense(id, "Gasto fictício", 4290L, date, "Mercado", PaymentMethod.pix));
        String conflict = json.writeValueAsString(new Expenses.Expense(id, "Gasto alterado", 5000L, date, "Outro", PaymentMethod.pix));

        assertThat(browser.request("POST", "/api/expenses", "application/json", original, null).statusCode())
                .isEqualTo(201);
        var retry = browser.request("POST", "/api/expenses", "application/json", conflict, null);
        assertThat(retry.statusCode()).isEqualTo(409);
        assertThat(retry.headers().firstValue("X-Budgeting-Error")).contains("expense-retry-conflict");
        var expenses = json.readTree(browser.read("/api/expenses"));
        assertThat(expenses.size()).isEqualTo(1);
        assertThat(expenses.get(0).get("amount").asLong()).isEqualTo(4290);
        assertThat(expenses.get(0).get("category").asString()).isEqualTo("Mercado");
        assertThat(categoryNames(browser.read("/api/categories"))).containsExactly("Mercado", "Outro");
    }

    @Test void manualCategoryCreationValidationConflictAndAccountIsolation() throws Exception {
        var a = login(UUID.randomUUID());
        var b = login(UUID.randomUUID());

        var created = a.request("POST", "/api/categories", "application/json",
                json.writeValueAsString(new Expenses.CategoryInput("  Restaurantes  ")), null);
        assertThat(created.statusCode()).isEqualTo(201);
        var createdBody = json.readTree(created.body());
        assertThat(createdBody.get("name").asString()).isEqualTo("Restaurantes");
        assertThat(createdBody.get("icon").asString()).isEqualTo("utensils");

        for (String duplicate : List.of("restaurantes", "  RESTAURANTES  ")) {
            var res = a.request("POST", "/api/categories", "application/json",
                    json.writeValueAsString(new Expenses.CategoryInput(duplicate)), null);
            assertThat(res.statusCode()).isEqualTo(409);
            assertThat(res.headers().firstValue("X-Budgeting-Error")).contains("category-already-exists");
        }

        for (String invalid : List.of("", "   ", "a".repeat(81))) {
            assertThat(a.request("POST", "/api/categories", "application/json",
                    json.writeValueAsString(new Expenses.CategoryInput(invalid)), null).statusCode()).isEqualTo(400);
        }

        createCategory(b, "Restaurantes");
        createCategory(b, "Farmácia");
        assertThat(categoryNames(a.read("/api/categories"))).containsExactly("Restaurantes");
        assertThat(categoryNames(b.read("/api/categories"))).containsExactly("Farmácia", "Restaurantes");
    }

    @Test void categoryIconsSupportDeterministicFallbackManualUpdateValidationAndIsolation() throws Exception {
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        var a = login(first);
        var b = login(second);

        // Legacy category with NULL icon in DB resolves deterministically on GET.
        db.sql("insert into category(owner, name) values(?, ?)").params(first, "Mercado").update();
        db.sql("insert into category(owner, name) values(?, ?)").params(first, "Categoria Sem Regra").update();
        var initial = json.readTree(a.read("/api/categories"));
        assertThat(initial.size()).isEqualTo(2);
        assertThat(initial.get(0).get("name").asString()).isEqualTo("Categoria Sem Regra");
        assertThat(initial.get(0).get("icon").asString()).isEqualTo("tag");
        assertThat(initial.get(1).get("name").asString()).isEqualTo("Mercado");
        assertThat(initial.get(1).get("icon").asString()).isEqualTo("cart");

        var explicit = a.request("POST", "/api/categories", "application/json",
                json.writeValueAsString(new Expenses.CategoryInput("Café da manhã", "coffee")), null);
        assertThat(explicit.statusCode()).isEqualTo(201);
        assertThat(json.readTree(explicit.body()).get("icon").asString()).isEqualTo("coffee");

        var invalidCreate = a.request("POST", "/api/categories", "application/json",
                json.writeValueAsString(new Expenses.CategoryInput("Inválida", "rocket")), null);
        assertThat(invalidCreate.statusCode()).isEqualTo(400);
        assertThat(invalidCreate.headers().firstValue("X-Budgeting-Error")).contains("invalid-category-icon");

        var updated = a.request("PUT", "/api/categories/" + encodePath("Café da manhã"), "application/json",
                json.writeValueAsString(new Expenses.CategoryIconInput("utensils")), null);
        assertThat(updated.statusCode()).isEqualTo(200);
        assertThat(json.readTree(updated.body()).get("name").asString()).isEqualTo("Café da manhã");
        assertThat(json.readTree(updated.body()).get("icon").asString()).isEqualTo("utensils");

        var invalidUpdate = a.request("PUT", "/api/categories/Mercado", "application/json",
                json.writeValueAsString(new Expenses.CategoryIconInput("nao-existe")), null);
        assertThat(invalidUpdate.statusCode()).isEqualTo(400);
        assertThat(invalidUpdate.headers().firstValue("X-Budgeting-Error")).contains("invalid-category-icon");

        assertThat(a.request("PUT", "/api/categories/Inexistente", "application/json",
                json.writeValueAsString(new Expenses.CategoryIconInput("book")), null).statusCode()).isEqualTo(404);
        assertThat(b.request("PUT", "/api/categories/Mercado", "application/json",
                json.writeValueAsString(new Expenses.CategoryIconInput("book")), null).statusCode()).isEqualTo(404);
        var mismatch = a.request("PUT", "/api/categories/Mercado", "application/json",
                json.writeValueAsString(new Expenses.CategoryIconInput("book")), second.toString());
        assertThat(mismatch.statusCode()).isEqualTo(409);
        assertThat(mismatch.headers().firstValue("X-Budgeting-Error")).contains("account-mismatch");
    }

    @Test void deletingCategoriesHandlesUnusedInUseNotFoundIsolationAndEncoding() throws Exception {
        var a = login(UUID.randomUUID());
        var b = login(UUID.randomUUID());
        createCategory(a, "Saúde e Lazer");
        createCategory(a, "Mercado");
        createCategory(b, "Viagem");

        UUID expenseId = UUID.randomUUID();
        String expense = json.writeValueAsString(
                new Expenses.Expense(expenseId, "Compra fictícia", 2500L, LocalDate.now(), "Mercado", PaymentMethod.pix));
        assertThat(a.request("POST", "/api/expenses", "application/json", expense, null).statusCode()).isEqualTo(201);

        var inUse = a.request("DELETE", "/api/categories/Mercado", "application/json", "", null);
        assertThat(inUse.statusCode()).isEqualTo(409);
        assertThat(inUse.headers().firstValue("X-Budgeting-Error")).contains("category-in-use");

        assertThat(a.request("DELETE", "/api/categories/Inexistente", "application/json", "", null).statusCode())
                .isEqualTo(404);
        assertThat(a.request("DELETE", "/api/categories/Viagem", "application/json", "", null).statusCode())
                .isEqualTo(404);
        assertThat(categoryNames(b.read("/api/categories"))).containsExactly("Viagem");

        assertThat(a.request("DELETE", "/api/categories/" + encodePath("Saúde e Lazer"), "application/json", "", null)
                .statusCode()).isEqualTo(204);
        assertThat(categoryNames(a.read("/api/categories"))).containsExactly("Mercado");

        assertThat(a.request("DELETE", "/api/expenses/" + expenseId, "application/json", "", null).statusCode())
                .isEqualTo(204);
        assertThat(a.request("DELETE", "/api/categories/Mercado", "application/json", "", null).statusCode())
                .isEqualTo(204);
        assertThat(a.read("/api/categories")).isEqualTo("[]");
    }

    @Test void expensesRejectMissingOrOtherAccountCategories() throws Exception {
        var a = login(UUID.randomUUID());
        var b = login(UUID.randomUUID());
        createCategory(a, "Mercado");
        createCategory(b, "Privada");

        UUID id = UUID.randomUUID();
        LocalDate date = LocalDate.now();
        String missingCreate = json.writeValueAsString(
                new Expenses.Expense(id, "Sem categoria", 1000L, date, "Inexistente", PaymentMethod.pix));
        var resMissingCreate = a.request("POST", "/api/expenses", "application/json", missingCreate, null);
        assertThat(resMissingCreate.statusCode()).isEqualTo(400);
        assertThat(resMissingCreate.headers().firstValue("X-Budgeting-Error")).contains("category-not-found");

        String otherAccountCreate = json.writeValueAsString(
                new Expenses.Expense(id, "De outra conta", 1000L, date, "Privada", PaymentMethod.pix));
        var resOtherCreate = a.request("POST", "/api/expenses", "application/json", otherAccountCreate, null);
        assertThat(resOtherCreate.statusCode()).isEqualTo(400);
        assertThat(resOtherCreate.headers().firstValue("X-Budgeting-Error")).contains("category-not-found");
        assertThat(a.read("/api/expenses")).isEqualTo("[]");

        String valid = json.writeValueAsString(new Expenses.Expense(id, "Gasto válido", 1000L, date, "Mercado", PaymentMethod.pix));
        assertThat(a.request("POST", "/api/expenses", "application/json", valid, null).statusCode()).isEqualTo(201);

        var resMissingEdit = a.request("PUT", "/api/expenses/" + id, "application/json", missingCreate, null);
        assertThat(resMissingEdit.statusCode()).isEqualTo(400);
        assertThat(resMissingEdit.headers().firstValue("X-Budgeting-Error")).contains("category-not-found");

        var resOtherEdit = a.request("PUT", "/api/expenses/" + id, "application/json", otherAccountCreate, null);
        assertThat(resOtherEdit.statusCode()).isEqualTo(400);
        assertThat(resOtherEdit.headers().firstValue("X-Budgeting-Error")).contains("category-not-found");

        var saved = json.readTree(a.read("/api/expenses"));
        assertThat(saved.size()).isEqualTo(1);
        assertThat(saved.get(0).get("category").asString()).isEqualTo("Mercado");
    }

    @Test void historyFiltersByDateCategorySearchAmountAndPreservesFullSync() throws Exception {
        var a = login(UUID.randomUUID());
        var b = login(UUID.randomUUID());
        createCategory(a, "Mercado");
        createCategory(a, "Restaurantes");
        createCategory(a, "Saúde");
        createCategory(b, "Mercado");

        var e1 = new Expenses.Expense(UUID.randomUUID(), "Café 50% forte", 1500L, LocalDate.of(2026, 11, 10), "Mercado", PaymentMethod.pix);
        var e2 = new Expenses.Expense(UUID.randomUUID(), "Almoço 500 item_1", 4290L, LocalDate.of(2026, 11, 15), "Restaurantes", PaymentMethod.debit);
        var e3 = new Expenses.Expense(UUID.randomUUID(), "Compra c\\barra", 8000L, LocalDate.of(2026, 11, 20), "Mercado", PaymentMethod.credit);
        var e4 = new Expenses.Expense(UUID.randomUUID(), "Consulta itemX1", 20000L, LocalDate.of(2026, 11, 25), "Saúde", PaymentMethod.cash);
        for (var e : List.of(e1, e2, e3, e4)) {
            assertThat(a.request("POST", "/api/expenses", "application/json", json.writeValueAsString(e), null)
                    .statusCode()).isEqualTo(201);
        }
        var bExpense = new Expenses.Expense(
                UUID.randomUUID(), "Café 50% outro", 1500L, LocalDate.of(2026, 11, 15), "Mercado", PaymentMethod.pix);
        assertThat(b.request("POST", "/api/expenses", "application/json", json.writeValueAsString(bExpense), null)
                .statusCode()).isEqualTo(201);

        var full = json.readTree(a.read("/api/expenses"));
        assertThat(full.size()).isEqualTo(4);
        assertThat(List.of(full.get(0).get("id").asString(), full.get(1).get("id").asString(),
                full.get(2).get("id").asString(), full.get(3).get("id").asString()))
                .containsExactly(e4.id().toString(), e3.id().toString(), e2.id().toString(), e1.id().toString());

        assertThat(idsFrom(a.read("/api/expenses?from=2026-11-15")))
                .containsExactly(e4.id().toString(), e3.id().toString(), e2.id().toString());
        assertThat(idsFrom(a.read("/api/expenses?to=2026-11-15")))
                .containsExactly(e2.id().toString(), e1.id().toString());
        assertThat(idsFrom(a.read("/api/expenses?from=2026-11-12&to=2026-11-22")))
                .containsExactly(e3.id().toString(), e2.id().toString());
        assertThat(idsFrom(a.read("/api/expenses?category=" + encodePath("  mercado  "))))
                .containsExactly(e3.id().toString(), e1.id().toString());
        assertThat(idsFrom(a.read("/api/expenses?q=" + encodePath("café"))))
                .containsExactly(e1.id().toString());
        assertThat(idsFrom(a.read("/api/expenses?q=" + encodePath("50%"))))
                .containsExactly(e1.id().toString());
        assertThat(idsFrom(a.read("/api/expenses?q=" + encodePath("item_1"))))
                .containsExactly(e2.id().toString());
        assertThat(idsFrom(a.read("/api/expenses?q=" + encodePath("c\\barra"))))
                .containsExactly(e3.id().toString());
        assertThat(idsFrom(a.read("/api/expenses?minAmount=4290")))
                .containsExactly(e4.id().toString(), e3.id().toString(), e2.id().toString());
        assertThat(idsFrom(a.read("/api/expenses?maxAmount=4290")))
                .containsExactly(e2.id().toString(), e1.id().toString());
        assertThat(idsFrom(a.read("/api/expenses?from=2026-11-10&to=2026-11-20&category=mercado&q=compra&minAmount=5000&maxAmount=9000")))
                .containsExactly(e3.id().toString());
        assertThat(idsFrom(a.read("/api/expenses?paymentMethod=pix")))
                .containsExactly(e1.id().toString());
        assertThat(idsFrom(a.read("/api/expenses?paymentMethod=debit")))
                .containsExactly(e2.id().toString());
        assertThat(idsFrom(a.read("/api/expenses?paymentMethod=credit")))
                .containsExactly(e3.id().toString());
        assertThat(idsFrom(a.read("/api/expenses?paymentMethod=cash")))
                .containsExactly(e4.id().toString());
        assertThat(a.request("GET", "/api/expenses?paymentMethod=invalido", "application/json", "", null).statusCode())
                .isEqualTo(400);
        assertThat(idsFrom(b.read("/api/expenses?category=Mercado")))
                .containsExactly(bExpense.id().toString());

        for (String invalidQuery : List.of(
                "/api/expenses?from=2026-11-20&to=2026-11-10",
                "/api/expenses?minAmount=0",
                "/api/expenses?maxAmount=0",
                "/api/expenses?minAmount=5000&maxAmount=1000")) {
            assertThat(a.request("GET", invalidQuery, "application/json", "", null).statusCode()).isEqualTo(400);
        }
    }

    @Test void sessionReportsVoiceDisabledWithoutConfiguredKeyAndWithoutTouchingDatabase() throws Exception {
        var anonymous = new Browser(port, json);
        var guestBody = anonymous.read("/api/session");
        var guest = json.readTree(guestBody);
        assertThat(guest.get("user").isNull()).isTrue();
        assertThat(guest.get("csrf").asString()).isNotBlank();
        assertThat(guest.get("voice").asBoolean()).isFalse();
        assertThat(guest.propertyNames()).containsExactlyInAnyOrder("user", "csrf", "voice");

        var account = UUID.randomUUID();
        var browser = login(account);
        clearInvocations(db);
        var sessionBody = browser.read("/api/session");
        var session = json.readTree(sessionBody);
        assertThat(session.get("user").asString()).isEqualTo(account.toString());
        assertThat(session.get("csrf").asString()).isNotBlank();
        assertThat(session.get("voice").asBoolean()).isFalse();
        assertThat(session.propertyNames()).containsExactlyInAnyOrder("user", "csrf", "voice");
        verifyNoInteractions(db);
    }

    @Test void readinessAllowsOnlyGetWithoutCacheAndRejectsHead() throws Exception {
        var anonymous = new Browser(port, json);
        var ready = anonymous.request("GET", "/readyz", "application/json", "", null);
        assertThat(ready.statusCode()).isEqualTo(200);
        assertThat(ready.body()).isEmpty();
        assertThat(ready.headers().firstValue("Cache-Control")).contains("no-store");

        var head = anonymous.request("HEAD", "/readyz", "application/json", "", null);
        assertThat(head.statusCode()).isEqualTo(401);
    }

    @Test void readinessReturnsServiceUnavailableWhenDatabaseFails() throws Exception {
        DataSource failingConnection = mock(DataSource.class);
        when(failingConnection.getConnection()).thenThrow(new SQLException("Banco indisponível"));

        DataSource invalidConnection = mock(DataSource.class);
        Connection connection = mock(Connection.class);
        when(invalidConnection.getConnection()).thenReturn(connection);
        when(connection.isValid(1)).thenReturn(false);

        for (DataSource candidate : List.of(failingConnection, invalidConnection)) {
            var response = new ReadinessController(candidate).readiness();
            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
            assertThat(response.hasBody()).isFalse();
            assertThat(response.getHeaders().getCacheControl()).isEqualTo("no-store");
        }
        verify(connection).close();
    }

    @Test void responsesIncludeHardenedSecurityHeadersWithoutHstsWhenInsecure() throws Exception {
        var anonymous = new Browser(port, json);
        var ready = anonymous.request("GET", "/readyz", "application/json", "", null);
        assertThat(ready.statusCode()).isEqualTo(200);
        assertThat(ready.headers().firstValue("Content-Security-Policy")).contains(
                "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; "
                + "connect-src 'self'; worker-src 'self'; manifest-src 'self'; media-src 'self'; "
                + "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
        assertThat(ready.headers().firstValue("Referrer-Policy")).contains("no-referrer");
        assertThat(ready.headers().firstValue("Permissions-Policy"))
                .contains("microphone=(self), camera=(), geolocation=(), payment=()");
        assertThat(ready.headers().firstValue("X-Frame-Options")).contains("DENY");
        assertThat(ready.headers().firstValue("X-Content-Type-Options")).contains("nosniff");
        assertThat(ready.headers().firstValue("Strict-Transport-Security")).isEmpty();
    }

    @Test void installmentsSplitExactlyWithRemainderAndClampMonthEndDates() throws Exception {
        var browser = login(UUID.randomUUID());
        createCategory(browser, "Roupas");
        createCategory(browser, "Eletrônicos");

        UUID exactGroup = UUID.randomUUID();
        String exactBody = json.writeValueAsString(new Expenses.InstallmentInput(
                exactGroup, "Tênis fictício", 30000L, LocalDate.of(2026, 2, 10), "Roupas", PaymentMethod.credit, 3));
        var exactRes = browser.request("POST", "/api/expenses/installments", "application/json", exactBody, null);
        assertThat(exactRes.statusCode()).isEqualTo(201);
        var exactSaved = json.readTree(exactRes.body());
        assertThat(exactSaved.size()).isEqualTo(3);
        for (int i = 0; i < 3; i++) {
            var item = exactSaved.get(i);
            assertThat(item.get("description").asString()).isEqualTo("Tênis fictício");
            assertThat(item.get("amount").asLong()).isEqualTo(10000L);
            assertThat(item.get("date").asString()).isEqualTo(LocalDate.of(2026, 2 + i, 10).toString());
            assertThat(item.get("category").asString()).isEqualTo("Roupas");
            assertThat(item.get("paymentMethod").asString()).isEqualTo("credit");
            assertThat(item.get("installmentGroup").asString()).isEqualTo(exactGroup.toString());
            assertThat(item.get("installmentNumber").asInt()).isEqualTo(i + 1);
            assertThat(item.get("installmentTotal").asInt()).isEqualTo(3);
        }

        UUID remainderGroup = UUID.randomUUID();
        String remainderBody = json.writeValueAsString(new Expenses.InstallmentInput(
                remainderGroup, "Fone fictício", 10000L, LocalDate.of(2026, 1, 31), "Eletrônicos", PaymentMethod.credit, 3));
        var remainderRes = browser.request("POST", "/api/expenses/installments", "application/json", remainderBody, null);
        assertThat(remainderRes.statusCode()).isEqualTo(201);
        var remainderSaved = json.readTree(remainderRes.body());
        assertThat(remainderSaved.size()).isEqualTo(3);
        var amounts = List.of(
                remainderSaved.get(0).get("amount").asLong(),
                remainderSaved.get(1).get("amount").asLong(),
                remainderSaved.get(2).get("amount").asLong());
        var dates = List.of(
                remainderSaved.get(0).get("date").asString(),
                remainderSaved.get(1).get("date").asString(),
                remainderSaved.get(2).get("date").asString());
        assertThat(amounts).containsExactly(3334L, 3333L, 3333L);
        assertThat(dates).containsExactly("2026-01-31", "2026-02-28", "2026-03-31");
        for (int i = 0; i < 3; i++) {
            var item = remainderSaved.get(i);
            assertThat(item.get("installmentGroup").asString()).isEqualTo(remainderGroup.toString());
            assertThat(item.get("installmentNumber").asInt()).isEqualTo(i + 1);
            assertThat(item.get("installmentTotal").asInt()).isEqualTo(3);
        }
    }

    @Test void installmentRetryIsIdempotentAndRejectsConflictsWithoutChangingSavedGroup() throws Exception {
        var browser = login(UUID.randomUUID());
        createCategory(browser, "Roupas");
        createCategory(browser, "Outro");

        UUID groupId = UUID.randomUUID();
        LocalDate date = LocalDate.of(2026, 3, 15);
        String original = json.writeValueAsString(new Expenses.InstallmentInput(
                groupId, "Jaqueta fictícia", 30000L, date, "Roupas", PaymentMethod.credit, 3));
        var first = browser.request("POST", "/api/expenses/installments", "application/json", original, null);
        var retry = browser.request("POST", "/api/expenses/installments", "application/json", original, null);
        assertThat(first.statusCode()).isEqualTo(201);
        assertThat(retry.statusCode()).isEqualTo(201);
        assertThat(json.readTree(browser.read("/api/expenses")).size()).isEqualTo(3);

        String differentPayload = json.writeValueAsString(new Expenses.InstallmentInput(
                groupId, "Jaqueta alterada", 35000L, date, "Outro", PaymentMethod.credit, 3));
        String differentCount = json.writeValueAsString(new Expenses.InstallmentInput(
                groupId, "Jaqueta fictícia", 30000L, date, "Roupas", PaymentMethod.credit, 2));
        for (String conflictBody : List.of(differentPayload, differentCount)) {
            var conflict = browser.request("POST", "/api/expenses/installments", "application/json", conflictBody, null);
            assertThat(conflict.statusCode()).isEqualTo(409);
            assertThat(conflict.headers().firstValue("X-Budgeting-Error")).contains("expense-retry-conflict");
        }

        var saved = json.readTree(browser.read("/api/expenses"));
        assertThat(saved.size()).isEqualTo(3);
        for (var item : saved) {
            assertThat(item.get("description").asString()).isEqualTo("Jaqueta fictícia");
            assertThat(item.get("amount").asLong()).isEqualTo(10000L);
            assertThat(item.get("category").asString()).isEqualTo("Roupas");
            assertThat(item.get("paymentMethod").asString()).isEqualTo("credit");
            assertThat(item.get("installmentGroup").asString()).isEqualTo(groupId.toString());
            assertThat(item.get("installmentTotal").asInt()).isEqualTo(3);
        }
    }

    @Test void installmentsRejectInvalidCountsTotalsAndMissingOrOtherAccountCategories() throws Exception {
        var a = login(UUID.randomUUID());
        var b = login(UUID.randomUUID());
        createCategory(a, "Mercado");
        createCategory(b, "Privada");

        LocalDate date = LocalDate.of(2026, 4, 1);
        List<Expenses.InstallmentInput> invalidInputs = List.of(
                new Expenses.InstallmentInput(UUID.randomUUID(), "Poucas parcelas", 1000L, date, "Mercado", PaymentMethod.credit, 1),
                new Expenses.InstallmentInput(UUID.randomUUID(), "Muitas parcelas", 10000L, date, "Mercado", PaymentMethod.credit, 49),
                new Expenses.InstallmentInput(UUID.randomUUID(), "Valor menor que parcelas", 2L, date, "Mercado", PaymentMethod.credit, 3));
        for (var input : invalidInputs) {
            var res = a.request("POST", "/api/expenses/installments", "application/json",
                    json.writeValueAsString(input), null);
            assertThat(res.statusCode()).isEqualTo(400);
        }

        for (PaymentMethod nonCredit : List.of(PaymentMethod.pix, PaymentMethod.debit, PaymentMethod.cash)) {
            var input = new Expenses.InstallmentInput(
                    UUID.randomUUID(), "Forma não aceita", 3000L, date, "Mercado", nonCredit, 3);
            var res = a.request("POST", "/api/expenses/installments", "application/json",
                    json.writeValueAsString(input), null);
            assertThat(res.statusCode()).isEqualTo(400);
            assertThat(res.headers().firstValue("X-Budgeting-Error")).contains("installments-require-credit");
        }

        for (String category : List.of("Inexistente", "Privada")) {
            var input = new Expenses.InstallmentInput(
                    UUID.randomUUID(), "Categoria inválida", 3000L, date, category, PaymentMethod.credit, 3);
            var res = a.request("POST", "/api/expenses/installments", "application/json",
                    json.writeValueAsString(input), null);
            assertThat(res.statusCode()).isEqualTo(400);
            assertThat(res.headers().firstValue("X-Budgeting-Error")).contains("category-not-found");
        }
        assertThat(a.read("/api/expenses")).isEqualTo("[]");
    }

    @Test void installmentsIsolateAccountsAndSupportSingleEditSingleDeleteAndGroupDelete() throws Exception {
        var a = login(UUID.randomUUID());
        var b = login(UUID.randomUUID());
        createCategory(a, "Roupas");
        createCategory(a, "Casa");

        UUID groupId = UUID.randomUUID();
        String body = json.writeValueAsString(new Expenses.InstallmentInput(
                groupId, "Cadeira fictícia", 30000L, LocalDate.of(2026, 5, 10), "Roupas", PaymentMethod.credit, 3));
        var created = a.request("POST", "/api/expenses/installments", "application/json", body, null);
        assertThat(created.statusCode()).isEqualTo(201);
        var items = json.readTree(created.body());
        UUID firstId = UUID.fromString(items.get(0).get("id").asString());
        UUID secondId = UUID.fromString(items.get(1).get("id").asString());
        UUID thirdId = UUID.fromString(items.get(2).get("id").asString());

        assertThat(b.request("DELETE", "/api/expenses/installments/" + groupId, "application/json", "", null)
                .statusCode()).isEqualTo(404);
        assertThat(json.readTree(a.read("/api/expenses")).size()).isEqualTo(3);

        String nonCreditEdit = json.writeValueAsString(new Expenses.Expense(
                secondId, "Cadeira parcela 2", 10500L, LocalDate.of(2026, 6, 12), "Casa", PaymentMethod.pix));
        var nonCreditRes = a.request("PUT", "/api/expenses/" + secondId, "application/json", nonCreditEdit, null);
        assertThat(nonCreditRes.statusCode()).isEqualTo(400);
        assertThat(nonCreditRes.headers().firstValue("X-Budgeting-Error")).contains("installments-require-credit");

        String editBody = json.writeValueAsString(new Expenses.Expense(
                secondId, "Cadeira parcela 2 ajustada", 10500L, LocalDate.of(2026, 6, 12), "Casa", PaymentMethod.credit));
        var editedRes = a.request("PUT", "/api/expenses/" + secondId, "application/json", editBody, null);
        assertThat(editedRes.statusCode()).isEqualTo(200);
        var edited = json.readTree(editedRes.body());
        assertThat(edited.get("description").asString()).isEqualTo("Cadeira parcela 2 ajustada");
        assertThat(edited.get("amount").asLong()).isEqualTo(10500L);
        assertThat(edited.get("date").asString()).isEqualTo("2026-06-12");
        assertThat(edited.get("category").asString()).isEqualTo("Casa");
        assertThat(edited.get("paymentMethod").asString()).isEqualTo("credit");
        assertThat(edited.get("installmentGroup").asString()).isEqualTo(groupId.toString());
        assertThat(edited.get("installmentNumber").asInt()).isEqualTo(2);
        assertThat(edited.get("installmentTotal").asInt()).isEqualTo(3);

        var afterEdit = json.readTree(a.read("/api/expenses"));
        assertThat(afterEdit.size()).isEqualTo(3);
        for (var item : afterEdit) {
            String id = item.get("id").asString();
            if (id.equals(firstId.toString()) || id.equals(thirdId.toString())) {
                assertThat(item.get("description").asString()).isEqualTo("Cadeira fictícia");
                assertThat(item.get("amount").asLong()).isEqualTo(10000L);
                assertThat(item.get("category").asString()).isEqualTo("Roupas");
            }
        }

        assertThat(a.request("DELETE", "/api/expenses/" + firstId, "application/json", "", null).statusCode())
                .isEqualTo(204);
        assertThat(idsFrom(a.read("/api/expenses")))
                .containsExactlyInAnyOrder(secondId.toString(), thirdId.toString());

        assertThat(a.request("DELETE", "/api/expenses/installments/" + groupId, "application/json", "", null)
                .statusCode()).isEqualTo(204);
        assertThat(a.read("/api/expenses")).isEqualTo("[]");
        assertThat(a.request("DELETE", "/api/expenses/installments/" + groupId, "application/json", "", null)
                .statusCode()).isEqualTo(404);
    }

    @Test void paymentMethodIsRequiredOnWriteAndLegacyNullRowsRemainReadableAndEditable() throws Exception {
        UUID owner = UUID.randomUUID();
        var browser = login(owner);
        createCategory(browser, "Mercado");

        UUID id = UUID.randomUUID();
        String withoutPaymentMethod = json.writeValueAsString(Map.of(
                "id", id.toString(),
                "description", "Sem forma",
                "amount", 1500,
                "date", "2026-11-20",
                "category", "Mercado"));
        var withoutPaymentRes = browser.request("POST", "/api/expenses", "application/json", withoutPaymentMethod, null);
        assertThat(withoutPaymentRes.statusCode()).isEqualTo(400);
        assertThat(withoutPaymentRes.headers().firstValue("X-Budgeting-Error")).contains("payment-method-required");

        String installmentsWithoutPaymentMethod = json.writeValueAsString(Map.of(
                "id", UUID.randomUUID().toString(),
                "description", "Parcelado sem forma",
                "totalAmount", 3000,
                "date", "2026-11-20",
                "category", "Mercado",
                "installments", 2));
        assertThat(browser.request("POST", "/api/expenses/installments", "application/json",
                installmentsWithoutPaymentMethod, null).statusCode()).isEqualTo(400);

        UUID legacySingleId = UUID.randomUUID();
        UUID legacyGroupId = UUID.randomUUID();
        UUID legacyPart1Id = UUID.randomUUID();
        UUID legacyPart2Id = UUID.randomUUID();
        db.sql("""
                insert into expense(owner,id,description,amount,date,category_key,payment_method)
                values(?,?,?,?,?,lower(trim(?)),null)
                """).params(owner, legacySingleId, "Legado avulso", 2500L, LocalDate.of(2026, 10, 1), "Mercado").update();
        db.sql("""
                insert into expense(owner,id,description,amount,date,category_key,payment_method,
                                    installment_group,installment_number,installment_total)
                values(?,?,?,?,?,lower(trim(?)),null,?,1,2),
                      (?,?,?,?,?,lower(trim(?)),null,?,2,2)
                """).params(owner, legacyPart1Id, "Legado parcelado", 5000L, LocalDate.of(2026, 10, 2), "Mercado", legacyGroupId,
                        owner, legacyPart2Id, "Legado parcelado", 5000L, LocalDate.of(2026, 11, 2), "Mercado", legacyGroupId)
                .update();

        var all = json.readTree(browser.read("/api/expenses"));
        assertThat(all.size()).isEqualTo(3);
        for (var item : all) {
            assertThat(item.get("paymentMethod").isNull()).isTrue();
        }
        assertThat(browser.read("/api/expenses?paymentMethod=pix")).isEqualTo("[]");
        assertThat(browser.read("/api/expenses?paymentMethod=credit")).isEqualTo("[]");

        String editLegacySingle = json.writeValueAsString(new Expenses.Expense(
                legacySingleId, "Legado atualizado", 2600L, LocalDate.of(2026, 10, 1), "Mercado", PaymentMethod.pix));
        var editedSingle = json.readTree(browser.request("PUT", "/api/expenses/" + legacySingleId,
                "application/json", editLegacySingle, null).body());
        assertThat(editedSingle.get("paymentMethod").asString()).isEqualTo("pix");

        String rejectLegacyInstallmentToPix = json.writeValueAsString(new Expenses.Expense(
                legacyPart1Id, "Legado parcelado", 5000L, LocalDate.of(2026, 10, 2), "Mercado", PaymentMethod.pix));
        var rejectedInstallment = browser.request("PUT", "/api/expenses/" + legacyPart1Id,
                "application/json", rejectLegacyInstallmentToPix, null);
        assertThat(rejectedInstallment.statusCode()).isEqualTo(400);
        assertThat(rejectedInstallment.headers().firstValue("X-Budgeting-Error")).contains("installments-require-credit");

        String editLegacyInstallmentToCredit = json.writeValueAsString(new Expenses.Expense(
                legacyPart1Id, "Legado parcelado ajustado", 5100L, LocalDate.of(2026, 10, 2), "Mercado", PaymentMethod.credit));
        var editedInstallmentRes = browser.request("PUT", "/api/expenses/" + legacyPart1Id,
                "application/json", editLegacyInstallmentToCredit, null);
        assertThat(editedInstallmentRes.statusCode()).isEqualTo(200);
        var editedInstallment = json.readTree(editedInstallmentRes.body());
        assertThat(editedInstallment.get("paymentMethod").asString()).isEqualTo("credit");
        assertThat(editedInstallment.get("installmentGroup").asString()).isEqualTo(legacyGroupId.toString());
    }

    @Test void convertSingleExpenseToInstallmentsHandlesRemainderIdempotencyConflictsAndIsolation() throws Exception {
        var a = login(UUID.randomUUID());
        var b = login(UUID.randomUUID());
        createCategory(a, "Eletrônicos");
        createCategory(a, "Casa");
        createCategory(b, "Eletrônicos");

        UUID expenseId = UUID.randomUUID();
        String initial = json.writeValueAsString(new Expenses.Expense(
                expenseId, "Fone antigo", 10000L, LocalDate.of(2026, 1, 31), "Casa", PaymentMethod.pix));
        assertThat(a.request("POST", "/api/expenses", "application/json", initial, null).statusCode()).isEqualTo(201);

        var convertInput = new Expenses.InstallmentInput(
                expenseId, "Fone parcelado", 10000L, LocalDate.of(2026, 1, 31), "Eletrônicos", PaymentMethod.credit, 3);
        String convertBody = json.writeValueAsString(convertInput);

        assertThat(b.request("PUT", "/api/expenses/" + expenseId + "/installments",
                "application/json", convertBody, null).statusCode()).isEqualTo(404);
        assertThat(a.request("PUT", "/api/expenses/" + UUID.randomUUID() + "/installments",
                "application/json", convertBody, null).statusCode()).isEqualTo(400);

        var nonCredit = a.request("PUT", "/api/expenses/" + expenseId + "/installments", "application/json",
                json.writeValueAsString(new Expenses.InstallmentInput(
                        expenseId, "Fone parcelado", 10000L, LocalDate.of(2026, 1, 31), "Eletrônicos", PaymentMethod.pix, 3)),
                null);
        assertThat(nonCredit.statusCode()).isEqualTo(400);
        assertThat(nonCredit.headers().firstValue("X-Budgeting-Error")).contains("installments-require-credit");

        var missingCat = a.request("PUT", "/api/expenses/" + expenseId + "/installments", "application/json",
                json.writeValueAsString(new Expenses.InstallmentInput(
                        expenseId, "Fone parcelado", 10000L, LocalDate.of(2026, 1, 31), "Inexistente", PaymentMethod.credit, 3)),
                null);
        assertThat(missingCat.statusCode()).isEqualTo(400);
        assertThat(missingCat.headers().firstValue("X-Budgeting-Error")).contains("category-not-found");

        var convertedRes = a.request("PUT", "/api/expenses/" + expenseId + "/installments",
                "application/json", convertBody, null);
        assertThat(convertedRes.statusCode()).isEqualTo(200);
        var converted = json.readTree(convertedRes.body());
        assertThat(converted.size()).isEqualTo(3);
        assertThat(converted.get(0).get("id").asString()).isEqualTo(expenseId.toString());
        assertThat(List.of(
                converted.get(0).get("amount").asLong(),
                converted.get(1).get("amount").asLong(),
                converted.get(2).get("amount").asLong())).containsExactly(3334L, 3333L, 3333L);
        assertThat(List.of(
                converted.get(0).get("date").asString(),
                converted.get(1).get("date").asString(),
                converted.get(2).get("date").asString())).containsExactly("2026-01-31", "2026-02-28", "2026-03-31");
        for (int i = 0; i < 3; i++) {
            var item = converted.get(i);
            assertThat(item.get("description").asString()).isEqualTo("Fone parcelado");
            assertThat(item.get("category").asString()).isEqualTo("Eletrônicos");
            assertThat(item.get("paymentMethod").asString()).isEqualTo("credit");
            assertThat(item.get("installmentGroup").asString()).isEqualTo(expenseId.toString());
            assertThat(item.get("installmentNumber").asInt()).isEqualTo(i + 1);
            assertThat(item.get("installmentTotal").asInt()).isEqualTo(3);
        }

        var retryRes = a.request("PUT", "/api/expenses/" + expenseId + "/installments",
                "application/json", convertBody, null);
        assertThat(retryRes.statusCode()).isEqualTo(200);
        assertThat(retryRes.body()).isEqualTo(convertedRes.body());

        var conflictRes = a.request("PUT", "/api/expenses/" + expenseId + "/installments", "application/json",
                json.writeValueAsString(new Expenses.InstallmentInput(
                        expenseId, "Outro nome", 10000L, LocalDate.of(2026, 1, 31), "Eletrônicos", PaymentMethod.credit, 3)),
                null);
        assertThat(conflictRes.statusCode()).isEqualTo(409);
        assertThat(conflictRes.headers().firstValue("X-Budgeting-Error")).contains("expense-retry-conflict");

        UUID secondInstallmentId = UUID.fromString(converted.get(1).get("id").asString());
        var childConflictRes = a.request("PUT", "/api/expenses/" + secondInstallmentId + "/installments", "application/json",
                json.writeValueAsString(new Expenses.InstallmentInput(
                        secondInstallmentId, "Parcela 2", 6000L, LocalDate.of(2026, 2, 28), "Eletrônicos", PaymentMethod.credit, 2)),
                null);
        assertThat(childConflictRes.statusCode()).isEqualTo(409);
        assertThat(childConflictRes.headers().firstValue("X-Budgeting-Error")).contains("expense-already-installment");
    }

    @Test void incomeEntriesSupportOptionalPaymentMethodFilteringBackwardCompatibilityInstallmentGuardsAndIsolation()
            throws Exception {
        var a = login(UUID.randomUUID());
        var b = login(UUID.randomUUID());
        createCategory(a, "Salário");
        createCategory(a, "Pagamento");
        createCategory(a, "Reembolso");
        createCategory(a, "Mesada");
        createCategory(a, "Mercado");
        createCategory(b, "Salário");

        var categories = json.readTree(a.read("/api/categories"));
        var iconsByName = new HashMap<String, String>();
        for (var cat : categories) {
            iconsByName.put(cat.get("name").asString(), cat.get("icon").asString());
        }
        assertThat(iconsByName.get("Salário")).isEqualTo("briefcase");
        assertThat(iconsByName.get("Pagamento")).isEqualTo("briefcase");
        assertThat(iconsByName.get("Reembolso")).isEqualTo("bank");
        assertThat(iconsByName.get("Mesada")).isEqualTo("gift");

        LocalDate date = LocalDate.of(2026, 12, 5);
        UUID incomeNoMethodId = UUID.randomUUID();
        var incomeNoMethod = new Expenses.Expense(
                incomeNoMethodId, "Salário mensal fictício", 250000L, date, "Salário", null, EntryKind.income);
        var createdIncomeNoMethod = a.request("POST", "/api/expenses", "application/json",
                json.writeValueAsString(incomeNoMethod), null);
        assertThat(createdIncomeNoMethod.statusCode()).isEqualTo(201);
        var incomeNode = json.readTree(createdIncomeNoMethod.body());
        assertThat(incomeNode.get("kind").asString()).isEqualTo("income");
        assertThat(incomeNode.get("paymentMethod").isNull()).isTrue();

        // Idempotent retry succeeds; changing kind conflicts.
        assertThat(a.request("POST", "/api/expenses", "application/json",
                json.writeValueAsString(incomeNoMethod), null).statusCode()).isEqualTo(201);
        var kindConflict = a.request("POST", "/api/expenses", "application/json",
                json.writeValueAsString(new Expenses.Expense(
                        incomeNoMethodId, "Salário mensal fictício", 250000L, date, "Salário", PaymentMethod.pix, EntryKind.expense)),
                null);
        assertThat(kindConflict.statusCode()).isEqualTo(409);
        assertThat(kindConflict.headers().firstValue("X-Budgeting-Error")).contains("expense-retry-conflict");

        UUID incomePixId = UUID.randomUUID();
        var incomePix = new Expenses.Expense(
                incomePixId, "Freelance fictício", 45000L, date.plusDays(1), "Pagamento", PaymentMethod.pix, EntryKind.income);
        var createdIncomePix = a.request("POST", "/api/expenses", "application/json",
                json.writeValueAsString(incomePix), null);
        assertThat(createdIncomePix.statusCode()).isEqualTo(201);
        assertThat(json.readTree(createdIncomePix.body()).get("kind").asString()).isEqualTo("income");
        assertThat(json.readTree(createdIncomePix.body()).get("paymentMethod").asString()).isEqualTo("pix");

        // Backward compatibility: payload without kind defaults to expense.
        UUID legacyPayloadId = UUID.randomUUID();
        String withoutKind = json.writeValueAsString(Map.of(
                "id", legacyPayloadId.toString(),
                "description", "Compra sem campo kind",
                "amount", 3200,
                "date", date.toString(),
                "category", "Mercado",
                "paymentMethod", "debit"));
        var createdDefaultExpense = a.request("POST", "/api/expenses", "application/json", withoutKind, null);
        assertThat(createdDefaultExpense.statusCode()).isEqualTo(201);
        assertThat(json.readTree(createdDefaultExpense.body()).get("kind").asString()).isEqualTo("expense");

        // Expense without paymentMethod is rejected with payment-method-required.
        var editToExpenseWithoutMethod = a.request("PUT", "/api/expenses/" + incomeNoMethodId, "application/json",
                json.writeValueAsString(new Expenses.Expense(
                        incomeNoMethodId, "Virou gasto sem forma", 250000L, date, "Salário", null, EntryKind.expense)),
                null);
        assertThat(editToExpenseWithoutMethod.statusCode()).isEqualTo(400);
        assertThat(editToExpenseWithoutMethod.headers().firstValue("X-Budgeting-Error"))
                .contains("payment-method-required");

        // Filtering by kind.
        assertThat(idsFrom(a.read("/api/expenses")))
                .containsExactlyInAnyOrder(incomeNoMethodId.toString(), incomePixId.toString(), legacyPayloadId.toString());
        assertThat(idsFrom(a.read("/api/expenses?kind=income")))
                .containsExactlyInAnyOrder(incomeNoMethodId.toString(), incomePixId.toString());
        assertThat(idsFrom(a.read("/api/expenses?kind=expense")))
                .containsExactly(legacyPayloadId.toString());
        assertThat(a.request("GET", "/api/expenses?kind=invalido", "application/json", "", null).statusCode())
                .isEqualTo(400);

        // Edit income.
        var editedIncome = a.request("PUT", "/api/expenses/" + incomeNoMethodId, "application/json",
                json.writeValueAsString(new Expenses.Expense(
                        incomeNoMethodId, "Salário ajustado", 260000L, date, "Salário", PaymentMethod.pix, EntryKind.income)),
                null);
        assertThat(editedIncome.statusCode()).isEqualTo(200);
        assertThat(json.readTree(editedIncome.body()).get("amount").asLong()).isEqualTo(260000L);
        assertThat(json.readTree(editedIncome.body()).get("paymentMethod").asString()).isEqualTo("pix");
        assertThat(json.readTree(editedIncome.body()).get("kind").asString()).isEqualTo("income");

        // Cannot convert income into installments.
        var convertIncome = a.request("PUT", "/api/expenses/" + incomeNoMethodId + "/installments", "application/json",
                json.writeValueAsString(new Expenses.InstallmentInput(
                        incomeNoMethodId, "Salário parcelado", 260000L, date, "Salário", PaymentMethod.credit, 2)),
                null);
        assertThat(convertIncome.statusCode()).isEqualTo(400);
        assertThat(convertIncome.headers().firstValue("X-Budgeting-Error")).contains("income-cannot-be-installment");

        // Cannot change existing installment entry into income.
        UUID groupId = UUID.randomUUID();
        var installmentRes = a.request("POST", "/api/expenses/installments", "application/json",
                json.writeValueAsString(new Expenses.InstallmentInput(
                        groupId, "Notebook fictício", 200000L, date, "Mercado", PaymentMethod.credit, 2)),
                null);
        assertThat(installmentRes.statusCode()).isEqualTo(201);
        var part1 = json.readTree(installmentRes.body()).get(0);
        assertThat(part1.get("kind").asString()).isEqualTo("expense");
        UUID part1Id = UUID.fromString(part1.get("id").asString());
        var installmentToIncome = a.request("PUT", "/api/expenses/" + part1Id, "application/json",
                json.writeValueAsString(new Expenses.Expense(
                        part1Id, "Notebook virou entrada", 100000L, date, "Mercado", null, EntryKind.income)),
                null);
        assertThat(installmentToIncome.statusCode()).isEqualTo(400);
        assertThat(installmentToIncome.headers().firstValue("X-Budgeting-Error"))
                .contains("income-cannot-be-installment");

        // Account isolation on income entries.
        assertThat(b.read("/api/expenses?kind=income")).isEqualTo("[]");
        assertThat(b.request("PUT", "/api/expenses/" + incomeNoMethodId, "application/json",
                json.writeValueAsString(new Expenses.Expense(
                        incomeNoMethodId, "Intrusão", 100L, date, "Salário", null, EntryKind.income)),
                null).statusCode()).isEqualTo(404);
        assertThat(b.request("DELETE", "/api/expenses/" + incomeNoMethodId, "application/json", "", null).statusCode())
                .isEqualTo(404);

        // Delete income.
        assertThat(a.request("DELETE", "/api/expenses/" + incomeNoMethodId, "application/json", "", null).statusCode())
                .isEqualTo(204);
        assertThat(idsFrom(a.read("/api/expenses?kind=income"))).containsExactly(incomePixId.toString());
    }

    private List<String> idsFrom(String body) {
        var array = json.readTree(body);
        var ids = new ArrayList<String>();
        for (var node : array) {
            ids.add(node.get("id").asString());
        }
        return ids;
    }
}
