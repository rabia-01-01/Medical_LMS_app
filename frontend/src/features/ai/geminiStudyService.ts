import { getQuestionsFromBank, type GeneratedMCQ } from '../../data/imatQuestionBank';

export type ExamTrack = 'IMAT' | 'NEET-UG' | 'UCAT' | 'MCAT';

export interface StudyAttachment {
  fileName: string;
  mimeType: string;
  dataBase64: string;
  previewUrl?: string;
  sizeBytes?: number;
}

export interface KeyConceptItem {
  term: string;
  explanation: string;
}

export interface GeminiStudyAnalysis {
  title: string;
  examRelevance: string;
  clinicalSummary: string;
  keyConcepts: KeyConceptItem[];
  highYieldPearls: string[];
  commonTraps: string[];
  mnemonics: string[];
  audioScript: string;
  questions: GeneratedMCQ[];
}

export interface GeminiStudyResult {
  analysis: GeminiStudyAnalysis;
  interactionId: string | null;
  model: string;
  source: 'gemini' | 'offline-demo';
  fallbackReason?: string;
}

export interface GeminiStatusResponse {
  configured: boolean;
  models: {
    reasoning: string;
    reasoningFallbacks?: string[];
    tts: string;
  };
  voices: { id: string; label: string }[];
  capabilities: string[];
}

export interface GeminiFollowUpTurn {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  followUps?: string[];
  model?: string;
  source?: 'gemini' | 'offline-demo';
}

export const DEFAULT_GEMINI_VOICES: { id: string; label: string }[] = [
  { id: 'Kore', label: 'Kore (Firm & Clear)' },
  { id: 'Rasalgethi', label: 'Rasalgethi (Informative)' },
  { id: 'Sulafat', label: 'Sulafat (Warm Tutor)' },
  { id: 'Iapetus', label: 'Iapetus (Crisp & Focused)' },
];

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

function inferMimeType(file: File): string {
  if (file.type && file.type !== 'application/octet-stream') {
    return file.type.toLowerCase();
  }
  const name = file.name.toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.md')) return 'text/markdown';
  if (name.endsWith('.csv')) return 'text/csv';
  if (name.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  return 'text/plain';
}

/**
 * Reads a File into a base64 StudyAttachment ready for Gemini multimodal Interactions API.
 */
export function fileToStudyAttachment(file: File): Promise<StudyAttachment> {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_ATTACHMENT_BYTES) {
      reject(new Error('File exceeds the 10 MB inline analysis limit. Please select a smaller image or PDF.'));
      return;
    }

    const mimeType = inferMimeType(file);
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',').pop() || '' : result;
      if (!base64) {
        reject(new Error('Failed to encode file data.'));
        return;
      }
      resolve({
        fileName: file.name,
        mimeType,
        dataBase64: base64,
        previewUrl: mimeType.startsWith('image/') ? result : undefined,
        sizeBytes: file.size,
      });
    };
    reader.readAsDataURL(file);
  });
}

export async function fetchGeminiStatus(): Promise<GeminiStatusResponse> {
  const fallback: GeminiStatusResponse = {
    configured: false,
    models: {
      reasoning: 'gemini-4-hydrogen',
      tts: 'gemini-3.8-flash-tts',
    },
    voices: DEFAULT_GEMINI_VOICES,
    capabilities: [
      'multimodal-vision',
      'pdf-understanding',
      'structured-mcqs',
      'stateful-followup',
      'tts-audio-brief',
    ],
  };

  try {
    const res = await fetch('/api/gemini/status');
    if (!res.ok) return fallback;
    const data = await res.json();
    if (data && typeof data.configured === 'boolean') {
      return {
        ...fallback,
        ...data,
        voices: Array.isArray(data.voices) && data.voices.length > 0 ? data.voices : DEFAULT_GEMINI_VOICES,
      };
    }
  } catch {
    // Offline or backend unavailable -> graceful fallback
  }
  return fallback;
}

/**
 * Builds a syllabus-grounded offline study guide when GEMINI_API_KEY is unset or backend is unreachable.
 */
