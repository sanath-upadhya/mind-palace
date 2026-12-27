package com.sanathupadhya.mindpalace.api;

import com.sanathupadhya.mindpalace.ai.EmbeddingProvider;
import com.sanathupadhya.mindpalace.ai.ThreaderProvider;
import com.sanathupadhya.mindpalace.domain.FireCascade;
import com.sanathupadhya.mindpalace.domain.Neuron;
import com.sanathupadhya.mindpalace.domain.Synapse;
import com.sanathupadhya.mindpalace.service.BrainStore;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class BrainController {

    private final BrainStore brainStore;
    private final EmbeddingProvider embeddingProvider;
    private final ThreaderProvider threaderProvider;

    public BrainController(
            BrainStore brainStore,
            EmbeddingProvider embeddingProvider,
            ThreaderProvider threaderProvider
    ) {
        this.brainStore = brainStore;
        this.embeddingProvider = embeddingProvider;
        this.threaderProvider = threaderProvider;
    }

    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("status", "UP");
    }

    @GetMapping("/brain")
    public BrainSnapshot getBrain(@RequestParam(defaultValue = "false") boolean publishedOnly) {
        return new BrainSnapshot(
                brainStore.neurons(publishedOnly),
                brainStore.synapses(publishedOnly)
        );
    }

    @GetMapping("/brain/fire")
    public ResponseEntity<FireCascade> fireTopic(
            @RequestParam String topic,
            @RequestParam(defaultValue = "false") boolean publishedOnly
    ) {
        return brainStore.fireTopic(topic, publishedOnly)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @GetMapping("/brain/ai-config")
    public Map<String, String> aiConfig() {
        return Map.of(
                "embeddingProvider", embeddingProvider.mode().name().toLowerCase(),
                "threaderProvider", threaderProvider.mode().name().toLowerCase()
        );
    }

    @PostMapping("/neurons")
    public ResponseEntity<Neuron> createNeuron(@Valid @RequestBody CreateNeuronRequest req) {
        Neuron created = brainStore.addNeuron(
                req.label(),
                req.title(),
                req.summary(),
                req.lobe(),
                req.tags(),
                req.sourceType(),
                req.sourceUrl(),
                req.published()
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    public record BrainSnapshot(List<Neuron> neurons, List<Synapse> synapses) {
    }
}
