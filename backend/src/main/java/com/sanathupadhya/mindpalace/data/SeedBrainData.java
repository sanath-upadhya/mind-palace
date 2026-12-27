package com.sanathupadhya.mindpalace.data;

import com.sanathupadhya.mindpalace.domain.BrainLobe;
import com.sanathupadhya.mindpalace.domain.EnrichmentStatus;
import com.sanathupadhya.mindpalace.domain.Neuron;
import com.sanathupadhya.mindpalace.domain.RecallPrompt;
import com.sanathupadhya.mindpalace.domain.Synapse;
import java.util.List;

/**
 * Initial seeded Mind Palace graph matching docs/mockup-brain.html.
 */
public final class SeedBrainData {

    private SeedBrainData() {
    }

    public static List<Neuron> neurons() {
        return List.of(
                // Frontal Lobe (Strategy & Decisions)
                new Neuron("poker", "Poker", "Texas Hold'em Poker",
                        "Multiplayer Hold'em with blinds, pot odds, and trained bots.",
                        BrainLobe.FRONTAL, 195, 215,
                        List.of("poker", "holdem", "cards", "bluff", "blinds"),
                        "game", "https://github.com/sanath-upadhya/texas-hold-em-poker",
                        true, EnrichmentStatus.READY),
                new Neuron("gametheory", "Game Theory", "Game Theory & Nash Eq.",
                        "Strategic interaction when payoffs depend on others' choices.",
                        BrainLobe.FRONTAL, 245, 155,
                        List.of("game theory", "nash", "strategy"),
                        "concept", null, true, EnrichmentStatus.READY),
                new Neuron("imperfect", "Imperfect Info", "Asymmetric Information",
                        "Making optimal decisions when you cannot observe hidden state.",
                        BrainLobe.FRONTAL, 310, 205,
                        List.of("asymmetry", "hidden", "information", "imperfect"),
                        "concept", null, true, EnrichmentStatus.READY),
                new Neuron("churn", "Churn of Ages", "Churn of Ages",
                        "Devas & Asuras cooperate to churn, then compete for treasures.",
                        BrainLobe.FRONTAL, 215, 295,
                        List.of("churn", "samudra", "manthan", "strategy game"),
                        "game", "https://github.com/sanath-upadhya/churn-of-ages",
                        true, EnrichmentStatus.READY),
                new Neuron("ev", "Probability / EV", "Expected Value & Variance",
                        "Sizing bets and risks by expected value under uncertainty.",
                        BrainLobe.FRONTAL, 315, 135,
                        List.of("probability", "ev", "odds", "variance", "math"),
                        "concept", null, true, EnrichmentStatus.READY),

                // Parietal Lobe (Systems & Consensus)
                new Neuron("raft", "Raft Consensus", "Raft / Quorum Consensus",
                        "Randomized timeouts break vote-split symmetry to keep liveness.",
                        BrainLobe.PARIETAL, 420, 120,
                        List.of("raft", "consensus", "quorum", "630", "liveness"),
                        "paper", "https://github.com/sanath-upadhya/COMPSCI-630",
                        true, EnrichmentStatus.READY),
                new Neuron("ptp", "PTP Clock Sync", "Precision Time Protocol",
                        "Sub-microsecond network sync measuring asymmetric path delay.",
                        BrainLobe.PARIETAL, 495, 150,
                        List.of("ptp", "clock", "sync", "time", "cisco", "ieee"),
                        "paper", null, true, EnrichmentStatus.READY),
                new Neuron("acid", "ACID Events", "Event Splitting & ACID",
                        "Splitting events into atomic, idempotent units for safe replay.",
                        BrainLobe.PARIETAL, 430, 200,
                        List.of("acid", "events", "idempotent", "order"),
                        "concept", null, false, EnrichmentStatus.READY),
                new Neuron("kafka", "Kafka Streams", "Kafka & Change Streams",
                        "Near real-time event feeds bridging MongoDB and downstream apps.",
                        BrainLobe.PARIETAL, 525, 215,
                        List.of("kafka", "mongo", "streams", "cdc", "realtime"),
                        "concept", null, false, EnrichmentStatus.READY),
                new Neuron("statemach", "State Machines", "Deterministic State Mach.",
                        "Pure (state, command, now) -> (newState, events) transitions.",
                        BrainLobe.PARIETAL, 380, 265,
                        List.of("state", "machine", "deterministic", "rules"),
                        "concept", null, true, EnrichmentStatus.READY),

                // Temporal Lobe (Stories, Books & Film)
                new Neuron("ddia", "DDIA Book", "Designing Data-Intensive",
                        "Log replication, consistency models, and durable event logs.",
                        BrainLobe.TEMPORAL, 325, 315,
                        List.of("ddia", "book", "kleppmann", "replication"),
                        "book", null, true, EnrichmentStatus.READY),
                new Neuron("threebody", "Three-Body", "The Three-Body Problem",
                        "Chains of suspicion turn actors toward preemptive strikes.",
                        BrainLobe.TEMPORAL, 270, 355,
                        List.of("three body", "dark forest", "sci-fi", "book"),
                        "book", null, false, EnrichmentStatus.READY),
                new Neuron("memento", "Memento", "Memento (Film)",
                        "When internal memory resets, your external ledger becomes truth.",
                        BrainLobe.TEMPORAL, 395, 345,
                        List.of("memento", "film", "movie", "memory", "nolan"),
                        "movie", null, true, EnrichmentStatus.READY),
                new Neuron("arrival", "Arrival", "Arrival (Film)",
                        "Shared non-zero-sum framing shifts rivals to cooperation.",
                        BrainLobe.TEMPORAL, 470, 310,
                        List.of("arrival", "film", "movie", "language", "non-zero"),
                        "movie", null, true, EnrichmentStatus.READY),

                // Occipital Lobe (ML & Prediction)
                new Neuron("cricket", "Cricket ML", "IPL Cricket Predictor",
                        "Next-ball outcome probabilities & Monte Carlo match simulation.",
                        BrainLobe.OCCIPITAL, 615, 175,
                        List.of("cricket", "ipl", "predictor", "cricsheet"),
                        "project", "https://github.com/sanath-upadhya/cricket-predictor",
                        true, EnrichmentStatus.READY),
                new Neuron("lightgbm", "Neural / ONNX", "LightGBM, PyTorch & ONNX",
                        "Player embeddings & fast inference models exported to ONNX.",
                        BrainLobe.OCCIPITAL, 655, 240,
                        List.of("neural", "onnx", "pytorch", "lightgbm", "ml", "embeddings"),
                        "concept", null, true, EnrichmentStatus.READY),
                new Neuron("agents", "AI Agents", "Local AI Agent Swarms",
                        "PR review swarms, test writers & model eval on local Ollama.",
                        BrainLobe.OCCIPITAL, 590, 275,
                        List.of("ai", "agents", "ollama", "swarm", "pr review", "llm"),
                        "project", "https://github.com/sanath-upadhya/ai-agents",
                        true, EnrichmentStatus.READY),

                // Cerebellum (Engineering Craft)
                new Neuron("ratchet", "Double Ratchet", "Signal Double Ratchet",
                        "Forward-secret key rotation for out-of-order encrypted messages.",
                        BrainLobe.CEREBELLUM, 545, 385,
                        List.of("ratchet", "signal", "crypto", "encryption", "security"),
                        "project", "https://github.com/sanath-upadhya/double-ratchet",
                        true, EnrichmentStatus.READY),
                new Neuron("caddy", "Caddy / VPS", "Server-Edge & Docker",
                        "Zero-downtime reverse proxy hosting multiple live apps.",
                        BrainLobe.CEREBELLUM, 635, 355,
                        List.of("caddy", "vps", "docker", "infra", "edge", "https"),
                        "project", "https://github.com/sanath-upadhya/server-edge",
                        true, EnrichmentStatus.READY),
                new Neuron("websockets", "WebSockets", "Live Query / WebSockets",
                        "Pushing live order and game state updates to every client.",
                        BrainLobe.CEREBELLUM, 485, 410,
                        List.of("websocket", "live", "realtime", "push"),
                        "concept", null, true, EnrichmentStatus.READY)
        );
    }

