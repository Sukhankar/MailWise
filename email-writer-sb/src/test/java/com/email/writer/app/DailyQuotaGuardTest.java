package com.email.writer.app;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DailyQuotaGuardTest {

    @Test
    void enforcesDailyLimitAndResetsAtUtcMidnight() {
        AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2027-01-01T23:59:00Z"));
        Clock mutableClock = mutableUtcClock(now);
        DailyQuotaGuard guard = new DailyQuotaGuard(mutableClock, propsWithLimit(3));

        assertThatCode(() -> {
            guard.checkAndConsume();
            guard.checkAndConsume();
            guard.checkAndConsume();
        }).doesNotThrowAnyException();

        assertThatThrownBy(guard::checkAndConsume)
                .isInstanceOf(DailyQuotaExceededException.class);

        now.set(Instant.parse("2027-01-02T00:00:01Z"));
        assertThatCode(guard::checkAndConsume).doesNotThrowAnyException();
    }

    @Test
    void logsWarnOnceAt80PercentPerUtcDay() {
        Logger logger = (Logger) LoggerFactory.getLogger(DailyQuotaGuard.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);

        try {
            AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2027-01-01T12:00:00Z"));
            DailyQuotaGuard guard = new DailyQuotaGuard(mutableUtcClock(now), propsWithLimit(10));

            for (int i = 0; i < 7; i++) {
                guard.checkAndConsume();
            }
            assertThat(warnCount(appender)).isZero();

            guard.checkAndConsume(); // 8/10 = 80%
            assertThat(warnCount(appender)).isEqualTo(1);

            guard.checkAndConsume();
            guard.checkAndConsume();
            assertThat(warnCount(appender)).isEqualTo(1);

            now.set(Instant.parse("2027-01-02T00:05:00Z"));
            for (int i = 0; i < 7; i++) {
                guard.checkAndConsume();
            }
            assertThat(warnCount(appender)).isEqualTo(1);

            guard.checkAndConsume(); // 8/10 on next UTC day
            assertThat(warnCount(appender)).isEqualTo(2);
        } finally {
            logger.detachAppender(appender);
        }
    }

    private long warnCount(ListAppender<ILoggingEvent> appender) {
        return appender.list.stream()
                .filter(e -> e.getLevel() == Level.WARN && e.getFormattedMessage().contains("80%"))
                .count();
    }

    private GeminiProperties propsWithLimit(int limit) {
        return new GeminiProperties(
                new GeminiProperties.Api("https://example.com/v1beta/models/gemini:generateContent", "key"),
                "low",
                new GeminiProperties.Timeout(Duration.ofSeconds(2), Duration.ofSeconds(5), Duration.ofSeconds(60), Duration.ofSeconds(60)),
                limit
        );
    }

    private Clock mutableUtcClock(AtomicReference<Instant> now) {
        return new Clock() {
            @Override
            public ZoneId getZone() {
                return ZoneOffset.UTC;
            }

            @Override
            public Clock withZone(ZoneId zone) {
                return this;
            }

            @Override
            public Instant instant() {
                return now.get();
            }
        };
    }
}
