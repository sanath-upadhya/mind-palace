package com.sanathupadhya.mindpalace.api;

import com.sanathupadhya.mindpalace.domain.RecallPrompt;
import com.sanathupadhya.mindpalace.domain.RecallStats;
import com.sanathupadhya.mindpalace.service.RecallService;
import com.sanathupadhya.mindpalace.service.RecallService.NextRecallChallenge;
import com.sanathupadhya.mindpalace.service.RecallService.RecallAnswerResult;
import jakarta.validation.Valid;
import java.util.List;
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

    private final RecallService recallService;

    public RecallController(RecallService recallService) {
        this.recallService = recallService;
    }

    @GetMapping("/next")
    public NextRecallChallenge nextChallenge(
            @RequestParam(defaultValue = "false") boolean publishedOnly,
            @RequestParam(required = false) String excludePromptId
    ) {
        return recallService.nextChallenge(publishedOnly, excludePromptId);
    }

    @PostMapping("/answer")
    public RecallAnswerResult submitAnswer(
            @Valid @RequestBody RecallAnswerRequest req,
            @RequestParam(defaultValue = "false") boolean publishedOnly
    ) {
        return recallService.submitAnswer(req.promptId(), req.neuronId(), publishedOnly);
    }

    @GetMapping("/stats")
    public RecallStats getStats(@RequestParam(defaultValue = "false") boolean publishedOnly) {
        return recallService.stats(publishedOnly);
    }

    @GetMapping("/prompts")
    public List<RecallPrompt> listPrompts(@RequestParam(defaultValue = "false") boolean publishedOnly) {
        return recallService.listPrompts(publishedOnly);
    }

    @PostMapping("/prompts")
    public ResponseEntity<RecallPrompt> createPrompt(@Valid @RequestBody CreateRecallPromptRequest req) {
        RecallPrompt created = recallService.createPrompt(req.prompt(), req.answerNeuronId(), req.hint());
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @DeleteMapping("/prompts/{id}")
    public ResponseEntity<Void> deletePrompt(@PathVariable String id) {
        recallService.deletePrompt(id);
        return ResponseEntity.noContent().build();
    }
}
