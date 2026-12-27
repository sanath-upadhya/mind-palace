package com.sanathupadhya.mindpalace.service;

/**
 * Thrown when a requested neuron, synapse, or recall prompt does not exist.
 */
public class ResourceNotFoundException extends RuntimeException {
    public ResourceNotFoundException(String message) {
        super(message);
    }
}
