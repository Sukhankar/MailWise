package com.email.writer.app;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class RefineRequest {

    public static final String ALLOWED_ACTIONS = "^(shorten|lengthen|more_formal|more_casual|fix_grammar|custom)$";

    @Size(max = 10000, message = "originalEmail must not exceed 10000 characters")
    private String originalEmail;

    @NotBlank(message = "currentReply must not be blank")
    @Size(max = 10000, message = "currentReply must not exceed 10000 characters")
    private String currentReply;

    @NotBlank(message = "action must not be blank")
    @Pattern(
            regexp = ALLOWED_ACTIONS,
            message = "action must be one of: shorten, lengthen, more_formal, more_casual, fix_grammar, custom"
    )
    private String action;

    @Size(max = 300, message = "instruction must not exceed 300 characters")
    private String instruction;

    @Pattern(
            regexp = EmailRequest.ALLOWED_LANGUAGES,
            message = "language must be one of: auto, en, hi, mr, es, fr, de, pt, ar, ja, zh"
    )
    private String language;

    @Size(max = 60, message = "senderName must not exceed 60 characters")
    private String senderName;

    @Size(max = 300, message = "styleNotes must not exceed 300 characters")
    private String styleNotes;

    @AssertTrue(message = "instruction is required when action is custom")
    public boolean isInstructionValid() {
        return !"custom".equals(action) || (instruction != null && !instruction.isBlank());
    }
}
