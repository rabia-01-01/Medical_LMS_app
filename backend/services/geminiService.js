const {
    GEMINI_STUDY_MODELS,
    GEMINI_TTS_MODELS,
    GEMINI_TTS_VOICES,
    ALLOWED_IMAGE_MIME_TYPES,
    ALLOWED_DOCUMENT_MIME_TYPES,
    SUPPORTED_EXAM_TRACKS,
    MAX_INLINE_ATTACHMENT_BYTES,
    MAX_NOTES_CHARS,
    MAX_TTS_CHARS,
    MIN_QUESTION_COUNT,
    MAX_QUESTION_COUNT,
    DEFAULT_QUESTION_COUNT
} = require("../config/geminiConfig");

let sdkLoader = () => import("@google/genai");

/**
 * Allows automated tests to inject a mock @google/genai module loader.
 */
function setSdkLoader(loaderFn) {
    sdkLoader = typeof loaderFn === "function" ? loaderFn : () => import("@google/genai");
}

function getGeminiApiKey() {
    return (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
}

function isGeminiConfigured() {
    return Boolean(getGeminiApiKey());
}

/**
 * Instantiates a GoogleGenAI SDK client.
 * TTS endpoints require apiVersion: "v1beta"; standard Interactions use stable v1 defaults.
 */
async function createGeminiClient({ apiVersion } = {}) {
    const apiKey = getGeminiApiKey();
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY_MISSING");
    }

    const { GoogleGenAI } = await sdkLoader();
    const options = apiVersion ? { apiKey, apiVersion } : { apiKey };
    return new GoogleGenAI(options);
}

/**
 * Strips any data URL prefix from base64 strings and estimates decoded byte length.
 */
function normalizeAttachment(attachment) {
    if (!attachment || typeof attachment !== "object") {
        return null;
    }

    const rawMime = typeof attachment.mimeType === "string"
        ? attachment.mimeType.trim().toLowerCase()
        : "";
    const rawData = typeof attachment.dataBase64 === "string"
        ? attachment.dataBase64.trim()
        : "";

    if (!rawMime || !rawData) {
        return null;
    }

    const isImage = ALLOWED_IMAGE_MIME_TYPES.has(rawMime);
    const isDocument = ALLOWED_DOCUMENT_MIME_TYPES.has(rawMime);
    if (!isImage && !isDocument) {
        throw new Error(`Unsupported attachment MIME type: ${rawMime}`);
    }

    const base64Clean = rawData.includes(",") ? rawData.split(",").pop().trim() : rawData;
    const estimatedBytes = Math.floor((base64Clean.length * 3) / 4);
    if (estimatedBytes <= 0 || estimatedBytes > MAX_INLINE_ATTACHMENT_BYTES) {
        throw new Error("Attachment exceeds the 10 MB inline processing limit.");
    }

    return {
        blockType: isImage ? "image" : "document",
        mimeType: rawMime,
        data: base64Clean,
        fileName: typeof attachment.fileName === "string" ? attachment.fileName.trim().slice(0, 120) : "study-material"
    };
}

function buildStudyAnalysisSchema(questionCount) {
    return {
        type: "object",
        properties: {
            title: {
                type: "string",
                description: "Concise medical study guide title grounded in the uploaded material or topic."
            },
            examRelevance: {
                type: "string",
                description: "Short exam relevance & expected yield summary for the target exam track."
            },
            clinicalSummary: {
                type: "string",
                description: "Clear structured explanation of the mechanisms, diagram findings, or clinical notes."
            },
            keyConcepts: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        term: { type: "string" },
                        explanation: { type: "string" }
                    },
                    required: ["term", "explanation"]
                }
            },
            highYieldPearls: {
                type: "array",
                items: { type: "string" }
            },
            commonTraps: {
                type: "array",
                items: { type: "string" }
            },
            mnemonics: {
                type: "array",
                items: { type: "string" }
            },
            audioScript: {
                type: "string",
                description: "90-140 word spoken revision briefing suitable for text-to-speech playback."
            },
            questions: {
                type: "array",
                description: `Exactly ${questionCount} multiple-choice questions with 5 options (A-E).`,
                items: {
                    type: "object",
                    properties: {
                        question: { type: "string" },
                        options: {
                            type: "array",
                            items: { type: "string" }
                        },
                        correctAnswer: {
                            type: "integer",
                            description: "Zero-based index (0 to 4) of the correct option."
                        },
                        explanation: { type: "string" }
                    },
                    required: ["question", "options", "correctAnswer", "explanation"]
                }
            }
        },
        required: [
            "title",
            "examRelevance",
            "clinicalSummary",
            "keyConcepts",
            "highYieldPearls",
            "commonTraps",
            "mnemonics",
            "audioScript",
            "questions"
        ]
    };
}

