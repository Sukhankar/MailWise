package com.email.writer.app;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalDate;

@Component
public class DailyQuotaGuard {

    private static final Logger log = LoggerFactory.getLogger(DailyQuotaGuard.class);

    private final Clock clock;
    private final int dailyLimit;
    private LocalDate currentDate;
    private int count;
    private boolean warned80;

    public DailyQuotaGuard(Clock clock, GeminiProperties geminiProperties) {
        this.clock = clock;
        this.dailyLimit = geminiProperties.dailyLimit();
        this.currentDate = LocalDate.now(clock);
    }

    public synchronized void checkAndConsume() {
        LocalDate today = LocalDate.now(clock);
        if (!today.equals(currentDate)) {
            currentDate = today;
            count = 0;
            warned80 = false;
        }
        if (count >= dailyLimit) {
            throw new DailyQuotaExceededException();
        }
        count++;
        if (!warned80 && count * 10L >= dailyLimit * 8L) {
            warned80 = true;
            log.warn("Daily Gemini quota reached 80% ({}/{})", count, dailyLimit);
        }
    }
}
