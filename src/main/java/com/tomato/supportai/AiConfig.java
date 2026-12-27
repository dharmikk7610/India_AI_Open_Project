package com.tomato.supportai;

import com.tomato.infrastructure.TomatoProperties;
import java.net.http.HttpClient;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.ai.openai.api.OpenAiApi;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.retry.support.RetryTemplate;
import org.springframework.web.client.RestClient;

/** Any OpenAI-compatible provider; OpenRouter by default. Without an API key, support uses its fallback answers. */
@Configuration
class AiConfig {
    @Bean
    @ConditionalOnExpression("!'${tomato.ai.api-key:}'.isBlank()")
    ChatClient supportChatClient(TomatoProperties props) {
        HttpClient http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(props.ai().timeout()).build();
        JdkClientHttpRequestFactory requests = new JdkClientHttpRequestFactory(http);
        requests.setReadTimeout(props.ai().timeout());
        OpenAiApi api = OpenAiApi.builder().baseUrl(props.ai().baseUrl()).apiKey(props.ai().apiKey())
                .restClientBuilder(RestClient.builder().requestFactory(requests)).build();
        OpenAiChatModel model = OpenAiChatModel.builder().openAiApi(api)
                .defaultOptions(OpenAiChatOptions.builder().model(props.ai().model()).temperature(0.1).maxTokens(400)
                        .build())
                // Spring AI's default retries for minutes; a waiting customer is better served by the fallback.
                .retryTemplate(RetryTemplate.builder().maxAttempts(1).build())
                .build();
        return ChatClient.create(model);
    }
}