function buildFollowUpSchema() {
    return {
        type: "object",
        properties: {
            reply: {
                type: "string",
                description: "Clear, markdown-formatted medical explanation answering the student's follow-up."
            },
            followUps: {
                type: "array",
                items: { type: "string" },
                description: "2-3 concise follow-up study prompts."
            }
        },
        required: ["reply", "followUps"]
    };
}

function buildStudySystemInstruction({ examTrack, subject, chapter, topic }) {
    const safeExam = SUPPORTED_EXAM_TRACKS.has(examTrack) ? examTrack : "IMAT";
    return [
        `You are an expert Medical Entrance Professor specializing in ${safeExam} preparation (Biology, Chemistry, Physics, Maths, Logic, Clinical Sciences).`,
        `Current Curriculum Context — Subject: ${subject}; Chapter: ${chapter || "General"}; Topic: ${topic || "All topics"}.`,
        "Analyze any provided medical diagram, histology/ECG image, PDF study document, and/or student notes with strict scientific accuracy.",
        "If an image or document is supplied, ground keyConcepts, highYieldPearls, and questions directly in the visual structures, labels, pathways, equations, or clinical text present in that material.",
        "Every generated MCQ MUST have exactly 5 distinct options (A–E), a valid integer correctAnswer from 0 to 4, distributed answer indices across questions, and a rigorous clinical rationale.",
        "Keep audioScript natural and conversational without markdown symbols or asterisks so it reads cleanly when spoken aloud."
    ].join("\n");
}

function sanitizeStringArray(arr, maxItems = 8) {
    if (!Array.isArray(arr)) return [];
    return arr
        .filter((item) => typeof item === "string" && item.trim())
        .map((item) => item.trim())
        .slice(0, maxItems);
}

