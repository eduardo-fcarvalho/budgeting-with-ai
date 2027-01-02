package com.eduardo.budgeting;

import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.nio.charset.StandardCharsets;
import java.security.Principal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class Expenses {
    static final int MIN_INSTALLMENTS = 2;
    static final int MAX_INSTALLMENTS = 48;

    record Expense(@NotNull UUID id, @NotBlank @Size(max=240) String description,
                   @NotNull @Min(1) @Max(99999999999L) Long amount, @NotNull LocalDate date,
                   @NotBlank @Size(max=80) String category,
                   PaymentMethod paymentMethod,
                   EntryKind kind,
                   UUID installmentGroup, Integer installmentNumber, Integer installmentTotal) {
        Expense(UUID id, String description, Long amount, LocalDate date, String category, PaymentMethod paymentMethod) {
            this(id, description, amount, date, category, paymentMethod, EntryKind.expense, null, null, null);
        }
        Expense(UUID id, String description, Long amount, LocalDate date, String category, PaymentMethod paymentMethod,
                EntryKind kind) {
            this(id, description, amount, date, category, paymentMethod, kind, null, null, null);
        }
        Expense(UUID id, String description, Long amount, LocalDate date, String category, PaymentMethod paymentMethod,
                UUID installmentGroup, Integer installmentNumber, Integer installmentTotal) {
            this(id, description, amount, date, category, paymentMethod, EntryKind.expense,
                    installmentGroup, installmentNumber, installmentTotal);
        }
    }
    record InstallmentInput(@NotNull UUID id, @NotBlank @Size(max=240) String description,
                            @NotNull @Min(MIN_INSTALLMENTS) @Max(99999999999L) Long totalAmount,
                            @NotNull LocalDate date, @NotBlank @Size(max=80) String category,
                            @NotNull PaymentMethod paymentMethod,
                            @NotNull @Min(MIN_INSTALLMENTS) @Max(MAX_INSTALLMENTS) Integer installments) {}
    record CategoryInput(@NotBlank @Size(max = 80) String name, @Size(max = 32) String icon) {
        CategoryInput(String name) {
            this(name, null);
        }
    }
    record CategoryIconInput(@NotBlank @Size(max = 32) String icon) {}
    record CategoryView(String name, String icon) {}
    private record CategoryRow(String name, String icon) {}
    private static final String SELECT = """
            select e.id, e.description, e.amount, e.date, c.name as category, e.payment_method, e.kind,
                   e.installment_group, e.installment_number, e.installment_total
            from expense e join category c on c.owner=e.owner and c.normalized=e.category_key
            where e.owner=:owner
            """;
    private final JdbcClient db;
    private final Voice voice;
    Expenses(JdbcClient db, Voice voice) {
        this.db = db;
        this.voice = voice;
    }

    @GetMapping("/expenses")
    List<Expense> history(Principal user,
                          @RequestParam(required = false) LocalDate from,
                          @RequestParam(required = false) LocalDate to,
                          @RequestParam(required = false) String category,
                          @RequestParam(required = false) String q,
                          @RequestParam(required = false) Long minAmount,
                          @RequestParam(required = false) Long maxAmount,
                          @RequestParam(required = false) PaymentMethod paymentMethod,
                          @RequestParam(required = false) EntryKind kind) {
        if ((from != null && to != null && from.isAfter(to))
                || (minAmount != null && minAmount < 1)
                || (maxAmount != null && maxAmount < 1)
                || (minAmount != null && maxAmount != null && minAmount > maxAmount)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        var sql = new StringBuilder(SELECT);
        var params = new HashMap<String, Object>();
        params.put("owner", owner(user));
        if (from != null) {
            sql.append(" and e.date >= :from");
            params.put("from", from);
        }
        if (to != null) {
            sql.append(" and e.date <= :to");
            params.put("to", to);
        }
        if (category != null && !category.isBlank()) {
            sql.append(" and e.category_key = lower(trim(:category))");
            params.put("category", category);
        }
        if (q != null && !q.isBlank()) {
            String escaped = q.strip()
                    .replace("\\", "\\\\")
                    .replace("%", "\\%")
                    .replace("_", "\\_");
            sql.append(" and e.description ilike :q escape '\\'");
            params.put("q", "%" + escaped + "%");
        }
        if (minAmount != null) {
            sql.append(" and e.amount >= :minAmount");
            params.put("minAmount", minAmount);
        }
        if (maxAmount != null) {
            sql.append(" and e.amount <= :maxAmount");
            params.put("maxAmount", maxAmount);
        }
        if (paymentMethod != null) {
            sql.append(" and e.payment_method = :paymentMethod");
            params.put("paymentMethod", paymentMethod.name());
        }
        if (kind != null) {
            sql.append(" and e.kind = :kind");
            params.put("kind", kind.name());
        }
        sql.append(" order by e.date desc, e.id");
        return db.sql(sql.toString()).params(params).query(Expense.class).list();
    }

    @GetMapping("/categories")
    List<CategoryView> categories(Principal user) {
        return db.sql("select name, icon from category where owner=? order by normalized")
                .param(owner(user)).query(CategoryRow.class).list().stream()
                .map(row -> new CategoryView(row.name(), CategoryIcons.resolve(row.name(), row.icon())))
                .toList();
    }

    @PostMapping("/categories")
    @ResponseStatus(HttpStatus.CREATED)
    CategoryView createCategory(Principal user, @RequestBody @Valid CategoryInput input, HttpServletResponse response) {
        String cleanName = input.name().strip();
        String explicitIcon = null;
        if (input.icon() != null && !input.icon().isBlank()) {
            explicitIcon = CategoryIcons.normalize(input.icon());
            if (explicitIcon == null) {
                throw invalidCategoryIcon(response);
            }
        }
        String initialIcon = explicitIcon != null ? explicitIcon : CategoryIcons.fallback(cleanName);
        var owner = owner(user);
        int inserted = db.sql("insert into category(owner, name, icon) values(?, ?, ?) on conflict (owner, normalized) do nothing")
                .params(owner, cleanName, initialIcon).update();
        if (inserted == 0) {
            response.setHeader("X-Budgeting-Error", "category-already-exists");
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
        String finalIcon = initialIcon;
        if (explicitIcon == null) {
            String suggested = voice.suggestCategoryIcon(cleanName);
            if (suggested != null && !suggested.equals(initialIcon)) {
                db.sql("update category set icon=? where owner=? and normalized=lower(trim(?))")
                        .params(suggested, owner, cleanName).update();
                finalIcon = suggested;
            }
        }
        return new CategoryView(cleanName, finalIcon);
    }

    @PutMapping("/categories/{name}")
    CategoryView updateCategoryIcon(Principal user, @PathVariable String name,
                                    @RequestBody @Valid CategoryIconInput input, HttpServletResponse response) {
        String icon = CategoryIcons.normalize(input.icon());
        if (icon == null) {
            throw invalidCategoryIcon(response);
        }
        var updated = db.sql("""
                update category set icon=?
                where owner=? and normalized=lower(trim(?))
                returning name, icon
                """).params(icon, owner(user), name).query(CategoryRow.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return new CategoryView(updated.name(), updated.icon());
    }

    @DeleteMapping("/categories/{name}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deleteCategory(Principal user, @PathVariable String name, HttpServletResponse response) {
        int deleted;
        try {
            deleted = db.sql("delete from category where owner=? and normalized=lower(trim(?))")
                    .params(owner(user), name).update();
        } catch (DataIntegrityViolationException e) {
            response.setHeader("X-Budgeting-Error", "category-in-use");
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
        if (deleted == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
    }

    @PostMapping("/expenses")
    @Transactional
    @ResponseStatus(HttpStatus.CREATED)
    Expense create(Principal user, @RequestBody @Valid Expense input, HttpServletResponse response) {
        var owner = owner(user);
        EntryKind kind = resolveKind(input.kind());
        requirePaymentMethodForExpense(kind, input.paymentMethod(), response);
        String category = input.category().strip();
        requireCategory(owner, category, response);
        String paymentMethod = input.paymentMethod() == null ? null : input.paymentMethod().name();
        int inserted;
        try {
            inserted = db.sql("""
                    insert into expense(owner,id,description,amount,date,category_key,payment_method,kind)
                    values(?,?,?,?,?,lower(trim(?)),?,?) on conflict (owner,id) do nothing
                    """).params(owner, input.id(), input.description().strip(), input.amount(), input.date(), category,
                    paymentMethod, kind.name()).update();
        } catch (DataIntegrityViolationException e) {
            throw categoryNotFound(response);
        }
        var saved = find(owner, input.id());
        if (inserted == 0 && !(saved.description().equals(input.description().strip()) &&
                saved.amount().equals(input.amount()) && saved.date().equals(input.date()) &&
                saved.category().equalsIgnoreCase(category) &&
                Objects.equals(saved.paymentMethod(), input.paymentMethod()) &&
                saved.kind() == kind)) {
            response.setHeader("X-Budgeting-Error", "expense-retry-conflict");
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
        return saved;
    }

    @PostMapping("/expenses/installments")
    @Transactional
    @ResponseStatus(HttpStatus.CREATED)
    List<Expense> createInstallments(Principal user, @RequestBody @Valid InstallmentInput input,
                                     HttpServletResponse response) {
        var owner = owner(user);
        String category = validateInstallmentInput(owner, input, response);
        UUID groupId = input.id();
        List<Expense> expected = buildExpectedInstallments(owner, groupId, input, category, false);
        List<Expense> existing = findGroup(owner, groupId);
        if (!existing.isEmpty()) {
            if (matchesInstallments(existing, expected)) {
                return existing;
            }
            response.setHeader("X-Budgeting-Error", "expense-retry-conflict");
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
        int inserted = insertInstallments(owner, groupId, category, expected, response);
        List<Expense> saved = findGroup(owner, groupId);
        if (inserted < expected.size() && !matchesInstallments(saved, expected)) {
            response.setHeader("X-Budgeting-Error", "expense-retry-conflict");
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
        return saved;
    }

    @PutMapping("/expenses/{id}")
    @Transactional
    Expense edit(Principal user, @PathVariable UUID id, @RequestBody @Valid Expense input, HttpServletResponse response) {
        if (!id.equals(input.id())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var owner = owner(user);
        EntryKind targetKind = resolveKind(input.kind());
        Expense existing = find(owner, id);
        if (existing.installmentGroup() != null && targetKind == EntryKind.income) {
            throw incomeCannotBeInstallment(response);
        }
        requirePaymentMethodForExpense(targetKind, input.paymentMethod(), response);
        if (existing.installmentGroup() != null && input.paymentMethod() != PaymentMethod.credit) {
            throw installmentsRequireCredit(response);
        }
        String category = input.category().strip();
        requireCategory(owner, category, response);
        String paymentMethod = input.paymentMethod() == null ? null : input.paymentMethod().name();
        try {
            int updated = db.sql("""
                    update expense
                    set description=?,amount=?,date=?,category_key=lower(trim(?)),payment_method=?,kind=?
                    where owner=? and id=?
                    """)
                    .params(input.description().strip(), input.amount(), input.date(), category,
                            paymentMethod, targetKind.name(), owner, id)
                    .update();
            if (updated == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        } catch (DataIntegrityViolationException e) {
            throw categoryNotFound(response);
        }
        return find(owner, id);
    }

    @PutMapping("/expenses/{id}/installments")
    @Transactional
    List<Expense> convertToInstallments(Principal user, @PathVariable UUID id,
                                          @RequestBody @Valid InstallmentInput input,
                                          HttpServletResponse response) {
        if (!id.equals(input.id())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var owner = owner(user);
        Expense existing = find(owner, id);
        if (existing.kind() == EntryKind.income) {
            throw incomeCannotBeInstallment(response);
        }
        String category = validateInstallmentInput(owner, input, response);
        UUID groupId = existing.id();
        List<Expense> expected = buildExpectedInstallments(owner, groupId, input, category, true);
        if (existing.installmentGroup() != null) {
            if (existing.installmentGroup().equals(groupId)
                    && matchesInstallments(findGroup(owner, groupId), expected)) {
                return findGroup(owner, groupId);
            }
            response.setHeader("X-Budgeting-Error",
                    existing.installmentGroup().equals(groupId)
                            ? "expense-retry-conflict"
                            : "expense-already-installment");
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
        Expense first = expected.getFirst();
        int updated;
        try {
            updated = db.sql("""
                    update expense
                    set description=?, amount=?, date=?, category_key=lower(trim(?)),
                        payment_method=?, installment_group=?, installment_number=1, installment_total=?
                    where owner=? and id=? and installment_group is null and kind='expense'
                    """)
                    .params(first.description(), first.amount(), first.date(), category,
                            PaymentMethod.credit.name(), groupId, first.installmentTotal(), owner, groupId)
                    .update();
        } catch (DataIntegrityViolationException e) {
            throw categoryNotFound(response);
        }
        if (updated == 0) {
            List<Expense> concurrent = findGroup(owner, groupId);
            if (matchesInstallments(concurrent, expected)) {
                return concurrent;
            }
            response.setHeader("X-Budgeting-Error", "expense-retry-conflict");
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
        insertInstallments(owner, groupId, category, expected.subList(1, expected.size()), response);
        return findGroup(owner, groupId);
    }

    @DeleteMapping("/expenses/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(Principal user, @PathVariable UUID id) {
        if (db.sql("delete from expense where owner=? and id=?").params(owner(user), id).update() == 0)
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    @DeleteMapping("/expenses/installments/{groupId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deleteInstallments(Principal user, @PathVariable UUID groupId) {
        if (db.sql("delete from expense where owner=? and installment_group=?")
                .params(owner(user), groupId).update() == 0)
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    private Expense find(UUID owner, UUID id) {
        return db.sql(SELECT + " and e.id=:id").param("owner", owner).param("id", id)
                .query(Expense.class).optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }
    private List<Expense> findGroup(UUID owner, UUID groupId) {
        return db.sql(SELECT + " and e.installment_group=:group order by e.installment_number asc")
                .param("owner", owner).param("group", groupId)
                .query(Expense.class).list();
    }
    private static UUID installmentId(UUID owner, UUID groupId, int number) {
        return UUID.nameUUIDFromBytes((owner + ":" + groupId + ":" + number).getBytes(StandardCharsets.UTF_8));
    }
    private String validateInstallmentInput(UUID owner, InstallmentInput input, HttpServletResponse response) {
        if (input.paymentMethod() != PaymentMethod.credit) {
            throw installmentsRequireCredit(response);
        }
        int count = input.installments();
        long total = input.totalAmount();
        if (total < count || input.date().plusMonths(count - 1L).getYear() > 9999) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        String category = input.category().strip();
        requireCategory(owner, category, response);
        return category;
    }

    private static List<Expense> buildExpectedInstallments(UUID owner, UUID groupId, InstallmentInput input,
                                                            String category, boolean reuseFirstId) {
        int count = input.installments();
        long total = input.totalAmount();
        long base = total / count;
        long remainder = total % count;
        String description = input.description().strip();
        List<Expense> expected = new ArrayList<>(count);
        for (int i = 1; i <= count; i++) {
            long installmentAmount = base + (i <= remainder ? 1L : 0L);
            LocalDate installmentDate = input.date().plusMonths(i - 1L);
            UUID installmentId = (reuseFirstId && i == 1) ? groupId : installmentId(owner, groupId, i);
            expected.add(new Expense(installmentId, description, installmentAmount, installmentDate, category,
                    PaymentMethod.credit, groupId, i, count));
        }
        return expected;
    }

    private int insertInstallments(UUID owner, UUID groupId, String category, List<Expense> installments,
                                   HttpServletResponse response) {
        int inserted = 0;
        for (Expense installment : installments) {
            try {
                inserted += db.sql("""
                        insert into expense(owner,id,description,amount,date,category_key,payment_method,kind,
                                            installment_group,installment_number,installment_total)
                        values(?,?,?,?,?,lower(trim(?)),?,?,?,?,?)
                        on conflict do nothing
                        """)
                        .params(owner, installment.id(), installment.description(), installment.amount(),
                                installment.date(), category, PaymentMethod.credit.name(), EntryKind.expense.name(),
                                groupId, installment.installmentNumber(), installment.installmentTotal())
                        .update();
            } catch (DataIntegrityViolationException e) {
                throw categoryNotFound(response);
            }
        }
        return inserted;
    }

    private static boolean matchesInstallments(List<Expense> saved, List<Expense> expected) {
        if (saved.size() != expected.size()) return false;
        for (int i = 0; i < expected.size(); i++) {
            var actual = saved.get(i);
            var target = expected.get(i);
            if (!actual.id().equals(target.id())
                    || !actual.description().equals(target.description())
                    || !actual.amount().equals(target.amount())
                    || !actual.date().equals(target.date())
                    || !actual.category().equalsIgnoreCase(target.category())
                    || !Objects.equals(actual.paymentMethod(), target.paymentMethod())
                    || actual.kind() != target.kind()
                    || !Objects.equals(actual.installmentGroup(), target.installmentGroup())
                    || !Objects.equals(actual.installmentNumber(), target.installmentNumber())
                    || !Objects.equals(actual.installmentTotal(), target.installmentTotal())) {
                return false;
            }
        }
        return true;
    }
    private void requireCategory(UUID owner, String category, HttpServletResponse response) {
        boolean exists = db.sql("select exists(select 1 from category where owner=? and normalized=lower(trim(?)))")
                .params(owner, category).query(Boolean.class).single();
        if (!exists) throw categoryNotFound(response);
    }
    private static ResponseStatusException categoryNotFound(HttpServletResponse response) {
        response.setHeader("X-Budgeting-Error", "category-not-found");
        return new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }
    private static ResponseStatusException invalidCategoryIcon(HttpServletResponse response) {
        response.setHeader("X-Budgeting-Error", "invalid-category-icon");
        return new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }
    private static EntryKind resolveKind(EntryKind kind) {
        return kind == null ? EntryKind.expense : kind;
    }
    private static void requirePaymentMethodForExpense(EntryKind kind, PaymentMethod paymentMethod,
                                                       HttpServletResponse response) {
        if (kind == EntryKind.expense && paymentMethod == null) {
            response.setHeader("X-Budgeting-Error", "payment-method-required");
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
    }
    private static ResponseStatusException incomeCannotBeInstallment(HttpServletResponse response) {
        response.setHeader("X-Budgeting-Error", "income-cannot-be-installment");
        return new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }
    private static ResponseStatusException installmentsRequireCredit(HttpServletResponse response) {
        response.setHeader("X-Budgeting-Error", "installments-require-credit");
        return new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }
    static UUID owner(Principal user) { return UUID.fromString(user.getName()); }
}
