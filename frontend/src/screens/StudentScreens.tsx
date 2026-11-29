import React, { useState, useMemo } from 'react';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, isSameMonth, addMonths, subMonths } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { useData, hasResourceAccess, deduplicateCompletedChapters, isResourceFree, canUserAccessResource, BatchCoupon, ReferralRecord, DEFAULT_RESOURCES } from '../context/DataContext';
import { Header, BottomNav, SearchBar, EmptyState, StatusBadge, AccessRestrictedScreen, RateLimitAlert } from '../components/Navigation';
import { useRbac } from '../hooks/useRbac';
import { useRateLimitGuard } from '../hooks/useRateLimitGuard';
import { CurriculumBrowser } from '../features/curriculum';
import { useResources, deduplicateAndMergeResources } from '../features/resources';
import { PerformanceAnalyticsView, useStudentAnalytics } from '../features/attempts';
import { useAssessments } from '../features/assessments';
import { StudentConsultancyRoadmapModal, DocumentAttachmentPreviewModal } from './ConsultantScreens';
import { ContactDetailsCard } from '../components/ContactDetailsCard';
import { PaymentGatewayModal } from '../components/PaymentGatewayModal';
import { AppLogo } from '../components/AppLogo';

// ==================== HOME SCREEN ====================
export function StudentHome({ onNavigate }: { onNavigate: (screen: string, data?: any) => void }) {
  const { user } = useAuth();
  const { courses, announcements, communityMessages, quizzes, cohortBatches, notifications, getStudentProgress, getStudentDossier, isConsultancyOptedIn, setConsultancyOptIn, studentDocuments } = useData();
  const { assessments } = useAssessments();
  const rbac = useRbac();
  const canAccessBranch = rbac.hasModule('branch');
  const canAccessCourses = rbac.hasModule('courses');
  const canAccessQuizzes = rbac.hasModule('quizzes');
  const canAccessAnnouncements = rbac.hasModule('announcements');
  const canAccessNotifications = rbac.hasModule('notifications');
  const canAccessResources = rbac.hasModule('resources');
  const studentBatch = user?.batch || '';
  const myCourses = canAccessCourses ? courses.filter(c => (!c.batch || c.batch === 'All' || (Boolean(studentBatch) && (studentBatch === 'All' || c.batch === studentBatch))) && c.studentIds.includes(user?.id || '')) : [];
  const unreadNotifs = canAccessNotifications ? notifications.filter(n => !n.read && (n.targetRole === 'all' || n.targetRole === 'student')).length : 0;
  const myProgress = getStudentProgress(user?.id);
  const myCompletedChapters = deduplicateCompletedChapters(myProgress?.completedChapters || []).length;
  const myCompletedTopics = (myProgress?.completedTopicDetails || []).filter(d => d.name && !d.name.toLowerCase().includes('body fluids') && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(d.name.trim())).length || (myProgress?.completedTopics || []).filter(t => !t.toLowerCase().includes('body fluids') && !t.includes('-')).length;

  const myDossier = getStudentDossier ? getStudentDossier(user?.id) : undefined;
  const isOptedIn = typeof isConsultancyOptedIn === 'function' ? isConsultancyOptedIn(user?.id) : false;
  const [showRoadmapModal, setShowRoadmapModal] = useState(false);
  const [showCouponModal, setShowCouponModal] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{
    fileName: string;
    fileSize: string;
    stageTitle: string;
    studentName: string;
    submittedAt?: string;
  } | null>(null);

  const totalAssessmentsCount = useMemo(() => {
    const seen = new Set(assessments.map(a => a.id));
    const legacyCount = quizzes.filter(q => !seen.has(q.id)).length;
    return assessments.length + legacyCount;
  }, [assessments, quizzes]);

  return (
    <div>
      <div className="gradient-header pb-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <AppLogo size="md" variant="circular" className="p-0.5 bg-white shadow-md border-2 border-teal-300/40 shrink-0" />
            <div>
              <p className="text-gray-300 text-xs">Welcome back,</p>
              <h1 className="text-white text-lg font-bold">{user?.name || 'Student'}</h1>
              {user?.batch && (
                <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-400/20 text-teal-200 border border-teal-300/30">
                  <i className="fas fa-layer-group text-[9px]" />
                  {user.batch}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3 relative z-10">
            <button onClick={() => onNavigate('notifications')} className="relative w-9 h-9 rounded-full bg-white/10 flex items-center justify-center">
              <i className="fas fa-bell text-white text-sm" />
              {unreadNotifs > 0 && <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 rounded-full text-[9px] text-white flex items-center justify-center">{unreadNotifs}</span>}
            </button>
            <button onClick={() => onNavigate('profile')} className="w-9 h-9 rounded-full bg-teal-500/30 flex items-center justify-center text-lg">{user?.avatar}</button>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div onClick={() => onNavigate('courses')} className="bg-white/10 rounded-xl p-3 text-center backdrop-blur-sm cursor-pointer hover:bg-white/20 active:scale-95 transition">
            <p className="text-teal-300 text-lg font-bold">{canAccessCourses ? myCourses.length : <i className="fas fa-lock text-sm text-amber-300" />}</p>
            <p className="text-gray-300 text-[10px]">Courses</p>
          </div>
          <div onClick={() => onNavigate('quizzes')} className="bg-white/10 rounded-xl p-3 text-center backdrop-blur-sm cursor-pointer hover:bg-white/20 active:scale-95 transition">
            <p className="text-teal-300 text-lg font-bold">{canAccessQuizzes ? totalAssessmentsCount : <i className="fas fa-lock text-sm text-amber-300" />}</p>
            <p className="text-gray-300 text-[10px]">Active Drills</p>
          </div>
          <div onClick={() => onNavigate('departments')} className="bg-white/10 rounded-xl p-3 text-center backdrop-blur-sm cursor-pointer hover:bg-white/20 active:scale-95 transition">
            <p className="text-teal-300 text-lg font-bold">{canAccessBranch ? cohortBatches.length : <i className="fas fa-lock text-sm text-amber-300" />}</p>
            <p className="text-gray-300 text-[10px]">Batches</p>
          </div>
        </div>
      </div>
      <div className="italy-accent"><div className="green" /><div className="white" /><div className="red" /></div>

      <div className="p-4 space-y-4">
        {/* Batch Coupons & Referral Dual Rewards Banner */}
        <div
          onClick={() => setShowCouponModal(true)}
          className="p-3.5 bg-gradient-to-r from-teal-800 via-indigo-900 to-slate-900 rounded-2xl text-white shadow-md cursor-pointer hover:shadow-lg transition active:scale-[0.99] border border-teal-500/30 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-400/20 text-teal-300 flex items-center justify-center text-lg shrink-0 border border-teal-300/30">
              <i className="fas fa-tags" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="text-xs font-bold text-white">Batch Coupons & 2-Way Referral</h3>
                <span className="badge bg-amber-400 text-amber-950 font-black text-[9px] py-0 px-1.5">Up to 60% OFF</span>
              </div>
              <p className="text-[11px] text-teal-100 mt-0.5 leading-tight">
                {user?.isPaid
                  ? `Invite friends with code ${user?.referralCode || 'REF-USER101'} & earn $50 credits!`
                  : 'Apply batch coupons + 10% friend referral discount to unlock all paid resources!'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="px-3 py-1.5 bg-teal-500 hover:bg-teal-400 text-white rounded-xl text-xs font-bold shrink-0 transition shadow-xs"
          >
            Explore
          </button>
        </div>
        {/* Allowed Resource Quick Summary Banner when partial permissions */}
        {(!canAccessResources || !canAccessBranch || !canAccessCourses || !canAccessQuizzes || !canAccessAnnouncements || !canAccessNotifications) && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-2.5 text-xs text-amber-900">
            <i className="fas fa-shield-alt text-amber-600 mt-0.5" />
            <div>
              <p className="font-bold">Custom Resource Access Active</p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                Some portal resources are currently restricted by the Administrator.
              </p>
            </div>
          </div>
        )}

        {/* Exam Preparation */}
        {canAccessCourses && (
          <div>
            <h2 className="text-gray-800 font-bold text-sm mb-3">Exam Preparation</h2>
            <div className="flex gap-2 overflow-x-auto pb-2 -mx-4 px-4">
              {[
                { name: 'NEET', color: 'bg-teal-500', icon: 'fa-book-medical' },
                { name: 'IMAT', color: 'bg-blue-500', icon: 'fa-globe-europe' },
              ].map((exam) => (
                <button key={exam.name} onClick={() => onNavigate('courses')} className="flex-shrink-0 w-20">
                  <div className={`${exam.color} w-12 h-12 rounded-xl flex items-center justify-center mx-auto mb-1`}>
                    <i className={`fas ${exam.icon} text-white`} />
                  </div>
                  <p className="text-xs text-center text-gray-600 font-medium">{exam.name}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Curriculum Study Progress */}
        {canAccessCourses && (
        <div className="card bg-gradient-to-br from-teal-50 via-emerald-50/50 to-white border border-teal-200/80 p-3.5 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-teal-600 text-white flex items-center justify-center text-xs shadow-xs">
                <i className="fas fa-graduation-cap" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-gray-900">Curriculum Study Progress</h3>
                <p className="text-[10px] text-teal-700 font-medium">Reflected on Faculty & Admin Dashboards</p>
              </div>
            </div>
            <button
              onClick={() => onNavigate('courses')}
              className="text-[10px] font-bold text-teal-700 bg-white hover:bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-full transition flex items-center gap-1 shadow-2xs"
            >
              <span>Study Hierarchy</span>
              <i className="fas fa-arrow-right text-[8px]" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 mt-2">
            <div className="bg-white/90 p-2.5 rounded-xl border border-teal-100/80 flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-extrabold">
                {myCompletedChapters}
              </span>
              <div>
                <p className="text-[11px] font-bold text-gray-800">Chapters Studied</p>
                <p className="text-[9px] text-gray-500">Marked as Completed</p>
              </div>
            </div>

            <div className="bg-white/90 p-2.5 rounded-xl border border-emerald-100/80 flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs font-extrabold">
                {myCompletedTopics}
              </span>
              <div>
                <p className="text-[11px] font-bold text-gray-800">Topics Studied</p>
                <p className="text-[9px] text-gray-500">Marked as Completed</p>
              </div>
            </div>
          </div>
        </div>
        )}

        {/* Gemini Multimodal Medical Study Studio CTA */}
        {rbac.can('ai:gemini_studio') && (
          <div
            onClick={() => onNavigate('gemini-studio')}
            data-feature="gemini-study-studio"
            className="rounded-2xl p-3.5 bg-gradient-to-r from-[#0f2b46] via-teal-800 to-indigo-900 text-white cursor-pointer shadow-md flex items-center justify-between gap-3 hover:shadow-lg transition active:scale-[0.99] border border-teal-400/30"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-teal-400/20 border border-teal-300/30 flex items-center justify-center text-teal-200 text-base shrink-0">
                <i className="fas fa-microscope" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="badge bg-teal-400 text-teal-950 text-[9px] font-black py-0 px-1.5">GEMINI AI</span>
                  <p className="text-xs font-bold text-white truncate">Multimodal Study Studio</p>
                </div>
                <p className="text-[10px] text-teal-100/90 mt-0.5 truncate">
                  Upload diagrams/PDFs → clinical pearls, 5-option MCQs &amp; audio briefs
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1.5 bg-white/15 hover:bg-white/25 rounded-xl text-[10px] font-bold shrink-0 flex items-center gap-1">
              Open <i className="fas fa-chevron-right text-[8px]" />
            </span>
          </div>
        )}

        {/* Study Abroad & Consular Admissions Dossier (Handwritten 8-Stage Checklist) */}
        {isOptedIn && myDossier ? (
          <>
            <div className="bg-gradient-to-r from-teal-900 via-teal-800 to-[#0f2b46] rounded-2xl p-4 text-white shadow-md relative overflow-hidden border border-teal-500/30">
              <div className="flex items-start justify-between gap-3 mb-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-lg shadow-inner">
                    🇮🇹
                  </span>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-teal-300">Study Abroad Consultancy Assistance</span>
                      <span className="px-1.5 py-0.2 rounded-full text-[9px] font-extrabold bg-teal-400 text-teal-950">
                        Opted In
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-white mt-0.5">{myDossier.targetCountry} — {myDossier.targetCourse}</h3>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setConsultancyOptIn(user?.id || 'u-student-1', false)}
                  className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-white/10 hover:bg-rose-500/40 text-teal-200 hover:text-white transition"
                  title="Opt out of consultancy assistance"
                >
                  Opt Out
                </button>
              </div>

              <div className="bg-white/10 rounded-xl p-2.5 my-2.5 backdrop-blur-xs flex items-center justify-between text-xs">
                <div>
                  <p className="text-[10px] text-teal-200">Consultant Agent:</p>
                  <p className="font-semibold text-white text-[11px]">{myDossier.consultantName}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] text-teal-200">Legalisation Pipeline:</p>
                  <p className="font-black text-emerald-300 text-[11px]">
                    {myDossier.checklist.filter(i => i.status === 'verified').length} / 8 Stages Cleared
                  </p>
                </div>
              </div>

              {/* Status Breakdown Grid for Student (Directly matching canonical 8 stages) */}
              {(() => {
                const checklist = myDossier?.checklist || [];
                const vCount = checklist.filter(i => i.status === 'verified').length;
                const rCount = checklist.filter(i => i.status === 'in_progress').length;
                const nvCount = checklist.filter(i => i.status === 'rejected').length;
                const pCount = checklist.filter(i => !i.status || i.status === 'pending' || i.status === 'submitted').length;

                return (
                  <div className="grid grid-cols-4 gap-1.5 mb-2.5">
                    <div className="bg-white/10 rounded-xl p-1.5 text-center">
                      <span className="block text-emerald-300 font-black text-xs">{vCount}</span>
                      <span className="text-[9px] text-teal-200">Verified</span>
                    </div>
                    <div className="bg-white/10 rounded-xl p-1.5 text-center">
                      <span className="block text-amber-300 font-black text-xs">{rCount}</span>
                      <span className="text-[9px] text-amber-200">In Review</span>
                    </div>
                    <div className="bg-white/10 rounded-xl p-1.5 text-center">
                      <span className="block text-rose-300 font-black text-xs">{nvCount}</span>
                      <span className="text-[9px] text-rose-200">Not Verified</span>
                    </div>
                    <div className="bg-white/10 rounded-xl p-1.5 text-center">
                      <span className="block text-slate-300 font-black text-xs">{pCount}</span>
                      <span className="text-[9px] text-slate-300">Pending</span>
                    </div>
                  </div>
                );
              })()}

              <button
                onClick={() => setShowRoadmapModal(true)}
                className="w-full py-2 bg-gradient-to-r from-teal-400 to-emerald-400 text-teal-950 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
              >
                <i className="fas fa-clipboard-check text-[11px]" />
                View 8-Stage Admissions & Consular Checklist
              </button>
            </div>

            {/* Student Verified Documentation List (Official 8 Stages from Consultant Agent) */}
            <div className="card p-4 space-y-3 border border-slate-200">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center text-sm shadow-2xs">
                    <i className="fas fa-file-shield" />
                  </span>
                  <div>
                    <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wide">
                      My Verification Documents
                    </h3>
                    <p className="text-[10px] text-gray-500">
                      8 Official Consular & Admissions Legalisation Documents
                    </p>
                  </div>
                </div>
                <span className="badge badge-teal text-[10px] py-0.5 px-2.5 font-bold">
                  {myDossier?.checklist ? myDossier.checklist.filter(i => i.status === 'verified').length : studentDocuments.filter(d => d.studentId === (user?.id || 'u-student-1') && d.status === 'Verified').length} / 8 Verified
                </span>
              </div>

              {/* Status Breakdown Grid (Verified, In Review, Not Verified, Pending) */}
              {(() => {
                const checklist = myDossier?.checklist;
                const activeStudentId = user?.id || 'u-student-1';
                const verifiedDocsCount = checklist
                  ? checklist.filter(i => i.status === 'verified').length
                  : studentDocuments.filter(d => d.studentId === activeStudentId && d.status === 'Verified').length;
                const inProgressDocsCount = checklist
                  ? checklist.filter(i => i.status === 'in_progress').length
                  : studentDocuments.filter(d => d.studentId === activeStudentId && d.status === 'In Review/In Progress').length;
                const notVerifiedDocsCount = checklist
                  ? checklist.filter(i => i.status === 'rejected').length
                  : studentDocuments.filter(d => d.studentId === activeStudentId && (d.status === 'Not Verified' || d.status === 'Rejected')).length;
                const pendingDocsCount = checklist
                  ? checklist.filter(i => !i.status || i.status === 'pending' || i.status === 'submitted').length
                  : studentDocuments.filter(d => d.studentId === activeStudentId && (!d.status || d.status === 'Pending')).length;

                return (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
                      <div className="flex items-center justify-center gap-1 text-emerald-700 font-black text-sm">
                        <i className="fas fa-check-circle text-xs" />
                        <span>{verifiedDocsCount}</span>
                      </div>
                      <p className="text-[10px] font-bold text-emerald-800 uppercase tracking-wide mt-0.5">Verified</p>
                    </div>

                    <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-center">
                      <div className="flex items-center justify-center gap-1 text-amber-700 font-black text-sm">
                        <i className="fas fa-hourglass-half text-xs" />
                        <span>{inProgressDocsCount}</span>
                      </div>
                      <p className="text-[10px] font-bold text-amber-800 uppercase tracking-wide mt-0.5">In Review</p>
                    </div>

                    <div className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-center">
                      <div className="flex items-center justify-center gap-1 text-rose-700 font-black text-sm">
                        <i className="fas fa-times-circle text-xs" />
                        <span>{notVerifiedDocsCount}</span>
                      </div>
                      <p className="text-[10px] font-bold text-rose-800 uppercase tracking-wide mt-0.5">Not Verified</p>
                    </div>

                    <div className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-center">
                      <div className="flex items-center justify-center gap-1 text-slate-700 font-black text-sm">
                        <i className="fas fa-clock text-xs" />
                        <span>{pendingDocsCount}</span>
                      </div>
                      <p className="text-[10px] font-bold text-slate-800 uppercase tracking-wide mt-0.5">Pending</p>
                    </div>
                  </div>
                );
              })()}

              <p className="text-[10px] text-gray-400">
                Read-only verification status managed strictly by Academy Admin and AI Agent (Consultant Agent Dr. Marco Rossi).
              </p>

              <div className="space-y-2 pt-1">
                {(() => {
                  const activeStudentId = user?.id || 'u-student-1';
                  const rawDocs = studentDocuments.filter(d => d.studentId === activeStudentId);
                  const seenStages = new Set<string>();
                  const dedupedDocs = rawDocs.filter(d => {
                    const key = String(d.stageNumber || d.stageKey || d.id.replace(/^sdoc-[^-]+-/, ''));
                    if (seenStages.has(key)) return false;
                    seenStages.add(key);
                    return true;
                  });
                  return dedupedDocs.map((doc) => {
                    const isVerified = doc.status === 'Verified';
                    const isRejected = doc.status === 'Not Verified' || doc.status === 'Rejected';
                    const isInProgress = doc.status === 'In Review/In Progress';

                    const markerLabel = isVerified
                      ? 'Verified'
                      : isRejected
                      ? 'Not Verified'
                      : isInProgress
                      ? 'In Review/In Progress'
                      : 'Pending';

                    const badgeClass = isVerified
                      ? 'badge-green'
                      : isRejected
                      ? 'badge-red'
                      : isInProgress
                      ? 'bg-amber-100 text-amber-800 border border-amber-300'
                      : 'bg-gray-100 text-gray-700 border border-gray-300';

                    const badgeIcon = isVerified
                      ? 'fa-check-circle'
                      : isRejected
                      ? 'fa-times-circle'
                      : isInProgress
                      ? 'fa-hourglass-half'
                      : 'fa-clock';

                    return (
                      <div
                        key={doc.id}
                        className={`p-3 rounded-2xl border transition ${
                          isVerified
                            ? 'bg-emerald-50/50 border-emerald-200'
                            : isRejected
                            ? 'bg-rose-50/40 border-rose-200'
                            : isInProgress
                            ? 'bg-amber-50/40 border-amber-200'
                            : 'bg-gray-50/80 border-gray-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <p className="text-xs font-bold text-gray-900 truncate">{doc.title}</p>
                              <span
                                className={`badge text-[9px] font-bold py-0.5 px-2 flex items-center gap-1 ${badgeClass}`}
                              >
                                <i className={`fas ${badgeIcon}`} />
                                {markerLabel}
                              </span>
                            </div>

                            {/* Submission file details */}
                            {doc.fileName && (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-gray-500 mb-1">
                                <span className="flex items-center gap-1 text-gray-700 font-medium">
                                  <i className="fas fa-paperclip text-[9px] text-teal-600" />
                                  {doc.fileName} {doc.fileSize ? `(${doc.fileSize})` : ''}
                                </span>
                              </div>
                            )}

                            {/* Verification officer */}
                            <p className="text-[10px] text-gray-400">
                              Category: <span className="text-gray-600 font-semibold">{doc.category}</span> •{' '}
                              {isVerified ? (
                                <span className="text-emerald-700 font-semibold">
                                  Verified by {doc.verifiedBy || 'Dr. Marco Rossi (Consultant Agent)'}{' '}
                                  {doc.verifiedAt ? `on ${doc.verifiedAt}` : ''}
                                </span>
                              ) : isRejected ? (
                                <span className="text-rose-700 font-semibold">
                                  Not Verified — Action Required
                                </span>
                              ) : isInProgress ? (
                                <span className="text-amber-700 font-semibold">
                                  In Review/In Progress by Consultant Agent
                                </span>
                              ) : (
                                <span className="text-gray-500 font-semibold">
                                  Pending Consultant Agent Verification
                                </span>
                              )}
                            </p>

                            {/* Sub-items if any */}
                            {doc.subItems && doc.subItems.length > 0 && (
                              <div className="mt-2 space-y-1 pt-1.5 border-t border-gray-100">
                                <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">
                                  Checklist Sub-Items:
                                </p>
                                {doc.subItems.map((sub) => (
                                  <div key={sub.id} className="flex items-center justify-between text-[10px] text-gray-700">
                                    <span className="flex items-center gap-1.5">
                                      <i className={`fas ${sub.status === 'verified' ? 'fa-check text-emerald-600' : 'fa-clock text-amber-500'} text-[8px]`} />
                                      {sub.title}
                                    </span>
                                    <span className={`text-[9px] font-bold ${sub.status === 'verified' ? 'text-emerald-700' : 'text-gray-500'}`}>
                                      {sub.status === 'verified' ? 'Verified' : 'Pending'}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Remarks */}
                            {doc.remarks && (
                              <p className="text-[10px] text-teal-800 bg-teal-50/80 p-1.5 rounded-lg mt-1.5 border border-teal-200/60 font-medium">
                                <span className="font-bold text-teal-900">Consultant Remarks:</span> {doc.remarks}
                              </p>
                            )}
                          </div>

                          <div className="shrink-0 flex flex-col items-center gap-1">
                            <div
                              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs shadow-2xs ${
                                isVerified
                                  ? 'bg-emerald-600 text-white'
                                  : isRejected
                                  ? 'bg-red-100 text-red-600'
                                  : isInProgress
                                  ? 'bg-amber-100 text-amber-700'
                                  : 'bg-gray-200 text-gray-500'
                              }`}
                            >
                              <i className={`fas ${
                                isVerified
                                  ? 'fa-check'
                                  : isRejected
                                  ? 'fa-times'
                                  : isInProgress
                                  ? 'fa-hourglass-half'
                                  : 'fa-clock'
                              }`} />
                            </div>
                            {doc.fileName && (
                              <button
                                type="button"
                                onClick={() => setPreviewDoc({
                                  fileName: doc.fileName || 'Document.pdf',
                                  fileSize: doc.fileSize || '1.8 MB',
                                  stageTitle: doc.title,
                                  studentName: user?.name || 'Mary',
                                  submittedAt: doc.submittedAt,
                                })}
                                className="text-[9px] font-bold text-teal-600 hover:text-teal-800 hover:underline pt-0.5"
                              >
                                Preview
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>

              {/* CTA to open full roadmap modal */}
              {myDossier && (
                <button
                  type="button"
                  onClick={() => setShowRoadmapModal(true)}
                  className="w-full py-2.5 px-3 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-bold flex items-center justify-center gap-2 transition"
                >
                  <i className="fas fa-route text-teal-600" />
                  View Full 8-Stage Consular Admissions Roadmap
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="rounded-2xl p-3.5 bg-gradient-to-r from-teal-900 via-teal-800 to-[#0f2b46] text-white shadow-md border border-teal-500/30 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-base shrink-0">
                🇮🇹
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-teal-300">Consultancy Assistance</span>
                  <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-gray-600/70 text-gray-200">
                    Not Opted
                  </span>
                </div>
                <h4 className="text-xs font-bold text-white truncate mt-0.5">Study Abroad & Consular Guidance</h4>
                <p className="text-[10px] text-teal-200/80">Need help with HRD, Apostille, or Pre-Enrolment?</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setConsultancyOptIn(user?.id || 'u-student-1', true)}
              className="px-3 py-1.5 bg-teal-400 hover:bg-teal-300 text-teal-950 font-bold text-xs rounded-xl shadow-xs shrink-0 transition active:scale-95"
            >
              Opt In
            </button>
          </div>
        )}

        {/* My Courses */}
        {canAccessCourses && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-gray-800 font-bold text-sm">My Courses</h2>
            <button onClick={() => onNavigate('courses')} className="text-teal-600 text-xs font-medium">View All</button>
          </div>
          {myCourses.length === 0 ? (
            <div className="card text-center py-6">
              <i className="fas fa-book text-2xl text-gray-300 mb-2" />
              <p className="text-xs text-gray-500">No courses enrolled yet</p>
            </div>
          ) : (
            myCourses.slice(0, 3).map((course) => (
              <div key={course.id} onClick={() => onNavigate('course-detail', course)} className="card flex items-center gap-3 cursor-pointer active:bg-gray-50">
                <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: course.color + '20' }}>
                  <i className={`fas ${course.icon}`} style={{ color: course.color }} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-gray-800 truncate">{course.name}</p>
                  <p className="text-xs text-gray-500">{course.subjects.slice(0, 2).join(', ')}</p>
                </div>
                <i className="fas fa-chevron-right text-gray-300 text-xs" />
              </div>
            ))
          )}
        </div>
        )}

        {/* Academic Cohort Batches */}
        {canAccessBranch && (
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-gray-800 font-bold text-sm">Academic Batches</h2>
            <button onClick={() => onNavigate('departments')} className="text-teal-600 text-xs font-medium">View Batches</button>
          </div>
          {(cohortBatches || []).length === 0 ? (
            <div onClick={() => onNavigate('departments')} className="card text-center py-5 cursor-pointer hover:bg-gray-50 transition">
              <i className="fas fa-layer-group text-xl text-gray-300 mb-1.5" />
              <p className="text-xs text-gray-500">No cohort batches created yet</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {cohortBatches.slice(0, 4).map((b) => {
                const isEnrolled = Boolean(user?.batch && user.batch === b.name);
                const isPurple = b.color === 'purple';
                return (
                  <div
                    key={b.id}
                    onClick={() => onNavigate('departments')}
                    className={`p-2.5 rounded-xl border cursor-pointer transition ${
                      isEnrolled
                        ? isPurple
                          ? 'bg-purple-50 border-purple-300 shadow-2xs'
                          : 'bg-teal-50 border-teal-300 shadow-2xs'
                        : 'bg-white border-gray-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-gray-800 truncate">{b.name}</span>
                      {isEnrolled && (
                        <span className={`badge ${isPurple ? 'bg-purple-600' : 'bg-teal-600'} text-white text-[8px] py-0.2 px-1 rounded-full font-bold`}>
                          Enrolled
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-gray-500 mt-0.5 truncate">{b.session}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}

        {/* Announcements */}
        {canAccessAnnouncements && announcements.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-gray-800 font-bold text-sm">Announcements</h2>
              <button onClick={() => onNavigate('announcements')} className="text-teal-600 text-xs font-medium">View All</button>
            </div>
            {announcements.filter(a => a.pinned).slice(0, 2).map((a) => (
              <div key={a.id} className="card border-l-4 border-teal-500">
                <div className="flex items-start gap-2">
                  <i className="fas fa-bullhorn text-teal-500 text-sm mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-gray-800">{a.title}</p>
                    <p className="text-xs text-gray-500 mt-1 line-clamp-2">{a.content}</p>
                    <p className="text-[10px] text-gray-400 mt-1">{a.date}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Upcoming Quizzes */}
        {canAccessQuizzes && quizzes.filter(q => q.status === 'active').length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-gray-800 font-bold text-sm">Upcoming Quizzes</h2>
              <button onClick={() => onNavigate('quizzes')} className="text-teal-600 text-xs font-medium">View All</button>
            </div>
            {quizzes.filter(q => q.status === 'active').slice(0, 2).map((q) => (
              <div key={q.id} onClick={() => onNavigate('quiz-detail', q)} className="card cursor-pointer active:bg-gray-50">
                <div className="flex items-center justify-between mb-2">
                  <StatusBadge status={q.status} />
                  <span className="text-xs text-gray-500">{q.duration} min</span>
                </div>
                <p className="text-sm font-semibold text-gray-800">{q.title}</p>
                <p className="text-xs text-gray-500 mt-1">{q.questions.length} questions • {q.marks} marks</p>
              </div>
            ))}
          </div>
        )}

        {/* Community */}
        {communityMessages.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-gray-800 font-bold text-sm">Community</h2>
              <button onClick={() => onNavigate('community')} className="text-teal-600 text-xs font-medium">View All</button>
            </div>
            <div className="card">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-full bg-teal-100 flex items-center justify-center text-xs">{communityMessages[0]?.authorRole === 'Faculty' ? '👨‍⚕️' : '👩‍🎓'}</div>
                <div>
                  <p className="text-xs font-semibold text-gray-800">{communityMessages[0]?.authorName}</p>
                  <p className="text-[10px] text-gray-400">{communityMessages[0]?.time}</p>
                </div>
              </div>
              <p className="text-xs text-gray-600 line-clamp-2">{communityMessages[0]?.message}</p>
            </div>
          </div>
        )}
      </div>

      {showRoadmapModal && myDossier && (
        <StudentConsultancyRoadmapModal
          dossier={myDossier}
          onClose={() => setShowRoadmapModal(false)}
        />
      )}

      {previewDoc && (
        <DocumentAttachmentPreviewModal
          doc={previewDoc}
          onClose={() => setPreviewDoc(null)}
        />
      )}

      <BatchCouponsAndReferralModal
        isOpen={showCouponModal}
        onClose={() => setShowCouponModal(false)}
      />
    </div>
  );
}

// ==================== COURSES SCREEN ====================
export function StudentCourses({ onNavigate }: { onNavigate: (screen: string, data?: any) => void }) {
  const { user } = useAuth();
  const { courses, enrollStudents, cohortBatches, users } = useData();

  // Preserved batch access control & enrollment capacity validation logic for NEET & IMAT cohorts
  const validateBatchEnrollment = (course: any) => {
    const studentBatch = user?.batch || '';
    const isOtherBatch = course.batch && course.batch !== 'All' && studentBatch && course.batch !== studentBatch;
    if (isOtherBatch) {
      alert(`Batch Restricted: This course belongs to ${course.batch}. You are enrolled in ${studentBatch}. Students of one batch cannot access another.`);
      return false;
    }
    const targetBatch = course.batch ? (cohortBatches || []).find(b => b.name === course.batch || b.id === course.batch) : null;
    const batchMaxCap = targetBatch?.maxStudents || 25;
    const batchEnrolledCount = targetBatch
      ? (users || []).filter(u => u.role === 'student' && u.batch === targetBatch.name).length
      : 0;
    const isBatchFull = targetBatch ? batchEnrolledCount >= batchMaxCap : false;
    if (isBatchFull) {
      alert(`❌ Enrollment Closed: Batch "${targetBatch?.name}" has reached its maximum enrollment capacity of ${batchMaxCap} students. Batch Full.`);
      return false;
    }
    return true;
  };

  if (!hasResourceAccess(user, 'courses')) {
    return <AccessRestrictedScreen moduleName="Courses & Medical Curriculum" onBack={() => onNavigate('home')} />;
  }

  return (
    <div>
      <Header
        title="Medical Curriculum"
        subtitle="3-Tier Academic Hierarchy for NEET & IMAT Aspirants"
      />

      <div className="px-4 pb-4">
        <CurriculumBrowser onNavigateToResource={(r) => onNavigate('resource-view', r)} />
      </div>
    </div>
  );
}

// ==================== BATCH COUPONS & REFERRAL DISCOUNT MODAL ====================
export function BatchCouponsAndReferralModal({
  isOpen,
  onClose,
  initialBatchName,
  onRegistered,
}: {
  isOpen: boolean;
  onClose: () => void;
  initialBatchName?: string;
  onRegistered?: () => void;
}) {
  const { user } = useAuth();
  const { cohortBatches, coupons, applyBatchRegistration } = useData();

  const [selectedBatchName, setSelectedBatchName] = useState<string>(() => {
    return initialBatchName || cohortBatches[0]?.name || 'Batch 1 (Dec)';
  });
  const [couponCode, setCouponCode] = useState<string>('');
  const [referralCode, setReferralCode] = useState<string>('');
  const [copiedType, setCopiedType] = useState<string | null>(null);
  const [resultMessage, setResultMessage] = useState<{ success: boolean; text: string; details?: any } | null>(null);
  const [showPaymentGateway, setShowPaymentGateway] = useState(false);

  React.useEffect(() => {
    if (initialBatchName) setSelectedBatchName(initialBatchName);
  }, [initialBatchName]);

  if (!isOpen) return null;

  const selectedBatch = cohortBatches.find(b => b.name === selectedBatchName) || cohortBatches[0];
  const baseFee = Number(selectedBatch?.fee || 299);

  // Dynamic preview calculation
  const cleanCoupon = couponCode.trim().toUpperCase();
  const matchedCoupon = coupons.find(c => {
    if (c.code !== cleanCoupon || (!c.active && !c.isActive)) return false;
    const bName = c.applicableBatch || c.batchName;
    if (bName && bName !== 'All' && bName !== selectedBatchName) return false;
    return true;
  });

  const cVal = matchedCoupon ? (matchedCoupon.discountValue ?? matchedCoupon.discountPercent ?? matchedCoupon.discountAmount ?? 0) : 0;
  const cType = matchedCoupon ? (matchedCoupon.discountType || (matchedCoupon.discountAmount ? 'fixed' : 'percentage')) : 'percentage';
  const couponDiscount = matchedCoupon
    ? cType === 'percentage'
      ? Math.round((baseFee * cVal) / 100)
      : Math.min(baseFee, cVal)
    : 0;

  const cleanRef = referralCode.trim().toUpperCase();
  const isReferralValid = cleanRef.length >= 4 && cleanRef !== (user?.referralCode || '').toUpperCase();
  const referralDiscount = isReferralValid ? Math.round(baseFee * 0.10) : 0; // 10% extra discount
  const finalPrice = Math.max(0, baseFee - couponDiscount - referralDiscount);

  const handleCopy = (text: string, label: string) => {
    try {
      navigator.clipboard.writeText(text);
      setCopiedType(label);
      setTimeout(() => setCopiedType(null), 2500);
    } catch (e) {
      console.warn('Copy failed', e);
    }
  };

  const handleApplyCoupon = (code: string, batch?: string) => {
    setCouponCode(code);
    if (batch && batch !== 'All') {
      const match = cohortBatches.find(b => b.name === batch);
      if (match) setSelectedBatchName(match.name);
    }
  };

  const handleRegister = () => {
    if (!user) return;
    const res = applyBatchRegistration({
      studentId: user.id,
      batchName: selectedBatchName,
      couponCode: couponCode.trim(),
      referralCode: referralCode.trim(),
    });

    if (res.success) {
      setResultMessage({ success: true, text: res.message, details: res });
      if (onRegistered) onRegistered();
    } else {
      setResultMessage({ success: false, text: res.message });
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-3 overflow-y-auto">
      <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden animate-slide-up my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-teal-700 via-teal-800 to-indigo-900 text-white p-5 relative shrink-0">
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center absolute right-4 top-4 transition"
          >
            <i className="fas fa-times text-sm" />
          </button>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-7 h-7 rounded-lg bg-teal-400/20 text-teal-200 flex items-center justify-center text-xs">
              <i className="fas fa-tags" />
            </span>
            <span className="text-[10px] uppercase font-bold tracking-wider text-teal-200">Discounts & Referral Rewards</span>
          </div>
          <h2 className="text-base font-extrabold text-white">Batch Coupons & 2-Way Referral</h2>
          <p className="text-xs text-teal-100 mt-1 leading-snug">
            Save on batch registration with exclusive coupons, or use a friend's referral code for an extra 10% discount!
          </p>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {resultMessage?.success ? (
            <div className="p-6 text-center space-y-3 bg-emerald-50 rounded-2xl border border-emerald-200 animate-fade-in">
              <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center text-2xl mx-auto">
                <i className="fas fa-check-circle" />
              </div>
              <h3 className="text-base font-extrabold text-emerald-900">Registration Successful!</h3>
              <p className="text-xs text-emerald-800 leading-relaxed">{resultMessage.text}</p>
              <div className="p-3 bg-white rounded-xl border border-emerald-200 text-left text-xs space-y-1">
                <div className="flex justify-between text-gray-600">
                  <span>Batch:</span>
                  <span className="font-bold text-gray-800">{selectedBatchName}</span>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>Total Paid:</span>
                  <span className="font-extrabold text-emerald-700">${resultMessage.details?.finalPrice}</span>
                </div>
                {resultMessage.details?.referrerBonus > 0 && (
                  <p className="text-[11px] text-teal-700 pt-1 border-t border-gray-100 font-semibold">
                    🎁 A ${resultMessage.details.referrerBonus} bonus was credited to your referrer!
                  </p>
                )}
              </div>
              <button
                onClick={onClose}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-xs"
              >
                Start Learning Now (All Access Unlocked)
              </button>
            </div>
          ) : (
            <>
              {/* Personal Referral Code Box (Dual Discount Program) */}
              <div className="bg-gradient-to-br from-indigo-50 to-purple-50 p-4 rounded-2xl border border-indigo-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center text-xs">
                      <i className="fas fa-gift" />
                    </span>
                    <h3 className="text-xs font-extrabold text-indigo-950">Your Referral Code (2-Way Benefit)</h3>
                  </div>
                  <span className="badge badge-purple text-[9px] font-bold">Earn $50 Credits</span>
                </div>
                <p className="text-[11px] text-indigo-900 leading-relaxed">
                  Share your personal code with classmates:
                  <br />
                  • <strong>Your friend gets:</strong> Extra <strong>10% OFF</strong> any batch registration!
                  <br />
                  • <strong>You get:</strong> <strong>$50 Referral Credits</strong> credited to your LMS balance!
                </p>
                <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-xl border border-indigo-200">
                  <div className="flex-1 font-mono font-extrabold text-xs text-indigo-700 tracking-wider">
                    {user?.referralCode || 'REF-USER101'}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(user?.referralCode || 'REF-USER101', 'referral')}
                    className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold rounded-lg transition shrink-0"
                  >
                    {copiedType === 'referral' ? 'Copied! ✓' : 'Copy Code'}
                  </button>
                </div>
                {Boolean(user?.referralCredits) && (
                  <p className="text-[10px] text-indigo-700 font-semibold flex items-center gap-1">
                    <i className="fas fa-wallet text-indigo-600" />
                    <span>Your Accumulated Referral Balance: <strong>${user?.referralCredits}</strong></span>
                  </p>
                )}
              </div>

              {/* Active Coupons List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                    <i className="fas fa-ticket-alt text-teal-600" />
                    <span>Available Batch Coupons</span>
                  </h3>
                  <span className="text-[10px] text-gray-400">Click to apply</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {coupons.map((c) => {
                    const isSelected = couponCode.trim().toUpperCase() === c.code;
                    return (
                      <div
                        key={c.id}
                        className={`p-2.5 rounded-xl border transition cursor-pointer text-left ${
                          isSelected ? 'bg-teal-50 border-teal-400 ring-2 ring-teal-200' : 'bg-gray-50 border-gray-200 hover:border-teal-300'
                        }`}
                        onClick={() => handleApplyCoupon(c.code, c.applicableBatch)}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-mono font-extrabold text-xs text-teal-700 bg-white px-1.5 py-0.5 rounded border border-teal-200">
                            {c.code}
                          </span>
                          <span className="badge badge-teal text-[8px] font-bold">
                            {c.discountType === 'percentage' ? `${c.discountValue}% OFF` : `$${c.discountValue} OFF`}
                          </span>
                        </div>
                        <p className="text-[10px] text-gray-600 line-clamp-1">{c.description}</p>
                        <p className="text-[9px] text-gray-400 mt-0.5">
                          Applies to: <span className="font-semibold text-gray-700">{c.applicableBatch || 'All Batches'}</span>
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Calculator & Registration Form */}
              <div className="p-3.5 bg-gray-50 rounded-2xl border border-gray-200 space-y-3">
                <h3 className="text-xs font-extrabold text-gray-800 flex items-center gap-1.5">
                  <i className="fas fa-calculator text-teal-600" />
                  <span>Batch Registration Calculator</span>
                </h3>

                {/* Batch Select */}
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Select Academic Batch</label>
                  <select
                    value={selectedBatchName}
                    onChange={(e) => setSelectedBatchName(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs focus:ring-2 focus:ring-teal-500 font-semibold text-gray-800"
                  >
                    {cohortBatches.map(b => (
                      <option key={b.id} value={b.name}>
                        {b.name} (${b.fee || 299}) • {b.targetCourse || 'All Exams'}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Coupon Code Input */}
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Apply Batch Coupon</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                      placeholder="e.g. EARLYBIRD20, MEDICA50"
                      className="flex-1 px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-mono uppercase focus:ring-2 focus:ring-teal-500"
                    />
                    {matchedCoupon && (
                      <span className="badge badge-emerald text-[10px] px-2 flex items-center font-bold">
                        Applied ✓
                      </span>
                    )}
                  </div>
                </div>

                {/* Referral Code Input */}
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">
                    Have a Friend's Referral Code? <span className="text-purple-600">(Extra 10% OFF!)</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={referralCode}
                      onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                      placeholder="e.g. REF-ALICE101"
                      className="flex-1 px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-mono uppercase focus:ring-2 focus:ring-teal-500"
                    />
                    {isReferralValid && (
                      <span className="badge badge-purple text-[10px] px-2 flex items-center font-bold">
                        10% Bonus ✓
                      </span>
                    )}
                  </div>
                  {cleanRef && cleanRef === (user?.referralCode || '').toUpperCase() && (
                    <p className="text-[10px] text-amber-600 mt-1">
                      ⚠️ You cannot use your own referral code. Share it with friends to earn $50 bonuses!
                    </p>
                  )}
                </div>

                {/* Price Summary Breakdown */}
                <div className="pt-2 border-t border-gray-200 space-y-1.5 text-xs">
                  <div className="flex justify-between text-gray-600">
                    <span>Batch Base Fee:</span>
                    <span className="font-semibold">${baseFee}</span>
                  </div>
                  {couponDiscount > 0 && (
                    <div className="flex justify-between text-emerald-600 font-semibold">
                      <span>Coupon Discount ({matchedCoupon?.code}):</span>
                      <span>-${couponDiscount}</span>
                    </div>
                  )}
                  {referralDiscount > 0 && (
                    <div className="flex justify-between text-purple-600 font-semibold">
                      <span>Referral Discount (10% OFF):</span>
                      <span>-${referralDiscount}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-extrabold text-gray-900 pt-1.5 border-t border-gray-200">
                    <span>Total Payable:</span>
                    <span className="text-teal-700 text-base font-black">${finalPrice}</span>
                  </div>
                  {referralDiscount > 0 && (
                    <p className="text-[10px] text-purple-700 bg-purple-50 px-2 py-1 rounded-lg border border-purple-200 font-medium">
                      🎁 Your friend will also receive a $50 LMS credit bonus upon your registration!
                    </p>
                  )}
                </div>

                {resultMessage && !resultMessage.success && (
                  <p className="text-xs text-red-600 bg-red-50 p-2 rounded-lg border border-red-200">
                    {resultMessage.text}
                  </p>
                )}

                <div className="flex flex-col gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowPaymentGateway(true)}
                    className="w-full py-3 bg-gradient-to-r from-teal-600 via-teal-700 to-indigo-800 hover:from-teal-700 hover:to-indigo-900 text-white rounded-xl text-xs font-extrabold transition shadow-md flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <i className="fas fa-credit-card text-xs" />
                    <span>Pay with Payment Gateway (${finalPrice})</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRegister}
                    className="w-full py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-[11px] font-bold transition flex items-center justify-center gap-1.5"
                  >
                    <i className="fas fa-bolt text-teal-600 text-[10px]" />
                    <span>Instant 1-Click Enrollment & Unlock</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Interactive In-App Payment Gateway Modal */}
      <PaymentGatewayModal
        isOpen={showPaymentGateway}
        onClose={() => setShowPaymentGateway(false)}
        batch={selectedBatch || { name: selectedBatchName || 'Batch 1 (Dec)', fee: baseFee || 299 }}
        originalFee={baseFee}
        couponDiscount={couponDiscount}
        referralDiscount={referralDiscount}
        finalPrice={finalPrice}
        couponCode={matchedCoupon?.code}
        referralCode={cleanRef}
        onPaymentSuccess={() => {
          setShowPaymentGateway(false);
          handleRegister();
        }}
      />
    </div>
  );
}

// ==================== RESOURCES SCREEN ====================
export function StudentResources({ onNavigate }: { onNavigate: (screen: string, data?: any) => void }) {
  const { user } = useAuth();
  const { resources: localResources } = useData();
  const { resources: cloudResources, loading: cloudLoading } = useResources();

  const [resourceTierTab, setResourceTierTab] = useState<'free' | 'paid' | 'all'>('free');
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [showCouponModal, setShowCouponModal] = useState(false);
  const types = ['All', 'Test Series', 'PYQ', 'PDF', 'Video', 'Notes', 'Assignment', 'Syllabus', 'Q.Paper', 'Practice'];

  // Merge cloud resources with local DataContext resources
  const allResources = useMemo(() => {
    const merged = deduplicateAndMergeResources(cloudResources, localResources);
    if (merged && merged.length > 0) return merged;
    return DEFAULT_RESOURCES;
  }, [cloudResources, localResources]);

  if (!hasResourceAccess(user, 'resources') && !hasResourceAccess(user, 'resourcesFree')) {
    return <AccessRestrictedScreen moduleName="Learning Resources" onBack={() => onNavigate('home')} />;
  }

  // Show resources uploaded by Admin and Faculty to students
  const studentBatch = user?.batch || '';
  const hasPaidPermission = hasResourceAccess(user, 'resourcesPaid');
  const hasBatchEnrollment = Boolean(user?.isPaid) || Boolean(studentBatch && studentBatch !== 'None');
  const canAccessPaidTier = user?.role !== 'student' || (hasPaidPermission && hasBatchEnrollment);
  const effectiveTierTab = canAccessPaidTier ? resourceTierTab : 'free';

  let filtered = allResources.filter((r: any) => {
    // Exclude topic documents: students must see only general Resource documents in the Resources tab
    const isTopicDocument = Boolean(
      r.topicMaterialOnly ||
      (typeof r.description === 'string' && r.description.startsWith('Study material for '))
    );
    if (isTopicDocument) return false;

    const isFree = isResourceFree(r);
    // Remove/hide Paid Tier resources if Admin only allowed Free Tier or student hasn't taken a batch
    if (!isFree && !canAccessPaidTier) return false;

    // Requirement 1: Free resources (Test series & PYQs) are visible to ALL students regardless of cohort batch
    const batchMatches = isFree || !r.batch || r.batch === 'All' || (Boolean(studentBatch) && (studentBatch === 'All' || r.batch === studentBatch));

    return (r.status === 'published' || r.status === 'PUBLISHED' || !r.status) && batchMatches;
  });

  // Requirement 1 & 2: Split resources into two parts: Free resources (Test series & PYQs) vs Paid resources (PDF, Notes, Video, Assignment)
  if (effectiveTierTab === 'free') {
    filtered = filtered.filter((r: any) => isResourceFree(r));
  } else if (effectiveTierTab === 'paid') {
    filtered = filtered.filter((r: any) => !isResourceFree(r));
  }

  if (filter !== 'All') {
    const fLower = filter.toLowerCase();
    filtered = filtered.filter((r: any) => {
      const tLower = (r.type || '').toLowerCase();
      if (fLower === 'test series') return tLower.includes('series') || tLower.includes('test') || tLower.includes('mock');
      if (fLower === 'pdf') return tLower.includes('pdf') || (r.fileName && r.fileName.toLowerCase().endsWith('.pdf'));
      if (fLower === 'notes') return tLower.includes('note');
      if (fLower === 'video') return tLower.includes('vid');
      if (fLower === 'pyq') return tLower.includes('pyq') || tLower.includes('past');
      if (fLower === 'assignment') return tLower.includes('assign') || tLower.includes('dpp') || tLower.includes('practice');
      return tLower === fLower;
    });
  }

  if (search) {
    const s = search.toLowerCase();
    filtered = filtered.filter((r: any) =>
      r.title.toLowerCase().includes(s) ||
      (r.subject && r.subject.toLowerCase().includes(s))
    );
  }

  const typeIcons: Record<string, string> = {
    'Test Series': 'fa-vial text-emerald-500',
    PDF: 'fa-file-pdf text-red-500',
    Video: 'fa-play-circle text-blue-500',
    Notes: 'fa-sticky-note text-yellow-500',
    PYQ: 'fa-file-alt text-purple-500',
    Assignment: 'fa-tasks text-green-500',
  };

  const handleResourceClick = (resource: any) => {
    const isFree = isResourceFree(resource);

    if (isFree || canAccessPaidTier) {
      onNavigate('resource-view', resource);
    } else {
      setShowCouponModal(true);
    }
  };

  const isConsultant = user?.role === 'consultant';
  const isFacultyOrAdmin = user?.role === 'admin' || user?.role === 'faculty';

  return (
    <div>
      <Header
        title="Resources"
        subtitle={`${filtered.length} resources available`}
        rightAction={
          <div className="flex items-center gap-1.5">
            {cloudLoading && (
              <div className="w-4 h-4 border-2 border-white/50 border-t-white rounded-full animate-spin mr-1" title="Syncing cloud resources..." />
            )}
            {(isConsultant || isFacultyOrAdmin) && (
              <button
                onClick={() => onNavigate('upload', { defaultType: isConsultant ? 'Test Series' : 'PDF' })}
                className="px-2.5 py-1 bg-white/20 hover:bg-white/30 text-white rounded-lg text-xs font-semibold flex items-center gap-1 transition shadow-xs"
                title={isConsultant ? "Upload Test Series (Consultant Agent)" : "Upload Resource"}
              >
                <i className="fas fa-plus text-[10px]" />
                <span className="hidden sm:inline">{isConsultant ? 'Upload Test Series' : 'Upload'}</span>
              </button>
            )}
            <button
              onClick={() => setShowCouponModal(true)}
              className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold flex items-center gap-1 transition shadow-xs"
              title="Batch Coupons & Referral Discounts"
            >
              <i className="fas fa-tags text-[10px]" />
              <span className="hidden sm:inline">Coupons</span>
            </button>
          </div>
        }
      />

      {/* Free vs Paid Two-Part Resource Tab Control */}
      <div className="p-3 bg-gray-50 border-b border-gray-200 space-y-2">
        {canAccessPaidTier ? (
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setResourceTierTab('free')}
              className={`py-2 px-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                effectiveTierTab === 'free'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-white text-emerald-800 border border-emerald-200 hover:bg-emerald-50'
              }`}
            >
              <i className="fas fa-gift text-xs" />
              <span className="truncate">Free (Test Series & PYQ)</span>
            </button>
            <button
              type="button"
              onClick={() => setResourceTierTab('paid')}
              className={`py-2 px-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                effectiveTierTab === 'paid'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'bg-white text-teal-800 border border-teal-200 hover:bg-teal-50'
              }`}
            >
              <i className="fas fa-lock text-xs" />
              <span className="truncate">Paid (PDF, Video, DPP)</span>
            </button>
            <button
              type="button"
              onClick={() => setResourceTierTab('all')}
              className={`py-2 px-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 ${
                effectiveTierTab === 'all'
                  ? 'bg-slate-800 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <i className="fas fa-layer-group text-xs" />
              <span>All</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-1.5">
            <button
              type="button"
              onClick={() => setResourceTierTab('free')}
              className="py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 bg-emerald-600 text-white shadow-xs"
            >
              <i className="fas fa-gift text-xs" />
              <span>Free Tier Resources (Test Series & PYQs)</span>
            </button>
          </div>
        )}

        {/* Free Plan Status Banner for Non-Paid / Non-Enrolled Students */}
        {user?.role === 'student' && !canAccessPaidTier && (
          <div className="p-2.5 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-xl flex items-center justify-between gap-2 animate-fade-in shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-700 flex items-center justify-center text-xs shrink-0">
                <i className="fas fa-info-circle" />
              </span>
              <p className="text-[11px] text-amber-900 leading-tight">
                <strong>Free Plan Active:</strong> Free access to all <strong>Test Series & PYQs</strong>!{' '}
                {!hasPaidPermission
                  ? 'Paid Tier materials are currently restricted by Admin.'
                  : 'Register for a batch to unlock Paid Tier resources (PDF notes, videos & DPPs).'}
              </p>
            </div>
            {hasPaidPermission && (
              <button
                type="button"
                onClick={() => setShowCouponModal(true)}
                className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[10px] font-bold whitespace-nowrap shadow-xs transition shrink-0"
              >
                Get Discount
              </button>
            )}
          </div>
        )}
      </div>

      <SearchBar value={search} onChange={setSearch} placeholder="Search high-yield notes, PYQs, test series..." />

      <div className="flex gap-2 px-4 pb-3 overflow-x-auto">
        {types.map((type) => (
          <button
            key={type}
            onClick={() => setFilter(type)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition ${
              filter === type ? 'bg-teal-600 text-white shadow-xs' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {type}
          </button>
        ))}
      </div>

      <div className="px-4 space-y-2 pb-6">
        {filtered.map((resource: any) => {
          const isFree = isResourceFree(resource);
          const hasAccess = isFree || Boolean(user?.isPaid) || user?.role !== 'student';

          return (
            <div
              key={resource.id}
              onClick={() => handleResourceClick(resource)}
              className={`card flex items-center gap-3 cursor-pointer active:bg-gray-50 border transition shadow-2xs ${
                hasAccess ? 'border-gray-100 hover:border-teal-300' : 'border-amber-200 bg-amber-50/20 hover:border-amber-300'
              }`}
            >
              <div className="w-10 h-10 rounded-xl bg-gray-50 flex items-center justify-center flex-shrink-0">
                <i className={`fas ${typeIcons[resource.type] || 'fa-file text-teal-600'}`} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-semibold text-gray-800 truncate hover:text-teal-600 transition">{resource.title}</p>
                  {isFree ? (
                    <span className="badge badge-emerald text-[8px] py-0 px-1 font-bold shrink-0">
                      🎁 Free
                    </span>
                  ) : hasAccess ? (
                    <span className="badge badge-teal text-[8px] py-0 px-1 font-bold shrink-0">
                      ✓ Paid Access
                    </span>
                  ) : (
                    <span className="badge badge-yellow text-[8px] py-0 px-1 font-bold shrink-0">
                      🔒 Paid Batch Only
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  {resource.storagePath && (
                    <span className="badge badge-teal text-[8px] py-0 px-1 font-semibold flex items-center gap-0.5">
                      <i className="fas fa-cloud text-[8px]" /> Cloud
                    </span>
                  )}
                  <p className="text-xs text-gray-500 truncate">{resource.subject} • {resource.uploaderName}</p>
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[10px] text-gray-400">{resource.size}</span>
                  <span className="text-[10px] text-gray-400">•</span>
                  <span className="text-[10px] text-gray-400">{resource.date}</span>
                  {!hasAccess && (
                    <span className="text-[10px] text-amber-700 font-bold ml-auto flex items-center gap-1">
                      <i className="fas fa-tag text-[9px]" /> Unlock with Coupon
                    </span>
                  )}
                </div>
              </div>
              <i className={`fas ${hasAccess ? 'fa-chevron-right text-gray-300' : 'fa-lock text-amber-500'} text-xs`} />
            </div>
          );
        })}
        {filtered.length === 0 && (
          <EmptyState
            icon="fa-folder-open"
            title="No Resources Found"
            message={
              search
                ? 'No materials match your search query.'
                : resourceTierTab === 'free'
                ? 'No free test series or PYQs match the selected filter.'
                : 'No resources available for this category yet.'
            }
          />
        )}
      </div>

      {/* Coupons & Referral Registration Modal */}
      <BatchCouponsAndReferralModal
        isOpen={showCouponModal}
        onClose={() => setShowCouponModal(false)}
      />
    </div>
  );
}

// ==================== COMMUNITY SCREEN ====================
export function StudentCommunity({ onNavigate }: { onNavigate: (screen: string) => void }) {
  const { user } = useAuth();
  const rbac = useRbac();
  const postLimit = useRateLimitGuard('community:post');
  const replyLimit = useRateLimitGuard('community:reply');
  const { communityMessages, addCommunityMessage, addCommunityReply } = useData();
  const [newMessage, setNewMessage] = useState('');
  const [replyTarget, setReplyTarget] = useState<{
    messageId: string;
    replyId?: string;
    replyAuthorName: string;
  } | null>(null);
  const replyingToId = replyTarget?.messageId || null;
  const setReplyingToId = (id: string | null) => {
    if (!id) {
      setReplyTarget(null);
    } else {
      const msg = communityMessages.find(m => m.id === id);
      setReplyTarget({ messageId: id, replyAuthorName: msg?.authorName || 'Host' });
    }
  };
  const [replyText, setReplyText] = useState('');

  const handleSendReply = (parentId: string, targetReplyId?: string, targetAuthor?: string) => {
    if (!rbac.can('community:reply')) return;
    if (!replyText.trim() || !user) return;
    if (!replyLimit.tryConsume().allowed) return;
    const parentReplyId = targetReplyId || replyTarget?.replyId;
    const replyToAuthor = targetAuthor || (replyTarget?.replyId ? replyTarget.replyAuthorName : undefined);

    addCommunityReply(parentId, {
      authorId: user.id,
      authorName: user.name,
      authorRole: user.role === 'admin' ? 'Admin' : user.role === 'faculty' ? 'Faculty' : 'Student',
      message: replyText.trim(),
      parentReplyId,
      replyToAuthor,
    });
    setReplyText('');
    setReplyTarget(null);
  };

  const handlePost = () => {
    if (!rbac.can('community:post')) return;
    if (!newMessage.trim() || !user) return;
    if (!postLimit.tryConsume().allowed) return;
    addCommunityMessage({
      authorId: user.id,
      authorName: user.name,
      authorRole: user.role,
      message: newMessage,
      pinned: false,
    });
    setNewMessage('');
  };

  return (
    <div>
      <Header title="Community" subtitle="Connect with peers and faculty" />
      <div className="p-4 space-y-3">
        {communityMessages.length === 0 ? (
          <EmptyState icon="fa-comments" title="No Messages" message="Be the first to post in the community!" />
        ) : (
          communityMessages.map((msg) => (
            <div key={msg.id} className={`card ${msg.pinned ? 'border-l-4 border-teal-500' : ''}`}>
              <div className="flex items-center gap-2 mb-2">
                <div className="w-8 h-8 rounded-full bg-teal-100 flex items-center justify-center text-sm">
                  {msg.authorRole === 'Faculty' ? '👨‍⚕️' : msg.authorRole === 'Admin' ? '👨‍💼' : '👩‍🎓'}
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-gray-800">{msg.authorName}</p>
                    <span className={`badge text-[9px] ${msg.authorRole === 'Faculty' ? 'badge-teal' : msg.authorRole === 'Admin' ? 'badge-navy' : 'badge-green'}`}>{msg.authorRole}</span>
                    {msg.pinned && <i className="fas fa-thumbtack text-teal-500 text-[9px]" />}
                  </div>
                  <p className="text-[10px] text-gray-400 font-medium flex items-center gap-1 mt-0.5">
                    <i className="far fa-clock text-[9px] text-teal-600" />
                    <span>{msg.time}</span>
                  </p>
                </div>
              </div>
              <p className="text-sm text-gray-700">{msg.message}</p>
              <div className="flex items-center gap-4 mt-3 pt-2 border-t border-gray-100">
                <button className="flex items-center gap-1 text-gray-400 text-xs"><i className="fas fa-heart" /> {msg.likes}</button>
                <button
                  onClick={() => {
                    if (replyTarget?.messageId === msg.id && !replyTarget.replyId) {
                      setReplyTarget(null);
                    } else {
                      setReplyTarget({ messageId: msg.id, replyAuthorName: msg.authorName });
                    }
                  }}
                  className="flex items-center gap-1 text-teal-600 font-semibold text-xs hover:underline"
                >
                  <i className="fas fa-reply" />
                  <span>Reply ({(msg.repliesList?.length || msg.replies || 0)})</span>
                </button>
              </div>

              {/* Inline Reply Form (Supports Host and Sub-Replies) */}
              {replyTarget?.messageId === msg.id && (
                <div className="mt-2.5 pt-2 border-t border-gray-100 space-y-1.5 animate-fade-in">
                  <div className="flex items-center justify-between text-[11px] text-teal-700 bg-teal-50 px-2.5 py-1 rounded-md border border-teal-200">
                    <span className="flex items-center gap-1.5 font-semibold truncate">
                      <i className="fas fa-reply text-[9px]" />
                      <span>Replying to <strong className="text-teal-900">@{replyTarget.replyAuthorName}</strong></span>
                      {replyTarget.replyId && <span className="text-[9px] text-teal-600 bg-teal-100/60 px-1.5 py-0.2 rounded">(sub-reply)</span>}
                    </span>
                    <button
                      onClick={() => setReplyTarget(null)}
                      className="text-gray-400 hover:text-gray-600 text-[11px] p-0.5 ml-2"
                      title="Cancel reply"
                    >
                      <i className="fas fa-times" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={`Write a reply to @${replyTarget.replyAuthorName}...`}
                      className="flex-1 px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-teal-500"
                      autoFocus
                      onKeyDown={(e) => e.key === 'Enter' && handleSendReply(msg.id)}
                    />
                    <button
                      onClick={() => handleSendReply(msg.id)}
                      className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold transition shrink-0"
                    >
                      Reply
                    </button>
                  </div>
                </div>
              )}

              {/* Nested Threaded Replies */}
              {msg.repliesList && msg.repliesList.length > 0 && (
                <div className="ml-3 pl-3 border-l-2 border-teal-200 space-y-2 mt-3 pt-1">
                  {msg.repliesList.map((rep) => {
                    const isSubReply = !!rep.parentReplyId;
                    return (
                      <div
                        key={rep.id}
                        className={`p-2.5 rounded-xl text-xs space-y-1.5 transition ${isSubReply
                            ? 'bg-emerald-50/50 border border-emerald-200/60 ml-2.5'
                            : 'bg-slate-50 border border-slate-100'
                          }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-gray-800">{rep.authorName}</span>
                            <span className={`badge text-[8px] py-0 px-1 ${rep.authorRole === 'Faculty' ? 'badge-teal' : rep.authorRole === 'Admin' ? 'badge-navy' : 'badge-green'
                              }`}>
                              {rep.authorRole}
                            </span>
                            {rep.replyToAuthor && (
                              <span className="text-[9px] font-semibold text-teal-700 bg-teal-100/80 px-1.5 py-0.2 rounded-full inline-flex items-center gap-1 border border-teal-200/50">
                                <i className="fas fa-reply text-[7px]" />
                                @{rep.replyToAuthor}
                              </span>
                            )}
                          </div>
                          <span className="text-[9px] text-gray-400 flex items-center gap-1">
                            <i className="far fa-clock text-[8px] text-teal-600" />
                            {rep.time}
                          </span>
                        </div>
                        <p className="text-gray-700 leading-snug">{rep.message}</p>
                        <div className="flex items-center justify-end pt-1">
                          <button
                            onClick={() => setReplyTarget({
                              messageId: msg.id,
                              replyId: rep.id,
                              replyAuthorName: rep.authorName,
                            })}
                            className="text-[10px] font-semibold text-teal-600 hover:text-teal-800 hover:underline flex items-center gap-1 transition"
                            title={`Reply directly to ${rep.authorName}`}
                          >
                            <i className="fas fa-reply text-[8px]" />
                            <span>Reply to {rep.authorName.split(' ')[0]}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))
        )}
      </div>
      <div className="fixed bottom-[70px] left-0 right-0 max-w-[430px] mx-auto bg-white border-t border-gray-100 p-3 z-40 space-y-2">
        <RateLimitAlert
          message={postLimit.limitError || replyLimit.limitError}
          retryAfterSeconds={postLimit.isBlocked ? postLimit.retryAfterSeconds : replyLimit.retryAfterSeconds}
          policyLabel={postLimit.isBlocked ? postLimit.policyLabel : replyLimit.policyLabel}
        />
        <div className="flex items-center justify-between text-[10px] text-gray-400 px-1">
          <span>Post Quota: <strong className="text-gray-600">{postLimit.remaining}/{postLimit.limit}</strong></span>
          <span>{postLimit.policyLabel}</span>
        </div>
        <div className="flex items-center gap-2">
          <input value={newMessage} onChange={(e) => setNewMessage(e.target.value)} disabled={postLimit.isBlocked} placeholder={postLimit.isBlocked ? `Cooldown (${postLimit.retryAfterSeconds}s)...` : 'Share with the community...'} className="flex-1 px-3 py-2 bg-gray-100 rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:opacity-60" onKeyDown={(e) => e.key === 'Enter' && handlePost()} />
          <button onClick={handlePost} disabled={!newMessage.trim() || postLimit.isBlocked} className="w-9 h-9 rounded-full bg-teal-500 flex items-center justify-center disabled:opacity-50"><i className="fas fa-paper-plane text-white text-sm" /></button>
        </div>
      </div>
    </div>
  );
}

// ==================== PROFILE SCREEN ====================
export function StudentProfile({ onNavigate }: { onNavigate: (screen: string) => void }) {
  const { user, logout } = useAuth();
  const { courses, quizzes } = useData();
  const { assessments } = useAssessments();
  const { analytics, loading: analyticsLoading } = useStudentAnalytics(user?.id);
  const myCourses = courses.filter(c => c.studentIds.includes(user?.id || ''));
  const [showCouponModal, setShowCouponModal] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);

  const totalAssessmentsCount = useMemo(() => {
    const seen = new Set(assessments.map(a => a.id));
    const legacyCount = quizzes.filter(q => !seen.has(q.id)).length;
    return assessments.length + legacyCount;
  }, [assessments, quizzes]);

  return (
    <div>
      <div className="gradient-header pb-8 text-center">
        <div className="w-20 h-20 rounded-full bg-white/20 flex items-center justify-center mx-auto mb-3 text-3xl backdrop-blur-sm border-2 border-white/30">{user?.avatar}</div>
        <h2 className="text-white text-lg font-bold">{user?.name}</h2>
        <p className="text-gray-300 text-xs">{user?.email}</p>
        <p className="text-teal-300 text-xs mt-1">ID: {user?.id}</p>
        {user?.batch && (
          <div className="mt-1 flex items-center justify-center gap-1.5 flex-wrap">
            <span className="badge bg-teal-400/20 text-teal-200 border border-teal-300/30 text-[10px] py-0.5 px-2 font-bold">
              <i className="fas fa-layer-group mr-1" />
              {user.batch}
            </span>
            {user?.isPaid ? (
              <span className="badge bg-emerald-400/20 text-emerald-200 border border-emerald-300/30 text-[10px] py-0.5 px-2 font-bold">
                ✨ Paid Access
              </span>
            ) : (
              <span className="badge bg-amber-400/20 text-amber-200 border border-amber-300/30 text-[10px] py-0.5 px-2 font-bold">
                🎁 Free Plan
              </span>
            )}
          </div>
        )}
      </div>
      <div className="italy-accent"><div className="green" /><div className="white" /><div className="red" /></div>
      <div className="p-4 space-y-3">
        {/* Contact Details Card */}
        <ContactDetailsCard targetUser={user} />

        {/* Referral Program & Batch Coupons */}
        <div className="card bg-gradient-to-br from-indigo-50 to-purple-50 border border-indigo-200 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center text-xs shadow-xs">
                <i className="fas fa-gift" />
              </span>
              <div>
                <h3 className="text-xs font-extrabold text-indigo-950">Refer & Earn Program</h3>
                <p className="text-[10px] text-indigo-700">Give 10% discount, earn $50 LMS credit</p>
              </div>
            </div>
            <button
              onClick={() => setShowCouponModal(true)}
              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold rounded-lg transition shadow-xs"
            >
              Coupons & Registration
            </button>
          </div>
          <div className="flex items-center justify-between bg-white px-3 py-2 rounded-xl border border-indigo-200">
            <div>
              <p className="text-[9px] uppercase font-bold text-gray-400 tracking-wider">Your Referral Code</p>
              <p className="font-mono font-extrabold text-xs text-indigo-700">{user?.referralCode || 'REF-USER101'}</p>
            </div>
            <button
              onClick={() => {
                navigator.clipboard.writeText(user?.referralCode || 'REF-USER101');
                setCopiedRef(true);
                setTimeout(() => setCopiedRef(false), 2000);
              }}
              className="px-3 py-1 bg-indigo-100 hover:bg-indigo-200 text-indigo-800 text-[11px] font-bold rounded-lg transition"
            >
              {copiedRef ? 'Copied! ✓' : 'Copy'}
            </button>
          </div>
          {Boolean(user?.referralCredits) && (
            <p className="text-[10px] text-indigo-800 font-semibold flex items-center gap-1">
              <i className="fas fa-wallet text-indigo-600" />
              <span>Earned Referral Credits: <strong>${user?.referralCredits}</strong></span>
            </p>
          )}
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className="card text-center"><p className="text-lg font-bold text-teal-600">{myCourses.length}</p><p className="text-[10px] text-gray-500">Courses</p></div>
          <div className="card text-center cursor-pointer hover:bg-gray-50 transition" onClick={() => onNavigate('analytics')}>
            <p className="text-lg font-bold text-teal-600">{analyticsLoading ? '...' : (analytics?.completedAttempts ?? 0)}</p>
            <p className="text-[10px] text-gray-500">Quizzes Taken</p>
          </div>
          <div className="card text-center cursor-pointer hover:bg-gray-50 transition" onClick={() => onNavigate('analytics')}>
            <p className="text-lg font-bold text-teal-600">{analytics ? `${analytics.averageAccuracy}%` : '—'}</p>
            <p className="text-[10px] text-gray-500">Avg Accuracy</p>
          </div>
        </div>

        {/* Quick Analytics CTA Card */}
        <div
          onClick={() => onNavigate('analytics')}
          style={{ background: 'linear-gradient(135deg, #0d9488 0%, #0f2b46 100%)' }}
          className="rounded-xl text-white p-4 cursor-pointer hover:shadow-lg transition active:scale-[0.99] flex items-center justify-between mb-3 shadow-md border border-teal-600/30"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center text-lg text-white shadow-2xs">
              <i className="fas fa-chart-line" />
            </div>
            <div>
              <p className="text-sm font-bold text-white tracking-wide">Analytics & Diagnostic Report</p>
              <p className="text-xs text-teal-100 font-medium">Review score trends, subject breakdown & weak areas</p>
            </div>
          </div>
          <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center text-white hover:bg-white/25 transition">
            <i className="fas fa-arrow-right text-xs" />
          </div>
        </div>

        <div className="card p-0 overflow-hidden">
          {[
            { icon: 'fa-chart-pie', label: 'Performance Analytics', screen: 'analytics' },
            { icon: 'fa-book', label: 'My Courses', screen: 'courses' },
            { icon: 'fa-clipboard-check', label: 'Quizzes & Drills', screen: 'quizzes', badge: `${totalAssessmentsCount} Drills` },
            { icon: 'fa-building', label: 'Batches', screen: 'departments' },
            { icon: 'fa-bullhorn', label: 'Announcements', screen: 'announcements' },
            { icon: 'fa-calendar', label: 'Academic Calendar', screen: 'calendar' },
            { icon: 'fa-question-circle', label: 'Help & Support', screen: 'help' },
            { icon: 'fa-info-circle', label: 'About', screen: 'about' },
          ].map((item, i) => (
            <button key={i} onClick={() => onNavigate(item.screen)} className="w-full flex items-center gap-3 px-4 py-3 border-b border-gray-50 active:bg-gray-50">
              <i className={`fas ${item.icon} text-gray-400 w-5 text-center`} />
              <span className="text-sm text-gray-700 flex-1 text-left">{item.label}</span>
              {item.badge && <span className="badge badge-teal text-[9px] mr-1">{item.badge}</span>}
              <i className="fas fa-chevron-right text-gray-300 text-xs" />
            </button>
          ))}
        </div>
        <button onClick={logout} className="w-full py-3 bg-red-50 text-red-600 rounded-xl font-medium text-sm flex items-center justify-center gap-2">
          <i className="fas fa-sign-out-alt" /> Sign Out
        </button>
        <button onClick={logout} className="w-full py-3 bg-gray-100 text-gray-700 rounded-xl font-medium text-sm flex items-center justify-center gap-2">
          <i className="fas fa-exchange-alt" /> Switch Account / Sign In
        </button>
      </div>

      <BatchCouponsAndReferralModal
        isOpen={showCouponModal}
        onClose={() => setShowCouponModal(false)}
      />
    </div>
  );
}

// ==================== NOTIFICATIONS ====================
export function NotificationsScreen({ onBack }: { onBack: () => void }) {
  const { user } = useAuth();
  const { notifications, markNotificationRead, markAllRead } = useData();
  if (!hasResourceAccess(user, 'notifications')) {
    return <AccessRestrictedScreen moduleName="Notifications" onBack={onBack} />;
  }
  const myNotifs = notifications.filter(n => n.targetRole === 'all' || n.targetRole === user?.role);

  return (
    <div>
      <Header title="Notifications" showBack onBack={onBack} gradient={false} rightAction={
        <button onClick={() => markAllRead(user?.id || '')} className="text-teal-600 text-xs">Mark all read</button>
      } />
      <div className="p-4 space-y-2">
        {myNotifs.length === 0 ? (
          <EmptyState icon="fa-bell-slash" title="No Notifications" message="You're all caught up!" />
        ) : (
          myNotifs.map((n) => (
            <div key={n.id} onClick={() => markNotificationRead(n.id)} className={`card flex items-start gap-3 cursor-pointer ${!n.read ? 'bg-teal-50 border-l-4 border-teal-500' : ''}`}>
              <div className="w-9 h-9 rounded-full bg-teal-100 flex items-center justify-center flex-shrink-0">
                <i className="fas fa-bell text-teal-500 text-sm" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold text-gray-800">{n.title}</p>
                <p className="text-xs text-gray-500 mt-0.5">{n.message}</p>
                <p className="text-[10px] text-gray-400 mt-1">{n.time}</p>
              </div>
              {!n.read && <div className="w-2 h-2 rounded-full bg-teal-500 mt-1" />}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ==================== ANNOUNCEMENTS ====================
export function AnnouncementsScreen({ onBack }: { onBack: () => void }) {
  const { user } = useAuth();
  const { announcements } = useData();
  if (!hasResourceAccess(user, 'announcements')) {
    return <AccessRestrictedScreen moduleName="Announcements" onBack={onBack} />;
  }
  return (
    <div>
      <Header title="Announcements" showBack onBack={onBack} />
      <div className="p-4 space-y-3">
        {announcements.length === 0 ? (
          <EmptyState icon="fa-bullhorn" title="No Announcements" message="No announcements yet" />
        ) : (
          announcements.map((a) => (
            <div key={a.id} className={`card ${a.pinned ? 'border-l-4 border-teal-500' : ''}`}>
              <div className="flex items-start gap-2">
                {a.pinned && <i className="fas fa-thumbtack text-teal-500 text-xs mt-1" />}
                <div className="flex-1">
                  <p className="text-sm font-bold text-gray-800">{a.title}</p>
                  <p className="text-xs text-gray-600 mt-1">{a.content}</p>
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    <span className="text-[10px] text-gray-500 font-medium">By {a.authorName} ({a.authorRole})</span>
                    <span className="text-[10px] text-gray-300">•</span>
                    <span className="text-[10px] text-teal-700 font-semibold flex items-center gap-1 bg-teal-50 px-2 py-0.5 rounded-full border border-teal-200/60">
                      <i className="far fa-clock text-[9px]" />
                      <span>{a.date}{a.time ? ` at ${a.time}` : ''}</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ==================== ABOUT ====================
export function AboutScreen({ onBack }: { onBack: () => void }) {
  const { users } = useData();
  const adminUser = (users || []).find(u => u.role === 'admin') || {
    id: 'u-admin-1',
    name: 'Alice Kernel',
    email: 'admin@medical.lms',
    phone: '+1 555-0100',
    whatsapp: '+1 555-0100',
    city: 'Rome',
    country: 'Italy',
    address: 'Piazza del Colosseo 1, Rome',
    department: 'Academic Directorate',
    role: 'admin',
    avatar: '👩‍💼',
  };

  return (
    <div>
      <Header title="About Us" showBack onBack={onBack} gradient={false} />

      {/* Hero Section */}
      <div className="gradient-header pb-6 text-center">
        <div className="relative z-10">
          <AppLogo size="xl" variant="circular" className="p-1 bg-white mx-auto mb-3 shadow-lg border-2 border-white/40" />
          <h1 className="text-white text-xl font-bold">Sultanat e Italia Medica</h1>
          <p className="text-teal-200 text-xs mt-1 italic">"Your Gateway to Medical Education in India and Italy"</p>
          <div className="flex justify-center gap-1 mt-3">
            <div className="w-8 h-1 rounded bg-green-400" />
            <div className="w-8 h-1 rounded bg-white" />
            <div className="w-8 h-1 rounded bg-red-400" />
          </div>
        </div>
      </div>
      <div className="italy-accent"><div className="green" /><div className="white" /><div className="red" /></div>

      <div className="p-4 space-y-4">
        {/* Mission Card */}
        <div className="card bg-gradient-to-br from-teal-50 to-blue-50 border-l-4 border-teal-500">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-teal-100 flex items-center justify-center flex-shrink-0">
              <i className="fas fa-bullseye text-teal-600" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-800 mb-1">Our Mission</h3>
              <p className="text-xs text-gray-600 leading-relaxed">We bridge the gap between aspiring medical students and their dream careers by providing world-class preparation for medical entrance examinations across India, Italy, and beyond.</p>
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-2">
          <div className="card text-center py-3">
            <p className="text-lg font-bold text-teal-600">9+</p>
            <p className="text-[10px] text-gray-500">Departments</p>
          </div>
          <div className="card text-center py-3">
            <p className="text-lg font-bold text-teal-600">15+</p>
            <p className="text-[10px] text-gray-500">Courses</p>
          </div>
          <div className="card text-center py-3">
            <p className="text-lg font-bold text-teal-600">4</p>
            <p className="text-[10px] text-gray-500">Exams</p>
          </div>
        </div>

        {/* Exams We Prepare For */}
        <div className="card">
          <h3 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
            <i className="fas fa-graduation-cap text-teal-500" /> Exams We Prepare For
          </h3>
          <div className="space-y-2">
            {[
              { name: 'NEET', country: 'India', icon: '🇮🇳', color: 'bg-orange-50 border-orange-200' },
              { name: 'IMAT', country: 'Italy', icon: '🇮🇹', color: 'bg-green-50 border-green-200' },
            ].map((exam) => (
              <div key={exam.name} className={`flex items-center gap-3 p-3 rounded-lg border ${exam.color}`}>
                <span className="text-xl">{exam.icon}</span>
                <div className="flex-1">
                  <p className="text-sm font-bold text-gray-800">{exam.name}</p>
                  <p className="text-[10px] text-gray-500">{exam.country}</p>
                </div>
                <i className="fas fa-check-circle text-teal-500" />
              </div>
            ))}
          </div>
        </div>

        {/* What We Offer */}
        <div className="card">
          <h3 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
            <i className="fas fa-star text-yellow-500" /> What We Offer
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {[
              { icon: 'fa-video', label: 'Video Lectures', color: 'text-blue-500' },
              { icon: 'fa-file-pdf', label: 'Study Notes', color: 'text-red-500' },
              { icon: 'fa-clipboard-check', label: 'Mock Tests', color: 'text-green-500' },
              { icon: 'fa-file-alt', label: 'PYQ Papers', color: 'text-purple-500' },
              { icon: 'fa-users', label: 'Expert Faculty', color: 'text-teal-500' },
              { icon: 'fa-comments', label: 'Community', color: 'text-orange-500' },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-2 p-2 bg-gray-50 rounded-lg">
                <i className={`fas ${item.icon} ${item.color} text-sm`} />
                <span className="text-xs text-gray-700">{item.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* NEET & IMAT Subjects */}
        <div className="card bg-gradient-to-r from-orange-50 to-yellow-50">
          <h3 className="text-sm font-bold text-gray-800 mb-2">🇮🇳 NEET Subjects</h3>
          <div className="flex flex-wrap gap-1">
            {['Physics', 'Chemistry', 'Biology', 'Botany', 'Zoology'].map((s) => (
              <span key={s} className="badge bg-orange-100 text-orange-700 text-[10px]">{s}</span>
            ))}
          </div>
        </div>

        <div className="card bg-gradient-to-r from-green-50 to-teal-50">
          <h3 className="text-sm font-bold text-gray-800 mb-2">🇮🇹 IMAT Subjects</h3>
          <div className="flex flex-wrap gap-1">
            {['Logical Reasoning', 'Biology', 'Chemistry', 'Physics', 'Mathematics'].map((s) => (
              <span key={s} className="badge bg-green-100 text-green-700 text-[10px]">{s}</span>
            ))}
          </div>
        </div>

        {/* Why Choose Us */}
        <div className="card">
          <h3 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
            <i className="fas fa-award text-teal-500" /> Why Choose Us?
          </h3>
          <div className="space-y-2">
            {[
              'Comprehensive curriculum aligned with exam patterns',
              'Expert faculty with years of teaching experience',
              'Regular mock tests with detailed performance analysis',
              'Previous year question papers with solutions',
              'Interactive community for peer learning',
              'Personalized guidance and doubt clearing',
            ].map((item, i) => (
              <div key={i} className="flex items-start gap-2">
                <i className="fas fa-check text-teal-500 text-xs mt-0.5" />
                <span className="text-xs text-gray-600">{item}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Contact Section: Complete Administrator & Directorate Contact Details */}
        <div className="card bg-gradient-to-br from-white to-teal-50/50 border border-teal-200/80 shadow-2xs space-y-3.5">
          <div className="flex items-center justify-between pb-2.5 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-teal-600 text-white flex items-center justify-center text-xs shadow-2xs">
                <i className="fas fa-user-shield" />
              </span>
              <div>
                <h3 className="text-sm font-extrabold text-gray-900">Get in Touch</h3>
                <p className="text-[10px] text-gray-500">Official Administrator contact details & student support</p>
              </div>
            </div>
            <span className="badge badge-teal text-[9px] font-bold uppercase">Official Admin</span>
          </div>

          {/* Admin Profile Highlight */}
          <div className="flex items-center gap-3 p-3 bg-white rounded-xl border border-gray-100 shadow-2xs">
            <div className="w-12 h-12 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center text-2xl shrink-0 border border-teal-200">
              {adminUser.avatar || '👩‍💼'}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h4 className="text-sm font-bold text-gray-900">{adminUser.name}</h4>
                <span className="text-[9px] bg-teal-100 text-teal-800 px-1.5 py-0.5 rounded-full font-bold">Administrator</span>
              </div>
              <p className="text-xs text-teal-700 font-medium">{adminUser.department || 'Academic Directorate'}</p>
              <p className="text-[10px] text-gray-400">Head of Academic Administration & Directorate</p>
            </div>
          </div>

          {/* Detailed Contact List */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {/* Official Admin Email */}
            <a
              href={`mailto:${adminUser.email}`}
              className="p-2.5 bg-white hover:bg-teal-50/60 rounded-xl border border-gray-100 hover:border-teal-300 transition flex items-center gap-2.5 group"
            >
              <span className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-xs shrink-0 group-hover:scale-105 transition">
                <i className="fas fa-envelope" />
              </span>
              <div className="min-w-0">
                <p className="text-[9px] font-bold text-gray-400 uppercase">Admin Email</p>
                <p className="text-xs font-semibold text-gray-800 truncate group-hover:text-teal-700">{adminUser.email}</p>
              </div>
            </a>

            {/* Direct Phone */}
            <a
              href={`tel:${adminUser.phone || '+15550100'}`}
              className="p-2.5 bg-white hover:bg-teal-50/60 rounded-xl border border-gray-100 hover:border-teal-300 transition flex items-center gap-2.5 group"
            >
              <span className="w-7 h-7 rounded-lg bg-green-50 text-green-600 flex items-center justify-center text-xs shrink-0 group-hover:scale-105 transition">
                <i className="fas fa-phone-alt" />
              </span>
              <div className="min-w-0">
                <p className="text-[9px] font-bold text-gray-400 uppercase">Admin Phone</p>
                <p className="text-xs font-semibold text-gray-800 truncate group-hover:text-teal-700">{adminUser.phone || '+1 555-0100'}</p>
              </div>
            </a>

            {/* WhatsApp Direct */}
            <a
              href={`https://wa.me/${((adminUser as any).whatsapp || adminUser.phone || '+15550100').replace(/[^0-9]/g, '')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2.5 bg-white hover:bg-teal-50/60 rounded-xl border border-gray-100 hover:border-teal-300 transition flex items-center gap-2.5 group"
            >
              <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center text-xs shrink-0 group-hover:scale-105 transition">
                <i className="fab fa-whatsapp" />
              </span>
              <div className="min-w-0">
                <p className="text-[9px] font-bold text-gray-400 uppercase">WhatsApp</p>
                <p className="text-xs font-semibold text-gray-800 truncate group-hover:text-teal-700">{(adminUser as any).whatsapp || adminUser.phone || '+1 555-0100'}</p>
              </div>
            </a>

            {/* General Support Email */}
            <a
              href="mailto:support@sultanatitalia.edu"
              className="p-2.5 bg-white hover:bg-teal-50/60 rounded-xl border border-gray-100 hover:border-teal-300 transition flex items-center gap-2.5 group"
            >
              <span className="w-7 h-7 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center text-xs shrink-0 group-hover:scale-105 transition">
                <i className="fas fa-headset" />
              </span>
              <div className="min-w-0">
                <p className="text-[9px] font-bold text-gray-400 uppercase">Academy Support</p>
                <p className="text-xs font-semibold text-gray-800 truncate group-hover:text-teal-700">support@sultanatitalia.edu</p>
              </div>
            </a>
          </div>

          {/* Physical Office Address & Official Website */}
          <div className="p-3 bg-white rounded-xl border border-gray-100 space-y-2 text-xs">
            <div className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-md bg-amber-50 text-amber-600 flex items-center justify-center text-[11px] shrink-0 mt-0.5">
                <i className="fas fa-map-marker-alt" />
              </span>
              <div>
                <p className="text-[9px] font-bold text-gray-400 uppercase">Admin Office Address</p>
                <p className="text-xs font-semibold text-gray-800">
                  {(adminUser as any).address || 'Piazza del Colosseo 1'}, {(adminUser as any).city || 'Rome'}, {(adminUser as any).country || 'Italy'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-[11px] flex-wrap gap-2">
              <div className="flex items-center gap-1.5 text-gray-500">
                <i className="fas fa-clock text-teal-600 text-xs" />
                <span>Hours: Mon - Fri, 09:00 AM - 06:00 PM CET</span>
              </div>
              <a
                href="https://www.sultanatitalia.edu"
                target="_blank"
                rel="noopener noreferrer"
                className="text-teal-600 hover:text-teal-700 font-bold flex items-center gap-1"
              >
                <i className="fas fa-globe text-xs" />
                <span>www.sultanatitalia.edu</span>
              </a>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="text-center pt-2 pb-4">
          <div className="flex justify-center gap-1 mb-2">
            <div className="w-6 h-0.5 rounded bg-green-400" />
            <div className="w-6 h-0.5 rounded bg-gray-300" />
            <div className="w-6 h-0.5 rounded bg-red-400" />
          </div>
          <p className="text-[10px] text-gray-400">Version 1.0.0</p>
          <p className="text-[10px] text-gray-400 mt-0.5">© 2024 Sultanat e Italia Medica. All rights reserved.</p>
        </div>
      </div>
    </div>
  );
}

// ==================== BATCHES (ONLY BATCHES IN BATCHES TAB) ====================
export function DepartmentsScreen({ onBack }: { onBack: () => void }) {
  const { users, cohortBatches } = useData();
  const { user } = useAuth();
  const [showCouponModal, setShowCouponModal] = useState(false);
  const [selectedBatchForModal, setSelectedBatchForModal] = useState<string>('');
  if (!hasResourceAccess(user, 'branch')) {
    return <AccessRestrictedScreen moduleName="Batches & Branches" onBack={onBack} />;
  }
  const studentBatch = user?.batch || '';

  const batchesList = (cohortBatches || []).map((b) => {
    const isEnrolled = Boolean(studentBatch && studentBatch === b.name);
    const studentsCount = (users || []).filter(u => u.role === 'student' && u.batch === b.name).length;
    const color = b.color || (b.name.includes('1') ? 'teal' : b.name.includes('2') ? 'purple' : 'blue');
    const season = b.season || b.badge || 'Academic Cohort';
    const description = b.description || `Academic medical entrance preparation cohort for ${b.name} covering all 7 core subjects.`;

    return {
      id: b.id,
      name: b.name,
      session: b.session,
      season,
      color,
      studentsCount,
      isEnrolled,
      description,
    };
  });

  return (
    <div>
      <Header
        title="Batches"
        subtitle={`Academic Cohort Batches • ${batchesList.length} ${batchesList.length === 1 ? 'Cohort' : 'Cohorts'} Active`}
        showBack
        onBack={onBack}
      />
      <div className="p-4 space-y-3.5">
        <div className="bg-gradient-to-r from-teal-800 to-indigo-900 rounded-2xl p-4 text-white shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center text-teal-200 text-xs">
              <i className="fas fa-layer-group" />
            </span>
            <h2 className="text-sm font-bold">Academic Cohort System</h2>
          </div>
          <p className="text-[11px] text-teal-100 leading-relaxed">
            Students are enrolled into dedicated cohort batches with batch-wise access control to learning resources, drills, and curriculum tracking.
          </p>
        </div>

        {batchesList.length === 0 ? (
          <EmptyState
            icon="fa-layer-group"
            title="No Batches Created"
            message="No cohort batches are available yet. Batches created by the Administrator will appear here."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {batchesList.map((b) => (
              <div
                key={b.id}
                className={`card space-y-3 border transition shadow-xs ${b.isEnrolled
                    ? b.color === 'teal'
                      ? 'border-teal-300 ring-2 ring-teal-200 bg-teal-50/30'
                      : 'border-purple-300 ring-2 ring-purple-200 bg-purple-50/30'
                    : 'border-gray-200 bg-white'
                  }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3">
                    <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${b.color === 'teal'
                        ? 'bg-teal-100/70 text-teal-700 border-teal-200'
                        : 'bg-purple-100/70 text-purple-700 border-purple-200'
                      }`}>
                      <i className="fas fa-layer-group text-base" />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="text-sm font-extrabold text-gray-900">{b.name}</h3>
                        <span className={`badge text-[9px] font-bold py-0.5 px-2 rounded-full ${b.color === 'teal' ? 'bg-teal-600 text-white' : 'bg-purple-600 text-white'
                          }`}>
                          {b.season}
                        </span>
                        {b.isEnrolled && (
                          <span className="badge bg-emerald-600 text-white text-[9px] font-bold py-0.5 px-2 rounded-full shadow-2xs flex items-center gap-1">
                            <i className="fas fa-check text-[8px]" />
                            <span>Your Enrolled Batch</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">{b.session}</p>
                      <p className="text-[11px] text-gray-600 mt-1 leading-snug">{b.description}</p>
                    </div>
                  </div>
                </div>

                {/* Batch Metrics & Curriculum Subjects */}
                <div className="p-2.5 bg-slate-50/90 rounded-xl flex items-center justify-between border border-gray-100">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-teal-100 text-teal-800 text-[10px] font-bold flex items-center justify-center">
                      <i className="fas fa-users text-[10px]" />
                    </div>
                    <span className="text-xs font-bold text-gray-800">
                      {b.studentsCount} Students Enrolled
                    </span>
                  </div>
                  <span className="text-[10px] font-bold text-teal-700 bg-white px-2 py-0.5 rounded-lg border border-teal-100">
                    7 Core Subjects
                  </span>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-gray-100">
                  <div className="flex items-center gap-1.5 text-xs text-gray-700 font-bold">
                    <span>Batch Fee:</span>
                    <span className="text-teal-700 font-black">${(cohortBatches.find(cb => cb.id === b.id)?.fee) || 299}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedBatchForModal(b.name);
                      setShowCouponModal(true);
                    }}
                    className="px-3 py-1.5 bg-gradient-to-r from-teal-600 to-indigo-600 hover:from-teal-700 hover:to-indigo-700 text-white rounded-xl text-[11px] font-bold shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <i className="fas fa-credit-card text-[10px]" />
                    <span>Pay with Gateway & Enroll</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <BatchCouponsAndReferralModal
        isOpen={showCouponModal}
        onClose={() => setShowCouponModal(false)}
        initialBatchName={selectedBatchForModal}
      />
    </div>
  );
}

// ==================== HELP ====================
export function HelpScreen({ onBack }: { onBack: () => void }) {
  return (
    <div>
      <Header title="Help & Support" showBack onBack={onBack} gradient={false} />
      <div className="p-4 space-y-3">
        <div className="card">
          <h3 className="text-sm font-bold text-gray-800 mb-3">Frequently Asked Questions</h3>
          {[
            { q: 'How do I access course materials?', a: 'Go to the Resources tab to view all available materials for your enrolled courses.' },
            { q: 'How do I attempt a quiz?', a: 'Navigate to the Quizzes section. Active quizzes will be available to attempt.' },
            { q: 'How are quiz results calculated?', a: 'Quizzes are scored server-side with positive and negative marking as configured.' },
          ].map((faq, i) => (
            <div key={i} className="py-3 border-b border-gray-100 last:border-0">
              <p className="text-xs font-semibold text-gray-800">{faq.q}</p>
              <p className="text-xs text-gray-500 mt-1">{faq.a}</p>
            </div>
          ))}
        </div>
        <div className="card">
          <h3 className="text-sm font-bold text-gray-800 mb-3">Contact Support</h3>
          <div className="flex items-center gap-3 p-2 bg-gray-50 rounded-lg">
            <i className="fas fa-envelope text-teal-500" /><span className="text-xs text-gray-700">support@sultanatitalia.edu</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ==================== CALENDAR ====================
export function CalendarScreen({ onBack }: { onBack: () => void }) {
  const { user } = useAuth();
  const { calendarEvents, announcements, quizzes, addCalendarEvent } = useData();
  const [currentMonth, setCurrentMonth] = useState<Date>(new Date());
  const [selectedDate, setSelectedDate] = useState<string | null>(() => format(new Date(), 'yyyy-MM-dd'));
  const [filterType, setFilterType] = useState<string>('All');
  const [showAddEventModal, setShowAddEventModal] = useState(false);
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventDesc, setNewEventDesc] = useState('');
  const [newEventDate, setNewEventDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [newEventTime, setNewEventTime] = useState('10:00 AM');
  const [newEventType, setNewEventType] = useState<'announcement' | 'exam' | 'lecture' | 'deadline'>('lecture');

  const rbac = useRbac();
  const isFacultyOrAdmin = rbac.can('calendar:manage');

  if (!hasResourceAccess(user, 'announcements')) {
    return <AccessRestrictedScreen moduleName="Academic Calendar & Announcements" onBack={onBack} />;
  }

  // Consolidate all academic events
  const allEvents = useMemo(() => {
    const list: Array<{
      id: string;
      title: string;
      description?: string;
      date: string;
      time?: string;
      type: 'announcement' | 'exam' | 'lecture' | 'deadline';
      authorName?: string;
      authorRole?: string;
    }> = [...calendarEvents];

    const seenIds = new Set(list.map(e => e.id));

    // Include announcements
    announcements.forEach((a) => {
      const synId = `cal-ann-${a.id}`;
      if (!seenIds.has(synId) && !seenIds.has(a.id)) {
        list.push({
          id: synId,
          title: `[Announcement] ${a.title}`,
          description: a.content,
          date: a.date,
          time: a.time || '10:00 AM',
          type: 'announcement',
          authorName: a.authorName,
          authorRole: a.authorRole,
        });
      }
    });

    // Include quizzes
    quizzes.forEach((q) => {
      const qDate = q.startDate || format(new Date(), 'yyyy-MM-dd');
      const qId = `cal-quiz-${q.id}`;
      if (!seenIds.has(qId)) {
        list.push({
          id: qId,
          title: `[Exam Drill] ${q.title}`,
          description: `${q.subject} • ${q.questions.length} Questions • ${q.duration} mins`,
          date: qDate,
          time: '09:00 AM',
          type: 'exam',
          authorName: q.createdByName,
          authorRole: 'Faculty',
        });
      }
    });

    return list.sort((a, b) => a.date.localeCompare(b.date));
  }, [calendarEvents, announcements, quizzes]);

  // Calendar dates generation
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const startDayOfWeek = monthStart.getDay(); // 0 is Sunday

  // Events on specific dates
  const eventsByDate = useMemo(() => {
    const map = new Map<string, number>();
    allEvents.forEach((e) => {
      map.set(e.date, (map.get(e.date) || 0) + 1);
    });
    return map;
  }, [allEvents]);

  // Filtered event list
  const filteredEvents = useMemo(() => {
    let list = allEvents;
    if (selectedDate) {
      list = list.filter((e) => e.date === selectedDate);
    }
    if (filterType === 'Announcements') {
      list = list.filter((e) => e.type === 'announcement');
    } else if (filterType === 'Exams') {
      list = list.filter((e) => e.type === 'exam');
    } else if (filterType === 'Lectures') {
      list = list.filter((e) => e.type === 'lecture');
    }
    return list;
  }, [allEvents, selectedDate, filterType]);

  const handleCreateEvent = () => {
    if (!newEventTitle.trim()) return;
    addCalendarEvent({
      title: newEventTitle.trim(),
      description: newEventDesc.trim() || undefined,
      date: newEventDate,
      time: newEventTime,
      type: newEventType,
      authorName: user?.name || 'Academic Team',
      authorRole: user?.role === 'admin' ? 'Admin' : 'Faculty',
    });
    setNewEventTitle('');
    setNewEventDesc('');
    setShowAddEventModal(false);
  };

  return (
    <div className="pb-12">
      <Header
        title="Academic Calendar"
        subtitle="Schedules, Announcements & Exam Timings"
        showBack
        onBack={onBack}
        gradient={false}
        rightAction={
          isFacultyOrAdmin && (
            <button
              onClick={() => setShowAddEventModal(true)}
              className="px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 transition shadow-xs"
            >
              <i className="fas fa-calendar-plus text-[10px]" />
              <span className="hidden sm:inline">Add Event</span>
            </button>
          )
        }
      />

      <div className="p-4 space-y-4">
        {/* Month Selector & Navigation */}
        <div className="card mb-0 shadow-xs">
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-gray-100">
            <button
              onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
              className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center text-xs transition"
              title="Previous Month"
            >
              <i className="fas fa-chevron-left" />
            </button>
            <div className="text-center">
              <h3 className="text-sm font-bold text-gray-900">{format(currentMonth, 'MMMM yyyy')}</h3>
              <p className="text-[10px] text-gray-400">Academic Term 2026</p>
            </div>
            <button
              onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
              className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center text-xs transition"
              title="Next Month"
            >
              <i className="fas fa-chevron-right" />
            </button>
          </div>

          {/* Days of Week */}
          <div className="grid grid-cols-7 gap-1 text-center mb-1">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => (
              <span key={i} className="text-[10px] text-gray-400 font-semibold py-1">
                {d}
              </span>
            ))}
          </div>

          {/* Day Grid */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {/* Blank offset tiles */}
            {Array.from({ length: startDayOfWeek }, (_, i) => (
              <span key={`blank-${i}`} className="py-2" />
            ))}

            {/* Days in Month */}
            {daysInMonth.map((day, i) => {
              const dayStr = format(day, 'yyyy-MM-dd');
              const isToday = isSameDay(day, new Date());
              const isSelected = selectedDate === dayStr;
              const hasEvents = (eventsByDate.get(dayStr) || 0) > 0;

              return (
                <button
                  key={i}
                  onClick={() => setSelectedDate(prev => prev === dayStr ? null : dayStr)}
                  className={`py-2 rounded-xl text-xs font-semibold relative transition flex flex-col items-center justify-center ${isSelected
                      ? 'bg-teal-600 text-white shadow-xs'
                      : isToday
                        ? 'bg-teal-50 text-teal-800 border border-teal-300 font-bold'
                        : 'text-gray-700 hover:bg-gray-100'
                    }`}
                >
                  <span>{format(day, 'd')}</span>
                  {hasEvents && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full mt-0.5 ${isSelected ? 'bg-white' : 'bg-teal-500'
                        }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Date Selection Reset */}
          {selectedDate && (
            <div className="mt-3 pt-2 border-t border-gray-100 flex items-center justify-between text-xs">
              <span className="text-[11px] text-gray-600 font-medium">
                Filtering: <strong className="text-teal-700">{format(new Date(selectedDate), 'dd MMMM yyyy')}</strong>
              </span>
              <button
                onClick={() => setSelectedDate(null)}
                className="text-[10px] text-teal-600 font-bold hover:underline"
              >
                Clear Date Filter
              </button>
            </div>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex gap-2 overflow-x-auto pb-1 text-xs">
          {['All', 'Announcements', 'Exams', 'Lectures'].map((t) => (
            <button
              key={t}
              onClick={() => setFilterType(t)}
              className={`px-3 py-1.5 rounded-full font-semibold transition text-xs whitespace-nowrap ${filterType === t
                  ? 'bg-teal-600 text-white shadow-2xs'
                  : 'bg-white text-gray-600 border border-gray-200 hover:border-teal-300'
                }`}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Event List */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
              <i className="fas fa-list-check text-teal-600" />
              <span>
                {selectedDate
                  ? `Events for ${format(new Date(selectedDate), 'dd MMM yyyy')}`
                  : `Upcoming Events (${filteredEvents.length})`}
              </span>
            </h3>
            <span className="text-[10px] text-gray-400">
              {filteredEvents.length} scheduled
            </span>
          </div>

          {filteredEvents.length === 0 ? (
            <div className="card text-center py-8">
              <EmptyState
                icon="fa-calendar-day"
                title="No Events Scheduled"
                message={selectedDate ? `No academic events found on ${selectedDate}` : "No upcoming events matching this filter"}
              />
            </div>
          ) : (
            filteredEvents.map((ev) => {
              const isAnn = ev.type === 'announcement';
              const isExam = ev.type === 'exam';
              const isLecture = ev.type === 'lecture';

              return (
                <div
                  key={ev.id}
                  className={`card border-l-4 transition hover:shadow-xs ${isAnn
                      ? 'border-l-amber-500 bg-amber-50/20'
                      : isExam
                        ? 'border-l-rose-500 bg-rose-50/20'
                        : 'border-l-teal-600 bg-teal-50/20'
                    }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={`badge text-[9px] font-bold uppercase py-0.5 px-2 rounded-full ${isAnn
                            ? 'bg-amber-100 text-amber-800 border border-amber-200'
                            : isExam
                              ? 'bg-rose-100 text-rose-800 border border-rose-200'
                              : 'bg-teal-100 text-teal-800 border border-teal-200'
                          }`}
                      >
                        {ev.type}
                      </span>
                      {ev.authorRole && (
                        <span className="text-[10px] text-gray-500">
                          {ev.authorName} ({ev.authorRole})
                        </span>
                      )}
                    </div>

                    {/* Actual Date and Timing */}
                    <div className="text-right flex-shrink-0">
                      <span className="text-xs font-bold text-gray-800 block">
                        {ev.date}
                      </span>
                      <span className="text-[10px] font-semibold text-teal-700 flex items-center justify-end gap-1">
                        <i className="far fa-clock text-[9px]" />
                        {ev.time || '10:00 AM'}
                      </span>
                    </div>
                  </div>

                  <h4 className="text-sm font-bold text-gray-900 leading-snug">{ev.title}</h4>
                  {ev.description && (
                    <p className="text-xs text-gray-600 mt-1 leading-relaxed">{ev.description}</p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Add Event Modal for Admin / Faculty */}
      <AnimatePresence>
        {showAddEventModal && (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShowAddEventModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                  <i className="fas fa-calendar-plus text-teal-600" />
                  <span>Schedule Academic Calendar Event</span>
                </h3>
                <button onClick={() => setShowAddEventModal(false)} className="text-gray-400 hover:text-gray-600">
                  <i className="fas fa-times text-xs" />
                </button>
              </div>

              <div>
                <label className="text-[10px] font-bold text-gray-500 uppercase">Event Title</label>
                <input
                  value={newEventTitle}
                  onChange={(e) => setNewEventTitle(e.target.value)}
                  placeholder="e.g. Physiology Grand Revision Lecture"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-teal-500 mt-1"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase">Actual Date</label>
                  <input
                    type="date"
                    value={newEventDate}
                    onChange={(e) => setNewEventDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-teal-500 mt-1"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase">Actual Timing</label>
                  <input
                    value={newEventTime}
                    onChange={(e) => setNewEventTime(e.target.value)}
                    placeholder="e.g. 10:30 AM"
                    className="w-full px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-teal-500 mt-1"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-gray-500 uppercase">Category</label>
                <select
                  value={newEventType}
                  onChange={(e) => setNewEventType(e.target.value as any)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-teal-500 mt-1 bg-white"
                >
                  <option value="announcement">Announcement</option>
                  <option value="exam">Examination / Drill</option>
                  <option value="lecture">Lecture / Clinical Session</option>
                  <option value="deadline">Academic Deadline</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-bold text-gray-500 uppercase">Description</label>
                <textarea
                  value={newEventDesc}
                  onChange={(e) => setNewEventDesc(e.target.value)}
                  placeholder="Brief syllabus outline or instructions..."
                  rows={2}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-teal-500 mt-1 resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  onClick={() => setShowAddEventModal(false)}
                  className="px-3 py-1.5 bg-gray-100 text-gray-700 rounded-lg text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateEvent}
                  disabled={!newEventTitle.trim()}
                  className="px-4 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-bold disabled:opacity-50 transition"
                >
                  Save Event
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ==================== ANALYTICS SCREEN ====================
export function AnalyticsScreen({
  onBack,
  onNavigate
}: {
  onBack: () => void;
  onNavigate?: (screen: string, data?: any) => void;
}) {
  const { user } = useAuth();

  return (
    <div>
      <Header
        title="Performance Analytics"
        subtitle="Drill history, score trends & diagnostic insights"
        showBack
        onBack={onBack}
        gradient={false}
      />
      <div className="p-4">
        <PerformanceAnalyticsView
          studentId={user?.id}
          onNavigateToQuizzes={() => onNavigate?.('quizzes')}
        />
      </div>
    </div>
  );
}
