package com.email.writer.app;

import io.netty.handler.timeout.ReadTimeoutException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.reactive.function.client.WebClientRequestException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.net.URI;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = EmailGeneratorController.class,
        properties = {
                "gemini.api.url=https://example.com/v1beta/models/gemini:generateContent",
                "gemini.api.key=test-key",
                "rate-limit.requests-per-minute=1000"
        }
)
class EmailGeneratorControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private EmailGeneratorService emailGeneratorService;

    @Test
    void returns200WithGeneratedReply() throws Exception {
        when(emailGeneratorService.generateEmailReply(any()))
                .thenReturn("Sounds good, see you at 3pm.");

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Meet at 3pm?","tone":"professional"}
                                """))
                .andExpect(status().isOk())
                .andExpect(content().string("Sounds good, see you at 3pm."));
    }

    @Test
    void returns400WhenEmailContentIsBlank() throws Exception {
        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"   ","tone":"professional"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("emailContent must not be blank"));
    }

    @Test
    void returns400WhenToneIsInvalid() throws Exception {
        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello","tone":"angry"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("tone must be one of: professional, casual, friendly"));
    }

    @Test
    void returns400WhenLengthOrIntentIsInvalid() throws Exception {
        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello","length":"huge"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("length must be one of: short, medium, detailed"));

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello","intent":"unknown"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("intent must be one of: accept, decline, more_info, follow_up"));

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello","mode":"forward"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("mode must be one of: reply, compose"));
    }

    @Test
    void returns400OnMalformedJson() throws Exception {
        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emailContent\":"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid request body"));
    }

    @Test
    void returns502WhenGeminiResponseIsMalformed() throws Exception {
        when(emailGeneratorService.generateEmailReply(any()))
                .thenThrow(new GeminiResponseException("Missing reply text"));

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello","tone":"friendly"}
                                """))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error").value("The AI returned an unexpected response. Please try again."));
    }

    @Test
    void returns502WithDeclinedMessageWhenGeminiBlocksResponse() throws Exception {
        when(emailGeneratorService.generateEmailReply(any()))
                .thenThrow(new GeminiBlockedException("SAFETY"));

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error").value("The AI declined to write a reply to this email."));
    }

    @Test
    void returns504WhenUpstreamTimesOut() throws Exception {
        WebClientRequestException timeout = new WebClientRequestException(
                ReadTimeoutException.INSTANCE,
                HttpMethod.POST,
                URI.create("https://example.com"),
                HttpHeaders.EMPTY
        );
        when(emailGeneratorService.generateEmailReply(any())).thenThrow(timeout);

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isGatewayTimeout())
                .andExpect(jsonPath("$.error").value("The AI took too long to respond. Please try again."));
    }

    @Test
    void returns405OnGetRequest() throws Exception {
        mockMvc.perform(get("/api/email/generate"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.error").isNotEmpty());
    }

    @Test
    void returns415WhenContentTypeIsMissing() throws Exception {
        mockMvc.perform(post("/api/email/generate")
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.error").isNotEmpty());
    }

    @Test
    void streamsJsonChunksIncludingNewlinesAndDoneEvent() throws Exception {
        SseEmitter emitter = new SseEmitter(5_000L);
        emitter.send(SseEmitter.event().data("{\"text\":\"Hello,\"}", MediaType.APPLICATION_JSON));
        emitter.send(SseEmitter.event().data("{\"text\":\"line1\\nline2\"}", MediaType.APPLICATION_JSON));
        emitter.send(SseEmitter.event().name("done").data("{}", MediaType.APPLICATION_JSON));
        emitter.complete();

        when(emailGeneratorService.streamEmailReply(any())).thenReturn(emitter);

        MvcResult mvcResult = mockMvc.perform(post("/api/email/generate/stream")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(request().asyncStarted())
                .andReturn();

        String body = mockMvc.perform(asyncDispatch(mvcResult))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat(body).contains("data:{\"text\":\"Hello,\"}\n\n");
        assertThat(body).contains("data:{\"text\":\"line1\\nline2\"}\n\n");
        assertThat(body).contains("event:done\ndata:{}\n\n");
    }

    @Test
    void streamsErrorEventOnUpstreamFailure() throws Exception {
        SseEmitter emitter = new SseEmitter(5_000L);
        emitter.send(SseEmitter.event().name("error").data("{\"error\":\"The AI service returned an error. Please try again.\"}", MediaType.APPLICATION_JSON));
        emitter.complete();

        when(emailGeneratorService.streamEmailReply(any())).thenReturn(emitter);

        MvcResult mvcResult = mockMvc.perform(post("/api/email/generate/stream")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(request().asyncStarted())
                .andReturn();

        String body = mockMvc.perform(asyncDispatch(mvcResult))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat(body).contains("event:error\ndata:{\"error\":\"The AI service returned an error. Please try again.\"}\n\n");
    }

    @Test
    void returns503WithRetryAfterWhenGeminiIsBusy() throws Exception {
        when(emailGeneratorService.generateEmailReply(any()))
                .thenThrow(new GeminiBusyException(25, new RuntimeException("busy")));

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isServiceUnavailable())
                .andExpect(header().string("Retry-After", "25"))
                .andExpect(jsonPath("$.error").value("The AI service is busy. Please try again in a moment."));
    }

    @Test
    void returns503WhenDailyQuotaIsReached() throws Exception {
        when(emailGeneratorService.generateEmailReply(any()))
                .thenThrow(new DailyQuotaExceededException());

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("Daily limit reached. Try again tomorrow."));
    }

    @Test
    void returns413WhenRequestTooLargeExceptionIsThrownDuringDeserialization() throws Exception {
        when(emailGeneratorService.generateEmailReply(any()))
                .thenThrow(new org.springframework.http.converter.HttpMessageNotReadableException(
                        "Failed", new RequestTooLargeException(), null));

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isPayloadTooLarge())
                .andExpect(jsonPath("$.error").value("Request body too large."));
    }

    @Test
    void returns400JsonBeforeStreamWhenInputIsInvalid() throws Exception {
        mockMvc.perform(post("/api/email/generate/stream")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"   "}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("emailContent must not be blank"));
    }

    @Test
    void validatesLanguageRefineAndSummarizeInputs() throws Exception {
        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello","language":"xx"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("language must be one of: auto, en, hi, mr, es, fr, de, pt, ar, ja, zh"));

        mockMvc.perform(post("/api/email/refine")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"currentReply":"Hi","action":"custom","instruction":"   "}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("instruction is required when action is custom"));

        mockMvc.perform(post("/api/email/summarize")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"  "}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("emailContent must not be blank"));

        String longName = "a".repeat(61);
        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emailContent\":\"Hello\",\"senderName\":\"" + longName + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("senderName must not exceed 60 characters"));

        String longStyle = "a".repeat(301);
        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emailContent\":\"Hello\",\"styleNotes\":\"" + longStyle + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("styleNotes must not exceed 300 characters"));

        mockMvc.perform(post("/api/email/refine")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentReply\":\"Hi\",\"action\":\"shorten\",\"styleNotes\":\"" + longStyle + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("styleNotes must not exceed 300 characters"));
    }

    @Test
    void streamsRefinedReplyViaSse() throws Exception {
        SseEmitter emitter = new SseEmitter(5_000L);
        emitter.send(SseEmitter.event().data("{\"text\":\"Shorter reply.\"}", MediaType.APPLICATION_JSON));
        emitter.send(SseEmitter.event().name("done").data("{}", MediaType.APPLICATION_JSON));
        emitter.complete();

        when(emailGeneratorService.streamRefineReply(any())).thenReturn(emitter);

        MvcResult mvcResult = mockMvc.perform(post("/api/email/refine/stream")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"currentReply":"Longer reply","action":"shorten"}
                                """))
                .andExpect(request().asyncStarted())
                .andReturn();

        String body = mockMvc.perform(asyncDispatch(mvcResult))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat(body).contains("data:{\"text\":\"Shorter reply.\"}\n\n");
        assertThat(body).contains("event:done\ndata:{}\n\n");
    }

    @Test
    void summarizesEmailAndMapsBusy503() throws Exception {
        when(emailGeneratorService.summarizeEmail(any()))
                .thenReturn(new SummaryResponse("Summary text", java.util.List.of("Item 1")));

        mockMvc.perform(post("/api/email/summarize")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Please do Item 1."}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.summary").value("Summary text"))
                .andExpect(jsonPath("$.actionItems[0]").value("Item 1"));

        when(emailGeneratorService.summarizeEmail(any()))
                .thenThrow(new GeminiBusyException(12, new RuntimeException("busy")));

        mockMvc.perform(post("/api/email/summarize")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Please do Item 1."}
                                """))
                .andExpect(status().isServiceUnavailable())
                .andExpect(header().string("Retry-After", "12"));
    }

    @Test
    void returnsReplyOptionsAndHandlesValidationAndErrors() throws Exception {
        when(emailGeneratorService.generateReplyOptions(any()))
                .thenReturn(new ReplyOptionsResponse(java.util.List.of("Opt 1", "Opt 2", "Opt 3")));

        mockMvc.perform(post("/api/email/generate/options")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Can we meet?"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.options[0]").value("Opt 1"))
                .andExpect(jsonPath("$.options[1]").value("Opt 2"))
                .andExpect(jsonPath("$.options[2]").value("Opt 3"));

        mockMvc.perform(post("/api/email/generate/options")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"   "}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("emailContent must not be blank"));

        when(emailGeneratorService.generateReplyOptions(any()))
                .thenThrow(new GeminiResponseException("Bad shape"));

        mockMvc.perform(post("/api/email/generate/options")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error").value("The AI returned an unexpected response. Please try again."));

        org.mockito.Mockito.doThrow(new GeminiBusyException(10, new RuntimeException("busy")))
                .when(emailGeneratorService).generateReplyOptions(any());

        mockMvc.perform(post("/api/email/generate/options")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isServiceUnavailable())
                .andExpect(header().string("Retry-After", "10"));
    }

    @Test
    void returns422WithOutOfScopeCodeOnSyncEndpoints() throws Exception {
        when(emailGeneratorService.generateEmailReply(any())).thenThrow(new OutOfScopeException());

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Which AI are you?"}
                                """))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error").value(OutOfScopeException.MESSAGE))
                .andExpect(jsonPath("$.code").value("out_of_scope"))
                .andExpect(jsonPath("$.requestId").isNotEmpty());

        org.mockito.Mockito.doThrow(new OutOfScopeException())
                .when(emailGeneratorService).generateReplyOptions(any());

        mockMvc.perform(post("/api/email/generate/options")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Which AI are you?"}
                                """))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("out_of_scope"));
    }
}
