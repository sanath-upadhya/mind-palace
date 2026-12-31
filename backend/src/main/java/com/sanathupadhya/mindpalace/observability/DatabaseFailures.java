package com.sanathupadhya.mindpalace.observability;

import java.sql.SQLNonTransientConnectionException;
import java.sql.SQLTransientConnectionException;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.transaction.CannotCreateTransactionException;

/**
 * Tells "PostgreSQL cannot be reached" apart from ordinary query bugs so each can have its own alert.
 */
final class DatabaseFailures {

    private static final int MAX_CAUSE_DEPTH = 10;

    private DatabaseFailures() {
    }

    /** Matches lost/refused connections and an exhausted connection pool. */
    static boolean isUnavailable(Throwable error) {
        Throwable current = error;
        for (int depth = 0; current != null && depth < MAX_CAUSE_DEPTH; depth++) {
            // CannotGetJdbcConnectionException is a DataAccessResourceFailureException.
            if (current instanceof DataAccessResourceFailureException
                    || current instanceof CannotCreateTransactionException
                    || current instanceof SQLTransientConnectionException
                    || current instanceof SQLNonTransientConnectionException) {
                return true;
            }
            current = current.getCause();
        }
        return false;
    }
}
