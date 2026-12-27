package com.tomato.common;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.AmqpException;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.data.redis.RedisSystemException;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.transaction.TransactionSystemException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(ApiException.class)
    ResponseEntity<ApiError> api(ApiException e, HttpServletRequest req) {
        return body(e.getStatus(), e.getCode(), e.getMessage(), req, List.of());
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<ApiError> invalid(MethodArgumentNotValidException e, HttpServletRequest req) {
        List<String> details = e.getBindingResult().getFieldErrors().stream()
                .map(f -> f.getField() + ": " + f.getDefaultMessage()).sorted().toList();
        return body(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Invalid request", req, details);
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class,
            ConstraintViolationException.class})
    ResponseEntity<ApiError> unreadable(Exception e, HttpServletRequest req) {
        return body(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Malformed request", req, List.of());
    }

    @ExceptionHandler(AccessDeniedException.class)
    ResponseEntity<ApiError> denied(AccessDeniedException e, HttpServletRequest req) {
        return body(HttpStatus.FORBIDDEN, "FORBIDDEN", "Access denied", req, List.of());
    }

    /** A database constraint or lock stopped a race that slipped past the service checks. */
    @ExceptionHandler({DataIntegrityViolationException.class, ConcurrencyFailureException.class})
    ResponseEntity<ApiError> conflict(Exception e, HttpServletRequest req) {
        log.warn("Database rejected {} {}: {}", req.getMethod(), req.getRequestURI(), e.getMessage());
        // SQLSTATE class 22: the value itself cannot be stored, such as a number out of range or a NUL character.
        if (NestedExceptionUtils.getMostSpecificCause(e) instanceof SQLException sql && sql.getSQLState() != null
                && sql.getSQLState().startsWith("22")) {
            return body(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "A value cannot be stored", req, List.of());
        }
        return body(HttpStatus.CONFLICT, "CONFLICT", "The request conflicts with the current state", req, List.of());
    }

    /** PostgreSQL, Redis or RabbitMQ cannot be reached or does not answer in time; a retry may succeed. */
    @ExceptionHandler({DataAccessResourceFailureException.class, QueryTimeoutException.class,
            RedisSystemException.class, CannotCreateTransactionException.class, TransactionSystemException.class,
            AmqpException.class})
    ResponseEntity<ApiError> unavailable(Exception e, HttpServletRequest req) {
        log.error("Dependency unavailable on {} {}: {}", req.getMethod(), req.getRequestURI(), e.toString());
        return body(HttpStatus.SERVICE_UNAVAILABLE, "SERVICE_UNAVAILABLE", "Try again shortly", req, List.of());
    }

    /** The client closed an SSE stream; nobody is left to answer. */
    @ExceptionHandler(AsyncRequestNotUsableException.class)
    void clientGone() {}

    @ExceptionHandler(Exception.class)
    ResponseEntity<ApiError> other(Exception e, HttpServletRequest req) {
        if (e instanceof ErrorResponse known) { // Spring's own 404, 405, 415...
            HttpStatus status = HttpStatus.valueOf(known.getStatusCode().value());
            return body(status, status.name(), status.getReasonPhrase(), req, List.of());
        }
        log.error("Unhandled error on {} {}", req.getMethod(), req.getRequestURI(), e);
        return body(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", "Unexpected error", req, List.of());
    }

    private static ResponseEntity<ApiError> body(HttpStatusCode status, String code, String message,
                                                 HttpServletRequest req, List<String> details) {
        // Explicit JSON type so clients that only accept text/event-stream still get the error body.
        return ResponseEntity.status(status).contentType(MediaType.APPLICATION_JSON)
                .body(new ApiError(Instant.now(), status.value(), code, message, req.getRequestURI(), details));
    }
}
