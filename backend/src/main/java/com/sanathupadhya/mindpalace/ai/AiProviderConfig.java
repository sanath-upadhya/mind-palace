package com.sanathupadhya.mindpalace.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.http.HttpClient;
import java.time.Duration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/**
 * Wires {@link EmbeddingProvider} and {@link ThreaderProvider} beans based on
 * {@code AI_PROVIDER}, {@code EMBEDDING_PROVIDER}, and {@code THREADER_PROVIDER}.
 */
@Configuration
public class AiProviderConfig {

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);
    private static final Duration READ_TIMEOUT = Duration.ofSeconds(60);

    @Bean
    public RestClient aiRestClient() {
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(CONNECT_TIMEOUT)
                .build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(READ_TIMEOUT);
        return RestClient.builder()
                .requestFactory(requestFactory)
                .build();
    }

    @Bean
    public EmbeddingProvider embeddingProvider(
            AiProperties properties,
            RestClient aiRestClient,
            ObjectMapper objectMapper
    ) {
        return switch (properties.resolvedEmbeddingMode()) {
            case PRECOMPUTED -> new PrecomputedEmbeddingProvider();
            case OLLAMA -> new OllamaEmbeddingProvider(properties.ollama(), aiRestClient, objectMapper);
            case API -> new ApiEmbeddingProvider(properties.api(), aiRestClient, objectMapper);
        };
    }

    @Bean
    public ThreaderProvider threaderProvider(
            AiProperties properties,
            RestClient aiRestClient,
            ObjectMapper objectMapper
    ) {
        return switch (properties.resolvedThreaderMode()) {
            case PRECOMPUTED -> new PrecomputedThreaderProvider();
            case OLLAMA -> new OllamaThreaderProvider(properties.ollama(), aiRestClient, objectMapper);
            case API -> new ApiThreaderProvider(properties.api(), aiRestClient, objectMapper);
        };
    }

    public EmbeddingProvider embeddingProvider(AiProperties properties) {
        return embeddingProvider(properties, aiRestClient(), new ObjectMapper());
    }

    public ThreaderProvider threaderProvider(AiProperties properties) {
        return threaderProvider(properties, aiRestClient(), new ObjectMapper());
    }
}
