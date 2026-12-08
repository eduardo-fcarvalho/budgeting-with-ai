package com.eduardo.budgeting;

import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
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
    record Expense(@NotNull UUID id, @NotBlank @Size(max=240) String description,
                   @NotNull @Min(1) @Max(99999999999L) Long amount, @NotNull LocalDate date,
                   @NotBlank @Size(max=80) String category) {}
    record CategoryInput(@NotBlank @Size(max = 80) String name) {}
    private static final String SELECT = """
            select e.id, e.description, e.amount, e.date, c.name as category
            from expense e join category c on c.owner=e.owner and c.normalized=e.category_key
            where e.owner=:owner
            """;
    private final JdbcClient db;
    Expenses(JdbcClient db) { this.db = db; }

    @GetMapping("/expenses")
    List<Expense> history(Principal user,
                          @RequestParam(required = false) LocalDate from,
                          @RequestParam(required = false) LocalDate to,
                          @RequestParam(required = false) String category,
                          @RequestParam(required = false) String q,
                          @RequestParam(required = false) Long minAmount,
                          @RequestParam(required = false) Long maxAmount) {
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
        sql.append(" order by e.date desc, e.id");
        return db.sql(sql.toString()).params(params).query(Expense.class).list();
    }

    @GetMapping("/categories")
    List<String> categories(Principal user) {
        return db.sql("select name from category where owner=? order by normalized")
                .param(owner(user)).query(String.class).list();
    }

    @PostMapping("/categories")
    @ResponseStatus(HttpStatus.CREATED)
    CategoryInput createCategory(Principal user, @RequestBody @Valid CategoryInput input, HttpServletResponse response) {
        String cleanName = input.name().strip();
        int inserted = db.sql("insert into category(owner, name) values(?, ?) on conflict (owner, normalized) do nothing")
                .params(owner(user), cleanName).update();
        if (inserted == 0) {
            response.setHeader("X-Budgeting-Error", "category-already-exists");
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
        return new CategoryInput(cleanName);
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
        String category = input.category().strip();
        requireCategory(owner, category, response);
        int inserted;
        try {
            inserted = db.sql("""
                    insert into expense(owner,id,description,amount,date,category_key)
                    values(?,?,?,?,?,lower(trim(?))) on conflict (owner,id) do nothing
                    """).params(owner, input.id(), input.description().strip(), input.amount(), input.date(), category).update();
        } catch (DataIntegrityViolationException e) {
            throw categoryNotFound(response);
        }
        var saved = find(owner, input.id());
        if (inserted == 0 && !(saved.description().equals(input.description().strip()) &&
                saved.amount().equals(input.amount()) && saved.date().equals(input.date()) &&
                saved.category().equalsIgnoreCase(category))) {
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
        find(owner, id);
        String category = input.category().strip();
        requireCategory(owner, category, response);
        try {
            int updated = db.sql("update expense set description=?,amount=?,date=?,category_key=lower(trim(?)) where owner=? and id=?")
                    .params(input.description().strip(), input.amount(), input.date(), category, owner, id).update();
            if (updated == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        } catch (DataIntegrityViolationException e) {
            throw categoryNotFound(response);
        }
        return find(owner, id);
    }

    @DeleteMapping("/expenses/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(Principal user, @PathVariable UUID id) {
        if (db.sql("delete from expense where owner=? and id=?").params(owner(user), id).update() == 0)
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    private Expense find(UUID owner, UUID id) {
        return db.sql(SELECT + " and e.id=:id").param("owner", owner).param("id", id)
                .query(Expense.class).optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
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
    static UUID owner(Principal user) { return UUID.fromString(user.getName()); }
}
