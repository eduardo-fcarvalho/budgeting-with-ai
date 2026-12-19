package com.eduardo.budgeting;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "budget.invite")
class InviteCommand implements ApplicationRunner {
    private final Invite invites;
    private final String publicUrl;

    InviteCommand(Invite invites, @Value("${budget.public-url:}") String publicUrl) {
        this.invites = invites;
        this.publicUrl = publicUrl;
    }

    @Override public void run(ApplicationArguments args) {
        String mode = args.getOptionValues("budget.invite").getFirst();
        if ("create".equals(mode)) {
            int days = Invite.DEFAULT_DAYS;
            if (args.containsOption("budget.invite.days")) {
                days = Integer.parseInt(args.getOptionValues("budget.invite.days").getFirst());
            }
            String baseUrl = args.containsOption("budget.invite.base-url")
                    ? args.getOptionValues("budget.invite.base-url").getFirst()
                    : publicUrl;
            while (baseUrl.endsWith("/")) {
                baseUrl = baseUrl.substring(0, baseUrl.length() - 1);
            }
            var created = invites.create(days);
            System.out.println((baseUrl.isBlank() ? "" : baseUrl) + "/#convite=" + created.token());
            System.out.println("Válido até: " + created.expiresAt() + " (uso único)");
        } else if ("revoke-all".equals(mode)) {
            int revoked = invites.revokeAll();
            System.out.println("Convites pendentes revogados: " + revoked);
        } else {
            throw new IllegalArgumentException("Use create ou revoke-all.");
        }
    }
}
