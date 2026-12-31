package com.sanathupadhya.mindpalace.observability;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.slf4j.LoggerFactory;

/** Records structured log events from one class for the duration of a test. */
public final class LogCapture implements AutoCloseable {

    private final Logger logger;
    private final Level previousLevel;
    private final ListAppender<ILoggingEvent> appender = new ListAppender<>();

    public LogCapture(Class<?> source) {
        logger = (Logger) LoggerFactory.getLogger(source);
        previousLevel = logger.getLevel();
        logger.setLevel(Level.DEBUG);
        appender.start();
        logger.addAppender(appender);
    }

    public List<ILoggingEvent> withEvent(String event) {
        return List.copyOf(appender.list).stream()
                .filter(line -> event.equals(fields(line).get(LogEvents.EVENT)))
                .toList();
    }

    public ILoggingEvent single(String event) {
        List<ILoggingEvent> matches = withEvent(event);
        if (matches.size() != 1) {
            throw new AssertionError("Expected one '" + event + "' line but got " + matches.size());
        }
        return matches.get(0);
    }

    /** Everything that reached the log, for asserting that private text did not. */
    public String allText() {
        return List.copyOf(appender.list).stream()
                .map(line -> line.getFormattedMessage() + " " + line.getKeyValuePairs()
                        + (line.getThrowableProxy() == null ? "" : line.getThrowableProxy().getMessage()))
                .collect(Collectors.joining("\n"));
    }

    public static Map<String, String> fields(ILoggingEvent line) {
        if (line.getKeyValuePairs() == null) {
            return Map.of();
        }
        return line.getKeyValuePairs().stream()
                .collect(Collectors.toMap(pair -> pair.key, pair -> String.valueOf(pair.value)));
    }

    @Override
    public void close() {
        logger.detachAppender(appender);
        logger.setLevel(previousLevel);
    }
}
