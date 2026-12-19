package com.eduardo.budgeting;

import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.convention.TestBean;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "server.servlet.session.cookie.secure=false")
class InviteTest {
    private static final AtomicLong TIME = new AtomicLong();
    private static final Duration SESSION_WINDOW = Duration.ofMinutes(10);

    @LocalServerPort int port;
    @Autowired Invite invites;
    @Autowired JdbcClient db;
    @Autowired PasswordEncoder encoder;
    @Autowired ObjectMapper json;
    @TestBean AuthRateLimit authRateLimit;

    static AuthRateLimit authRateLimit() {
        return new AuthRateLimit("", TIME::get);
    }

    @BeforeEach void freshQuotas() {
        TIME.addAndGet(SESSION_WINDOW.toNanos());
    }

    @AfterEach void cleanUp() {
        db.sql("delete from invite").update();
        db.sql("delete from expense where owner in (select id from account where email like 'invite-%@example.test')").update();
        db.sql("delete from category where owner in (select id from account where email like 'invite-%@example.test')").update();
        db.sql("delete from account where email like 'invite-%@example.test'").update();
    }

    private DiaryTest.Browser newBrowserWithCsrf() throws Exception {
        var browser = new DiaryTest.Browser(port, json);
        browser.token = json.readTree(browser.read("/api/session")).get("csrf").asString();
        return browser;
    }

    private HttpResponse<String> redeem(DiaryTest.Browser browser, String token, String email, String password) throws Exception {
        String body = json.writeValueAsString(new Invite.RedeemInput(token, email, password));
        return browser.request("POST", "/api/invites/redeem", "application/json",
                HttpRequest.BodyPublishers.ofString(body), null);
    }