    public static List<Synapse> synapses() {
        return List.of(
                // Poker hub
                new Synapse("poker", "ev", 0.96, "Math", "Every call, fold, or bluff is weighed against pot odds & expected value."),
                new Synapse("poker", "imperfect", 0.94, "Core", "Hidden hole cards force decisions under incomplete information."),
                new Synapse("poker", "gametheory", 0.92, "Strategy", "Mixed strategies and Nash equilibrium balance bluff frequency."),
                new Synapse("poker", "churn", 0.78, "Mechanic", "Escalating blinds/antes inspire anti-turtling timers in Churn of Ages."),
                new Synapse("poker", "lightgbm", 0.74, "AI Bots", "Your poker bots use a PyTorch model exported to ONNX for fast play."),
                new Synapse("poker", "websockets", 0.68, "Delivery", "Live table state pushes turns across two backend servers."),
                new Synapse("poker", "raft", 0.72, "Analogy", "Both force liveness: blinds stop stalling, Raft timeouts stop vote splits."),

                // Strategy & Stories cross-links
                new Synapse("imperfect", "threebody", 0.88, "Analogy", "Hidden cards parallel Dark Forest chains of suspicion."),
                new Synapse("imperfect", "ratchet", 0.70, "Security", "Designing systems where observers see minimal state."),
                new Synapse("gametheory", "arrival", 0.76, "Concept", "Shifting actors from zero-sum competition to non-zero-sum games."),
                new Synapse("churn", "arrival", 0.84, "Theme", "Cooperate first to create value, compete second—like Samudra Manthan."),
                new Synapse("churn", "statemach", 0.86, "Arch", "Pure Java rules engine: (state, command, now) -> (newState, events)."),

                // Probability & Cricket ML
                new Synapse("ev", "cricket", 0.91, "Model", "Ball-by-ball win probability & risk/reward of aggressive overs."),
                new Synapse("cricket", "lightgbm", 0.95, "Pipeline", "Cricsheet data feeds LightGBM and neural player embeddings."),
                new Synapse("lightgbm", "agents", 0.72, "Eval", "Both benchmark accuracy, false alarms, and latency systematically."),

                // Systems & Time
                new Synapse("raft", "ddia", 0.93, "Source", "Log replication and consensus form the backbone of distributed data."),
                new Synapse("raft", "ptp", 0.81, "Time", "Logical vs. physical clocks for ordering distributed events."),
                new Synapse("ptp", "memento", 0.73, "Analogy", "Untrusted local wall clocks mirror untrusted human memory."),
                new Synapse("ptp", "acid", 0.76, "Ordering", "Accurate sequencing ensures deterministic event boundaries."),
                new Synapse("acid", "statemach", 0.90, "Arch", "Atomic, idempotent events enable safe state-machine replay."),
                new Synapse("acid", "kafka", 0.89, "Infra", "Change streams carry split ACID events downstream reliably."),
                new Synapse("acid", "ddia", 0.85, "Source", "Grounded in Kleppmann's event-sourcing & idempotency patterns."),
                new Synapse("kafka", "websockets", 0.84, "Flow", "Streams feed live query servers pushing updates to users."),
                new Synapse("ddia", "memento", 0.79, "Analogy", "Tamper-evident external ledgers (Polaroids) vs. immutable logs."),

                // Craft & Infra
                new Synapse("agents", "statemach", 0.71, "Loop", "Test-writer & upgrader agents loop through build/fix states."),
                new Synapse("agents", "caddy", 0.62, "Hosting", "Packaging local/private services neatly into your VPS ecosystem."),
                new Synapse("websockets", "caddy", 0.80, "Edge", "Caddy reverse-proxies HTTPS & WebSocket upgrades to each app."),
                new Synapse("ratchet", "memento", 0.66, "State", "Strict chain-key progression prevents out-of-order replay tampering.")
        );
    }

    public static List<RecallPrompt> recallPrompts() {
        return List.of(
                new RecallPrompt("recall-1",
                        "You're playing Poker and think of how to prevent players from stalling forever. Which systems neuron should fire?",
                        "raft", "Look in the Parietal lobe (top).", 0, null),
                new RecallPrompt("recall-2",
                        "A note about 'untrusted local memory' in Memento triggers which networking/time protocol?",
                        "ptp", "Check the Parietal lobe for clocks.", 0, null),
                new RecallPrompt("recall-3",
                        "Which Temporal lobe movie connects directly to Churn of Ages' cooperate-then-compete theme?",
                        "arrival", "Non-zero-sum communication.", 0, null),
                new RecallPrompt("recall-4",
                        "Which Occipital lobe model shares the exact same Expected Value roots as Poker?",
                        "cricket", "Ball-by-ball probabilities.", 0, null)
        );
    }
}
