package com.eduardo.budgeting;

import java.sql.SQLException;
import javax.sql.DataSource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class ReadinessController {
    private final DataSource dataSource;

    ReadinessController(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    @GetMapping("/readyz")
    ResponseEntity<Void> readiness() {
        HttpStatus status;
        try (var connection = dataSource.getConnection()) {
            status = connection.isValid(1) ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE;
        } catch (SQLException unavailable) {
            status = HttpStatus.SERVICE_UNAVAILABLE;
        }
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).build();
    }
}
