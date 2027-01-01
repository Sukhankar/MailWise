package com.email.writer.app;

import java.util.List;

public record SummaryResponse(String summary, List<String> actionItems) {}