function normalizeStudyAnalysis(parsed, questionCount) {
    if (!parsed || typeof parsed !== "object") {
        throw new Error("Invalid analysis payload returned by Gemini.");
    }

    if (typeof parsed.clinicalSummary !== "string" || !parsed.clinicalSummary.trim()) {
        throw new Error("Missing clinicalSummary in Gemini response.");
    }

    if (!Array.isArray(parsed.questions) || parsed.questions.length < 1) {
        throw new Error("Missing practice questions in Gemini response.");
    }

    const normalizedQuestions = parsed.questions.slice(0, questionCount).map((q, idx) => {
        if (
            !q ||
            typeof q.question !== "string" ||
            !q.question.trim() ||
            !Array.isArray(q.options) ||
            q.options.length !== 5 ||
            !Number.isInteger(q.correctAnswer) ||
            q.correctAnswer < 0 ||
            q.correctAnswer > 4 ||
            typeof q.explanation !== "string"
        ) {
            throw new Error(`Generated question ${idx + 1} has an invalid 5-option MCQ schema.`);
        }

        const options = q.options.map((opt, optIdx) => {
            const letter = String.fromCharCode(65 + optIdx);
            const trimmed = String(opt || "").trim();
            if (
                trimmed.startsWith(`Option ${letter}`) ||
                trimmed.startsWith(`${letter}:`) ||
                trimmed.startsWith(`${letter}.`)
            ) {
                return trimmed;
            }
            return `Option ${letter}: ${trimmed}`;
        });

        return {
            id: idx + 1,
            question: q.question.trim(),
            options,
            correctAnswer: q.correctAnswer,
            marks: 4,
            negativeMarks: 1,
            explanation: q.explanation.trim()
        };
    });

    const keyConcepts = Array.isArray(parsed.keyConcepts)
        ? parsed.keyConcepts
              .filter((c) => c && typeof c.term === "string" && typeof c.explanation === "string")
              .map((c) => ({ term: c.term.trim(), explanation: c.explanation.trim() }))
              .slice(0, 8)
        : [];

    const fallbackScript = [
        parsed.title || "Medical Study Briefing",
        parsed.clinicalSummary.trim(),
        ...sanitizeStringArray(parsed.highYieldPearls, 3)
    ]
        .join(" ")
        .replace(/[*_`#]/g, "")
        .slice(0, MAX_TTS_CHARS);

    return {
        title: typeof parsed.title === "string" && parsed.title.trim()
            ? parsed.title.trim()
            : "Clinical Study Analysis",
        examRelevance: typeof parsed.examRelevance === "string" && parsed.examRelevance.trim()
            ? parsed.examRelevance.trim()
            : "High-Yield Medical Entrance Revision",
        clinicalSummary: parsed.clinicalSummary.trim(),
        keyConcepts,
        highYieldPearls: sanitizeStringArray(parsed.highYieldPearls, 6),
        commonTraps: sanitizeStringArray(parsed.commonTraps, 5),
        mnemonics: sanitizeStringArray(parsed.mnemonics, 4),
        audioScript: typeof parsed.audioScript === "string" && parsed.audioScript.trim()
            ? parsed.audioScript.replace(/[*_`#]/g, "").trim().slice(0, MAX_TTS_CHARS)
            : fallbackScript,
        questions: normalizedQuestions
    };
}

/**
 * Analyzes uploaded medical diagrams, PDFs, and/or clinical notes via Gemini Interactions API.
 */
async function analyzeStudyMaterial({
    subject,
    chapter,
    topic,
    examTrack = "IMAT",
    notes = "",
    questionCount = DEFAULT_QUESTION_COUNT,
    attachment = null
}) {
    const safeCount = Number.isInteger(questionCount)
        ? Math.max(MIN_QUESTION_COUNT, Math.min(MAX_QUESTION_COUNT, questionCount))
        : DEFAULT_QUESTION_COUNT;

    const normalizedAttachment = normalizeAttachment(attachment);
    const trimmedNotes = typeof notes === "string" ? notes.trim().slice(0, MAX_NOTES_CHARS) : "";

    if (!normalizedAttachment && !trimmedNotes) {
        throw new Error("Provide clinical notes or upload an image/PDF diagram to analyze.");
    }

    const client = await createGeminiClient();
    const systemInstruction = buildStudySystemInstruction({ examTrack, subject, chapter, topic });

    const promptLines = [
        `Create a high-yield ${examTrack} study breakdown and exactly ${safeCount} 5-option (A-E) MCQs (+4/-1 scoring).`,
        `Subject: ${subject}`,
        chapter ? `Chapter: ${chapter}` : null,
        topic ? `Topic: ${topic}` : null,
        normalizedAttachment ? `Attached Material (${normalizedAttachment.fileName}, ${normalizedAttachment.mimeType}): Inspect all visual labels, curves, structures, or text thoroughly.` : null,
        trimmedNotes ? `Student / Faculty Notes:\n${trimmedNotes}` : null
    ].filter(Boolean);

    const inputParts = [{ type: "text", text: promptLines.join("\n\n") }];
    if (normalizedAttachment) {
        inputParts.push({
            type: normalizedAttachment.blockType,
            data: normalizedAttachment.data,
            mime_type: normalizedAttachment.mimeType
        });
    }

    const responseSchema = buildStudyAnalysisSchema(safeCount);
    let lastError = null;

    for (const model of GEMINI_STUDY_MODELS) {
        try {
            const interaction = await client.interactions.create({
                model,
                system_instruction: systemInstruction,
                input: inputParts,
                response_format: {
                    type: "text",
                    mime_type: "application/json",
                    schema: responseSchema
                },
                store: true
            });

            const rawText = interaction?.output_text;
            if (!rawText || typeof rawText !== "string") {
                lastError = `Model ${model} returned an empty response.`;
                continue;
            }

            const parsed = JSON.parse(rawText);
            const analysis = normalizeStudyAnalysis(parsed, safeCount);

            return {
                analysis,
                interactionId: interaction.id || null,
                model,
                usage: interaction.usage || null
            };
        } catch (error) {
            if (error.message === "GEMINI_API_KEY_MISSING") {
                throw error;
            }
            lastError = error.message || `Gemini request failed for ${model}`;
            console.error(`[GeminiStudy] Model ${model} failed:`, lastError);
        }
    }

    throw new Error(lastError || "Unable to analyze study material with Gemini.");
}

/**
 * Answers stateful follow-up questions chained via Interactions API previous_interaction_id.
 */
async function askStudyFollowUp({
    previousInteractionId,
    question,
    subject = "Medical Sciences",
    chapter = "",
    examTrack = "IMAT",
    contextSummary = ""
}) {
    const cleanQuestion = typeof question === "string" ? question.trim() : "";
    if (!cleanQuestion) {
        throw new Error("Follow-up question cannot be empty.");
    }

    const client = await createGeminiClient();
    const systemInstruction = [
        `You are a concise, high-yield ${examTrack} medical tutor answering follow-up doubts on ${subject}${chapter ? ` (${chapter})` : ""}.`,
        "Use brief bullet points and **bold key terms**. Keep answers focused under 220 words unless explaining a multi-step mechanism.",
        "Return valid JSON with reply and 2-3 short followUps."
    ].join("\n");

    const responseSchema = buildFollowUpSchema();

    const invokeTurn = async (model, usePreviousId) => {
        const payload = {
            model,
            system_instruction: systemInstruction,
            input: usePreviousId
                ? cleanQuestion
                : `Study Context Summary:\n${contextSummary || `${subject} ${chapter}`}\n\nStudent Question: ${cleanQuestion}`,
            response_format: {
                type: "text",
                mime_type: "application/json",
                schema: responseSchema
            },
            store: true
        };

        if (usePreviousId && previousInteractionId) {
            payload.previous_interaction_id = previousInteractionId;
        }

        return client.interactions.create(payload);
    };

    let lastError = null;
    for (const model of GEMINI_STUDY_MODELS) {
        try {
            let interaction;
            if (previousInteractionId) {
                try {
                    interaction = await invokeTurn(model, true);
                } catch (chainErr) {
                    if (contextSummary) {
                        interaction = await invokeTurn(model, false);
                    } else {
                        throw chainErr;
                    }
                }
            } else {
                interaction = await invokeTurn(model, false);
            }

            const rawText = interaction?.output_text;
            if (!rawText) continue;

            try {
                const parsed = JSON.parse(rawText);
                if (typeof parsed.reply === "string" && parsed.reply.trim()) {
                    return {
                        reply: parsed.reply.trim(),
                        followUps: sanitizeStringArray(parsed.followUps, 3),
                        interactionId: interaction.id || null,
                        model
                    };
                }
            } catch {
                return {
                    reply: rawText.trim(),
                    followUps: [],
                    interactionId: interaction.id || null,
                    model
                };
            }
        } catch (error) {
            if (error.message === "GEMINI_API_KEY_MISSING") {
                throw error;
            }
            lastError = error.message;
        }
    }

    throw new Error(lastError || "Unable to complete follow-up question.");
}

/**
 * Generates a spoken WAV revision briefing using Gemini 3.8 Flash TTS (v1beta).
 */
async function generateStudyAudio({ scriptText, voice = "Kore", style }) {
    const cleanScript = typeof scriptText === "string"
        ? scriptText.replace(/[*_`#]/g, "").trim().slice(0, MAX_TTS_CHARS)
        : "";

    if (!cleanScript) {
        throw new Error("Audio briefing script text is required.");
    }

    const voiceConfig = GEMINI_TTS_VOICES[voice] || GEMINI_TTS_VOICES.Kore;
    const speechStyle = typeof style === "string" && style.trim()
        ? style.trim().slice(0, 160)
        : voiceConfig.style;

    const client = await createGeminiClient({ apiVersion: "v1beta" });
    let lastError = null;

    for (const model of GEMINI_TTS_MODELS) {
        try {
            const interaction = await client.interactions.create({
                model,
                input: [
                    {
                        type: "user_input",
                        content: [
                            {
                                type: "text",
                                text: cleanScript,
                                annotations: [
                                    {
                                        type: "speech_metadata",
                                        style: speechStyle
                                    }
                                ]
                            }
                        ]
                    }
                ],
                response_format: { type: "audio" },
                generation_config: {
                    speech_config: [{ voice: voiceConfig.id }]
                }
            });

            let audioOutput = interaction?.output_audio;
            if (!audioOutput?.data && Array.isArray(interaction?.steps)) {
                for (const step of interaction.steps) {
                    if (step?.type === "model_output" && Array.isArray(step.content)) {
                        const found = step.content.find((c) => c?.type === "audio" && c.data);
                        if (found) {
                            audioOutput = found;
                            break;
                        }
                    }
                }
            }

            if (audioOutput?.data) {
                return {
                    audioBase64: audioOutput.data,
                    mimeType: audioOutput.mime_type || "audio/wav",
                    voice: voiceConfig.id,
                    model
                };
            }

            lastError = `TTS model ${model} returned no audio output.`;
        } catch (error) {
            if (error.message === "GEMINI_API_KEY_MISSING") {
                throw error;
            }
            lastError = error.message || `Gemini TTS failed for ${model}`;
            console.error(`[GeminiTTS] Model ${model} failed:`, lastError);
        }
    }

    throw new Error(lastError || "Unable to synthesize study audio briefing.");
}

module.exports = {
    setSdkLoader,
    isGeminiConfigured,
    normalizeAttachment,
    normalizeStudyAnalysis,
    buildStudyAnalysisSchema,
    buildStudySystemInstruction,
    analyzeStudyMaterial,
    askStudyFollowUp,
    generateStudyAudio
};
