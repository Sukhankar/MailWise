package com.email.writer.app;

import jakarta.validation.Valid;
import lombok.AllArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/email")
@AllArgsConstructor
public class EmailGeneratorController {

    private final EmailGeneratorService emailGeneratorService;

    @PostMapping("/generate")
    public ResponseEntity<String> generateEmail(@Valid @RequestBody EmailRequest emailRequest) {
        return ResponseEntity.ok(emailGeneratorService.generateEmailReply(emailRequest));
    }

    @PostMapping(value = "/generate/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter generateEmailStream(@Valid @RequestBody EmailRequest emailRequest) {
        return emailGeneratorService.streamEmailReply(emailRequest);
    }

    @PostMapping("/generate/options")
    public ResponseEntity<ReplyOptionsResponse> generateEmailOptions(@Valid @RequestBody EmailRequest emailRequest) {
        return ResponseEntity.ok(emailGeneratorService.generateReplyOptions(emailRequest));
    }

    @PostMapping("/refine")
    public ResponseEntity<String> refineEmail(@Valid @RequestBody RefineRequest refineRequest) {
        return ResponseEntity.ok(emailGeneratorService.refineReply(refineRequest));
    }

    @PostMapping(value = "/refine/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter refineEmailStream(@Valid @RequestBody RefineRequest refineRequest) {
        return emailGeneratorService.streamRefineReply(refineRequest);
    }

    @PostMapping("/summarize")
    public ResponseEntity<SummaryResponse> summarizeEmail(@Valid @RequestBody SummarizeRequest summarizeRequest) {
        return ResponseEntity.ok(emailGeneratorService.summarizeEmail(summarizeRequest));
    }
}