    @Test void createStoresOnlySha256HashAndEnforcesDayBounds() {
        var created = invites.create(7);
        assertThat(created.token()).hasSizeGreaterThanOrEqualTo(43);

        String storedHash = db.sql("select token_hash from invite").query(String.class).single();
        assertThat(storedHash).isEqualTo(Invite.sha256Hex(created.token())).hasSize(64);
        assertThat(storedHash).isNotEqualTo(created.token());

        assertThatThrownBy(() -> invites.create(0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> invites.create(31)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test void validRedeemCreatesAccountAllowsLoginAndSetsNinetyDayCookie() throws Exception {
        var created = invites.create(7);
        String email = "invite-" + UUID.randomUUID() + "@example.test";
        String password = "senha-ficticia-valida-123";

        var browser = newBrowserWithCsrf();
        var redeemed = redeem(browser, created.token(), email, password);
        assertThat(redeemed.statusCode()).isEqualTo(201);
        assertThat(redeemed.headers().firstValue("Cache-Control")).hasValue("no-store");
        assertThat(db.sql("select used_at is not null from invite where token_hash=?")
                .param(Invite.sha256Hex(created.token())).query(Boolean.class).single()).isTrue();

        var loginRes = browser.request("POST", "/api/login", "application/x-www-form-urlencoded",
                "username=" + email + "&password=" + password, null);
        assertThat(loginRes.statusCode()).isEqualTo(204);
        String loginCookie = String.join("; ", loginRes.headers().allValues("Set-Cookie"));
        assertThat(loginCookie).contains("Max-Age=7776000").contains("HttpOnly").contains("SameSite=Strict");

        var session = json.readTree(browser.read("/api/session"));
        assertThat(session.get("user").asString()).isNotBlank();
        browser.token = session.get("csrf").asString();

        var logoutRes = browser.request("POST", "/api/logout", "application/x-www-form-urlencoded", "", null);
        assertThat(logoutRes.statusCode()).isEqualTo(204);
        String logoutCookie = String.join("; ", logoutRes.headers().allValues("Set-Cookie"));
        assertThat(logoutCookie).contains("Max-Age=0");
    }

    @Test void invalidExpiredOrUsedInviteReturnsBadRequest() throws Exception {
        var browser = newBrowserWithCsrf();
        var unknown = redeem(browser, "token-inexistente-0123456789", "invite-a@example.test", "senha-ficticia-12345");
        assertThat(unknown.statusCode()).isEqualTo(400);
        assertThat(unknown.headers().firstValue("X-Budgeting-Error")).hasValue("invite-invalid");
        assertThat(unknown.headers().firstValue("Cache-Control")).hasValue("no-store");

        var expired = invites.create(1);
        db.sql("update invite set expires_at = now() - interval '1 minute' where token_hash=?")
                .param(Invite.sha256Hex(expired.token())).update();
        var expiredRes = redeem(browser, expired.token(), "invite-b@example.test", "senha-ficticia-12345");
        assertThat(expiredRes.statusCode()).isEqualTo(400);
        assertThat(expiredRes.headers().firstValue("X-Budgeting-Error")).hasValue("invite-invalid");

        var used = invites.create(7);
        String email = "invite-" + UUID.randomUUID() + "@example.test";
        assertThat(redeem(browser, used.token(), email, "senha-ficticia-12345").statusCode()).isEqualTo(201);
        var reusedRes = redeem(browser, used.token(), "invite-c@example.test", "senha-ficticia-12345");
        assertThat(reusedRes.statusCode()).isEqualTo(400);
        assertThat(reusedRes.headers().firstValue("X-Budgeting-Error")).hasValue("invite-invalid");
    }

    @Test void concurrentRedeemAllowsOnlyOneAccount() throws Exception {
        var created = invites.create(7);
        var first = newBrowserWithCsrf();
        var second = newBrowserWithCsrf();
        var gate = new CyclicBarrier(2);
        String emailA = "invite-" + UUID.randomUUID() + "@example.test";
        String emailB = "invite-" + UUID.randomUUID() + "@example.test";

        try (var pool = Executors.newFixedThreadPool(2)) {
            Callable<Integer> taskA = () -> {
                gate.await(5, TimeUnit.SECONDS);
                return redeem(first, created.token(), emailA, "senha-ficticia-12345").statusCode();
            };
            Callable<Integer> taskB = () -> {
                gate.await(5, TimeUnit.SECONDS);
                return redeem(second, created.token(), emailB, "senha-ficticia-12345").statusCode();
            };
            var resA = pool.submit(taskA);
            var resB = pool.submit(taskB);
            assertThat(List.of(resA.get(15, TimeUnit.SECONDS), resB.get(15, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(201, 400);
        }
        assertThat(db.sql("select count(*) from account where email in (?, ?)")
                .params(emailA, emailB).query(Integer.class).single()).isEqualTo(1);
    }

    @Test void validationAndDuplicateEmailRollBackAndPreserveInvite() throws Exception {
        String existingEmail = "invite-" + UUID.randomUUID() + "@example.test";
        db.sql("insert into account(id, email, password_hash) values (?, ?, ?)")
                .params(UUID.randomUUID(), existingEmail, encoder.encode("senha-existente-12345")).update();

        var created = invites.create(7);
        var browser = newBrowserWithCsrf();

        var badEmail = redeem(browser, created.token(), "nao-e-email", "senha-ficticia-12345");
        assertThat(badEmail.statusCode()).isEqualTo(400);
        assertThat(badEmail.headers().firstValue("X-Budgeting-Error")).hasValue("invalid-email");

        var shortPassword = redeem(browser, created.token(), "invite-ok@example.test", "curta");
        assertThat(shortPassword.statusCode()).isEqualTo(400);
        assertThat(shortPassword.headers().firstValue("X-Budgeting-Error")).hasValue("invalid-password");

        var duplicate = redeem(browser, created.token(), existingEmail, "senha-ficticia-12345");
        assertThat(duplicate.statusCode()).isEqualTo(409);
        assertThat(duplicate.headers().firstValue("X-Budgeting-Error")).hasValue("email-already-exists");

        assertThat(db.sql("select used_at is null from invite where token_hash=?")
                .param(Invite.sha256Hex(created.token())).query(Boolean.class).single()).isTrue();

        // Retry with valid new email still succeeds with the same invite.
        String validEmail = "invite-" + UUID.randomUUID() + "@example.test";
        assertThat(redeem(browser, created.token(), validEmail, "senha-ficticia-12345").statusCode()).isEqualTo(201);
    }

    @Test void redeemRequiresCsrfToken() throws Exception {
        var created = invites.create(7);
        var noCsrf = new DiaryTest.Browser(port, json);
        var res = redeem(noCsrf, created.token(), "invite-csrf@example.test", "senha-ficticia-12345");
        assertThat(res.statusCode()).isEqualTo(403);
        assertThat(db.sql("select used_at is null from invite where token_hash=?")
                .param(Invite.sha256Hex(created.token())).query(Boolean.class).single()).isTrue();
    }

    @Test void revokeAllDeletesOnlyUnusedInvites() throws Exception {
        var used = invites.create(7);
        var pending = invites.create(7);
        var browser = newBrowserWithCsrf();
        String email = "invite-" + UUID.randomUUID() + "@example.test";
        assertThat(redeem(browser, used.token(), email, "senha-ficticia-12345").statusCode()).isEqualTo(201);

        assertThat(invites.revokeAll()).isEqualTo(1);
        assertThat(db.sql("select count(*) from invite where token_hash=?")
                .param(Invite.sha256Hex(pending.token())).query(Integer.class).single()).isZero();
        assertThat(db.sql("select count(*) from invite where token_hash=?")
                .param(Invite.sha256Hex(used.token())).query(Integer.class).single()).isEqualTo(1);
    }
}
