package com.email.writer.app;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Clock;
import java.time.LocalDate;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 3)
public class RateLimitFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(RateLimitFilter.class);
    private static final long WINDOW_MS = 60_000L;
    private static final int CLEANUP_THRESHOLD = 1000;

    private final int maxRequestsPerMinute;
    private final int maxRequestsPerDay;
    private final Clock clock;
    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, DailyWindow> dailyWindows = new ConcurrentHashMap<>();

    public RateLimitFilter(
            @Value("${rate-limit.requests-per-minute}") int maxRequestsPerMinute,
            @Value("${rate-limit.requests-per-day}") int maxRequestsPerDay,
            Clock clock) {
        this.maxRequestsPerMinute = maxRequestsPerMinute;
        this.maxRequestsPerDay = maxRequestsPerDay;
        this.clock = clock;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return "OPTIONS".equalsIgnoreCase(request.getMethod())
                || !request.getRequestURI().startsWith("/api/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        long now = clock.millis();
        LocalDate today = LocalDate.now(clock);
        if (windows.size() > CLEANUP_THRESHOLD) {
            windows.entrySet().removeIf(entry -> now - entry.getValue().startMs >= WINDOW_MS);
        }
        if (dailyWindows.size() > CLEANUP_THRESHOLD) {
            dailyWindows.entrySet().removeIf(entry -> !entry.getValue().date.equals(today));
        }

        String clientIp = resolveClientIp(request);
        Window window = windows.compute(clientIp, (ip, existing) ->
                (existing == null || now - existing.startMs >= WINDOW_MS) ? new Window(now) : existing);
        if (window.count.incrementAndGet() > maxRequestsPerMinute) {
            writeTooManyRequests(response, "Too many requests. Please try again later.");
            return;
        }

        DailyWindow dailyWindow = dailyWindows.compute(clientIp, (ip, existing) ->
                (existing == null || !existing.date.equals(today)) ? new DailyWindow(today) : existing);
        if (dailyWindow.count.incrementAndGet() > maxRequestsPerDay) {
            writeTooManyRequests(response, "You've reached today's limit. Try again tomorrow.");
            return;
        }

        chain.doFilter(request, response);
    }

    private void writeTooManyRequests(HttpServletResponse response, String message) throws IOException {
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        String requestId = MDC.get(RequestIdFilter.MDC_KEY);
        response.getWriter().write(
                "{\"error\":\"" + message + "\",\"requestId\":\""
                        + (requestId != null ? requestId : "") + "\"}");
    }

    private String resolveClientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        log.debug("X-Forwarded-For: {}", forwarded);
        if (forwarded != null && !forwarded.isBlank()) {
            String[] parts = forwarded.split(",");
            return parts[parts.length - 1].trim();
        }
        return request.getRemoteAddr();
    }

    private static final class Window {
        final long startMs;
        final AtomicInteger count = new AtomicInteger(0);
        Window(long startMs) { this.startMs = startMs; }
    }

    private static final class DailyWindow {
        final LocalDate date;
        final AtomicInteger count = new AtomicInteger(0);
        DailyWindow(LocalDate date) { this.date = date; }
    }
}
