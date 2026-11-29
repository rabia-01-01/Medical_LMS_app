import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Header, RateLimitAlert, AccessRestrictedScreen } from './Navigation';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useCurriculum } from '../features/curriculum';
import { useRbac } from '../hooks/useRbac';
import { useRateLimitGuard } from '../hooks/useRateLimitGuard';
import { parseFormattedBlocks, type FormattedRun } from '../features/ai/chatbotAdvisor';
import {
  type ExamTrack,
  type StudyAttachment,
  type GeminiStudyResult,
  type GeminiFollowUpTurn,
  type GeminiStatusResponse,
  DEFAULT_GEMINI_VOICES,
  fileToStudyAttachment,
  fetchGeminiStatus,
  analyzeWithGeminiStudio,
  askGeminiStudyFollowUp,
  generateGeminiStudyAudio,
} from '../features/ai/geminiStudyService';

export interface GeminiStudyInitialContext {
  subject?: string;
  chapter?: string;
  topic?: string;
  examTrack?: ExamTrack;
  title?: string;
  notes?: string;
  attachment?: StudyAttachment | null;
}

const SAMPLE_MEDICAL_PROMPTS: {
  label: string;
  subjectHint: string;
  notes: string;
}[] = [
  {
    label: 'Cardiac Action Potential',
    subjectHint: 'Biology',
    notes:
      'Compare ventricular myocyte action potential phases (0-4) with SA nodal pacemaker potential. Focus on fast Na+, L-type Ca2+, and delayed K+ channels, plus ECG PR/QRS/QT correlations.',
  },
  {
    label: 'Nephron & RAAS Axis',
    subjectHint: 'Biology',
    notes:
      'Explain countercurrent multiplication in the Loop of Henle, macula densa tubuloglomerular feedback, renin release, aldosterone Na+/K+ exchange, and ADH aquaporin-2 insertion.',
  },
  {
    label: 'Acid-Base & Buffers',
    subjectHint: 'Chemistry',
    notes:
      'Analyze Henderson-Hasselbalch blood bicarbonate buffer equilibrium (pH = 6.1 + log([HCO3-]/0.03*PaCO2)), anion gap calculation, and respiratory vs metabolic compensation.',
  },
];

function RenderMarkdownRuns({ runs }: { runs: FormattedRun[] }) {
  return (
    <>
      {runs.map((run, idx) => {
        if (run.bold) {
          return (
            <strong key={idx} className="font-bold text-slate-900">
              {run.text}
            </strong>
          );
        }
        if (run.code) {
          return (
            <code
              key={idx}
              className="px-1 py-0.2 mx-0.5 rounded bg-slate-100 text-teal-800 font-mono text-[10px] border border-slate-200"
            >
              {run.text}
            </code>
          );
        }
        return <React.Fragment key={idx}>{run.text}</React.Fragment>;
      })}
    </>
  );
}

function FormattedStudyReply({ text }: { text: string }) {
  const blocks = useMemo(() => parseFormattedBlocks(text), [text]);
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-slate-800">
      {blocks.map((block, i) => {
        if (block.type === 'heading') {
          return (
            <p key={i} className="font-bold text-slate-900 text-xs pt-0.5">
              <RenderMarkdownRuns runs={block.runs} />
            </p>
          );
        }
        if (block.type === 'bullet') {
          return (
            <div key={i} className="flex items-start gap-1.5 pl-0.5">
              <span className="text-teal-600 font-bold mt-0.5 text-[10px]">•</span>
              <span className="flex-1">
                <RenderMarkdownRuns runs={block.runs} />
              </span>
            </div>
          );
        }
        if (block.type === 'numbered') {
          return (
            <div key={i} className="flex items-start gap-1.5 pl-0.5">
              <span className="text-teal-700 font-bold text-[10px] min-w-[14px]">{block.index}.</span>
              <span className="flex-1">
                <RenderMarkdownRuns runs={block.runs} />
              </span>
            </div>
          );
        }
        return (
          <p key={i}>
            <RenderMarkdownRuns runs={block.runs} />
          </p>
        );
      })}
    </div>
  );
}

