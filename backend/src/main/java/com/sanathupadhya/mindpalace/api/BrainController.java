package com.sanathupadhya.mindpalace.api;

import com.sanathupadhya.mindpalace.ai.EmbeddingProvider;
import com.sanathupadhya.mindpalace.ai.ThreaderProvider;
import com.sanathupadhya.mindpalace.auth.OwnerAuthContext;
import com.sanathupadhya.mindpalace.domain.BrainLobe;
import com.sanathupadhya.mindpalace.domain.FireCascade;
import com.sanathupadhya.mindpalace.domain.Neuron;
import com.sanathupadhya.mindpalace.domain.ShortestPath;
import com.sanathupadhya.mindpalace.domain.Synapse;
import com.sanathupadhya.mindpalace.observability.LogEvents;
import com.sanathupadhya.mindpalace.service.BrainService;
import com.sanathupadhya.mindpalace.service.BrainService.UpdateNeuronCommand;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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

    private static final Logger log = LoggerFactory.getLogger(BrainController.class);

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
    public Map<String, Object> health(HttpServletRequest request) {
        OwnerAuthContext auth = OwnerAuthContext.from(request);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", "UP");
        body.put("authEnabled", auth.authEnabled());
        body.put("authenticated", auth.ownerAuthenticated());
        body.put("publishedOnly", auth.isReadOnlyVisitor());
        return body;
    }

    @GetMapping("/brain")
    public BrainSnapshot getBrain(
            @RequestParam(defaultValue = "false") boolean publishedOnly,
            HttpServletRequest request
    ) {
        boolean effectivePublishedOnly = OwnerAuthContext.from(request).effectivePublishedOnly(publishedOnly);
        return new BrainSnapshot(
                brainService.neurons(effectivePublishedOnly),
                brainService.synapses(effectivePublishedOnly)
        );
    }

    @GetMapping("/brain/fire")
    public ResponseEntity<FireCascade> fireTopic(
            @RequestParam String topic,
            @RequestParam(defaultValue = "false") boolean publishedOnly,
            HttpServletRequest request
    ) {
        boolean effectivePublishedOnly = OwnerAuthContext.from(request).effectivePublishedOnly(publishedOnly);
        return brainService.fireTopic(topic, effectivePublishedOnly)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @GetMapping("/brain/path")
    public ResponseEntity<ShortestPath> shortestPath(
            @RequestParam String from,
            @RequestParam String to,
            @RequestParam(defaultValue = "false") boolean publishedOnly,
            HttpServletRequest request
    ) {
        boolean effectivePublishedOnly = OwnerAuthContext.from(request).effectivePublishedOnly(publishedOnly);
        return brainService.findShortestPath(from, to, effectivePublishedOnly)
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
            @RequestParam(required = false) BrainLobe lobe,
            HttpServletRequest request
    ) {
        boolean effectivePublishedOnly = OwnerAuthContext.from(request).effectivePublishedOnly(publishedOnly);
        return brainService.neurons(effectivePublishedOnly, lobe);
    }

    @GetMapping("/neurons/{id}")
    public Neuron getNeuron(@PathVariable String id, HttpServletRequest request) {
        boolean requirePublished = OwnerAuthContext.from(request).isReadOnlyVisitor();
        return brainService.getNeuron(id, requirePublished);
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
        log.atInfo()
                .addKeyValue(LogEvents.EVENT, LogEvents.NEURON_CREATED)
                .addKeyValue("neuronId", created.id())
                .addKeyValue("enrichmentStatus", created.enrichmentStatus())
                .log("Neuron created");
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PatchMapping("/neurons/{id}")
    public Neuron updateNeuron(
            @PathVariable String id,
            @Valid @RequestBody UpdateNeuronRequest req
    ) {
        Neuron updated = brainService.updateNeuron(id, new UpdateNeuronCommand(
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
        log.atInfo()
                .addKeyValue(LogEvents.EVENT, LogEvents.NEURON_UPDATED)
                .addKeyValue("neuronId", updated.id())
                .addKeyValue("enrichmentStatus", updated.enrichmentStatus())
                .log("Neuron updated");
        return updated;
    }

    @DeleteMapping("/neurons/{id}")
    public ResponseEntity<Void> deleteNeuron(@PathVariable String id) {
        brainService.deleteNeuron(id);
        log.atInfo()
                .addKeyValue(LogEvents.EVENT, LogEvents.NEURON_DELETED)
                .addKeyValue("neuronId", id)
                .log("Neuron deleted");
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/synapses")
    public List<Synapse> listSynapses(
            @RequestParam(required = false) String neuronId,
            @RequestParam(defaultValue = "false") boolean publishedOnly,
            HttpServletRequest request
    ) {
        boolean effectivePublishedOnly = OwnerAuthContext.from(request).effectivePublishedOnly(publishedOnly);
        if (neuronId != null && !neuronId.isBlank()) {
            return brainService.synapsesForNeuron(neuronId.trim(), effectivePublishedOnly);
        }
        return brainService.synapses(effectivePublishedOnly);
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
        log.atInfo()
                .addKeyValue(LogEvents.EVENT, LogEvents.SYNAPSE_CREATED)
                .addKeyValue("sourceId", created.sourceId())
                .addKeyValue("targetId", created.targetId())
                .log("Synapse created");
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @DeleteMapping("/synapses")
    public ResponseEntity<Void> deleteSynapse(
            @RequestParam String sourceId,
            @RequestParam String targetId
    ) {
        brainService.deleteSynapse(sourceId, targetId);
        log.atInfo()
                .addKeyValue(LogEvents.EVENT, LogEvents.SYNAPSE_DELETED)
                .addKeyValue("sourceId", sourceId)
                .addKeyValue("targetId", targetId)
                .log("Synapse deleted");
        return ResponseEntity.noContent().build();
    }

    public record BrainSnapshot(List<Neuron> neurons, List<Synapse> synapses) {
    }
}
