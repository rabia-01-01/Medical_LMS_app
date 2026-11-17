import React, { useState, useMemo } from 'react';
import { useData, hasResourceAccess } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { useRbac } from '../hooks/useRbac';
import { Header, EmptyState, AccessRestrictedScreen } from '../components/Navigation';
import {
  useAssessments,
  AssessmentRunner,
  AssessmentWithQuestions,
  QuestionWithOptions,
  getAssessmentBadgeColor,
  normalizeAssessmentType,
  assessmentService,
} from '../features/assessments';

// Helper to convert legacy DataContext quiz to unified AssessmentWithQuestions
function mapLegacyQuizToAssessment(q: any): AssessmentWithQuestions {
  const mappedQuestions: QuestionWithOptions[] = (q.questions || []).map((item: any, idx: number) => {
    const rawOptions = item.options || [];
    const correctIdx = item.correctAnswer !== undefined ? item.correctAnswer : 0;
    const opts = rawOptions.map((optText: string, oIdx: number) => ({
      id: `opt-${q.id}-${idx}-${oIdx}`,
      optionText: optText,
      isCorrect: oIdx === correctIdx,
      optionOrder: oIdx + 1,
    }));

    return {
      id: `q-${q.id}-${idx}`,
      subject_id: q.courseId || 'general',
      chapter_id: null,
      topic_id: null,
      question_text: item.question || `Question ${idx + 1}`,
      question_type: 'MCQ',
      marks: item.marks || 4,
      negative_marks: item.negativeMarks || q.negativeMarking || 1,
      explanation: item.explanation || `The correct answer is Option ${String.fromCharCode(65 + correctIdx)}.`,
      created_by: q.createdById || 'faculty',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      imageUrl: item.imageUrl || item.image_url || null,
      image_url: item.imageUrl || item.image_url || null,
      passage: item.passage || null,
      options: opts,
    };
  });

  return {
    id: q.id,
    title: q.title || 'Medical Examination',
    description: q.description || `${q.subject || 'Medical'} examination practice`,
    assessment_type: normalizeAssessmentType(q.type || q.category || q.title),
    subject_id: q.courseId || 'general',
    chapter_id: null,
    duration_minutes: q.duration || 45,
    total_marks: q.marks || mappedQuestions.length * 4,
    negative_marks: q.negativeMarking || 1,
    allow_retake: true,
    created_by: q.createdById || 'faculty',
    status: 'PUBLISHED',
    created_at: q.startDate || new Date().toISOString(),
    updated_at: q.endDate || new Date().toISOString(),
    subjectName: q.subject || 'General Medical',
    creatorName: q.createdByName || 'Faculty',
    batch: q.batch || 'All',
    questionCount: mappedQuestions.length,
    questions: mappedQuestions,
  } as AssessmentWithQuestions & { batch?: string };
}

