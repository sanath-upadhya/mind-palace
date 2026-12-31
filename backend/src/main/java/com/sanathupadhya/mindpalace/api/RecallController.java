package com.sanathupadhya.mindpalace.api;

import com.sanathupadhya.mindpalace.auth.OwnerAuthContext;
import com.sanathupadhya.mindpalace.domain.RecallHeatmap;
import com.sanathupadhya.mindpalace.domain.RecallPrompt;
import com.sanathupadhya.mindpalace.domain.RecallStats;
import com.sanathupadhya.mindpalace.observability.LogEvents;
import com.sanathupadhya.mindpalace.service.RecallService;
import com.sanathupadhya.mindpalace.service.RecallService.NextRecallChallenge;
import com.sanathupadhya.mindpalace.service.RecallService.RecallAnswerResult;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Active Recall API for spaced-repetition challenges, answer evaluation, and mastery/streak tracking.
 */
@RestController
@RequestMapping("/api/recall")
public class RecallController {

    private static final Logger log = LoggerFactory.getLogger(RecallController.class);

    private final RecallService recallService;

    public RecallController(RecallService recallService) {
        this.recallService = recallService;
    }

    @GetMapping("/next")
    public NextRecallChallenge nextChallenge(
            @RequestParam(defaultValue = "false") boolean publishedOnly,
            @RequestParam(required = false) String excludePromptId,
            HttpServletRequest request
    ) {
        boolean effectivePublishedOnly = OwnerAuthContext.from(request).effectivePublishedOnly(publishedOnly);
        return recallService.nextChallenge(effectivePublishedOnly, excludePromptId);
    }

    @PostMapping("/answer")
    public RecallAnswerResult submitAnswer(
            @Valid @RequestBody RecallAnswerRequest req,
            @RequestParam(defaultValue = "false") boolean publishedOnly,
            HttpServletRequest request
    ) {
        OwnerAuthContext auth = OwnerAuthContext.from(request);
        boolean effectivePublishedOnly = auth.effectivePublishedOnly(publishedOnly);
        return recallService.submitAnswer(
                req.promptId(),
                req.neuronId(),
                effectivePublishedOnly,
                auth.ownerAuthenticated()
        );
    }

    @GetMapping("/stats")
    public RecallStats getStats(
            @RequestParam(defaultValue = "false") boolean publishedOnly,
            HttpServletRequest request
    ) {
        boolean effectivePublishedOnly = OwnerAuthContext.from(request).effectivePublishedOnly(publishedOnly);
        return recallService.stats(effectivePublishedOnly);
    }

    @GetMapping("/heatmap")
    public RecallHeatmap getHeatmap(
            @RequestParam(defaultValue = "false") boolean publishedOnly,
            HttpServletRequest request
    ) {
        boolean effectivePublishedOnly = OwnerAuthContext.from(request).effectivePublishedOnly(publishedOnly);
        return recallService.heatmap(effectivePublishedOnly);
    }

    @GetMapping("/prompts")
    public List<RecallPrompt> listPrompts(
            @RequestParam(defaultValue = "false") boolean publishedOnly,
            HttpServletRequest request
    ) {
        boolean effectivePublishedOnly = OwnerAuthContext.from(request).effectivePublishedOnly(publishedOnly);
        return recallService.listPrompts(effectivePublishedOnly);
    }

    @PostMapping("/prompts")
    public ResponseEntity<RecallPrompt> createPrompt(@Valid @RequestBody CreateRecallPromptRequest req) {
        RecallPrompt created = recallService.createPrompt(req.prompt(), req.answerNeuronId(), req.hint());
        log.atInfo()
                .addKeyValue(LogEvents.EVENT, LogEvents.RECALL_PROMPT_CREATED)
                .addKeyValue("promptId", created.id())
                .addKeyValue("neuronId", created.answerNeuronId())
                .log("Recall prompt created");
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @DeleteMapping("/prompts/{id}")
    public ResponseEntity<Void> deletePrompt(@PathVariable String id) {
        recallService.deletePrompt(id);
        log.atInfo()
                .addKeyValue(LogEvents.EVENT, LogEvents.RECALL_PROMPT_DELETED)
                .addKeyValue("promptId", id)
                .log("Recall prompt deleted");
        return ResponseEntity.noContent().build();
    }
}
