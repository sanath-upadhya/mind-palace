package com.sanathupadhya.mindpalace.api;

import com.sanathupadhya.mindpalace.service.EnrichmentService;
import com.sanathupadhya.mindpalace.service.EnrichmentService.BatchEnrichmentResult;
import com.sanathupadhya.mindpalace.service.EnrichmentService.NeuronEnrichmentResult;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST endpoints for batch-processing {@code PENDING} neurons (e.g. when a Mac Ollama runner
 * comes online) and re-enriching individual neurons.
 */
@RestController
@RequestMapping("/api/enrichment")
public class EnrichmentController {

    private final EnrichmentService enrichmentService;

    public EnrichmentController(EnrichmentService enrichmentService) {
        this.enrichmentService = enrichmentService;
    }

    @PostMapping("/run")
    public BatchEnrichmentResult runBatchEnrichment(
            @RequestParam(required = false) Integer limit
    ) {
        return enrichmentService.enrichPendingNeurons(limit);
    }

    @PostMapping("/{neuronId}")
    public NeuronEnrichmentResult enrichNeuron(@PathVariable String neuronId) {
        return enrichmentService.enrichNeuron(neuronId);
    }
}