// ==================== QUIZZES / ASSESSMENTS LIST ====================
export function QuizList({
  onBack,
  onNavigate,
}: {
  onBack: () => void;
  onNavigate: (screen: string, data?: any) => void;
}) {
  const { user } = useAuth();
  const rbac = useRbac();
  const { quizzes: legacyQuizzes, deleteQuiz, updateQuiz } = useData();
  const { assessments: cloudAssessments, loading: cloudLoading } = useAssessments();

  const [filter, setFilter] = useState<string>('All');
  const [search, setSearch] = useState<string>('');

  const isFaculty = rbac.role === 'faculty' || user?.role === 'faculty';
  const isAdmin = rbac.role === 'admin' || user?.role === 'admin';

  // Admin assessment edit state
  const [editingQuiz, setEditingQuiz] = useState<AssessmentWithQuestions | null>(null);
  const [editQuizTitle, setEditQuizTitle] = useState('');
  const [editQuizDuration, setEditQuizDuration] = useState<number | string>(30);
  const [editQuizMarks, setEditQuizMarks] = useState<number | string>(100);
  const [editQuizNegMarks, setEditQuizNegMarks] = useState<number | string>(1);
  const [editQuizSubject, setEditQuizSubject] = useState('');

  // Merge unified assessments with legacy quizzes
  const allAssessments = useMemo(() => {
    const list: AssessmentWithQuestions[] = [];
    const seen = new Set<string>();

    // 1. Cloud & Unified Assessments
    cloudAssessments.forEach((ca) => {
      seen.add(ca.id);
      list.push(ca);
    });

    // 2. Legacy context quizzes mapped to unified structure
    legacyQuizzes.forEach((lq) => {
      if (!seen.has(lq.id)) {
        list.push(mapLegacyQuizToAssessment(lq));
      }
    });

    return list;
  }, [cloudAssessments, legacyQuizzes]);

  const filterTabs = ['All', 'DPP', 'PYQ', 'Mock Tests', 'Test Series'];

  let filtered = allAssessments;

  if (user?.role === 'student') {
    const studentBatch = user.batch || '';
    filtered = filtered.filter((a: any) => !a.batch || a.batch === 'All' || (Boolean(studentBatch) && (studentBatch === 'All' || a.batch === studentBatch)));
  }

  if (filter === 'DPP') {
    filtered = filtered.filter((a) => a.assessment_type === 'DPP');
  } else if (filter === 'PYQ') {
    filtered = filtered.filter((a) => a.assessment_type === 'PYQ');
  } else if (filter === 'Mock Tests') {
    filtered = filtered.filter((a) => a.assessment_type === 'MOCK_TEST');
  } else if (filter === 'Test Series') {
    filtered = filtered.filter((a) => a.assessment_type === 'TEST_SERIES');
  }

  if (search.trim()) {
    const q = search.toLowerCase();
    filtered = filtered.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        (a.subjectName && a.subjectName.toLowerCase().includes(q)) ||
        (a.description && a.description.toLowerCase().includes(q))
    );
  }

  if (!hasResourceAccess(user, 'quizzes')) {
    return <AccessRestrictedScreen moduleName="Quizzes & Examinations" onBack={onBack} />;
  }

  return (
    <div>
      <Header
        title="Examinations & Drills"
        subtitle={`${filtered.length} assessment modules`}
        showBack
        onBack={onBack}
        rightAction={
          <div className="flex items-center gap-2">
            {cloudLoading && (
              <div
                className="w-4 h-4 border-2 border-white/50 border-t-white rounded-full animate-spin"
                title="Syncing assessments..."
              />
            )}
            {(isFaculty || isAdmin) && (
              <button
                onClick={() => onNavigate('create-quiz')}
                className="px-2.5 py-1 bg-white/20 hover:bg-white/30 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition"
                title="Create new assessment (Faculty & Admin)"
              >
                <i className="fas fa-plus text-[10px]" />
                <span className="hidden sm:inline">New Test</span>
              </button>
            )}
          </div>
        }
      />

      {/* Search Input */}
      <div className="px-4 pt-3 pb-1">
        <div className="relative">
          <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search DPPs, PYQs, Mock Tests..."
            className="w-full pl-8 pr-3 py-2 bg-gray-100 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex gap-2 px-4 py-2.5 overflow-x-auto">
        {filterTabs.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
              filter === f
                ? 'bg-teal-600 text-white shadow-xs'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Assessments List */}
      <div className="px-4 space-y-3 pb-6">
        {filtered.length === 0 ? (
          <EmptyState
            icon="fa-clipboard-list"
            title="No Assessments Found"
            message={
              search
                ? 'No examination modules match your search.'
                : 'No assessments available in this category yet.'
            }
          />
        ) : (
          filtered.map((asmt) => {
            const badge = getAssessmentBadgeColor(asmt.assessment_type);
            return (
              <div
                key={asmt.id}
                onClick={() => onNavigate('quiz-detail', asmt)}
                className="card mb-0 cursor-pointer active:bg-gray-50 border border-slate-100 hover:border-teal-300 transition shadow-xs"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badge.bg} ${badge.text}`}
                  >
                    {badge.label}
                  </span>
                  <span className="text-xs text-slate-500 flex items-center gap-1">
                    <i className="fas fa-clock text-[10px] text-teal-600" />
                    <span>{asmt.duration_minutes} min</span>
                  </span>
                </div>

                <p className="text-sm font-bold text-slate-800 leading-snug">{asmt.title}</p>
                <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                  {asmt.subjectName || 'Medical Subject'} • By {asmt.creatorName || 'Faculty'}
                </p>

                <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                  <div className="flex items-center gap-3">
                    <span>
                      <i className="fas fa-question-circle text-teal-600 mr-1" />
                      {asmt.questions?.length || asmt.questionCount || 0} Questions
                    </span>
                    <span>
                      <i className="fas fa-star text-amber-500 mr-1" />
                      {asmt.total_marks} Marks
                    </span>
                    <span className="text-rose-500 font-semibold">
                      -{asmt.negative_marks} Neg
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {isAdmin && (
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingQuiz(asmt);
                            setEditQuizTitle(asmt.title);
                            setEditQuizDuration(asmt.duration_minutes || 30);
                            setEditQuizMarks(asmt.total_marks || 100);
                            setEditQuizNegMarks(asmt.negative_marks || 1);
                            setEditQuizSubject(asmt.subjectName || '');
                          }}
                          className="w-6 h-6 rounded text-blue-500 hover:text-blue-700 hover:bg-blue-50 flex items-center justify-center text-xs transition"
                          title="Edit Assessment"
                        >
                          <i className="fas fa-edit" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (window.confirm(`Are you sure you want to delete assessment "${asmt.title}"?`)) {
                              await assessmentService.deleteAssessment(asmt.id);
                              deleteQuiz(asmt.id);
                            }
                          }}
                          className="w-6 h-6 rounded text-rose-500 hover:text-rose-700 hover:bg-rose-50 flex items-center justify-center text-xs transition"
                          title="Delete Assessment"
                        >
                          <i className="fas fa-trash" />
                        </button>
                      </div>
                    )}
                    <span className="text-teal-600 font-bold flex items-center gap-0.5 text-xs">
                      {isAdmin ? 'View Details' : 'Take Test'} <i className="fas fa-chevron-right text-[10px]" />
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Admin Edit Assessment Modal */}
      {editingQuiz && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm animate-slide-up space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-gray-800">Edit Assessment</h3>
              <button onClick={() => setEditingQuiz(null)} className="text-gray-400 hover:text-gray-600 text-xs">
                <i className="fas fa-times" />
              </button>
            </div>
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Assessment Title *</label>
              <input
                value={editQuizTitle}
                onChange={(e) => setEditQuizTitle(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-semibold"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Subject</label>
              <input
                value={editQuizSubject}
                onChange={(e) => setEditQuizSubject(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Duration (m)</label>
                <input
                  type="number"
                  min="5"
                  value={editQuizDuration}
                  onChange={(e) => setEditQuizDuration(e.target.value)}
                  className="w-full px-2 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Total Marks</label>
                <input
                  type="number"
                  min="1"
                  value={editQuizMarks}
                  onChange={(e) => setEditQuizMarks(e.target.value)}
                  className="w-full px-2 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Negative</label>
                <input
                  type="number"
                  min="0"
                  value={editQuizNegMarks}
                  onChange={(e) => setEditQuizNegMarks(e.target.value)}
                  className="w-full px-2 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setEditingQuiz(null)} className="btn-secondary flex-1 py-2 text-xs">Cancel</button>
              <button
                onClick={async () => {
                  if (!editQuizTitle.trim()) return;
                  const updates = {
                    title: editQuizTitle.trim(),
                    duration_minutes: Number(editQuizDuration) || 30,
                    total_marks: Number(editQuizMarks) || 100,
                    negative_marks: Number(editQuizNegMarks) || 1,
                    subjectName: editQuizSubject.trim() || 'Medical Subject',
                  };
                  await assessmentService.updateAssessment(editingQuiz.id, updates);
                  updateQuiz(editingQuiz.id, {
                    title: editQuizTitle.trim(),
                    duration: Number(editQuizDuration) || 30,
                    marks: Number(editQuizMarks) || 100,
                    subject: editQuizSubject.trim() || 'Medical Subject',
                  });
                  setEditingQuiz(null);
                }}
                className="flex-1 py-2 bg-teal-600 text-white rounded-xl font-bold text-xs hover:bg-teal-700 transition"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== QUIZ / ASSESSMENT DETAIL ====================
export function QuizDetail({
  onBack,
  onNavigate,
  quiz,
}: {
  onBack: () => void;
  onNavigate: (screen: string, data?: any) => void;
  quiz?: any;
}) {
  const { user } = useAuth();
  const rbac = useRbac();
  const asmt: AssessmentWithQuestions | null = useMemo(() => {
    if (!quiz) return null;
    if (quiz.questions && quiz.questions.length > 0 && quiz.questions[0].options) {
      return quiz as AssessmentWithQuestions;
    }
    return mapLegacyQuizToAssessment(quiz);
  }, [quiz]);

  const [showInstructions, setShowInstructions] = useState(false);
  const canTakeQuiz = rbac.can('quizzes:take');

  if (!hasResourceAccess(user, 'quizzes') || !rbac.can('quizzes:view')) {
    return <AccessRestrictedScreen moduleName="Quizzes & Examinations" onBack={onBack} />;
  }

  if (!asmt) {
    return (
      <div>
        <Header title="Assessment" showBack onBack={onBack} gradient={false} />
        <EmptyState
          icon="fa-clipboard"
          title="Assessment Not Found"
          message="This examination module is currently unavailable."
        />
      </div>
    );
  }

  const badge = getAssessmentBadgeColor(asmt.assessment_type);

  if (showInstructions) {
    return (
      <QuizInstructions
        onBack={() => setShowInstructions(false)}
        onStart={() => onNavigate('active-quiz', asmt)}
        quiz={asmt}
      />
    );
  }

  return (
    <div>
      <Header title="Assessment Overview" showBack onBack={onBack} gradient={false} />
      <div className="p-4 space-y-4">
        {/* Main Details Card */}
        <div className="card mb-0 shadow-xs border border-slate-100">
          <div className="flex items-center justify-between mb-2">
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badge.bg} ${badge.text}`}
            >
              {badge.label}
            </span>
            <span className="text-xs text-slate-500 font-medium">By {asmt.creatorName || 'Faculty'}</span>
          </div>

          <h2 className="text-base font-bold text-slate-800 leading-snug">{asmt.title}</h2>
          <p className="text-xs text-slate-500 mt-1">
            {asmt.subjectName} {asmt.chapterName && `• ${asmt.chapterName}`}
          </p>
          {asmt.description && (
            <p className="text-xs text-slate-600 mt-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100 leading-relaxed">
              {asmt.description}
            </p>
          )}

          <div className="grid grid-cols-4 gap-2 mt-4 pt-3 border-t border-slate-100">
            <div className="bg-teal-50/70 border border-teal-100 rounded-xl p-2 text-center">
              <p className="text-base font-bold text-teal-800">{asmt.questions?.length || 0}</p>
              <p className="text-[10px] text-teal-600 font-medium">Questions</p>
            </div>
            <div className="bg-teal-50/70 border border-teal-100 rounded-xl p-2 text-center">
              <p className="text-base font-bold text-teal-800">{asmt.duration_minutes}</p>
              <p className="text-[10px] text-teal-600 font-medium">Minutes</p>
            </div>
            <div className="bg-teal-50/70 border border-teal-100 rounded-xl p-2 text-center">
              <p className="text-base font-bold text-teal-800">{asmt.total_marks}</p>
              <p className="text-[10px] text-teal-600 font-medium">Total Marks</p>
            </div>
            <div className="bg-rose-50/70 border border-rose-100 rounded-xl p-2 text-center">
              <p className="text-base font-bold text-rose-700">-{asmt.negative_marks}</p>
              <p className="text-[10px] text-rose-600 font-medium">Negative</p>
            </div>
          </div>
        </div>

        {/* Examination Rules Card */}
        <div className="card mb-0 bg-blue-50/40 border border-blue-100">
          <h3 className="text-xs font-bold text-blue-900 uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <i className="fas fa-info-circle text-blue-600 text-xs" /> Examination Parameters
          </h3>
          <ul className="text-xs text-blue-900/80 space-y-1.5">
            <li className="flex items-center gap-2">
              <i className="fas fa-check text-teal-600 text-[10px]" />
              <span>Standard Medical Marking: +4.00 per correct response</span>
            </li>
            <li className="flex items-center gap-2">
              <i className="fas fa-check text-rose-500 text-[10px]" />
              <span>Negative Penalty: -{asmt.negative_marks}.00 per incorrect response</span>
            </li>
            <li className="flex items-center gap-2">
              <i className="fas fa-check text-teal-600 text-[10px]" />
              <span>Question Palette with instant review and mark for review</span>
            </li>
            <li className="flex items-center gap-2">
              <i className="fas fa-check text-teal-600 text-[10px]" />
              <span>Detailed post-exam clinical explanations & solutions</span>
            </li>
          </ul>
        </div>

        {/* Start Button */}
        {canTakeQuiz ? (
          <button
            onClick={() => setShowInstructions(true)}
            className="btn-primary w-full py-3 shadow-sm flex items-center justify-center gap-2"
          >
            <i className="fas fa-play text-xs" />
            <span>Start Assessment</span>
          </button>
        ) : (
          <div className="p-3 bg-slate-100 border border-slate-200 rounded-xl text-xs text-slate-600 text-center font-medium">
            <i className="fas fa-eye mr-1.5 text-teal-600" />
            Preview Mode — Timed assessment execution is restricted to active Student accounts.
          </div>
        )}
      </div>
    </div>
  );
}

// ==================== EXAMINATION INSTRUCTIONS ====================
function QuizInstructions({
  onBack,
  onStart,
  quiz,
}: {
  onBack: () => void;
  onStart: () => void;
  quiz: AssessmentWithQuestions;
}) {
  const [agreed, setAgreed] = useState(false);

  return (
    <div>
      <Header title="Instructions & Policy" showBack onBack={onBack} gradient={false} />
      <div className="p-4 space-y-4">
        <div className="card mb-0 border-l-4 border-amber-500 shadow-xs">
          <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
            <i className="fas fa-shield-alt text-amber-500" />
            Medical Examination Code of Conduct
          </h3>
          <ul className="space-y-2.5">
            {[
              'This is a timed test session. The timer starts immediately upon clicking "Begin Assessment".',
              `Marking scheme: +${quiz.questions?.[0]?.marks || 4} for correct, -${quiz.negative_marks || 1} for incorrect.`,
              'Use the question palette to jump across questions or mark uncertain questions for review.',
              'When time expires, the system automatically collects and grades all saved responses.',
              'Explanations with clinical rationale will unlock immediately after submission.',
            ].map((rule, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                  {i + 1}
                </span>
                <span className="text-xs text-slate-600 leading-relaxed">{rule}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="card mb-0 bg-slate-50 border border-slate-200 flex items-start gap-2.5">
          <input
            type="checkbox"
            id="policy-agree"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-0.5 w-4 h-4 text-teal-600 rounded cursor-pointer"
          />
          <label htmlFor="policy-agree" className="text-xs text-slate-700 font-medium cursor-pointer">
            I confirm that I am taking this test independently in adherence to medical examination standards.
          </label>
        </div>

        <button
          onClick={onStart}
          disabled={!agreed}
          className="btn-primary w-full disabled:opacity-40 transition py-3"
        >
          Begin Assessment
        </button>
      </div>
    </div>
  );
}

// ==================== ACTIVE QUIZ / ASSESSMENT ====================
export function ActiveQuiz({
  onBack,
  onNavigate,
  quiz,
}: {
  onBack: () => void;
  onNavigate: (screen: string, data?: any) => void;
  quiz?: any;
}) {
  const { user } = useAuth();
  const resolvedAssessment: AssessmentWithQuestions | null = useMemo(() => {
    if (!quiz) return null;
    if (quiz.questions && quiz.questions.length > 0 && quiz.questions[0].options) {
      return quiz as AssessmentWithQuestions;
    }
    return mapLegacyQuizToAssessment(quiz);
  }, [quiz]);

  if (!hasResourceAccess(user, 'quizzes')) {
    return <AccessRestrictedScreen moduleName="Quizzes & Examinations" onBack={() => onNavigate('quizzes')} />;
  }

  if (!resolvedAssessment || !resolvedAssessment.questions || resolvedAssessment.questions.length === 0) {
    return (
      <div>
        <Header title="Examination" showBack onBack={() => onNavigate('quizzes')} gradient={false} />
        <div className="p-4 space-y-4">
          <EmptyState
            icon="fa-clipboard-list"
            title="No Active Examination"
            message="No active examination selected. Please choose a quiz from the assessments list."
          />
          <button
            onClick={() => onNavigate('quizzes')}
            className="btn-primary w-full flex items-center justify-center gap-2"
          >
            <i className="fas fa-clipboard-list" />
            <span>Return to Assessments</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <AssessmentRunner
      assessment={resolvedAssessment}
      onBack={() => onNavigate('quizzes')}
      onReturnToAssessments={() => onNavigate('quizzes')}
      onFinish={(results) => {
        onNavigate('quiz-results', { results, quiz: resolvedAssessment });
      }}
    />
  );
}

// ==================== QUIZ RESULTS WRAPPER ====================
export function QuizResults({
  onBack,
  onNavigate,
  quizData,
}: {
  onBack: () => void;
  onNavigate?: (screen: string, data?: any) => void;
  quizData?: any;
}) {
  const assessment = quizData?.quiz;
  const results = quizData?.results;

  const handleReturnToAssessments = () => {
    if (onNavigate) {
      onNavigate('quizzes');
    } else {
      onBack();
    }
  };

  if (assessment && results) {
    return (
      <AssessmentRunner
        assessment={assessment}
        initialResults={results}
        onBack={handleReturnToAssessments}
        onReturnToAssessments={handleReturnToAssessments}
      />
    );
  }

  // Fallback if results were passed via legacy format
  return (
    <div className="p-4">
      <Header title="Results" showBack onBack={handleReturnToAssessments} gradient={false} />
      <div className="card text-center my-6 space-y-3">
        <i className="fas fa-trophy text-4xl text-amber-500 mb-2" />
        <h3 className="text-base font-bold text-slate-800">Assessment Completed</h3>
        <p className="text-xs text-slate-500 mt-1">Review your score in the dashboard</p>
        <button onClick={handleReturnToAssessments} className="btn-primary mt-4 w-full flex items-center justify-center gap-2">
          <i className="fas fa-clipboard-list" />
          <span>Return to Assessments</span>
        </button>
      </div>
    </div>
  );
}
