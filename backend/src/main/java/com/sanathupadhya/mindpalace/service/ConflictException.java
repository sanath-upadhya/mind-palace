package com.sanathupadhya.mindpalace.service;

/**
 * Thrown when an operation violates a uniqueness or state constraint (e.g., duplicate synapse).
 */
public class ConflictException extends RuntimeException {
    public ConflictException(String message) {
        super(message);
    }
}
