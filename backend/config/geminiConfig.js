/**
 * Gemini API Configuration for Multimodal Medical Study Studio
 * Uses current Gemini Interactions API models and TTS voices.
 */

const GEMINI_STUDY_MODELS = [
    "gemini-4-hydrogen",
    "gemini-4-argon",
    "gemini-3.5-flash-lite"
];

const GEMINI_TTS_MODELS = [
    "gemini-3.8-flash-tts",
    "gemini-3.8-flash-lite-tts"
];

const GEMINI_TTS_VOICES = {
    Kore: {
        id: "Kore",
        label: "Kore (Firm & Clear)",
        style: "clear, confident, well-paced medical professor explaining high-yield concepts"
    },
    Rasalgethi: {
        id: "Rasalgethi",
        label: "Rasalgethi (Informative)",
        style: "informative, structured academic lecturer summarizing clinical pearls"
    },
    Sulafat: {
        id: "Sulafat",
        label: "Sulafat (Warm Tutor)",
        style: "warm, encouraging medical study tutor guiding exam revision"
    },
    Iapetus: {
        id: "Iapetus",
        label: "Iapetus (Crisp & Focused)",
        style: "crisp, focused rapid-revision narrator emphasizing exam keywords"
    }
};

const ALLOWED_IMAGE_MIME_TYPES = new Set([
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/gif"
]);

const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
    "application/pdf",
    "text/plain",
    "text/markdown",
    "text/csv",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
]);

const SUPPORTED_EXAM_TRACKS = new Set([
    "IMAT",
    "NEET-UG",
    "UCAT",
    "MCAT"
]);

module.exports = {
    GEMINI_STUDY_MODELS,
    GEMINI_TTS_MODELS,
    GEMINI_TTS_VOICES,
    ALLOWED_IMAGE_MIME_TYPES,
    ALLOWED_DOCUMENT_MIME_TYPES,
    SUPPORTED_EXAM_TRACKS,
    MAX_INLINE_ATTACHMENT_BYTES: 10 * 1024 * 1024,
    MAX_NOTES_CHARS: 12000,
    MAX_FOLLOWUP_CHARS: 1500,
    MAX_TTS_CHARS: 2200,
    MIN_QUESTION_COUNT: 1,
    MAX_QUESTION_COUNT: 10,
    DEFAULT_QUESTION_COUNT: 5
};
