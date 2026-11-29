const {
    GEMINI_STUDY_MODELS,
    GEMINI_TTS_MODELS,
    GEMINI_TTS_VOICES,
    MIN_QUESTION_COUNT,
    MAX_QUESTION_COUNT,
    DEFAULT_QUESTION_COUNT,
    MAX_FOLLOWUP_CHARS,
    MAX_TTS_CHARS
} = require("../config/geminiConfig");
const {
    isGeminiConfigured,
    analyzeStudyMaterial,
    askStudyFollowUp,
    generateStudyAudio
} = require("../services/geminiService");

function handleGeminiStatus(_req, res) {
    return res.status(200).json({
        configured: isGeminiConfigured(),
        models: {
            reasoning: GEMINI_STUDY_MODELS[0],
            reasoningFallbacks: GEMINI_STUDY_MODELS.slice(1),
            tts: GEMINI_TTS_MODELS[0]
        },
        voices: Object.values(GEMINI_TTS_VOICES).map((v) => ({
            id: v.id,
            label: v.label
        })),
        capabilities: [
            "multimodal-vision",
            "pdf-understanding",
            "structured-mcqs",
            "stateful-followup",
            "tts-audio-brief"
        ]
    });
}

async function handleStudyAnalyze(req, res) {
    try {
        const {
            subject,
            chapter,
            topic,
            examTrack,
            notes,
            questionCount,
            attachment
        } = req.body || {};

        if (typeof subject !== "string" || !subject.trim()) {
            return res.status(400).json({
                error: "Please select a curriculum subject."
            });
        }

        const hasNotes = typeof notes === "string" && notes.trim().length > 0;
        const hasAttachment = Boolean(attachment && typeof attachment === "object" && attachment.dataBase64);
        if (!hasNotes && !hasAttachment) {
            return res.status(400).json({
                error: "Provide study notes or upload a diagram/PDF to analyze."
            });
        }

        const parsedCount = questionCount === undefined
            ? DEFAULT_QUESTION_COUNT
            : Number(questionCount);

        if (
            !Number.isInteger(parsedCount) ||
            parsedCount < MIN_QUESTION_COUNT ||
            parsedCount > MAX_QUESTION_COUNT
        ) {
            return res.status(400).json({
                error: `questionCount must be an integer between ${MIN_QUESTION_COUNT} and ${MAX_QUESTION_COUNT}.`
            });
        }

        if (!isGeminiConfigured()) {
            return res.status(503).json({
                error: "Gemini API key is not configured on the server.",
                fallbackRecommended: true
            });
        }

        const result = await analyzeStudyMaterial({
            subject: subject.trim(),
            chapter: typeof chapter === "string" ? chapter.trim() : "",
            topic: typeof topic === "string" ? topic.trim() : "",
            examTrack: typeof examTrack === "string" ? examTrack.trim() : "IMAT",
            notes: hasNotes ? notes : "",
            questionCount: parsedCount,
            attachment: hasAttachment ? attachment : null
        });

        return res.status(200).json({
            success: true,
            ...result
        });
    } catch (error) {
        if (error.message === "GEMINI_API_KEY_MISSING") {
            return res.status(503).json({
                error: "Gemini API key is not configured on the server.",
                fallbackRecommended: true
            });
        }

        if (
            error.message?.startsWith("Unsupported attachment") ||
            error.message?.includes("10 MB")
        ) {
            return res.status(400).json({
                error: error.message
            });
        }

        console.error("[GeminiController] Study analyze error:", error.message);
        return res.status(502).json({
            error: error.message || "Unable to analyze study material with Gemini.",
            fallbackRecommended: true
        });
    }
}

async function handleStudyFollowUp(req, res) {
    try {
        const {
            previousInteractionId,
            question,
            subject,
            chapter,
            examTrack,
            contextSummary
        } = req.body || {};

        if (typeof question !== "string" || !question.trim() || question.length > MAX_FOLLOWUP_CHARS) {
            return res.status(400).json({
                error: `Please provide a follow-up question (max ${MAX_FOLLOWUP_CHARS} characters).`
            });
        }

        if (!isGeminiConfigured()) {
            return res.status(503).json({
                error: "Gemini API key is not configured on the server.",
                fallbackRecommended: true
            });
        }

        const result = await askStudyFollowUp({
            previousInteractionId: typeof previousInteractionId === "string" ? previousInteractionId.trim() : undefined,
            question: question.trim(),
            subject: typeof subject === "string" && subject.trim() ? subject.trim() : "Medical Sciences",
            chapter: typeof chapter === "string" ? chapter.trim() : "",
            examTrack: typeof examTrack === "string" && examTrack.trim() ? examTrack.trim() : "IMAT",
            contextSummary: typeof contextSummary === "string" ? contextSummary.trim() : ""
        });

        return res.status(200).json({
            success: true,
            ...result
        });
    } catch (error) {
        if (error.message === "GEMINI_API_KEY_MISSING") {
            return res.status(503).json({
                error: "Gemini API key is not configured on the server.",
                fallbackRecommended: true
            });
        }

        console.error("[GeminiController] Follow-up error:", error.message);
        return res.status(502).json({
            error: error.message || "Unable to process follow-up question.",
            fallbackRecommended: true
        });
    }
}

async function handleStudyAudio(req, res) {
    try {
        const { scriptText, voice, style } = req.body || {};

        if (typeof scriptText !== "string" || !scriptText.trim()) {
            return res.status(400).json({
                error: "Please provide scriptText to synthesize audio."
            });
        }

        if (scriptText.length > MAX_TTS_CHARS * 2) {
            return res.status(400).json({
                error: `scriptText exceeds maximum allowed length.`
            });
        }

        if (!isGeminiConfigured()) {
            return res.status(503).json({
                error: "Gemini API key is not configured on the server.",
                fallbackRecommended: true
            });
        }

        const result = await generateStudyAudio({
            scriptText,
            voice: typeof voice === "string" ? voice.trim() : "Kore",
            style: typeof style === "string" ? style.trim() : undefined
        });

        return res.status(200).json({
            success: true,
            ...result
        });
    } catch (error) {
        if (error.message === "GEMINI_API_KEY_MISSING") {
            return res.status(503).json({
                error: "Gemini API key is not configured on the server.",
                fallbackRecommended: true
            });
        }

        console.error("[GeminiController] TTS error:", error.message);
        return res.status(502).json({
            error: error.message || "Unable to synthesize audio briefing.",
            fallbackRecommended: true
        });
    }
}

module.exports = {
    handleGeminiStatus,
    handleStudyAnalyze,
    handleStudyFollowUp,
    handleStudyAudio
};
