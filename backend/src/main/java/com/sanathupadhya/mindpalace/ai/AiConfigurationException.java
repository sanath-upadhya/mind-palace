package com.sanathupadhya.mindpalace.ai;

/**
 * Raised when an AI provider is invoked without required configuration (for example, missing {@code AI_API_KEY}).
 */
public class AiConfigurationException extends AiProviderException {

    public AiConfigurationException(String message) {
        super(message);
    }
}
