package com.eduardo.budgeting;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.InetAddress;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.function.LongSupplier;
import java.util.stream.Collectors;
import org.springframework.core.Ordered;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.web.filter.OncePerRequestFilter;

import static java.util.concurrent.TimeUnit.*;

final class AuthRateLimit extends OncePerRequestFilter implements Ordered {
    private final Window session = new Window(30, 60, MINUTES.toNanos(10));
    private final Window login = new Window(6, 12, MINUTES.toNanos(5));
    private final Window invite = new Window(6, 12, MINUTES.toNanos(5));
    private final Set<InetAddress> trustedProxies;
    private final LongSupplier nanoTime;

    AuthRateLimit(String trustedProxies, LongSupplier nanoTime) {
        this.trustedProxies = trustedProxies.isBlank() ? Set.of() : Arrays.stream(trustedProxies.split(",", -1))
                .map(String::strip).map(AuthRateLimit::ipLiteral).collect(Collectors.toUnmodifiableSet());
        this.nanoTime = nanoTime;
    }

    @Override public int getOrder() {
        return SessionRepositoryFilter.DEFAULT_ORDER - 1;
    }

    @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                              FilterChain chain) throws ServletException, IOException {
        // O caminho do servlet já foi decodificado e normalizado pelo contêiner.
        String path = request.getServletPath();
        String method = request.getMethod();
        Window window = null;
        if (path.equals("/api/session") && (method.equals("GET") || method.equals("HEAD"))) {
            window = session;
        } else if (path.equals("/api/login") && method.equals("POST")) {
            window = login;
        } else if (path.equals("/api/invites/redeem") && method.equals("POST")) {
            window = invite;
        }

        long retryAfter = window == null ? 0 : window.admit(origin(request), nanoTime);
        if (retryAfter == 0) {
            chain.doFilter(request, response);
            return;
        }
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(retryAfter));
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        response.setHeader("X-Budgeting-Error", "auth-rate-limited");
    }

    private InetAddress origin(HttpServletRequest request) {
        InetAddress peer = InetAddress.ofLiteral(request.getRemoteAddr());
        if (trustedProxies.contains(peer)) {
            var headers = request.getHeaders("Fly-Client-IP");
            if (headers.hasMoreElements()) {
                String value = headers.nextElement();
                if (!headers.hasMoreElements()) {
                    try {
                        return ipLiteral(value.strip());
                    } catch (IllegalArgumentException invalidIp) {
                        return peer;
                    }
                }
            }
        }
        return peer;
    }

    private static InetAddress ipLiteral(String value) {
        if (value.contains("%") || value.startsWith("[")) {
            throw new IllegalArgumentException("Use um endereço IP sem escopo, colchetes ou porta");
        }
        return InetAddress.ofLiteral(value);
    }

    // shortcut: estado por instância, reavaliar antes de escalar o piloto.
    private static final class Window {
        private final int perIp;
        private final int global;
        private final long duration;
        private final Map<InetAddress, Integer> byIp = new HashMap<>();
        private long started;
        private int admitted;

        Window(int perIp, int global, long duration) {
            this.perIp = perIp;
            this.global = global;
            this.duration = duration;
        }

        synchronized long admit(InetAddress ip, LongSupplier nanoTime) {
            long now = nanoTime.getAsLong();
            long elapsed = now - started;
            if (admitted == 0 || elapsed >= duration) {
                started = now;
                elapsed = 0;
                byIp.clear();
                admitted = 0;
            }
            int count = byIp.getOrDefault(ip, 0);
            if (count >= perIp || admitted >= global) {
                return NANOSECONDS.toSeconds(duration - elapsed - 1) + 1;
            }
            byIp.put(ip, count + 1);
            admitted++;
            return 0;
        }
    }
}
