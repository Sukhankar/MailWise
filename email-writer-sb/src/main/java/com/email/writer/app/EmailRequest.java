package com.email.writer.app;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class EmailRequest {

    public static final String ALLOWED_TONES = "^(|professional|casual|friendly)$";
    public static final String ALLOWED_LENGTHS = "^(|short|medium|detailed)$";
    public static final String ALLOWED_INTENTS = "^(|accept|decline|more_info|follow_up)$";
    public static final String ALLOWED_MODES = "^(|reply|compose)$";

    @NotBlank(message = "emailContent must not be blank")
    @Size(max = 10000, message = "emailContent must not exceed 10000 characters")
    private String emailContent;

    @Pattern(
            regexp = ALLOWED_TONES,
            message = "tone must be one of: professional, casual, friendly"
    )
    private String tone;

    @Pattern(
            regexp = ALLOWED_LENGTHS,
            message = "length must be one of: short, medium, detailed"
    )
    private String length;

    @Pattern(
            regexp = ALLOWED_INTENTS,
            message = "intent must be one of: accept, decline, more_info, follow_up"
    )
    private String intent;

    @Pattern(
            regexp = ALLOWED_MODES,
            message = "mode must be one of: reply, compose"
    )
    private String mode;
}
