package com.sanathupadhya.mindpalace.api;

import com.sanathupadhya.mindpalace.ai.EmbeddingProvider;
import com.sanathupadhya.mindpalace.ai.ThreaderProvider;
import com.sanathupadhya.mindpalace.domain.BrainLobe;
import com.sanathupadhya.mindpalace.domain.FireCascade;
import com.sanathupadhya.mindpalace.domain.Neuron;
import com.sanathupadhya.mindpalace.domain.Synapse;
import com.sanathupadhya.mindpalace.service.BrainService;
import com.sanathupadhya.mindpalace.service.BrainService.UpdateNeuronCommand;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class BrainController {

    private final BrainService brainService;
    private final EmbeddingProvider embeddingProvider;
    private final ThreaderProvider threaderProvider;

    public BrainController(
            BrainService brainService,
            EmbeddingProvider embeddingProvider,
            ThreaderProvider threaderProvider
    ) {
        this.brainService = brainService;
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
                brainService.neurons(publishedOnly),
                brainService.synapses(publishedOnly)
        );
    }

    @GetMapping("/brain/fire")
    public ResponseEntity<FireCascade> fireTopic(
            @RequestParam String topic,
            @RequestParam(defaultValue = "false") boolean publishedOnly
    ) {
        return brainService.fireTopic(topic, publishedOnly)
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

    @GetMapping("/neurons")
    public List<Neuron> listNeurons(
            @RequestParam(defaultValue = "false") boolean publishedOnly,
            @RequestParam(required = false) BrainLobe lobe
    ) {
        return brainService.neurons(publishedOnly, lobe);
    }

    @GetMapping("/neurons/{id}")
    public Neuron getNeuron(@PathVariable String id) {
        return brainService.getNeuron(id);
    }

    @PostMapping("/neurons")
    public ResponseEntity<Neuron> createNeuron(@Valid @RequestBody CreateNeuronRequest req) {
        Neuron created = brainService.addNeuron(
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

    @PatchMapping("/neurons/{id}")
    public Neuron updateNeuron(
            @PathVariable String id,
            @Valid @RequestBody UpdateNeuronRequest req
    ) {
        return brainService.updateNeuron(id, new UpdateNeuronCommand(
                req.label(),
                req.title(),
                req.summary(),
                req.lobe(),
                req.x(),
                req.y(),
                req.tags(),
                req.sourceType(),
                req.sourceUrl(),
                req.published(),
                req.enrichmentStatus()
        ));
    }

    @DeleteMapping("/neurons/{id}")
    public ResponseEntity<Void> deleteNeuron(@PathVariable String id) {
        brainService.deleteNeuron(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/synapses")
    public List<Synapse> listSynapses(
            @RequestParam(required = false) String neuronId,
            @RequestParam(defaultValue = "false") boolean publishedOnly
    ) {
        if (neuronId != null && !neuronId.isBlank()) {
            return brainService.synapsesForNeuron(neuronId.trim(), publishedOnly);
        }
        return brainService.synapses(publishedOnly);
    }

    @PostMapping("/synapses")
    public ResponseEntity<Synapse> createSynapse(@Valid @RequestBody CreateSynapseRequest req) {
        Synapse created = brainService.createSynapse(
                req.sourceId(),
                req.targetId(),
                req.weight(),
                req.kind(),
                req.explanation()
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @DeleteMapping("/synapses")
    public ResponseEntity<Void> deleteSynapse(
            @RequestParam String sourceId,
            @RequestParam String targetId
    ) {
        brainService.deleteSynapse(sourceId, targetId);
        return ResponseEntity.noContent().build();
    }

    public record BrainSnapshot(List<Neuron> neurons, List<Synapse> synapses) {
    }
}