export function buildOfflineStudyAnalysis({
  subject,
  chapter,
  topic,
  examTrack,
  notes,
  questionCount,
  attachment,
}: {
  subject: string;
  chapter?: string;
  topic?: string;
  examTrack: ExamTrack;
  notes?: string;
  questionCount: number;
  attachment?: StudyAttachment | null;
}): GeminiStudyAnalysis {
  const safeChapter = chapter || `${subject} Core Foundations`;
  const safeTopic = topic || safeChapter;
  const bankQuestions = getQuestionsFromBank(subject, safeChapter, safeTopic, questionCount, false);
  const snippet = (notes || '').trim().slice(0, 220);

  const attachmentNote = attachment
    ? `Attached file "${attachment.fileName}" (${attachment.mimeType}) is staged for live Vision/PDF parsing once GEMINI_API_KEY is configured on the server.`
    : '';

  const clinicalSummary = [
    `Structured ${examTrack} study briefing for ${subject} — ${safeChapter}${topic ? ` (${topic})` : ''}.`,
    snippet ? `Notes focus: "${snippet}${notes && notes.trim().length > 220 ? '...' : ''}".` : '',
    attachmentNote,
    `Prioritize causal physiological mechanisms, quantitative equations, and differential comparisons across 5-choice (+4 / -1) questions.`,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    title: `${examTrack} Study Brief: ${subject} • ${safeChapter}`,
    examRelevance: `High-Yield ${examTrack} Blueprint (+4 / -1 MCQ Readiness)`,
    clinicalSummary,
    keyConcepts: [
      {
        term: `${safeChapter} Core Mechanism`,
        explanation: `Trace the rate-limiting step, structural determinants, and upstream/downstream physiological regulation in ${subject}.`,
      },
      {
        term: 'Quantitative & Diagnostic Parameters',
        explanation: 'Verify units, normal physiological ranges, and directional shifts under compensatory or pathological conditions.',
      },
      {
        term: 'Option Elimination Strategy',
        explanation: 'Under +4 / -1 negative marking, eliminate extreme absolute qualifiers and verify boundary conditions before committing.',
      },
    ],
    highYieldPearls: [
      `Master the primary regulatory checkpoints in ${safeTopic} before attempting timed drills.`,
      'Cross-link visual diagrams (axes, membranes, vectors, reaction arrows) with clinical pathology.',
      'Revisit missed items within 24 hours to strengthen active recall retention.',
    ],
    commonTraps: [
      'Confusing causal direction (primary stimulus vs secondary homeostatic compensation).',
      'Overlooking SI unit conversions or stoichiometric coefficients in multi-step calculations.',
    ],
    mnemonics: [
      'STOP-CHECK: State the normal baseline, Track the perturbation, Observe the compensation, Pick the best mechanistic match.',
    ],
    audioScript: `Welcome to your ${examTrack} revision briefing on ${subject}, focusing on ${safeChapter}. Keep three essentials in mind: first, anchor every concept to its primary regulatory mechanism; second, watch out for reversed cause-and-effect distractors in five-option questions; and third, test yourself with the timed practice drill right after this review.`,
    questions: bankQuestions,
  };
}

