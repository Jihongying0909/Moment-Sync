package com.momentsync.chat;

import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration(proxyBeanMethods = false)
@EnableWebSocket
@EnableConfigurationProperties(ChatSocketLimits.class)
class ChatSocketConfiguration implements WebSocketConfigurer {
    private final ChatSocketHandler handler;
    private final List<String> origins;

    ChatSocketConfiguration(ChatSocketHandler handler, @Value("${moment.cors.allowed-origins}") List<String> origins,
            @Value("${moment.chat.cloud-origin:}") String cloudOrigin) {
        this.handler = handler;
        this.origins = new java.util.ArrayList<>(origins);
        if (!cloudOrigin.isBlank()) this.origins.add(cloudOrigin);
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(handler, "/ws/chat").setAllowedOrigins(origins.toArray(String[]::new));
    }

    @Bean
    static ThreadPoolTaskExecutor chatSocketExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(2);
        executor.setMaxPoolSize(2);
        executor.setQueueCapacity(256);
        executor.setThreadNamePrefix("chat-push-");
        return executor;
    }

    @Bean
    static ThreadPoolTaskScheduler chatSocketScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(1);
        scheduler.setThreadNamePrefix("chat-maintenance-");
        return scheduler;
    }
}