export function GeminiStudyStudio({
  onBack,
  onNavigate,
  initialContext,
}: {
  onBack?: () => void;
  onNavigate?: (screen: string, data?: any) => void;
  initialContext?: GeminiStudyInitialContext | null;
}) {
  const { user } = useAuth();
  const { addQuiz, cohortBatches } = useData();
  const { curriculum } = useCurriculum();
  const rbac = useRbac();
  const rateLimit = useRateLimitGuard('ai:gemini_studio');

  const canUseStudio = rbac.can('ai:gemini_studio');
  const canPublishQuiz = rbac.can('ai:mcq_generate');
  const canTakeQuiz = rbac.can('quizzes:take');

  const [status, setStatus] = useState<GeminiStatusResponse | null>(null);
  const [examTrack, setExamTrack] = useState<ExamTrack>(initialContext?.examTrack || 'IMAT');

  const initialSubject = useMemo(() => {
    if (initialContext?.subject) {
      const matched = curriculum.find(
        (s) =>
          s.name.toLowerCase() === initialContext.subject!.toLowerCase() ||
          s.id === initialContext.subject ||
          s.code.toLowerCase() === initialContext.subject!.toLowerCase()
      );
      if (matched) return matched.id;
    }
    return curriculum[0]?.id || 'subj-biology';
  }, [curriculum, initialContext?.subject]);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(initialSubject);
  const activeSubject = useMemo(
    () => curriculum.find((s) => s.id === selectedSubjectId) || curriculum[0],
    [curriculum, selectedSubjectId]
  );
  const chapters = activeSubject?.chapters || [];

  const [selectedChapterId, setSelectedChapterId] = useState<string>(() => {
    if (initialContext?.chapter && chapters.length > 0) {
      const m = chapters.find((c) => c.name.toLowerCase().includes(initialContext.chapter!.toLowerCase()));
      if (m) return m.id;
    }
    return chapters[0]?.id || '';
  });

  useEffect(() => {
    if (chapters.length > 0 && !chapters.some((c) => c.id === selectedChapterId)) {
      setSelectedChapterId(chapters[0].id);
    }
  }, [chapters, selectedChapterId]);

  const activeChapter = useMemo(
    () => chapters.find((c) => c.id === selectedChapterId) || chapters[0],
    [chapters, selectedChapterId]
  );

  const [questionCount, setQuestionCount] = useState<number>(5);
  const [notes, setNotes] = useState<string>(initialContext?.notes || '');
  const [attachment, setAttachment] = useState<StudyAttachment | null>(initialContext?.attachment || null);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<GeminiStudyResult | null>(null);
  const [activeTab, setActiveTab] = useState<'guide' | 'quiz' | 'tutor'>('guide');

  // Inline MCQ Practice state
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});

  // Faculty/Admin quiz publish state
  const [targetBatch, setTargetBatch] = useState<string>(cohortBatches?.[0]?.name || 'All');
  const [publishedSuccess, setPublishedSuccess] = useState(false);

  // Stateful Follow-up Tutor state
  const [followUpTurns, setFollowUpTurns] = useState<GeminiFollowUpTurn[]>([]);
  const [followUpInput, setFollowUpInput] = useState('');
  const [sendingFollowUp, setSendingFollowUp] = useState(false);
  const [latestInteractionId, setLatestInteractionId] = useState<string | null>(null);

  // Gemini 3.8 TTS Audio Revision Brief state
  const [selectedVoice, setSelectedVoice] = useState<string>('Kore');
  const [generatingAudio, setGeneratingAudio] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioMeta, setAudioMeta] = useState<{ model: string; voice: string; source: string } | null>(null);
  const [isSpeakingLocal, setIsSpeakingLocal] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetchGeminiStatus().then(setStatus);
  }, []);

  useEffect(() => {
    return () => {
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [audioUrl]);

  if (!canUseStudio) {
    return (
      <AccessRestrictedScreen
        moduleName="Gemini Multimodal Study Studio"
        onBack={onBack}
        message="Gemini Study Studio is enabled for active Students, Faculty, and Administrators."
      />
    );
  }

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const staged = await fileToStudyAttachment(file);
      setAttachment(staged);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to read selected file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleAnalyze = async () => {
    setErrorMsg(null);
    if (!notes.trim() && !attachment) {
      setErrorMsg('Upload a diagram/PDF or enter clinical notes first.');
      return;
    }

    const quota = rateLimit.tryConsume();
    if (!quota.allowed) {
      setErrorMsg(quota.message);
      return;
    }

    setAnalyzing(true);
    setPublishedSuccess(false);
    setSelectedAnswers({});
    setFollowUpTurns([]);
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
      setAudioMeta(null);
    }

    try {
      const res = await analyzeWithGeminiStudio({
        subject: activeSubject?.name || 'Biology',
        chapter: activeChapter?.name || '',
        topic: initialContext?.topic || '',
        examTrack,
        notes,
        questionCount,
        attachment,
      });

      setResult(res);
      setLatestInteractionId(res.interactionId);
      setActiveTab('guide');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to complete Gemini analysis.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleGenerateAudio = async () => {
    if (!result?.analysis?.audioScript) return;
    setGeneratingAudio(true);
    setErrorMsg(null);

    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
    }

    try {
      const audioRes = await generateGeminiStudyAudio({
        scriptText: result.analysis.audioScript,
        voice: selectedVoice,
      });

      if (audioRes.audioUrl) {
        setAudioUrl(audioRes.audioUrl);
        setAudioMeta({
          model: audioRes.model,
          voice: audioRes.voice,
          source: 'Gemini 3.8 Flash TTS',
        });
      } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(result.analysis.audioScript);
        utterance.rate = 0.98;
        utterance.onend = () => setIsSpeakingLocal(false);
        utterance.onerror = () => setIsSpeakingLocal(false);
        setIsSpeakingLocal(true);
        window.speechSynthesis.speak(utterance);
        setAudioMeta({
          model: audioRes.model,
          voice: selectedVoice,
          source: 'Browser Speech Preview (Set GEMINI_API_KEY for Gemini 3.8 TTS)',
        });
      } else {
        setErrorMsg('Audio synthesis requires GEMINI_API_KEY on the server or browser speech support.');
      }
    } finally {
      setGeneratingAudio(false);
    }
  };

  const handleStopLocalSpeech = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeakingLocal(false);
  };

  const handleSendFollowUp = async (promptText?: string) => {
    const q = (promptText !== undefined ? promptText : followUpInput).trim();
    if (!q || sendingFollowUp || !result) return;

    const userTurn: GeminiFollowUpTurn = {
      id: `fu-u-${Date.now()}`,
      sender: 'user',
      text: q,
    };
    setFollowUpTurns((prev) => [...prev, userTurn]);
    if (promptText === undefined) setFollowUpInput('');
    setSendingFollowUp(true);

    try {
      const res = await askGeminiStudyFollowUp({
        previousInteractionId: latestInteractionId,
        question: q,
        subject: activeSubject?.name || 'Medical Sciences',
        chapter: activeChapter?.name || '',
        examTrack,
        contextSummary: `${result.analysis.title}\n${result.analysis.clinicalSummary}`,
      });

      setLatestInteractionId(res.interactionId);
      setFollowUpTurns((prev) => [
        ...prev,
        {
          id: `fu-ai-${Date.now()}`,
          sender: 'ai',
          text: res.reply,
          followUps: res.followUps,
          model: res.model,
          source: res.source,
        },
      ]);
    } finally {
      setSendingFollowUp(false);
    }
  };

  const handleLaunchTimedExam = () => {
    if (!result || !onNavigate) return;
    const questions = result.analysis.questions.map((q) => ({
      ...q,
      imageUrl: attachment?.previewUrl || q.imageUrl,
    }));

    onNavigate('active-quiz', {
      id: `gemini-drill-${Date.now()}`,
      title: result.analysis.title,
      subject: activeSubject?.name || 'Biology',
      courseId: activeSubject?.id || 'subj-biology',
      duration: Math.max(5, questions.length * 2),
      marks: questions.length * 4,
      negativeMarking: 1,
      status: 'active',
      createdByName: 'Gemini Multimodal Study Studio',
      questions,
    });
  };

  const handlePublishQuizToBank = () => {
    if (!result || !canPublishQuiz || !activeSubject) return;
    const questions = result.analysis.questions.map((q) => ({
      ...q,
      imageUrl: attachment?.previewUrl || q.imageUrl,
    }));

    addQuiz({
      title: result.analysis.title,
      subject: activeSubject.name,
      courseId: activeSubject.id,
      questions,
      duration: Math.max(10, questions.length * 2),
      marks: questions.length * 4,
      negativeMarking: 1,
      status: 'active',
      createdById: user?.id || 'faculty',
      createdByName: `${user?.name || 'Faculty'} (Gemini Studio)`,
      startDate: new Date().toISOString().split('T')[0],
      endDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
      batch: targetBatch,
    });
    setPublishedSuccess(true);
  };

  const inlineScore = useMemo(() => {
    if (!result) return { attempted: 0, correct: 0, netMarks: 0 };
    let attempted = 0;
    let correct = 0;
    let netMarks = 0;
    result.analysis.questions.forEach((q, idx) => {
      const picked = selectedAnswers[idx];
      if (picked !== undefined) {
        attempted++;
        if (picked === q.correctAnswer) {
          correct++;
          netMarks += 4;
        } else {
          netMarks -= 1;
        }
      }
    });
    return { attempted, correct, netMarks };
  }, [result, selectedAnswers]);

  const voices = status?.voices || DEFAULT_GEMINI_VOICES;

  return (
    <div className="pb-20 bg-slate-50 min-h-full">
      <Header
        title="Gemini Study Studio"
        subtitle="Multimodal Vision, PDF & Audio Tutor"
        showBack={Boolean(onBack)}
        onBack={onBack}
      />

      <div className="p-4 space-y-4">
        {/* Engine Status Strip */}
        <div
          className={`rounded-2xl p-3 border shadow-2xs flex items-center justify-between gap-2 ${
            status?.configured
              ? 'bg-gradient-to-r from-teal-900 via-teal-800 to-[#0f2b46] text-white border-teal-500/30'
              : 'bg-gradient-to-r from-slate-800 via-slate-900 to-[#0f2b46] text-white border-slate-700'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center text-teal-300 shrink-0">
              <i className="fas fa-sparkles text-sm" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold truncate">
                  {status?.configured ? 'Gemini 4 Hydrogen Active' : 'Gemini Studio (Demo Mode)'}
                </span>
                <span
                  className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full ${
                    status?.configured
                      ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/30'
                      : 'bg-amber-400/20 text-amber-200 border border-amber-400/30'
                  }`}
                >
                  {status?.configured ? 'Vision • PDF • TTS' : 'Add GEMINI_API_KEY'}
                </span>
              </div>
              <p className="text-[10px] text-slate-300 truncate mt-0.5">
                Analyze anatomy diagrams, ECGs, PDFs & notes into drills + audio briefs
              </p>
            </div>
          </div>
          <span className="text-[9px] font-bold bg-white/10 px-2 py-1 rounded-lg shrink-0 text-teal-200">
            {rateLimit.remaining}/{rateLimit.limit}
          </span>
        </div>

        {/* Input & Multimodal Configuration Card */}
        <div className="card mb-0 p-3.5 space-y-3 border border-slate-200 shadow-xs">
          {/* Exam Track Selector */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-700">Target Exam</span>
            <div className="flex gap-1">
              {(['IMAT', 'NEET-UG', 'UCAT', 'MCAT'] as ExamTrack[]).map((track) => (
                <button
                  key={track}
                  type="button"
                  onClick={() => setExamTrack(track)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                    examTrack === track
                      ? 'bg-teal-600 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {track}
                </button>
              ))}
            </div>
          </div>

          {/* Subject & Chapter */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="gemini-subject" className="text-[10px] font-bold text-slate-600 block mb-1">
                Subject
              </label>
              <select
                id="gemini-subject"
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
              >
                {curriculum.map((subj) => (
                  <option key={subj.id} value={subj.id}>
                    {subj.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="gemini-chapter" className="text-[10px] font-bold text-slate-600 block mb-1">
                Chapter
              </label>
              <select
                id="gemini-chapter"
                value={selectedChapterId}
                onChange={(e) => setSelectedChapterId(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
              >
                {chapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Multimodal Upload Area */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-bold text-slate-600">
                Diagram Image or Study PDF (Optional, max 10 MB)
              </span>
              {attachment && (
                <button
                  type="button"
                  onClick={() => setAttachment(null)}
                  className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.md,.csv,.docx"
              onChange={handleFileSelected}
              className="hidden"
            />

            {!attachment ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-3 px-3 border-2 border-dashed border-teal-200 hover:border-teal-400 bg-teal-50/40 hover:bg-teal-50 rounded-xl text-center transition cursor-pointer"
              >
                <i className="fas fa-cloud-upload-alt text-teal-600 text-base mb-1 block" />
                <p className="text-xs font-bold text-teal-900">
                  Upload Diagram, ECG, Notes Photo or PDF
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  PNG, JPG, WEBP, PDF, DOCX or Markdown
                </p>
              </button>
            ) : (
              <div className="p-2.5 bg-teal-50/60 border border-teal-200 rounded-xl flex items-center gap-3">
                {attachment.previewUrl ? (
                  <img
                    src={attachment.previewUrl}
                    alt={attachment.fileName}
                    className="w-12 h-12 rounded-lg object-cover border border-teal-200 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-red-50 border border-red-200 text-red-600 flex items-center justify-center shrink-0">
                    <i className="fas fa-file-pdf text-lg" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-800 truncate">{attachment.fileName}</p>
                  <p className="text-[10px] text-teal-700">
                    {attachment.mimeType}
                    {attachment.sizeBytes ? ` • ${Math.max(1, Math.round(attachment.sizeBytes / 1024))} KB` : ''}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Sample Medical Prompt Pills */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {SAMPLE_MEDICAL_PROMPTS.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => {
                  const matchedSubj = curriculum.find((s) =>
                    s.name.toLowerCase().includes(sample.subjectHint.toLowerCase())
                  );
                  if (matchedSubj) setSelectedSubjectId(matchedSubj.id);
                  setNotes(sample.notes);
                }}
                className="shrink-0 text-[10px] font-semibold bg-slate-100 hover:bg-teal-50 text-slate-700 hover:text-teal-800 px-2.5 py-1 rounded-full border border-slate-200 transition cursor-pointer"
              >
                <i className="fas fa-bolt text-teal-600 text-[9px] mr-1" />
                {sample.label}
              </button>
            ))}
          </div>

          {/* Clinical Notes Input */}
          <div>
            <label htmlFor="gemini-notes" className="text-[10px] font-bold text-slate-600 block mb-1">
              Clinical Notes, Mechanism or Question Focus
            </label>
            <textarea
              id="gemini-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Paste lecture notes, ask Gemini to analyze your uploaded diagram/PDF, or specify a difficult medical concept..."
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          {/* Practice Question Count */}
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-700">Practice MCQs (+4 / -1)</span>
            <div className="flex gap-1.5">
              {[3, 5, 8].map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setQuestionCount(cnt)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                    questionCount === cnt
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {cnt} Qs
                </button>
              ))}
            </div>
          </div>

          <RateLimitAlert
            message={rateLimit.limitError}
            retryAfterSeconds={rateLimit.retryAfterSeconds}
            policyLabel={rateLimit.policyLabel}
          />

          {errorMsg && (
            <div role="alert" className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2">
              <i className="fas fa-exclamation-circle mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="button"
            disabled={analyzing || rateLimit.isBlocked}
            onClick={handleAnalyze}
            className="w-full py-2.5 bg-gradient-to-r from-teal-600 to-indigo-600 hover:from-teal-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold shadow transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {analyzing ? (
              <>
                <i className="fas fa-spinner fa-spin" />
                <span>Analyzing with Gemini 4 Hydrogen...</span>
              </>
            ) : (
              <>
                <i className="fas fa-wand-magic-sparkles" />
                <span>Analyze & Generate Study Kit</span>
              </>
            )}
          </button>
        </div>

        {/* Results Section */}
        {result && (
          <div className="space-y-3 animate-fade-in">
            {result.fallbackReason && (
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex items-start gap-2">
                <i className="fas fa-info-circle text-amber-600 mt-0.5" />
                <span>{result.fallbackReason}</span>
              </div>
            )}

            {/* Sub-Tabs */}
            <div className="flex bg-slate-200/70 p-1 rounded-xl gap-1">
              {[
                { id: 'guide' as const, label: 'Study Guide', icon: 'fa-book-medical' },
                { id: 'quiz' as const, label: `MCQs (${result.analysis.questions.length})`, icon: 'fa-clipboard-check' },
                { id: 'tutor' as const, label: 'Follow-Up', icon: 'fa-comments' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-white text-teal-800 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-800'
                  }`}
                >
                  <i className={`fas ${tab.icon} text-[10px]`} />
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            {/* TAB 1: STRUCTURED STUDY GUIDE & TTS AUDIO */}
            {activeTab === 'guide' && (
              <div className="space-y-3">
                <div className="card mb-0 p-3.5 space-y-2.5 border border-slate-200">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900 leading-snug">
                      {result.analysis.title}
                    </h3>
                    <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200 shrink-0">
                      {result.source === 'gemini' ? result.model : 'Offline Demo'}
                    </span>
                  </div>

                  <p className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-100 inline-block">
                    {result.analysis.examRelevance}
                  </p>

                  <p className="text-xs text-slate-700 leading-relaxed">
                    {result.analysis.clinicalSummary}
                  </p>
                </div>

                {/* Gemini 3.8 Flash TTS Audio Revision Brief Card */}
                <div className="card mb-0 p-3.5 bg-gradient-to-br from-slate-900 to-[#0f2b46] text-white space-y-2.5 border border-teal-500/30">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-8 h-8 rounded-lg bg-teal-400/20 text-teal-300 flex items-center justify-center text-xs">
                        <i className="fas fa-headphones" />
                      </span>
                      <div>
                        <p className="text-xs font-bold">Audio Revision Briefing</p>
                        <p className="text-[10px] text-teal-200">Powered by Gemini 3.8 Flash TTS</p>
                      </div>
                    </div>

                    <select
                      aria-label="TTS voice"
                      value={selectedVoice}
                      onChange={(e) => setSelectedVoice(e.target.value)}
                      className="bg-white/10 border border-white/20 text-white text-[10px] font-semibold rounded-lg px-2 py-1 focus:outline-none"
                    >
                      {voices.map((v) => (
                        <option key={v.id} value={v.id} className="text-slate-900">
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={generatingAudio}
                      onClick={handleGenerateAudio}
                      className="flex-1 py-2 bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-xs rounded-xl transition flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {generatingAudio ? (
                        <>
                          <i className="fas fa-spinner fa-spin" />
                          <span>Synthesizing Audio...</span>
                        </>
                      ) : (
                        <>
                          <i className="fas fa-play-circle" />
                          <span>Listen to High-Yield Audio Brief</span>
                        </>
                      )}
                    </button>

                    {isSpeakingLocal && (
                      <button
                        type="button"
                        onClick={handleStopLocalSpeech}
                        className="px-3 py-2 bg-rose-500 text-white rounded-xl text-xs font-bold cursor-pointer"
                      >
                        Stop
                      </button>
                    )}
                  </div>

                  {audioUrl && (
                    <div className="space-y-1.5 pt-1">
                      <audio controls src={audioUrl} className="w-full h-9" />
                      {canPublishQuiz && (
                        <a
                          href={audioUrl}
                          download={`${result.analysis.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.wav`}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-teal-300 hover:underline"
                        >
                          <i className="fas fa-download" /> Download WAV Briefing
                        </a>
                      )}
                    </div>
                  )}

                  {audioMeta && (
                    <p className="text-[10px] text-teal-200/90">
                      {audioMeta.source} • Voice: {audioMeta.voice}
                    </p>
                  )}
                </div>

                {/* Key Concepts */}
                {result.analysis.keyConcepts.length > 0 && (
                  <div className="card mb-0 p-3.5 space-y-2 border border-slate-200">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <i className="fas fa-microscope text-teal-600" />
                      Core Mechanisms & Concepts
                    </h4>
                    <div className="space-y-2">
                      {result.analysis.keyConcepts.map((kc, idx) => (
                        <div key={idx} className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                          <p className="text-xs font-bold text-teal-900">{kc.term}</p>
                          <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">{kc.explanation}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* High-Yield Pearls & Traps */}
                {result.analysis.highYieldPearls.length > 0 && (
                  <div className="card mb-0 p-3.5 space-y-1.5 border border-emerald-200 bg-emerald-50/40">
                    <h4 className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                      <i className="fas fa-star text-emerald-600" />
                      High-Yield Exam Pearls
                    </h4>
                    <ul className="space-y-1 text-xs text-emerald-950">
                      {result.analysis.highYieldPearls.map((pearl, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="text-emerald-600 font-bold">•</span>
                          <span>{pearl}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {result.analysis.commonTraps.length > 0 && (
                  <div className="card mb-0 p-3.5 space-y-1.5 border border-amber-200 bg-amber-50/50">
                    <h4 className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                      <i className="fas fa-exclamation-triangle text-amber-600" />
                      Common Exam Distractors & Traps
                    </h4>
                    <ul className="space-y-1 text-xs text-amber-950">
                      {result.analysis.commonTraps.map((trap, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="text-amber-600 font-bold">!</span>
                          <span>{trap}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {result.analysis.mnemonics.length > 0 && (
                  <div className="card mb-0 p-3.5 space-y-1.5 border border-indigo-200 bg-indigo-50/40">
                    <h4 className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                      <i className="fas fa-brain text-indigo-600" />
                      Rapid Memory Mnemonics
                    </h4>
                    {result.analysis.mnemonics.map((m, idx) => (
                      <p key={idx} className="text-xs text-indigo-950 font-medium leading-relaxed">
                        {m}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: GROUNDED 5-OPTION PRACTICE MCQS */}
            {activeTab === 'quiz' && (
              <div className="space-y-3">
                {/* Action Bar: Launch Exam Runner (Students) & Publish (Faculty/Admin) */}
                <div className="card mb-0 p-3 space-y-2.5 border border-teal-200 bg-teal-50/60">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-teal-900">
                      Self-Check Score: {inlineScore.netMarks} pts
                    </span>
                    <span className="text-[11px] text-teal-700">
                      {inlineScore.correct}/{inlineScore.attempted} correct (+4 / -1)
                    </span>
                  </div>

                  {canTakeQuiz && onNavigate && (
                    <button
                      type="button"
                      onClick={handleLaunchTimedExam}
                      className="w-full py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <i className="fas fa-stopwatch" />
                      <span>Launch in Timed Exam Runner (+4 / -1)</span>
                    </button>
                  )}

                  {canPublishQuiz && (
                    <div className="pt-1 border-t border-teal-200/80 space-y-2">
                      <div className="flex items-center gap-2">
                        <select
                          aria-label="Target batch for published quiz"
                          value={targetBatch}
                          onChange={(e) => setTargetBatch(e.target.value)}
                          className="flex-1 px-2.5 py-1.5 bg-white border border-teal-200 rounded-lg text-xs font-semibold text-slate-800"
                        >
                          <option value="All">All Batches</option>
                          {(cohortBatches || []).map((b) => (
                            <option key={b.id || b.name} value={b.name}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={publishedSuccess}
                          onClick={handlePublishQuizToBank}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition disabled:opacity-60 cursor-pointer"
                        >
                          {publishedSuccess ? 'Published!' : 'Publish to Bank'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Question Cards */}
                {result.analysis.questions.map((q, qIdx) => {
                  const chosen = selectedAnswers[qIdx];
                  const isAnswered = chosen !== undefined;

                  return (
                    <div key={q.id || qIdx} className="card mb-0 p-3.5 space-y-2.5 border border-slate-200">
                      <div className="flex items-center justify-between">
                        <span className="badge badge-navy text-[10px]">Question {qIdx + 1}</span>
                        <span className="text-[10px] font-bold text-emerald-700">+4 / -1</span>
                      </div>

                      <p className="text-xs font-semibold text-slate-800 leading-relaxed whitespace-pre-line">
                        {q.question}
                      </p>

                      <div className="space-y-1.5">
                        {q.options.map((opt, optIdx) => {
                          const isChosen = chosen === optIdx;
                          const isRight = q.correctAnswer === optIdx;
                          let styleClass = 'bg-slate-50 border-slate-200 text-slate-700 hover:border-teal-300';
                          if (isAnswered) {
                            if (isRight) {
                              styleClass = 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold';
                            } else if (isChosen) {
                              styleClass = 'bg-rose-50 border-rose-400 text-rose-900 font-semibold';
                            }
                          }

                          return (
                            <button
                              key={optIdx}
                              type="button"
                              onClick={() =>
                                setSelectedAnswers((prev) => ({
                                  ...prev,
                                  [qIdx]: optIdx,
                                }))
                              }
                              className={`w-full text-left p-2.5 rounded-xl border text-xs flex items-center gap-2 transition cursor-pointer ${styleClass}`}
                            >
                              <span className="w-5 h-5 rounded-full bg-white border border-slate-300 flex items-center justify-center text-[10px] font-bold shrink-0">
                                {String.fromCharCode(65 + optIdx)}
                              </span>
                              <span className="flex-1">{opt}</span>
                            </button>
                          );
                        })}
                      </div>

                      {isAnswered && (
                        <div className="p-2.5 bg-blue-50/70 border border-blue-100 rounded-xl text-[11px] text-blue-950 leading-relaxed">
                          <span className="font-bold text-blue-900">Clinical Rationale: </span>
                          {q.explanation}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* TAB 3: STATEFUL FOLLOW-UP TUTOR */}
            {activeTab === 'tutor' && (
              <div className="card mb-0 p-3.5 space-y-3 border border-slate-200">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">
                      Stateful Diagram & Concept Q&A
                    </h4>
                    <p className="text-[10px] text-slate-500">
                      {latestInteractionId
                        ? 'Chained via Gemini Interactions API server state'
                        : 'Context-grounded study Q&A'}
                    </p>
                  </div>
                  <span className="badge badge-teal text-[9px]">Multi-Turn</span>
                </div>

                {/* Quick Follow-Up Chips */}
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Explain the key mechanism step-by-step',
                    'Give a high-yield mnemonic',
                    'Which exam trap is most common here?',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={sendingFollowUp}
                      onClick={() => handleSendFollowUp(prompt)}
                      className="text-[10px] font-semibold bg-teal-50 hover:bg-teal-100 text-teal-800 px-2.5 py-1 rounded-full border border-teal-200 transition cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>

                {/* Conversation Turns */}
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {followUpTurns.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">
                      Ask a follow-up question about your uploaded diagram, PDF, or notes below.
                    </p>
                  ) : (
                    followUpTurns.map((turn) => (
                      <div key={turn.id} className="space-y-1.5">
                        <div className={`flex ${turn.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                          <div
                            className={`max-w-[90%] rounded-2xl px-3 py-2 text-xs ${
                              turn.sender === 'user'
                                ? 'bg-teal-600 text-white rounded-br-none'
                                : 'bg-slate-50 border border-slate-200 rounded-bl-none'
                            }`}
                          >
                            {turn.sender === 'user' ? (
                              <p>{turn.text}</p>
                            ) : (
                              <FormattedStudyReply text={turn.text} />
                            )}
                          </div>
                        </div>

                        {turn.sender === 'ai' && turn.followUps && turn.followUps.length > 0 && (
                          <div className="flex flex-wrap gap-1 pl-1">
                            {turn.followUps.map((fq, fIdx) => (
                              <button
                                key={fIdx}
                                type="button"
                                onClick={() => handleSendFollowUp(fq)}
                                className="text-[10px] bg-white hover:bg-teal-50 text-teal-800 border border-teal-200 px-2 py-0.5 rounded-full transition cursor-pointer"
                              >
                                {fq}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Input Bar */}
                <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                  <input
                    type="text"
                    value={followUpInput}
                    onChange={(e) => setFollowUpInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendFollowUp();
                      }
                    }}
                    placeholder="Ask a follow-up question on this study kit..."
                    className="flex-1 px-3 py-2 bg-slate-100 rounded-full text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                  <button
                    type="button"
                    disabled={!followUpInput.trim() || sendingFollowUp}
                    onClick={() => handleSendFollowUp()}
                    aria-label="Send follow-up question"
                    className="w-8 h-8 rounded-full bg-teal-600 hover:bg-teal-700 text-white flex items-center justify-center text-xs disabled:opacity-50 cursor-pointer"
                  >
                    <i className={`fas ${sendingFollowUp ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