export async function analyzeWithGeminiStudio({
  subject,
  chapter,
  topic,
  examTrack,
  notes,
  questionCount,
  attachment,
  signal,
}: {
  subject: string;
  chapter?: string;
  topic?: string;
  examTrack: ExamTrack;
  notes?: string;
  questionCount: number;
  attachment?: StudyAttachment | null;
  signal?: AbortSignal;
}): Promise<GeminiStudyResult> {
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (isOnline) {
    try {
      const response = await fetch('/api/gemini/study-analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          subject,
          chapter,
          topic,
          examTrack,
          notes,
          questionCount,
          attachment: attachment
            ? {
                fileName: attachment.fileName,
                mimeType: attachment.mimeType,
                dataBase64: attachment.dataBase64,
              }
            : null,
        }),
      });

      const data = await response.json().catch(() => null);
      if (response.ok && data?.success && data.analysis) {
        return {
          analysis: data.analysis,
          interactionId: data.interactionId || null,
          model: data.model || 'gemini-4-hydrogen',
          source: 'gemini',
        };
      }

      if (response.status >= 400 && response.status < 500 && !data?.fallbackRecommended) {
        throw new Error(data?.error || `Request rejected (HTTP ${response.status}).`);
      }

      const fallback = buildOfflineStudyAnalysis({
        subject,
        chapter,
        topic,
        examTrack,
        notes,
        questionCount,
        attachment,
      });

      return {
        analysis: fallback,
        interactionId: null,
        model: 'offline-syllabus-demo',
        source: 'offline-demo',
        fallbackReason: data?.error || 'Gemini API key not configured on server; showing offline syllabus mode.',
      };
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      if (err?.message && !err.message.includes('Failed to fetch') && !err.message.includes('NetworkError')) {
        throw err;
      }
    }
  }

  return {
    analysis: buildOfflineStudyAnalysis({
      subject,
      chapter,
      topic,
      examTrack,
      notes,
      questionCount,
      attachment,
    }),
    interactionId: null,
    model: 'offline-syllabus-demo',
    source: 'offline-demo',
    fallbackReason: 'Offline or backend unavailable; showing syllabus demo mode.',
  };
}

export async function askGeminiStudyFollowUp({
  previousInteractionId,
  question,
  subject,
  chapter,
  examTrack,
  contextSummary,
}: {
  previousInteractionId: string | null;
  question: string;
  subject: string;
  chapter?: string;
  examTrack: ExamTrack;
  contextSummary: string;
}): Promise<{
  reply: string;
  followUps: string[];
  interactionId: string | null;
  model: string;
  source: 'gemini' | 'offline-demo';
}> {
  try {
    const response = await fetch('/api/gemini/study-followup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        previousInteractionId,
        question,
        subject,
        chapter,
        examTrack,
        contextSummary,
      }),
    });

    const data = await response.json().catch(() => null);
    if (response.ok && data?.success && data.reply) {
      return {
        reply: data.reply,
        followUps: Array.isArray(data.followUps) ? data.followUps : [],
        interactionId: data.interactionId || previousInteractionId,
        model: data.model || 'gemini-4-hydrogen',
        source: 'gemini',
      };
    }
  } catch {
    // Fall through to offline reply
  }

  return {
    reply: `**${subject} Study Note:** Regarding "${question}", anchor your reasoning to the core mechanism in **${chapter || subject}** and contrast the primary stimulus against compensatory responses. Configure \`GEMINI_API_KEY\` on the server for live multi-turn diagram Q&A via Gemini Interactions API.`,
    followUps: [
      'Give me a memory mnemonic for this topic',
      'What is the most common exam distractor here?',
    ],
    interactionId: previousInteractionId,
    model: 'offline-syllabus-demo',
    source: 'offline-demo',
  };
}

export async function generateGeminiStudyAudio({
  scriptText,
  voice,
}: {
  scriptText: string;
  voice: string;
}): Promise<{
  audioUrl: string | null;
  mimeType: string;
  voice: string;
  model: string;
  source: 'gemini-tts' | 'browser-speech';
}> {
  try {
    const response = await fetch('/api/gemini/study-audio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scriptText, voice }),
    });

    const data = await response.json().catch(() => null);
    if (response.ok && data?.success && typeof data.audioBase64 === 'string') {
      const mimeType = data.mimeType || 'audio/wav';
      const byteCharacters = atob(data.audioBase64);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const blob = new Blob([new Uint8Array(byteNumbers)], { type: mimeType });
      const audioUrl = URL.createObjectURL(blob);
      return {
        audioUrl,
        mimeType,
        voice: data.voice || voice,
        model: data.model || 'gemini-3.8-flash-tts',
        source: 'gemini-tts',
      };
    }
  } catch {
    // Fall through to browser speech preview fallback
  }

  return {
    audioUrl: null,
    mimeType: 'audio/wav',
    voice,
    model: 'web-speech-fallback',
    source: 'browser-speech',
  };
}
