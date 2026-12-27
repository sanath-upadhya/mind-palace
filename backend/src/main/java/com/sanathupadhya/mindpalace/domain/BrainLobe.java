package com.sanathupadhya.mindpalace.domain;

/**
 * Cognitive region inside the Mind Palace brain silhouette.
 */
public enum BrainLobe {
    FRONTAL("Frontal Lobe (Strategy & Decisions)", 240, 200),
    PARIETAL("Parietal Lobe (Systems & Consensus)", 450, 170),
    TEMPORAL("Temporal Lobe (Stories, Books & Film)", 365, 330),
    OCCIPITAL("Occipital Lobe (ML & Prediction)", 620, 230),
    CEREBELLUM("Cerebellum (Engineering Craft)", 555, 385);

    private final String displayName;
    private final double anchorX;
    private final double anchorY;

    BrainLobe(String displayName, double anchorX, double anchorY) {
        this.displayName = displayName;
        this.anchorX = anchorX;
        this.anchorY = anchorY;
    }

    public String displayName() {
        return displayName;
    }

    public double anchorX() {
        return anchorX;
    }

    public double anchorY() {
        return anchorY;
    }
}
