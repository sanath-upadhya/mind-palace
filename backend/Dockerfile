# syntax=docker/dockerfile:1

# ---- Build stage: JDK 21 + Maven --------------------------------------------
FROM maven:3.9.9-eclipse-temurin-21 AS build
WORKDIR /workspace

# Cache Maven dependencies until pom.xml changes.
COPY pom.xml ./
RUN mvn -B -ntp -q dependency:go-offline

COPY src ./src
RUN mvn -B -ntp -q package -DskipTests \
    && cp target/mind-palace-backend-*.jar /workspace/app.jar

# ---- Runtime stage: JRE 21 only, non-root -----------------------------------
FROM eclipse-temurin:21-jre
RUN groupadd --system --gid 10001 mindpalace \
    && useradd --system --uid 10001 --gid mindpalace --no-create-home mindpalace
WORKDIR /app
COPY --from=build /workspace/app.jar app.jar
USER mindpalace

# One JSON object per log line so alert rules can match on fields (docs/logging.md).
ENV LOGGING_STRUCTURED_FORMAT_CONSOLE=logstash

EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=45s --retries=5 \
    CMD curl -fsS http://127.0.0.1:8080/api/health >/dev/null || exit 1
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/app.jar"]
