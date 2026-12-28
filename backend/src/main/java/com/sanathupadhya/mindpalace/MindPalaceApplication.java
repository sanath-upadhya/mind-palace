package com.sanathupadhya.mindpalace;

import com.sanathupadhya.mindpalace.ai.AiProperties;
import com.sanathupadhya.mindpalace.auth.AuthProperties;
import java.time.Clock;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
@EnableConfigurationProperties({AiProperties.class, AuthProperties.class})
public class MindPalaceApplication {

    public static void main(String[] args) {
        SpringApplication.run(MindPalaceApplication.class, args);
    }

    @Bean
    public Clock clock() {
        return Clock.systemUTC();
    }
}
