package com.eduardo.budgeting;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;

class AuthRateLimitTest {
    private final AtomicLong time = new AtomicLong();
    private final AuthRateLimit filter = new AuthRateLimit("192.0.2.10, 2001:db8::1", time::get);

    @Test void rejectedOriginLeavesGlobalCapacityAndRoutesRenewIndependently() throws Exception {
        var sessionWindow = Duration.ofMinutes(10);
        time.set(Duration.ofMinutes(1).toNanos());
        for (int i = 0; i < 30; i++) {
            assertThat(session(filter, "192.0.2.1").getStatus()).isEqualTo(200);
        }
        assertThat(session(filter, "192.0.2.1").getHeader("Retry-After")).isEqualTo("600");
        for (int i = 0; i < 30; i++) {
            assertThat(session(filter, "192.0.2.2").getStatus()).isEqualTo(200);
        }
        assertThat(session(filter, "192.0.2.3").getStatus()).isEqualTo(429);

        time.addAndGet(Duration.ofMinutes(2).toNanos());
        for (int i = 0; i < 6; i++) {
            assertThat(login(filter, "192.0.2.1").getStatus()).isEqualTo(200);
        }
        assertThat(login(filter, "192.0.2.1").getHeader("Retry-After")).isEqualTo("300");
        time.addAndGet(Duration.ofMinutes(5).toNanos());
        assertThat(login(filter, "192.0.2.1").getStatus()).isEqualTo(200);
        assertThat(session(filter, "192.0.2.1").getHeader("Retry-After")).isEqualTo("180");
        time.set(Duration.ofMinutes(1).plus(sessionWindow).toNanos() - 1);
        assertThat(session(filter, "192.0.2.3").getHeader("Retry-After")).isEqualTo("1");
        time.incrementAndGet();
        assertThat(session(filter, "192.0.2.1").getStatus()).isEqualTo(200);
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void concurrentRequestsShareTheIpAndGlobalCounters(boolean sameIp) throws Exception {
        var start = new CountDownLatch(1);
        try (var workers = Executors.newVirtualThreadPerTaskExecutor()) {
            var requests = IntStream.rangeClosed(1, 60).mapToObj(i -> workers.submit(() -> {
                start.await();
                String ip = "192.0.2." + (sameIp ? 1 : i);
                return login(filter, ip).getStatus();
            })).toList();
            start.countDown();
            var statuses = new ArrayList<Integer>();
            for (var request : requests) {
                statuses.add(request.get());
            }
            int quota = sameIp ? 6 : 12;
            assertThat(statuses.stream().filter(status -> status == 200)).hasSize(quota);
            assertThat(statuses.stream().filter(status -> status == 429)).hasSize(60 - quota);
        }
    }

    @Test void acceptsOnlyOneIpLiteralFromExplicitlyTrustedPeers() throws Exception {
        var noTrustedProxy = new AuthRateLimit("", time::get);
        for (int i = 1; i <= 6; i++) {
            assertThat(login(noTrustedProxy, "192.0.2.10", "198.51.100." + i).getStatus()).isEqualTo(200);
            assertThat(login(filter, "192.0.2.20", "198.51.100." + i).getStatus()).isEqualTo(200);
            assertThat(login(filter, "192.0.2.10", "2001:db8::2").getStatus()).isEqualTo(200);
        }
        assertThat(login(noTrustedProxy, "192.0.2.10", "198.51.100.7").getStatus()).isEqualTo(429);
        assertThat(login(filter, "192.0.2.20", "198.51.100.7").getStatus()).isEqualTo(429);
        assertThat(login(filter, "2001:0db8::1", "2001:0db8:0:0:0:0:0:2").getStatus()).isEqualTo(429);

        var fresh = new AuthRateLimit("192.0.2.10", time::get);
        for (int i = 0; i < 6; i++) {
            assertThat(login(fresh, "192.0.2.10", "example.test").getStatus()).isEqualTo(200);
        }
        for (var headers : List.of(List.<String>of(), List.of("example.test"), List.of("198.51.100.1:8080"),
                List.of("198.51.100.1, 198.51.100.2"), List.of("198.51.100.1", "198.51.100.2"), List.of(" "))) {
            assertThat(login(fresh, "192.0.2.10", headers.toArray(String[]::new)).getStatus()).isEqualTo(429);
        }
        assertThat(login(fresh, "192.0.2.10", "198.51.100.1").getStatus()).isEqualTo(200);
    }

    @Test void inviteRedeemEnforcesIndependentIpAndGlobalQuotas() throws Exception {
        time.set(Duration.ofMinutes(1).toNanos());
        for (int i = 0; i < 6; i++) {
            assertThat(invite(filter, "192.0.2.1").getStatus()).isEqualTo(200);
        }
        var limited = invite(filter, "192.0.2.1");
        assertThat(limited.getStatus()).isEqualTo(429);
        assertThat(limited.getHeader("Retry-After")).isEqualTo("300");
        assertThat(limited.getHeader("Cache-Control")).isEqualTo("no-store");
        assertThat(limited.getHeader("X-Budgeting-Error")).isEqualTo("auth-rate-limited");
        // Login quota remains independent.
        assertThat(login(filter, "192.0.2.1").getStatus()).isEqualTo(200);
        for (int i = 0; i < 6; i++) {
            assertThat(invite(filter, "192.0.2.2").getStatus()).isEqualTo(200);
        }
        assertThat(invite(filter, "192.0.2.3").getStatus()).isEqualTo(429);
        time.addAndGet(Duration.ofMinutes(5).toNanos());
        assertThat(invite(filter, "192.0.2.1").getStatus()).isEqualTo(200);
    }

    private static MockHttpServletResponse session(AuthRateLimit filter, String ip) throws Exception {
        return request(filter, "GET", "/api/session", ip);
    }

    private static MockHttpServletResponse login(AuthRateLimit filter, String ip, String... headers) throws Exception {
        return request(filter, "POST", "/api/login", ip, headers);
    }

    private static MockHttpServletResponse invite(AuthRateLimit filter, String ip, String... headers) throws Exception {
        return request(filter, "POST", "/api/invites/redeem", ip, headers);
    }

    private static MockHttpServletResponse request(AuthRateLimit filter, String method, String path, String ip,
                                                   String... headers) throws Exception {
        var request = new MockHttpServletRequest(method, path);
        request.setServletPath(path);
        request.setRemoteAddr(ip);
        for (String header : headers) {
            request.addHeader("Fly-Client-IP", header);
        }
        var response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        return response;
    }
}
