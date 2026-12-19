package com.eduardo.budgeting;

import jakarta.servlet.http.HttpServletResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class Invite {
    static final int DEFAULT_DAYS = 7;
    static final int MIN_DAYS = 1;
    static final int MAX_DAYS = 30;
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Base64.Encoder ENCODER = Base64.getUrlEncoder().withoutPadding();

    record Created(String token, Instant expiresAt) {}
    record RedeemInput(String token, String email, String password) {}

    private final JdbcClient db;
    private final PasswordEncoder passwords;

    Invite(JdbcClient db, PasswordEncoder passwords) {
        this.db = db;
        this.passwords = passwords;
    }

    Created create(int days) {
        if (days < MIN_DAYS || days > MAX_DAYS) {
            throw new IllegalArgumentException("Use entre 1 e 30 dias.");
        }
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = ENCODER.encodeToString(bytes);
        Instant expiresAt = Instant.now().plus(Duration.ofDays(days));
        db.sql("insert into invite(token_hash, expires_at) values (?, ?)")
                .params(sha256Hex(token), OffsetDateTime.ofInstant(expiresAt, ZoneOffset.UTC))
                .update();
        return new Created(token, expiresAt);
    }

    int revokeAll() {
        return db.sql("delete from invite where used_at is null").update();
    }

    static String sha256Hex(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    @PostMapping("/api/invites/redeem")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    void redeem(@RequestBody(required = false) RedeemInput input, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        if (input == null || input.token() == null || input.token().isBlank() || input.token().length() > 128) {
            response.setHeader("X-Budgeting-Error", "invite-invalid");
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        // Consume atomically before validating email/password to prevent email enumeration.
        // Validation or conflict errors roll back the transaction and preserve the invite.
        int consumed = db.sql("""
                update invite set used_at = now()
                where token_hash = ? and used_at is null and expires_at > now()
                """).param(sha256Hex(input.token().strip())).update();
        if (consumed == 0) {
            response.setHeader("X-Budgeting-Error", "invite-invalid");
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        String email;
        try {
            email = AccountCommand.normalizeEmail(input.email());
        } catch (IllegalArgumentException invalid) {
            response.setHeader("X-Budgeting-Error", "invalid-email");
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        try {
            AccountCommand.validatePassword(input.password());
        } catch (IllegalArgumentException invalid) {
            response.setHeader("X-Budgeting-Error", "invalid-password");
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        String hash = passwords.encode(input.password());
        int inserted = db.sql("insert into account(id, email, password_hash) values (?, ?, ?) on conflict (email) do nothing")
                .params(UUID.randomUUID(), email, hash).update();
        if (inserted == 0) {
            response.setHeader("X-Budgeting-Error", "email-already-exists");
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
    }
}
