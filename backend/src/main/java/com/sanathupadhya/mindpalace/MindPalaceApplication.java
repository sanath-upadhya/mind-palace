package com.sanathupadhya.mindpalace;

import com.sanathupadhya.mindpalace.ai.AiProperties;
import com.sanathupadhya.mindpalace.auth.AuthProperties;
import com.sanathupadhya.mindpalace.observability.ApplicationLifecycleLogger;
import java.time.Clock;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.context.event.ApplicationFailedEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.context.annotation.Bean;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
@EnableConfigurationProperties({AiProperties.class, AuthProperties.class})
public class MindPalaceApplication {

    public static void main(String[] args) {
        SpringApplication application = new SpringApplication(MindPalaceApplication.class);
        application.addListeners(new StartFailureListener());
        application.run(args);
    }

    @Bean
    public Clock clock() {
        return Clock.systemUTC();
    }

    private static final class StartFailureListener implements ApplicationListener<ApplicationFailedEvent> {
        @Override
        public void onApplicationEvent(ApplicationFailedEvent event) {
            ApplicationLifecycleLogger.onStartFailed(event);
        }
    }
}
