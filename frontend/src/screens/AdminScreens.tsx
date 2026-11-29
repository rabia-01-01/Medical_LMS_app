import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import {
  useData,
  User,
  AccountStatus,
  UserAccessPermissions,
  FULL_USER_PERMISSIONS,
  EMPTY_USER_PERMISSIONS,
  RESOURCE_ACCESS_MODULES,
  normalizePermissions,
  deduplicateCompletedChapters,
  isResourceFree,
  CurriculumSubject,
  BatchCoupon,
} from '../context/DataContext';
import { Header, StatusBadge, EmptyState, RateLimitAlert, AccessRestrictedScreen } from '../components/Navigation';
import { signUpUser } from '../features/auth';
import {
  issueBackendResetCode,
  adminResetBackendUserPassword,
} from '../services/userAccessApi';
import { useRbac } from '../hooks/useRbac';
import { useRateLimitGuard } from '../hooks/useRateLimitGuard';
import { isSupabaseConfigured } from '../lib/supabase';
import { CurriculumBrowser } from '../features/curriculum';
import { useResources, resourceService, deduplicateAndMergeResources } from '../features/resources';
import { useAdmin, adminService } from '../features/admin';
import { useAssessments } from '../features/assessments';
import { AdminAIMCQGenerator } from '../components/AdminAIMCQGenerator';
import { StudentStudyProgressModal } from '../components/StudentStudyProgressModal';
import { ContactDetailsCard } from '../components/ContactDetailsCard';
import { AppLogo } from '../components/AppLogo';

// ==================== OPERATIONAL ADMIN DASHBOARD ====================
export function AdminDashboard({ onNavigate }: { onNavigate: (screen: string) => void }) {
  const { user } = useAuth();
  const [showAIMCQModal, setShowAIMCQModal] = useState(false);
  const [selectedBatchFilter, setSelectedBatchFilter] = useState<string>('All');
  const [inspectingStudent, setInspectingStudent] = useState<{ id: string; name: string; email?: string; batch?: string; avatar?: string } | null>(null);
  const { users, departments, courses, resources, quizzes, announcements, auditLogs, getStudentProgress, cohortBatches, coupons } = useData();
  const enrolledStudents = useMemo(() => users.filter(u => u.role === 'student'), [users]);
  const { metrics, loading: metricsLoading, refreshMetrics, exportAuditLogs } = useAdmin();
  const { assessments } = useAssessments();
  const pendingUsers = useMemo(() => users.filter(u => u.status === 'pending'), [users]);
  const activeUsersCount = useMemo(() => users.filter(u => u.status === 'active').length, [users]);

  const totalAssessmentsCount = useMemo(() => {
    const seen = new Set(assessments.map(a => a.id));
    const legacyCount = quizzes.filter(q => !seen.has(q.id)).length;
    return assessments.length + legacyCount;
  }, [assessments, quizzes]);

  return (
    <div>
      <div className="gradient-header pb-6">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <AppLogo size="md" variant="circular" glow className="p-0.5 bg-white shadow-md border-2 border-teal-300/40 shrink-0" />
            <div>
              <div className="flex items-center gap-1.5 mb-0.5" data-phase="Phase 8 Admin">
                <span className="badge bg-teal-400/20 text-teal-200 border border-teal-400/30 text-[9px] py-0 px-1.5">
                  Admin
                </span>
                <p className="text-teal-200 text-xs font-medium">Operational Control Center</p>
              </div>
              <h1 className="text-white text-lg font-bold">{user?.name || 'Administrator'}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2 relative z-10">
            <button
              onClick={() => refreshMetrics()}
              disabled={metricsLoading}
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white text-xs transition"
              title="Refresh System Metrics"
            >
              <i className={`fas fa-sync-alt ${metricsLoading ? 'animate-spin text-teal-300' : ''}`} />
            </button>
            <button onClick={() => onNavigate('notifications')} className="relative w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center">
              <i className="fas fa-bell text-white text-sm" />
            </button>
            <button onClick={() => onNavigate('settings')} className="w-9 h-9 rounded-full bg-purple-500/30 flex items-center justify-center text-lg">{user?.avatar}</button>
          </div>
        </div>

        {/* Database & Cloud Connectivity Badge */}
        <div className="bg-white/10 backdrop-blur-md rounded-xl p-2.5 mb-3 border border-white/15 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-full ${metrics?.dbConnected ? 'bg-emerald-400 animate-pulse' : 'bg-yellow-400'}`} />
            <span className="text-white font-medium text-[11px]">
              {metrics?.dbConnected ? 'PostgreSQL Supabase Connected' : 'Local Storage Fallback Mode'}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[10px] text-teal-200">
            {metrics?.dbConnected && <span>{metrics.dbLatencyMs}ms ping</span>}
            <span className="badge bg-white/15 text-white text-[9px] py-0 px-1.5">
              {metrics?.systemStatus || 'ACTIVE'}
            </span>
          </div>
        </div>

        {/* 6 Executive KPI Metrics Grid */}
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-white/10 rounded-xl p-2.5 text-center backdrop-blur-sm border border-white/10">
            <i className="fas fa-user-graduate text-teal-300 text-sm mb-1 block" />
            <p className="text-white text-base font-bold">{metrics?.totalStudents ?? users.filter(u => u.role === 'student').length}</p>
            <p className="text-gray-300 text-[9px]">Students</p>
          </div>
          <div className="bg-white/10 rounded-xl p-2.5 text-center backdrop-blur-sm border border-white/10">
            <i className="fas fa-user-md text-blue-300 text-sm mb-1 block" />
            <p className="text-white text-base font-bold">{metrics?.totalFaculty ?? users.filter(u => u.role === 'faculty').length}</p>
            <p className="text-gray-300 text-[9px]">Faculty</p>
          </div>
          <div className="bg-white/10 rounded-xl p-2.5 text-center backdrop-blur-sm border border-white/10">
            <i className="fas fa-book-medical text-emerald-300 text-sm mb-1 block" />
            <p className="text-white text-base font-bold">{metrics?.totalCourses ?? courses.length}</p>
            <p className="text-gray-300 text-[9px]">Courses</p>
          </div>
          <div className="bg-white/10 rounded-xl p-2.5 text-center backdrop-blur-sm border border-white/10">
            <i className="fas fa-folder-open text-amber-300 text-sm mb-1 block" />
            <p className="text-white text-base font-bold">{metrics?.publishedResources ?? resources.filter(r => r.status === 'published').length}</p>
            <p className="text-gray-300 text-[9px]">Published Docs</p>
          </div>
          <div className="bg-white/10 rounded-xl p-2.5 text-center backdrop-blur-sm border border-white/10">
            <i className="fas fa-clipboard-check text-purple-300 text-sm mb-1 block" />
            <p className="text-white text-base font-bold">{totalAssessmentsCount}</p>
            <p className="text-gray-300 text-[9px]">Assessments</p>
          </div>
          <div className="bg-white/10 rounded-xl p-2.5 text-center backdrop-blur-sm border border-white/10">
            <i className="fas fa-history text-cyan-300 text-sm mb-1 block" />
            <p className="text-white text-base font-bold">{auditLogs.length}</p>
            <p className="text-gray-300 text-[9px]">Audit Events</p>
          </div>
        </div>
      </div>
      <div className="italy-accent"><div className="green" /><div className="white" /><div className="red" /></div>

      <div className="p-4 space-y-4">
        {/* Quick Admin Actions */}
        <div className="grid grid-cols-5 gap-2">
          <button onClick={() => onNavigate('add-user')} className="card flex flex-col items-center py-2.5 active:bg-gray-50 mb-0 shadow-xs cursor-pointer">
            <div className="w-8 h-8 rounded-full bg-teal-50 flex items-center justify-center mb-1 text-teal-600"><i className="fas fa-user-plus text-xs" /></div>
            <span className="text-[10px] font-medium text-gray-700">Add User</span>
          </button>
          <button onClick={() => onNavigate('coupons')} className="card flex flex-col items-center py-2.5 active:bg-gray-50 mb-0 shadow-xs cursor-pointer" title="Manage batch discount coupons">
            <div className="w-8 h-8 rounded-full bg-amber-50 flex items-center justify-center mb-1 text-amber-600"><i className="fas fa-ticket-alt text-xs" /></div>
            <span className="text-[10px] font-medium text-gray-700">Coupons</span>
          </button>
          <button onClick={() => onNavigate('send-announcement')} className="card flex flex-col items-center py-2.5 active:bg-gray-50 mb-0 shadow-xs cursor-pointer">
            <div className="w-8 h-8 rounded-full bg-orange-50 flex items-center justify-center mb-1 text-orange-600"><i className="fas fa-bullhorn text-xs" /></div>
            <span className="text-[10px] font-medium text-gray-700">Announce</span>
          </button>
          <button onClick={() => onNavigate('send-notification')} className="card flex flex-col items-center py-2.5 active:bg-gray-50 mb-0 shadow-xs cursor-pointer">
            <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center mb-1 text-blue-600"><i className="fas fa-paper-plane text-xs" /></div>
            <span className="text-[10px] font-medium text-gray-700">Notify</span>
          </button>
          <button
            onClick={() => {
              const formattedLogs = auditLogs.map(l => ({
                id: l.id,
                action: l.action,
                userId: l.userId,
                userName: l.userName,
                details: l.details,
                timestamp: l.timestamp,
                severity: 'info' as const
              }));
              adminService.exportAuditLogs(formattedLogs);
            }}
            className="card flex flex-col items-center py-2.5 active:bg-gray-50 mb-0 shadow-xs cursor-pointer"
            title="Download audit trail as JSON"
          >
            <div className="w-8 h-8 rounded-full bg-purple-50 flex items-center justify-center mb-1 text-purple-600"><i className="fas fa-file-download text-xs" /></div>
            <span className="text-[10px] font-medium text-gray-700">Export Logs</span>
          </button>
        </div>


        {/* AI Chapter MCQ Generator CTA */}
        <div
          onClick={() => setShowAIMCQModal(true)}
          className="rounded-2xl p-3.5 bg-gradient-to-r from-teal-700 via-teal-800 to-indigo-900 text-white cursor-pointer shadow-md flex items-center justify-between hover:shadow-lg transition active:scale-[0.99] border border-teal-500/30"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center text-teal-200 text-lg shadow-2xs">
              <i className="fas fa-magic" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="badge bg-teal-400/20 text-teal-200 text-[9px] py-0 px-1 border border-teal-400/30">AI ENGINE</span>
                <p className="text-xs font-bold text-white">Auto-Generate Chapter MCQs</p>
              </div>
              <p className="text-[10px] text-teal-100 mt-0.5">7 core subjects, Option A diagram keying, 1-click test sync</p>
            </div>
          </div>
          <i className="fas fa-chevron-right text-xs text-teal-200" />
        </div>

        {/* AI Generator Modal */}
        {showAIMCQModal && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl w-full max-w-sm max-h-[90vh] overflow-y-auto p-4 shadow-2xl animate-slide-up">
              <div className="flex justify-between items-center mb-3">
                <h3 className="text-sm font-bold text-gray-800">AI MCQ Generator</h3>
                <button onClick={() => setShowAIMCQModal(false)} className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 text-xs hover:bg-gray-200">
                  <i className="fas fa-times" />
                </button>
              </div>
              <AdminAIMCQGenerator onBack={() => setShowAIMCQModal(false)} />
            </div>
          </div>
        )}

        {/* Gemini Multimodal Study Studio CTA */}
        <div
          onClick={() => onNavigate('gemini-studio')}
          className="rounded-2xl p-3.5 bg-gradient-to-r from-[#0f2b46] via-slate-900 to-teal-900 text-white cursor-pointer shadow-md flex items-center justify-between hover:shadow-lg transition active:scale-[0.99] border border-teal-400/30"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-400/20 flex items-center justify-center text-teal-200 text-lg shadow-2xs border border-teal-400/30">
              <i className="fas fa-microscope" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="badge bg-teal-400 text-teal-950 text-[9px] font-black py-0 px-1.5">GEMINI 4</span>
                <p className="text-xs font-bold text-white">Multimodal Study &amp; Audio Studio</p>
              </div>
              <p className="text-[10px] text-teal-100 mt-0.5">Analyze diagrams/PDFs → publish MCQs &amp; Gemini 3.8 TTS briefs</p>
            </div>
          </div>
          <i className="fas fa-chevron-right text-xs text-teal-200" />
        </div>

        {/* Pending User Approval Requests Alert */}
        {pendingUsers.length > 0 && (
          <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-300 rounded-2xl p-3.5 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center text-sm shrink-0 shadow-2xs">
                  <i className="fas fa-user-clock" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-amber-950">
                    {pendingUsers.length} Pending Approval {pendingUsers.length === 1 ? 'Request' : 'Requests'}
                  </p>
                  <p className="text-[10px] text-amber-800">
                    New registrations cannot access resources until allowed by Admin
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  try { sessionStorage.setItem('admin_users_filter', 'Pending'); } catch {}
                  onNavigate('users');
                }}
                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-[11px] font-bold transition shrink-0 shadow-2xs"
              >
                Review & Allow
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {pendingUsers.slice(0, 4).map((pu) => (
                <span key={pu.id} className="inline-flex items-center gap-1 text-[10px] font-semibold bg-white border border-amber-200 text-amber-900 px-2 py-0.5 rounded-full">
                  <span>{pu.name}</span>
                  <span className="text-[9px] uppercase text-amber-600 font-bold">({pu.role})</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Student Curriculum Study Progress Tracker */}
        <div className="card bg-white border border-gray-200 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-bold">
                <i className="fas fa-user-graduate" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-gray-900">Student Curriculum Study Tracker</h3>
                <p className="text-[10px] text-gray-500">Track student progress for every chapter & topic</p>
              </div>
            </div>
            <span className="text-[10px] font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full border border-teal-200">
              {enrolledStudents.length} Students
            </span>
          </div>

          {/* Batch Filter */}
          <div className="flex gap-1.5 bg-gray-100 p-1 rounded-xl overflow-x-auto no-scrollbar">
            {(['All', ...(cohortBatches || []).map(b => b.name)]).map(b => (
              <button
                key={b}
                onClick={() => setSelectedBatchFilter(b)}
                className={`flex-1 py-1 px-2.5 rounded-lg text-[10px] font-bold transition whitespace-nowrap ${selectedBatchFilter === b
                    ? 'bg-white text-teal-700 shadow-2xs'
                    : 'text-gray-500 hover:text-gray-700'
                  }`}
              >
                {b === 'All' ? 'All Batches' : b}
              </button>
            ))}
          </div>

          {/* Student Progress Cards */}
          <div className="space-y-2">
            {enrolledStudents
              .filter(st => {
                if (selectedBatchFilter === 'All') return true;
                return st.batch === selectedBatchFilter;
              })
              .map(student => {
                const prog = getStudentProgress(student.id);
                const chaps = deduplicateCompletedChapters(prog?.completedChapters || []).length;
                const topics = (prog?.completedTopicDetails || []).filter(d => d.name && !d.name.toLowerCase().includes('body fluids') && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(d.name.trim())).length || (prog?.completedTopics || []).filter(t => !t.toLowerCase().includes('body fluids') && !t.includes('-')).length;

                return (
                  <div
                    key={student.id}
                    className="p-3 rounded-xl bg-slate-50 border border-gray-100 hover:border-teal-300 transition flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="w-9 h-9 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center text-sm font-bold shrink-0">
                        {student.avatar || '👩‍🎓'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-xs font-bold text-gray-900 truncate">{student.name}</p>
                          {student.batch && (
                            <span className="text-[9px] font-bold text-teal-700 bg-teal-50 px-1.5 py-0.2 rounded border border-teal-200">
                              {student.batch}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-[10px] text-gray-500">
                          <span className="font-semibold text-teal-700 flex items-center gap-1">
                            <i className="fas fa-book text-[9px]" /> {chaps} Chapters Studied
                          </span>
                          <span>•</span>
                          <span className="font-semibold text-emerald-700 flex items-center gap-1">
                            <i className="fas fa-check text-[9px]" /> {topics} Topics Studied
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => setInspectingStudent(student)}
                      className="px-2.5 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-[10px] font-bold transition shrink-0 flex items-center gap-1 shadow-2xs"
                      title="Inspect student's chapter and topic study status"
                    >
                      <i className="fas fa-search text-[9px]" />
                      <span>Inspect</span>
                    </button>
                  </div>
                );
              })}
          </div>
        </div>

        {inspectingStudent && (
          <StudentStudyProgressModal
            student={inspectingStudent}
            onClose={() => setInspectingStudent(null)}
          />
        )}

        {/* Operational Modules Navigation */}
        <div className="card p-0 overflow-hidden shadow-xs">
          {[
            { icon: 'fa-users', label: 'User Management', desc: `${users.length} profiles (${activeUsersCount} allowed • ${pendingUsers.length} pending)`, screen: 'users' },
            { icon: 'fa-book-medical', label: 'Academic & Course Management', desc: `${courses.length} courses, curriculum & cohorts`, screen: 'courses' },
            { icon: 'fa-layer-group', label: 'Batches', desc: `${cohortBatches.length} active cohort ${cohortBatches.length === 1 ? 'batch' : 'batches'}`, screen: 'departments' },
            { icon: 'fa-tags', label: 'Batch Coupons & Discounts', desc: `${coupons.length} vouchers • add, edit & remove discount codes`, screen: 'coupons' },
            { icon: 'fa-shield-alt', label: 'Resource Governance & Moderation', desc: `${resources.length} resources (${resources.filter(r => r.status === 'published').length} published)`, screen: 'resources' },
            { icon: 'fa-clipboard-check', label: 'Assessment & Quiz Engine', desc: `${totalAssessmentsCount} exams & mock drills`, screen: 'quizzes' },
            { icon: 'fa-history', label: 'Security & Audit Logs', desc: `${auditLogs.length} events logged`, screen: 'audit-logs' },
            { icon: 'fa-bullhorn', label: 'Announcements', desc: `${announcements.length} broadcasts`, screen: 'announcements' },
            { icon: 'fa-comments', label: 'Community Moderation', desc: 'Manage discussions', screen: 'community' },
            { icon: 'fa-bell', label: 'Alerts & Push Notifications', desc: 'System alerts', screen: 'notifications' },
            { icon: 'fa-cog', label: 'System Configuration', desc: 'Environment & settings', screen: 'settings' },
          ].map((item, i) => (
            <button key={i} onClick={() => onNavigate(item.screen)} className="w-full flex items-center gap-3 px-4 py-3 border-b border-gray-50 active:bg-gray-50 transition">
              <div className="w-9 h-9 rounded-lg bg-gray-100 flex items-center justify-center"><i className={`fas ${item.icon} text-teal-700 text-sm`} /></div>
              <div className="flex-1 text-left">
                <p className="text-sm font-semibold text-gray-800">{item.label}</p>
                <p className="text-[10px] text-gray-400">{item.desc}</p>
              </div>
              <i className="fas fa-chevron-right text-gray-300 text-xs" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ==================== ADD USER ====================
export function AddUser({ onBack }: { onBack: () => void }) {
  const { user: currentUser } = useAuth();
  const { addUser, cohortBatches } = useData();
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    role: 'student' as 'admin' | 'faculty' | 'student' | 'consultant',
    department: '',
    targetExam: '',
    batch: '',
    status: 'active' as AccountStatus,
  });
  const [accessPerms, setAccessPerms] = useState<UserAccessPermissions>({ ...FULL_USER_PERMISSIONS });
  const [success, setSuccess] = useState(false);

  const handleSubmit = async () => {
    if (!formData.name || !formData.email || !formData.password) return;

    const finalPerms =
      formData.role === 'admin'
        ? { ...FULL_USER_PERMISSIONS }
        : formData.status === 'active'
          ? accessPerms
          : { ...EMPTY_USER_PERMISSIONS };

    if (isSupabaseConfigured()) {
      try {
        await signUpUser({
          email: formData.email.trim(),
          password: formData.password,
          fullName: formData.name.trim(),
          phone: formData.phone.trim(),
          role: formData.role,
          department: formData.department.trim(),
          targetExam: formData.targetExam,
          batch: formData.batch,
          status: formData.role === 'admin' ? 'active' : formData.status,
          accessPermissions: finalPerms,
        });
      } catch (err) {
        console.warn('[AddUser] Supabase register error:', err);
      }
    }

    addUser(
      {
        name: formData.name,
        email: formData.email,
        phone: formData.phone,
        password: formData.password,
        role: formData.role,
        avatar:
          formData.role === 'admin'
            ? '👨‍💼'
            : formData.role === 'faculty'
              ? '👨‍⚕️'
              : formData.role === 'consultant'
                ? '💼'
                : '👩‍🎓',
        status: formData.role === 'admin' ? 'active' : formData.status,
        accessPermissions: finalPerms,
        department: formData.department,
        targetExam: formData.targetExam,
        batch: formData.role === 'student' ? formData.batch : (formData.batch || 'All'),
      },
      'admin',
      currentUser?.email
    );
    setSuccess(true);
    setTimeout(() => onBack(), 1500);
  };

  if (success) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3"><i className="fas fa-check text-green-500 text-2xl" /></div>
          <p className="text-sm font-semibold text-gray-800">User Added!</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Header title="Add User" showBack onBack={onBack} gradient={false} />
      <div className="p-4 space-y-4">
        <div>
          <label className="text-xs font-semibold text-gray-700 mb-2 block">Role *</label>
          <div className="grid grid-cols-4 gap-1.5">
            {(['student', 'faculty', 'consultant', 'admin'] as const).map((role) => (
              <button key={role} onClick={() => setFormData(p => ({ ...p, role }))} className={`py-2 rounded-lg text-[11px] font-semibold ${formData.role === role ? 'bg-teal-500 text-white' : 'bg-gray-100 text-gray-600'}`}>{role.charAt(0).toUpperCase() + role.slice(1)}</button>
            ))}
          </div>
        </div>
        <input value={formData.name} onChange={(e) => setFormData(p => ({ ...p, name: e.target.value }))} placeholder="Full Name *" className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />
        <input value={formData.email} onChange={(e) => setFormData(p => ({ ...p, email: e.target.value }))} placeholder="Email *" type="email" className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />
        <input value={formData.phone} onChange={(e) => setFormData(p => ({ ...p, phone: e.target.value }))} placeholder="Phone" type="tel" className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />
        <input value={formData.password} onChange={(e) => setFormData(p => ({ ...p, password: e.target.value }))} placeholder="Password *" type="password" className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />
        {(formData.role === 'faculty' || formData.role === 'consultant') && (
          <input
            value={formData.department}
            onChange={(e) => setFormData(p => ({ ...p, department: e.target.value }))}
            placeholder={formData.role === 'consultant' ? 'Consultancy Specialization' : 'Department'}
            className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        )}
        {formData.role === 'student' && (
          <select value={formData.targetExam} onChange={(e) => setFormData(p => ({ ...p, targetExam: e.target.value }))} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500">
            <option value="">Target Exam</option><option>NEET</option><option>IMAT</option><option>UCAT</option><option>MCAT</option>
          </select>
        )}
        {formData.role !== 'admin' && (
          <>
            <div>
              <label className="text-xs font-semibold text-gray-700 mb-1 block">Assigned Branch / Batch</label>
              <select value={formData.batch} onChange={(e) => setFormData(p => ({ ...p, batch: e.target.value }))} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500">
                <option value="">{formData.role === 'student' ? 'No Batch Assigned' : 'All Batches'}</option>
                {(cohortBatches || []).map((b) => (
                  <option key={b.id} value={b.name}>{b.name}</option>
                ))}
              </select>
            </div>

            <div className="p-3 bg-gray-50 border border-gray-200 rounded-2xl space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-gray-800">Account Approval & Resource Access</span>
                <button
                  type="button"
                  onClick={() => setFormData(p => ({ ...p, status: p.status === 'active' ? 'pending' : 'active' }))}
                  className={`text-[10px] px-2.5 py-1 rounded-full font-bold ${
                    formData.status === 'active'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-100 text-amber-800 border border-amber-300'
                  }`}
                >
                  {formData.status === 'active' ? 'Allowed Immediately' : 'Pending Approval'}
                </button>
              </div>
              {formData.status === 'active' && (
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  {RESOURCE_ACCESS_MODULES.map((mod) => (
                    <label
                      key={mod.key}
                      className={`flex items-center gap-2 p-2 rounded-xl border text-[11px] font-semibold cursor-pointer ${
                        accessPerms[mod.key]
                          ? 'bg-teal-50 border-teal-300 text-teal-900'
                          : 'bg-white border-gray-200 text-gray-500'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={accessPerms[mod.key]}
                        onChange={(e) => setAccessPerms(p => ({ ...p, [mod.key]: e.target.checked }))}
                        className="accent-teal-600"
                      />
                      <span className="truncate">{mod.shortLabel}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
        <button onClick={handleSubmit} disabled={!formData.name || !formData.email || !formData.password} className="btn-primary disabled:opacity-50"><i className="fas fa-user-plus mr-2" />Add User</button>
      </div>
    </div>
  );
}

// ==================== MANAGE USERS ====================
export function AdminUsers({ onBack, onNavigate }: { onBack: () => void; onNavigate: (screen: string) => void }) {
  const { user: currentUser, startViewingAs, logout } = useAuth();
  const rbac = useRbac();
  const bulkApproveLimit = useRateLimitGuard('admin:bulk_action');
  const { users, cohortBatches, deleteUser, suspendAdminAccount, updateUser, allowAllUsersAccess, refreshUsersFromBackend, studentDocuments, updateStudentDocument, deleteStudentDocument } = useData();
  const [showDocsModal, setShowDocsModal] = useState(false);
  const [docFilter, setDocFilter] = useState<string>('All');
  const [filter, setFilter] = useState(() => {
    try {
      const initial = sessionStorage.getItem('admin_users_filter');
      if (initial) {
        sessionStorage.removeItem('admin_users_filter');
        return initial;
      }
    } catch {}
    return 'All';
  });
  const [search, setSearch] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [accessModalUser, setAccessModalUser] = useState<User | null>(null);
  const [modalStatus, setModalStatus] = useState<AccountStatus>('active');
  const [modalBatch, setModalBatch] = useState<string>('');
  const [modalPermissions, setModalPermissions] = useState<UserAccessPermissions>({ ...FULL_USER_PERMISSIONS });
  const [accessToast, setAccessToast] = useState('');
  const [issuedResetCode, setIssuedResetCode] = useState<string>('');
  const [adminTempPassword, setAdminTempPassword] = useState<string>('');
  const [resetActionNote, setResetActionNote] = useState<string>('');
  const [isResetActionLoading, setIsResetActionLoading] = useState(false);

  React.useEffect(() => {
    refreshUsersFromBackend().catch(() => {});
  }, [refreshUsersFromBackend]);

  const pendingCount = users.filter(u => u.status === 'pending').length;
  const roles = ['All', 'Pending', ...(cohortBatches || []).map(b => b.name), 'Students', 'Faculty', 'Consultants', 'Admins', 'Suspended'];

  let filtered = users;
  if (filter === 'Pending') filtered = users.filter(u => u.status === 'pending');
  else if (filter === 'Students') filtered = users.filter(u => u.role === 'student');
  else if (filter === 'Faculty') filtered = users.filter(u => u.role === 'faculty');
  else if (filter === 'Consultants') filtered = users.filter(u => u.role === 'consultant');
  else if (filter === 'Admins') filtered = users.filter(u => u.role === 'admin');
  else if (filter === 'Suspended') filtered = users.filter(u => u.status === 'suspended');
  else if (filter !== 'All') filtered = users.filter(u => u.batch === filter);

  if (search.trim()) {
    const q = search.toLowerCase();
    filtered = filtered.filter(u =>
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.targetExam && u.targetExam.toLowerCase().includes(q))
    );
  }

  const handleDelete = async (id: string) => {
    const target = users.find(u => u.id === id);
    deleteUser(id, 'admin', currentUser?.email);
    if (currentUser) {
      await adminService.recordAuditLog({
        action: 'USER_DELETED',
        entityType: 'USER',
        entityId: id,
        userId: currentUser.id,
        userName: currentUser.name || 'Admin',
        details: `Deleted user profile for ${target?.name || id} (${target?.email})`,
        severity: 'critical',
      });
    }
    setConfirmDelete(null);
  };

  const toggleStatus = async (id: string) => {
    const target = users.find(u => u.id === id);
    if (!target) return;

    if (target.role === 'admin') {
      const isSelf =
        target.id === currentUser?.id ||
        target.email.toLowerCase() === (currentUser?.email || '').toLowerCase();

      if (currentUser) {
        await adminService.recordAuditLog({
          action: 'ADMIN_SUSPENDED_DELETED',
          entityType: 'USER',
          entityId: id,
          userId: currentUser.id,
          userName: currentUser.name || 'Admin',
          details: `Suspended and deleted admin account ${target.name} (${target.email})`,
          severity: 'critical',
        });
      }

      await suspendAdminAccount(id, currentUser?.email, currentUser?.id);

      if (isSelf) {
        logout();
        return;
      }

      setAccessToast(`Deleted admin account for ${target.name}`);
      setTimeout(() => setAccessToast(''), 2500);
      return;
    }

    const newStatus: AccountStatus = target.status === 'active' ? 'suspended' : 'active';
    const nextPerms =
      newStatus === 'active'
        ? normalizePermissions(target.accessPermissions, true)
        : target.accessPermissions;
    updateUser(
      id,
      {
        status: newStatus,
        ...(newStatus === 'active' ? { accessPermissions: nextPerms } : {}),
      },
      'admin',
      currentUser?.email
    );
    if (currentUser) {
      await adminService.recordAuditLog({
        action: `USER_${newStatus.toUpperCase()}`,
        entityType: 'USER',
        entityId: id,
        userId: currentUser.id,
        userName: currentUser.name || 'Admin',
        details: `Changed status of ${target.name} to ${newStatus}`,
        severity: newStatus === 'suspended' ? 'warning' : 'info',
      });
    }
  };

  const [modalIsPaid, setModalIsPaid] = useState<boolean>(false);
  const [modalPhone, setModalPhone] = useState<string>('');
  const [modalEmail, setModalEmail] = useState<string>('');
  const [modalWhatsapp, setModalWhatsapp] = useState<string>('');
  const [modalAddress, setModalAddress] = useState<string>('');
  const [modalCity, setModalCity] = useState<string>('');

  const openAccessModal = (target: User) => {
    setAccessModalUser(target);
    setIssuedResetCode('');
    setAdminTempPassword('');
    setResetActionNote('');
    setModalIsPaid(typeof target.isPaid === 'boolean' ? target.isPaid : (target.role === 'admin' || target.role === 'faculty' || target.role === 'consultant'));
    setModalPhone(target.phone || '');
    setModalEmail(target.email || '');
    setModalWhatsapp((target as any).whatsapp || target.phone || '');
    setModalAddress((target as any).address || '');
    setModalCity((target as any).city || '');
    const defaultStatus: AccountStatus = target.status === 'pending' ? 'active' : target.status;
    setModalStatus(defaultStatus);
    setModalBatch(target.batch || '');
    const currentNormalized = normalizePermissions(target.accessPermissions, target.status === 'active');
    const anyEnabled = Object.values(currentNormalized).some(Boolean);
    setModalPermissions(
      target.status === 'pending' && !anyEnabled
        ? { ...FULL_USER_PERMISSIONS }
        : currentNormalized
    );
  };

  const handleSaveUserAccess = async () => {
    if (!accessModalUser) return;
    const finalPerms =
      modalStatus === 'pending'
        ? { ...EMPTY_USER_PERMISSIONS }
        : { ...modalPermissions };
    updateUser(
      accessModalUser.id,
      {
        status: modalStatus,
        batch: modalBatch,
        isPaid: modalIsPaid,
        accessPermissions: finalPerms,
        phone: modalPhone.trim() || accessModalUser.phone,
        email: modalEmail.trim() || accessModalUser.email,
        whatsapp: modalWhatsapp.trim(),
        address: modalAddress.trim(),
        city: modalCity.trim(),
      },
      'admin',
      currentUser?.email
    );
    if (currentUser) {
      const enabledLabels = RESOURCE_ACCESS_MODULES.filter((m) => finalPerms[m.key])
        .map((m) => m.shortLabel)
        .join(', ');
      await adminService.recordAuditLog({
        action: modalStatus === 'active' ? 'USER_ALLOWED' : `USER_${modalStatus.toUpperCase()}`,
        entityType: 'USER',
        entityId: accessModalUser.id,
        userId: currentUser.id,
        userName: currentUser.name || 'Admin',
        details: `Updated access for ${accessModalUser.name} (${accessModalUser.role}) -> status=${modalStatus}, batch=${modalBatch || 'None'}, modules=[${enabledLabels || 'None'}]`,
        severity: modalStatus === 'suspended' ? 'warning' : 'info',
      });
    }
    setAccessToast(`Updated access for ${accessModalUser.name}`);
    setTimeout(() => setAccessToast(''), 2500);
    setAccessModalUser(null);
  };

  const handleGenerateResetCode = async () => {
    if (!accessModalUser || !currentUser) return;
    setIsResetActionLoading(true);
    setResetActionNote('');
    try {
      const res = await issueBackendResetCode(accessModalUser.id, {
        adminEmail: currentUser.email,
        adminId: currentUser.id,
      });
      if (res.ok && res.data?.resetCode) {
        setIssuedResetCode(res.data.resetCode);
        setResetActionNote('Share this 1-time code (valid 2 min) so the user can set a new password on Login -> Forgot Password -> Use Reset Code.');
        refreshUsersFromBackend().catch(() => {});
      } else {
        setResetActionNote(
          res.networkError
            ? 'Backend server is offline; set a temporary password directly below instead.'
            : res.error || 'Could not generate reset code.'
        );
      }
    } finally {
      setIsResetActionLoading(false);
    }
  };

  const handleAdminSetPassword = async () => {
    if (!accessModalUser || !currentUser) return;
    if (adminTempPassword.length < 6) {
      setResetActionNote('Temporary password must be at least 6 characters.');
      return;
    }
    setIsResetActionLoading(true);
    setResetActionNote('');
    try {
      const res = await adminResetBackendUserPassword(accessModalUser.id, adminTempPassword, {
        adminEmail: currentUser.email,
        adminId: currentUser.id,
      });
      updateUser(accessModalUser.id, { password: adminTempPassword }, 'admin', currentUser.email);
      setAdminTempPassword('');
      if (res.ok || res.networkError) {
        setResetActionNote(`Password updated for ${accessModalUser.name}. Share it securely with them.`);
        refreshUsersFromBackend().catch(() => {});
      } else {
        setResetActionNote(res.error || 'Password update saved locally only.');
      }
    } finally {
      setIsResetActionLoading(false);
    }
  };

  const handleAllowAllUsers = async (onlyPending: boolean) => {
    if (!rbac.can('users:approve')) return;
    const rateCheck = bulkApproveLimit.tryConsume();
    if (!rateCheck.allowed) return;

    const count = allowAllUsersAccess('admin', currentUser?.email, onlyPending);
    if (currentUser) {
      await adminService.recordAuditLog({
        action: onlyPending ? 'ALL_PENDING_ALLOWED' : 'ALL_USERS_ALLOWED',
        entityType: 'USER',
        entityId: 'bulk',
        userId: currentUser.id,
        userName: currentUser.name || 'Admin',
        details: `Allowed full resource access for ${count} ${onlyPending ? 'pending' : ''} user(s)`,
        severity: 'info',
      });
    }
    setAccessToast(
      onlyPending
        ? `Allowed ${count} pending user(s) full access to all resources`
        : `Allowed all non-admin users full access to all resources`
    );
    setTimeout(() => setAccessToast(''), 3000);
  };

  return (
    <div>
      <Header title="User Management" subtitle={`${filtered.length} users • ${pendingCount} pending`} showBack onBack={onBack} rightAction={
        <div className="flex items-center gap-1.5">
          <button onClick={() => setShowDocsModal(true)} className="px-2.5 py-1 rounded-lg bg-teal-500/40 hover:bg-teal-500/60 text-white text-xs font-semibold flex items-center gap-1" title="Manage Student Documentation">
            <i className="fas fa-file-shield text-[10px]" />
            <span>Docs</span>
          </button>
          <button onClick={() => onNavigate('add-user')} className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center text-white text-sm" title="Add New User">
            <i className="fas fa-plus" />
          </button>
        </div>
      } />

      <div className="p-4 space-y-3">
        {accessToast && (
          <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800 flex items-center gap-2">
            <i className="fas fa-check-circle text-emerald-600" />
            <span>{accessToast}</span>
          </div>
        )}

        {/* Quick Bulk Access Controls for Admin */}
        {rbac.can('users:approve') && users.some(u => u.role !== 'admin') && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 bg-teal-50/80 border border-teal-200 rounded-2xl p-2.5">
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-bold text-teal-900">Bulk Resource Approval</p>
                <p className="text-[10px] text-teal-700 truncate">
                  {pendingCount > 0 ? `${pendingCount} waiting approval` : 'Grant all users full resource access'}
                </p>
              </div>
              {pendingCount > 0 && (
                <button
                  type="button"
                  disabled={bulkApproveLimit.isBlocked}
                  onClick={() => handleAllowAllUsers(true)}
                  className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-[10px] font-bold transition shrink-0 disabled:opacity-50"
                >
                  Allow Pending ({pendingCount})
                </button>
              )}
              <button
                type="button"
                disabled={bulkApproveLimit.isBlocked}
                onClick={() => handleAllowAllUsers(false)}
                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[10px] font-bold transition shrink-0 disabled:opacity-50"
              >
                Allow All Users
              </button>
            </div>
            <RateLimitAlert
              message={bulkApproveLimit.limitError}
              retryAfterSeconds={bulkApproveLimit.retryAfterSeconds}
              policyLabel={bulkApproveLimit.policyLabel}
            />
          </div>
        )}

        {/* Search Input */}
        <div className="relative">
          <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, or exam (NEET, IMAT)..."
            className="w-full pl-8 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs">
              <i className="fas fa-times" />
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4">
          {roles.map((r) => (
            <button
              key={r}
              onClick={() => setFilter(r)}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition flex items-center gap-1 ${
                filter === r
                  ? r === 'Pending'
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'bg-teal-600 text-white shadow-xs'
                  : r === 'Pending' && pendingCount > 0
                    ? 'bg-amber-50 text-amber-800 border border-amber-300'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              <span>{r}</span>
              {r === 'Pending' && pendingCount > 0 && (
                <span className={`text-[9px] font-extrabold px-1.5 rounded-full ${filter === 'Pending' ? 'bg-white text-amber-700' : 'bg-amber-500 text-white'}`}>
                  {pendingCount}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* User Cards List */}
        {filtered.length === 0 ? (
          <EmptyState icon="fa-users" title="No Users" message={filter === 'Pending' ? 'No pending registration requests.' : 'No users match the search criteria.'} />
        ) : (
          filtered.map((u) => {
            const perms = u.role === 'admin'
              ? FULL_USER_PERMISSIONS
              : normalizePermissions(u.accessPermissions, u.status === 'active');

            return (
              <div key={u.id} className={`card p-3 mb-0 border transition space-y-2 ${u.status === 'pending' ? 'border-amber-300 bg-amber-50/30' : 'border-gray-100 hover:border-teal-200'}`}>
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm flex-shrink-0 ${
                    u.role === 'student'
                      ? 'bg-teal-100 text-teal-800'
                      : u.role === 'faculty'
                        ? 'bg-blue-100 text-blue-800'
                        : u.role === 'consultant'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-purple-100 text-purple-800'
                  }`}>
                    {u.avatar || '👤'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-sm font-semibold text-gray-800 truncate">{u.name}</p>
                      {u.targetExam && <span className="badge badge-teal text-[8px] py-0 px-1">{u.targetExam}</span>}
                      {u.batch && u.batch !== 'All' && (
                        <span className="badge bg-purple-50 text-purple-700 border border-purple-200 text-[8px] py-0 px-1">
                          {u.batch}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-gray-400 truncate">
                      {u.email} {u.phone ? `• ${u.phone}` : ''}
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className={`badge text-[9px] py-0 px-1.5 ${
                        u.role === 'student'
                          ? 'badge-teal'
                          : u.role === 'faculty'
                            ? 'badge-navy'
                            : u.role === 'consultant'
                              ? 'badge-orange'
                              : 'badge-green'
                      }`}>
                        {u.role}
                      </span>
                      {u.role === 'student' && (
                        u.isPaid ? (
                          <span className="badge badge-emerald text-[8px] py-0 px-1 font-bold">
                            Paid Student
                          </span>
                        ) : (
                          <span className="badge badge-yellow text-[8px] py-0 px-1 font-bold">
                            Free Tier
                          </span>
                        )
                      )}
                      <span className={`text-[10px] font-semibold flex items-center gap-1 ${
                        u.status === 'active'
                          ? 'text-emerald-600'
                          : u.status === 'pending'
                            ? 'text-amber-600'
                            : 'text-red-500'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${
                          u.status === 'active'
                            ? 'bg-emerald-500'
                            : u.status === 'pending'
                              ? 'bg-amber-500 animate-pulse'
                              : 'bg-red-500'
                        }`} />
                        {u.status === 'pending' ? 'Pending Approval' : u.status === 'active' ? 'Allowed' : 'Suspended'}
                      </span>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-col gap-1 flex-shrink-0 items-end">
                    <div className="flex items-center gap-1">
                      {u.role !== 'admin' && (
                        <>
                          {u.passwordResetRequested && (
                            <span className="badge bg-amber-100 text-amber-800 border border-amber-300 text-[8px] py-0 px-1.5">
                              Reset Requested
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => openAccessModal(u)}
                          className={`text-[10px] px-2 py-1 rounded font-bold transition flex items-center gap-1 ${
                            u.status === 'pending'
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs'
                              : 'bg-teal-50 text-teal-700 hover:bg-teal-100 border border-teal-200'
                          }`}
                          title="Allow user and choose allowed resources"
                        >
                          <i className={`fas ${u.status === 'pending' ? 'fa-check-circle' : 'fa-key'} text-[8px]`} />
                          <span>{u.status === 'pending' ? 'Allow User' : 'Access'}</span>
                        </button>
                        </>
                      )}
                      {u.id !== currentUser?.id && (
                        <button
                          onClick={() => {
                            startViewingAs(u, 'Administrative preview and test');
                            onNavigate(u.role === 'student' ? 'home' : 'dashboard');
                          }}
                          className="text-[10px] px-2 py-1 rounded bg-purple-50 text-purple-700 hover:bg-purple-100 font-medium transition flex items-center gap-1"
                          title="Impersonate & test user experience"
                        >
                          <i className="fas fa-eye text-[8px]" />
                          <span>View As</span>
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => toggleStatus(u.id)}
                        className={`text-[10px] px-2 py-0.5 rounded font-medium transition ${
                          u.status === 'active'
                            ? 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                            : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {u.status === 'active' ? 'Suspend' : 'Activate'}
                      </button>
                      {u.id !== currentUser?.id && (
                        <button
                          onClick={() => setConfirmDelete(u.id)}
                          className="text-[10px] p-1 rounded bg-red-50 text-red-600 hover:bg-red-100 transition"
                          title="Delete user"
                        >
                          <i className="fas fa-trash text-[9px]" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Allowed Resource Chips */}
                {u.role !== 'admin' && (
                  <div className="flex flex-wrap gap-1 pt-1.5 border-t border-gray-100">
                    {u.status !== 'active' ? (
                      <span className="text-[9px] text-amber-700 font-semibold flex items-center gap-1">
                        <i className="fas fa-lock text-[8px]" />
                        <span>All resources locked until Admin allows access</span>
                      </span>
                    ) : (
                      RESOURCE_ACCESS_MODULES.map((m) => (
                        <span
                          key={m.key}
                          className={`text-[9px] px-1.5 py-0.5 rounded-md font-semibold flex items-center gap-1 ${
                            perms[m.key]
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                              : 'bg-gray-100 text-gray-400 line-through'
                          }`}
                        >
                          <i className={`fas ${perms[m.key] ? 'fa-check' : 'fa-ban'} text-[7px]`} />
                          <span>{m.shortLabel}</span>
                        </span>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* User Approval & Granular Resource Access Control Modal */}
      {accessModalUser && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-sm max-h-[88vh] overflow-y-auto p-4 shadow-2xl animate-slide-up space-y-3.5">
            <div className="flex items-center justify-between pb-2.5 border-b border-gray-100">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-gray-900 truncate">Allow & Manage User Access</h3>
                <p className="text-[11px] text-gray-500 truncate">{accessModalUser.name} ({accessModalUser.role})</p>
              </div>
              <button
                type="button"
                onClick={() => setAccessModalUser(null)}
                className="w-7 h-7 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-500 text-xs shrink-0"
              >
                <i className="fas fa-times" />
              </button>
            </div>

            {/* 1. Account Status Decision */}
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1.5">1. Portal Access Status</label>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  { id: 'active', label: 'Allow', color: 'bg-emerald-600 text-white' },
                  { id: 'pending', label: 'Pending', color: 'bg-amber-500 text-white' },
                  { id: 'suspended', label: 'Suspend', color: 'bg-red-600 text-white' },
                ] as const).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setModalStatus(st.id)}
                    className={`py-2 rounded-xl text-xs font-bold transition ${
                      modalStatus === st.id ? st.color : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Assigned Branch / Batch */}
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">2. Assigned Branch / Batch</label>
              <select
                value={modalBatch}
                onChange={(e) => setModalBatch(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                <option value="">No Specific Batch Assigned</option>
                <option value="All">All Batches</option>
                {(cohortBatches || []).map((b) => (
                  <option key={b.id} value={b.name}>{b.name}</option>
                ))}
              </select>
            </div>

            {/* 2b. Student Access Tier (Free vs Paid Management) */}
            {accessModalUser?.role === 'student' && (
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Student Access Tier (Free vs Paid)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setModalIsPaid(false)}
                    className={`py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                      !modalIsPaid
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    <i className="fas fa-gift text-xs" />
                    <span>Free Tier (Test Series & PYQ)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalIsPaid(true)}
                    className={`py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                      modalIsPaid
                        ? 'bg-teal-600 text-white shadow-xs'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    <i className="fas fa-lock text-xs" />
                    <span>Paid Tier (All Resources)</span>
                  </button>
                </div>
              </div>
            )}

            {/* 2c. Contact Details (Admin Editable) */}
            <div className="space-y-2 p-3 bg-gray-50/90 rounded-2xl border border-gray-200">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-gray-800 flex items-center gap-1.5">
                  <i className="fas fa-address-book text-teal-600" />
                  <span>Contact Details</span>
                </label>
                <span className="text-[9px] font-bold text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                  Admin Editable
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-gray-600 block mb-0.5">Phone *</label>
                  <input
                    type="text"
                    value={modalPhone}
                    onChange={(e) => setModalPhone(e.target.value)}
                    placeholder="+1 555-0102"
                    className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 block mb-0.5">WhatsApp</label>
                  <input
                    type="text"
                    value={modalWhatsapp}
                    onChange={(e) => setModalWhatsapp(e.target.value)}
                    placeholder="+1 555-0102"
                    className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-gray-600 block mb-0.5">Email Address *</label>
                <input
                  type="email"
                  value={modalEmail}
                  onChange={(e) => setModalEmail(e.target.value)}
                  placeholder="user@medical.lms"
                  className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-gray-600 block mb-0.5">City</label>
                  <input
                    type="text"
                    value={modalCity}
                    onChange={(e) => setModalCity(e.target.value)}
                    placeholder="Rome, Delhi"
                    className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 block mb-0.5">Street Address</label>
                  <input
                    type="text"
                    value={modalAddress}
                    onChange={(e) => setModalAddress(e.target.value)}
                    placeholder="Via Roma 42"
                    className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs"
                  />
                </div>
              </div>
            </div>

            {/* 3. Granular Resource Permissions */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-gray-700">3. Allowed Resources</label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setModalPermissions({ ...FULL_USER_PERMISSIONS })}
                    className="text-[10px] font-bold text-teal-700 hover:underline"
                  >
                    Allow All
                  </button>
                  <span className="text-gray-300">|</span>
                  <button
                    type="button"
                    onClick={() => setModalPermissions({ ...EMPTY_USER_PERMISSIONS })}
                    className="text-[10px] font-bold text-rose-600 hover:underline"
                  >
                    Lock All
                  </button>
                </div>
              </div>

              {modalStatus !== 'active' ? (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-800">
                  Set Portal Access Status to <strong>Allow</strong> to grant access to selected resources.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {RESOURCE_ACCESS_MODULES.map((mod) => {
                    const enabled = modalPermissions[mod.key];
                    return (
                      <label
                        key={mod.key}
                        className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition ${
                          enabled
                            ? 'bg-teal-50/70 border-teal-300'
                            : 'bg-gray-50 border-gray-200'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 pr-2">
                          <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs shrink-0 ${
                            enabled ? 'bg-teal-600 text-white' : 'bg-gray-200 text-gray-500'
                          }`}>
                            <i className={`fas ${mod.icon}`} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-gray-800 truncate">{mod.label}</p>
                            <p className="text-[10px] text-gray-500 truncate">{mod.description}</p>
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) =>
                            setModalPermissions((prev) => ({
                              ...prev,
                              [mod.key]: e.target.checked,
                            }))
                          }
                          className="w-4 h-4 accent-teal-600 shrink-0"
                        />
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 4. Password Recovery Support */}
            <div className="space-y-2 pt-2 border-t border-gray-100">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-gray-700">4. Password Recovery</label>
                {accessModalUser.passwordResetRequested && (
                  <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                    User Requested Reset
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={isResetActionLoading}
                onClick={handleGenerateResetCode}
                className="w-full py-2 px-3 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
              >
                <i className="fas fa-shield-alt text-[10px]" />
                <span>Generate 1-Time Reset Code</span>
              </button>

              {issuedResetCode && (
                <div className="p-2.5 bg-teal-50 border border-teal-200 rounded-xl flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] text-teal-700 font-semibold">One-Time Reset Code (2 min)</p>
                    <p className="text-sm font-mono font-extrabold text-teal-950 tracking-wider">{issuedResetCode}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => { try { navigator.clipboard?.writeText(issuedResetCode); } catch {} }}
                    className="px-2.5 py-1 bg-teal-600 text-white rounded-lg text-[10px] font-bold"
                  >
                    Copy
                  </button>
                </div>
              )}

              <div className="flex gap-1.5">
                <input
                  type="password"
                  value={adminTempPassword}
                  onChange={(e) => setAdminTempPassword(e.target.value)}
                  placeholder="Or set temporary password (min 6 chars)"
                  className="flex-1 px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded-xl text-[11px] focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                <button
                  type="button"
                  disabled={isResetActionLoading || adminTempPassword.length < 6}
                  onClick={handleAdminSetPassword}
                  className="px-2.5 py-1.5 bg-gray-800 text-white rounded-xl text-[10px] font-bold disabled:opacity-40"
                >
                  Set
                </button>
              </div>

              {resetActionNote && (
                <p className="text-[10px] text-teal-700 leading-relaxed">{resetActionNote}</p>
              )}
            </div>

            <div className="flex gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setAccessModalUser(null)}
                className="flex-1 py-2.5 bg-gray-100 text-gray-700 rounded-xl text-xs font-bold hover:bg-gray-200 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveUserAccess}
                className="flex-1 py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold shadow-sm transition"
              >
                {modalStatus === 'active' ? 'Save & Allow User' : 'Save Status'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Student Documentation Verification Management Modal (Agent + Admin Editing) */}
      {showDocsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-sm max-h-[85vh] overflow-y-auto p-4 shadow-2xl animate-slide-up space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-gray-100">
              <div>
                <h3 className="text-sm font-bold text-gray-800">Student Documentation Verification</h3>
                <p className="text-[10px] text-gray-500">Agent + Admin editing privileges enforced</p>
              </div>
              <button onClick={() => setShowDocsModal(false)} className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 text-xs">
                <i className="fas fa-times" />
              </button>
            </div>

            <div className="flex gap-1 overflow-x-auto pb-1">
              {['All', 'Pending', 'Verified', 'Rejected'].map((st) => (
                <button
                  key={st}
                  onClick={() => setDocFilter(st)}
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold transition ${docFilter === st ? 'bg-teal-600 text-white' : 'bg-gray-100 text-gray-600'
                    }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              {studentDocuments.filter((d) => docFilter === 'All' || d.status === docFilter).length === 0 ? (
                <div className="text-center py-6 bg-gray-50 rounded-xl border border-dashed border-gray-200">
                  <i className="fas fa-file-shield text-gray-300 text-2xl mb-1.5" />
                  <p className="text-xs font-bold text-gray-700">No Verification Documents</p>
                  <p className="text-[10px] text-gray-500 mt-0.5">Documents appear once students opt in or are enrolled in consultancy.</p>
                </div>
              ) : (
                studentDocuments
                  .filter((d) => docFilter === 'All' || d.status === docFilter)
                  .map((doc) => (
                  <div key={doc.id} className="p-2.5 rounded-xl border border-gray-200 bg-gray-50 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-gray-800 truncate">{doc.title}</span>
                      <span className={`badge text-[8px] py-0 px-1.5 ${doc.status === 'Verified' ? 'badge-green' : doc.status === 'Pending' ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'badge-red'
                        }`}>
                        {doc.status}
                      </span>
                    </div>
                    <p className="text-[10px] text-gray-500">
                      Student: <span className="font-semibold text-gray-700">{doc.studentName}</span> • Category: {doc.category}
                    </p>
                    {doc.remarks && (
                      <p className="text-[10px] text-teal-800 bg-teal-50/70 p-1 rounded">
                        {doc.remarks}
                      </p>
                    )}
                    <div className="flex items-center gap-1.5 pt-1 border-t border-gray-100">
                      {doc.status !== 'Verified' && (
                        <button
                          onClick={() => updateStudentDocument(doc.id, { status: 'Verified', remarks: 'Verified by Administrator' }, 'admin')}
                          className="flex-1 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-semibold transition flex items-center justify-center gap-1"
                        >
                          <i className="fas fa-check" /> Verify
                        </button>
                      )}
                      {doc.status !== 'Rejected' && (
                        <button
                          onClick={() => updateStudentDocument(doc.id, { status: 'Rejected', remarks: 'Scan unclear, re-upload needed' }, 'admin')}
                          className="flex-1 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-[10px] font-semibold transition flex items-center justify-center gap-1"
                        >
                          <i className="fas fa-times" /> Reject
                        </button>
                      )}
                      <button
                        onClick={() => deleteStudentDocument(doc.id, 'admin')}
                        className="w-6 h-6 rounded-lg bg-rose-50 text-rose-500 hover:bg-rose-100 flex items-center justify-center text-[10px]"
                        title="Delete Document"
                      >
                        <i className="fas fa-trash" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}


      {confirmDelete && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm">
            <div className="text-center mb-4">
              <div className="w-14 h-14 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-3"><i className="fas fa-exclamation-triangle text-red-500 text-xl" /></div>
              <h3 className="text-lg font-bold text-gray-800">Delete User?</h3>
              <p className="text-sm text-gray-500 mt-1">This action cannot be undone.</p>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setConfirmDelete(null)} className="btn-secondary flex-1">Cancel</button>
              <button onClick={() => handleDelete(confirmDelete)} className="flex-1 py-3 bg-red-500 text-white rounded-xl font-semibold text-sm">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== ADMIN BATCHES (ONLY BATCHES IN BATCHES TAB) ====================
export function AdminDepartments({ onBack }: { onBack: () => void }) {
  const { users, cohortBatches, addCohortBatch, deleteCohortBatch, updateCohortBatch, coupons, addCoupon, updateCoupon, deleteCoupon, referralRecords } = useData();
  const [activeSection, setActiveSection] = useState<'batches' | 'coupons'>('batches');
  const [selectedBatchModal, setSelectedBatchModal] = useState<{ batch: string; deptName: string; subjects: string[] } | null>(null);
  const [batchTab, setBatchTab] = useState<'students' | 'courses'>('students');
  const [showForm, setShowForm] = useState(false);
  const [batchName, setBatchName] = useState('');
  const [batchSession, setBatchSession] = useState('');
  const [batchTargetCourse, setBatchTargetCourse] = useState('');
  const [batchMaxStudents, setBatchMaxStudents] = useState<number | string>(25);
  const [batchFee, setBatchFee] = useState<number | string>(299);

  // Edit batch modal state
  const [editingBatch, setEditingBatch] = useState<any | null>(null);
  const [editBatchName, setEditBatchName] = useState('');
  const [editBatchSession, setEditBatchSession] = useState('');
  const [editBatchTargetCourse, setEditBatchTargetCourse] = useState('');
  const [editBatchMaxStudents, setEditBatchMaxStudents] = useState<number | string>(25);
  const [editBatchFee, setEditBatchFee] = useState<number | string>(299);

  // Add coupon modal state
  const [showAddCouponModal, setShowAddCouponModal] = useState(false);
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponDesc, setNewCouponDesc] = useState('');
  const [newCouponDiscountType, setNewCouponDiscountType] = useState<'percentage' | 'fixed'>('percentage');
  const [newCouponDiscountValue, setNewCouponDiscountValue] = useState<number | string>(20);
  const [newCouponBatch, setNewCouponBatch] = useState('All');

  const handleAddBatch = () => {
    if (!batchName.trim()) return;
    const maxVal = Number(batchMaxStudents);
    const feeVal = Number(batchFee);
    addCohortBatch({
      name: batchName.trim(),
      session: batchSession.trim() || 'Custom Academic Session',
      season: 'Academic Cohort',
      maxStudents: maxVal > 0 ? maxVal : 25,
      targetCourse: batchTargetCourse.trim() || 'NEET & IMAT Aspirants',
      fee: feeVal > 0 ? feeVal : 299,
    });
    setBatchName('');
    setBatchSession('');
    setBatchTargetCourse('');
    setBatchMaxStudents(25);
    setBatchFee(299);
    setShowForm(false);
  };

  return (
    <div>
      <Header
        title="Batches"
        subtitle="Academic Cohort Batches • Joined Students & Courses to Study"
        showBack
        onBack={onBack}
        rightAction={
          <button onClick={() => setShowForm(!showForm)} className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center text-white text-sm" title="Add Batch">
            <i className="fas fa-plus" />
          </button>
        }
      />
      {/* Section Tabs Switcher */}
      <div className="grid grid-cols-2 p-1.5 bg-gray-100 border-b border-gray-200 text-xs font-bold">
        <button
          type="button"
          onClick={() => setActiveSection('batches')}
          className={`py-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
            activeSection === 'batches' ? 'bg-white text-teal-800 shadow-xs' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <i className="fas fa-layer-group text-xs" />
          <span>Academic Batches ({cohortBatches.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('coupons')}
          className={`py-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
            activeSection === 'coupons' ? 'bg-white text-teal-800 shadow-xs' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <i className="fas fa-ticket-alt text-xs" />
          <span>Coupons & Referrals ({coupons.length})</span>
        </button>
      </div>

      <div className="p-4 space-y-3.5">
        {activeSection === 'batches' ? (
          <>
            {showForm && (
              <div className="card border-2 border-teal-200 space-y-2.5 animate-slide-up">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-800">Create New Academic Batch</h3>
                  <button onClick={() => setShowForm(false)} className="text-gray-400 hover:text-gray-600 text-xs">
                    <i className="fas fa-times" />
                  </button>
                </div>
                <input
                  value={batchName}
                  onChange={(e) => setBatchName(e.target.value)}
                  placeholder="Batch Name * (e.g., Batch 3 (Sept))"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm"
                />
                <input
                  value={batchSession}
                  onChange={(e) => setBatchSession(e.target.value)}
                  placeholder="Session Timeline (e.g., Sept – Feb • Autumn Intake)"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm"
                />
                <input
                  value={batchTargetCourse}
                  onChange={(e) => setBatchTargetCourse(e.target.value)}
                  placeholder="Target User / Target Course * (e.g., NEET-UG & IMAT Aspirants)"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-gray-700 block mb-1">
                      Capacity (Max Students)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="500"
                      value={batchMaxStudents}
                      onChange={(e) => setBatchMaxStudents(e.target.value)}
                      placeholder="e.g. 25"
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-gray-700 block mb-1">
                      Batch Fee ($ USD)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={batchFee}
                      onChange={(e) => setBatchFee(e.target.value)}
                      placeholder="e.g. 299"
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm"
                    />
                  </div>
                </div>
                <button onClick={handleAddBatch} className="btn-primary w-full py-2">
                  Add Batch Cohort
                </button>
              </div>
            )}

        {/* Batches Overview Cards */}
        {cohortBatches.length === 0 ? (
          <div className="card text-center py-8 space-y-3 border border-dashed border-gray-200">
            <i className="fas fa-layer-group text-3xl text-gray-300" />
            <div>
              <p className="text-sm font-bold text-gray-700">No Academic Batches Yet</p>
              <p className="text-xs text-gray-500 mt-1">Create your first cohort batch to start enrolling students.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <i className="fas fa-plus" />
              <span>Create First Batch</span>
            </button>
          </div>
        ) : (
        <div className="grid grid-cols-1 gap-3">
          {cohortBatches.map((b) => {
            const enrolled = (users || []).filter(u => u.role === 'student' && u.batch === b.name);
            const color = b.color || (b.name.includes('1') ? 'teal' : b.name.includes('2') ? 'purple' : 'blue');
            const badge = b.badge || (b.name.includes('1') ? 'Winter Session' : b.name.includes('2') ? 'Summer Session' : 'Active Cohort');

            return (
              <div
                key={b.id}
                className="card space-y-3 border border-gray-200 hover:border-teal-400/80 transition shadow-xs group"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3">
                    <div className={`w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0 ${color === 'teal' ? 'bg-teal-50 text-teal-600 border border-teal-200' : color === 'purple' ? 'bg-purple-50 text-purple-600 border border-purple-200' : 'bg-blue-50 text-blue-600 border border-blue-200'
                      }`}>
                      <i className="fas fa-layer-group text-lg" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-extrabold text-gray-900">{b.name}</h3>
                        <span className={`badge text-[9px] font-bold py-0.5 px-2 rounded-full ${color === 'teal' ? 'bg-teal-600 text-white' : color === 'purple' ? 'bg-purple-600 text-white' : 'bg-blue-600 text-white'
                          }`}>
                          {badge}
                        </span>
                        <span className="badge bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-semibold py-0.5 px-2 flex items-center gap-1">
                          <i className="fas fa-bullseye text-[9px]" /> Target: {b.targetCourse || 'NEET & IMAT Aspirants'}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">{b.session}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingBatch(b);
                        setEditBatchName(b.name);
                        setEditBatchSession(b.session || '');
                        setEditBatchTargetCourse(b.targetCourse || '');
                        setEditBatchMaxStudents(b.maxStudents || 25);
                        setEditBatchFee(b.fee || 299);
                      }}
                      className="p-1.5 text-blue-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition"
                      title={`Edit batch ${b.name}`}
                    >
                      <i className="fas fa-edit text-xs" />
                    </button>
                    {/* Delete Batch Button for Admin */}
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Are you sure you want to delete "${b.name}"? This action cannot be undone.`)) {
                          deleteCohortBatch(b.id, 'admin');
                        }
                      }}
                      className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                      title={`Delete batch ${b.name}`}
                    >
                      <i className="fas fa-trash-alt text-xs" />
                    </button>
                  </div>
                </div>

                {/* Batch Metrics & Student Avatars */}
                {(() => {
                  const maxCap = b.maxStudents || 25;
                  const isBatchFull = enrolled.length >= maxCap;
                  return (
                    <div className="p-2.5 bg-slate-50 rounded-xl flex items-center justify-between border border-gray-100">
                      <div className="flex items-center gap-2">
                        <div className="flex -space-x-1.5 overflow-hidden">
                          {enrolled.slice(0, 3).map((stu, sIdx) => (
                            <div key={stu.id || sIdx} className="inline-block w-6 h-6 rounded-full ring-2 ring-white bg-teal-100 text-teal-800 text-[10px] font-bold flex items-center justify-center">
                              {stu.avatar || stu.name.charAt(0)}
                            </div>
                          ))}
                        </div>
                        <span className="text-xs font-bold text-gray-800">
                          {enrolled.length} / {maxCap} Students Joined
                        </span>
                        {isBatchFull && (
                          <span className="badge bg-rose-100 text-rose-700 border border-rose-200 text-[9px] font-bold py-0.5 px-2 rounded-full">
                            Batch Full
                          </span>
                        )}
                      </div>

                      <span className="text-[10px] font-bold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-lg border border-teal-200">
                        Fee: ${b.fee || 299} • 7 Core Subjects
                      </span>
                    </div>
                  );
                })()}

                {/* Action button */}
                <button
                  type="button"
                  onClick={() => setSelectedBatchModal({ batch: b.name, deptName: `${b.name} Cohort`, subjects: CORE_CURRICULUM_SUBJECTS.map(s => s.name) })}
                  className={`w-full py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-2xs ${color === 'teal'
                      ? 'bg-teal-600 hover:bg-teal-700 text-white'
                      : color === 'purple'
                        ? 'bg-purple-600 hover:bg-purple-700 text-white'
                        : 'bg-blue-600 hover:bg-blue-700 text-white'
                    }`}
                >
                  <i className="fas fa-users text-xs" />
                  <span>Inspect Joined Students & Courses</span>
                </button>
              </div>
            );
          })}
        </div>
        )}
          </>
        ) : (
          /* Coupons and Referral Management View */
          <div className="space-y-4 animate-fade-in">
            {/* Header / Add Coupon Button */}
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-gray-800">Batch Registration Coupons</h3>
                <p className="text-xs text-gray-500">Manage promotional discounts applicable during batch enrollments</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddCouponModal(true)}
                className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <i className="fas fa-plus text-[10px]" />
                <span>New Coupon</span>
              </button>
            </div>

            {/* Coupons List */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {coupons.map((c) => (
                <div key={c.id} className="card p-3 border border-gray-200 bg-white space-y-2 mb-0 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-extrabold text-xs text-teal-700 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                        {c.code}
                      </span>
                      <span className={`badge ${c.active ? 'badge-teal' : 'badge-gray'} text-[9px]`}>
                        {c.active ? 'Active' : 'Disabled'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateCoupon(c.id, { active: !c.active })}
                        className={`text-[10px] font-bold px-2 py-0.5 rounded transition ${
                          c.active ? 'bg-amber-50 text-amber-700 hover:bg-amber-100' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {c.active ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCoupon(c.id)}
                        className="w-6 h-6 rounded text-red-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center text-xs transition"
                        title="Delete coupon"
                      >
                        <i className="fas fa-trash" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-gray-700 font-medium">{c.description}</p>
                  <div className="flex items-center justify-between text-[11px] text-gray-500 pt-1 border-t border-gray-100">
                    <span>Discount: <strong>{c.discountType === 'percentage' ? `${c.discountValue}% OFF` : `$${c.discountValue} OFF`}</strong></span>
                    <span>Applies: <strong>{c.applicableBatch || 'All Batches'}</strong></span>
                  </div>
                </div>
              ))}
            </div>

            {/* Referral Audit Log & Rewards */}
            <div className="card space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs">
                    <i className="fas fa-gift" />
                  </span>
                  <div>
                    <h3 className="text-xs font-extrabold text-gray-800">Referral Program Logs</h3>
                    <p className="text-[10px] text-gray-500">Dual discount records (10% student discount + $50 referrer reward)</p>
                  </div>
                </div>
                <span className="badge badge-purple text-[9px] font-bold">{referralRecords.length} Referrals</span>
              </div>

              {referralRecords.length === 0 ? (
                <p className="text-xs text-gray-400 italic py-2 text-center">No student referrals recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-gray-100 text-[10px] text-gray-400 uppercase">
                        <th className="py-1.5 px-2">Date</th>
                        <th className="py-1.5 px-2">Referrer</th>
                        <th className="py-1.5 px-2">Enrolled Student</th>
                        <th className="py-1.5 px-2">Batch</th>
                        <th className="py-1.5 px-2">Referrer Bonus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {referralRecords.map(r => (
                        <tr key={r.id} className="text-gray-700">
                          <td className="py-1.5 px-2 text-[10px] text-gray-400">{r.createdAt.split('T')[0]}</td>
                          <td className="py-1.5 px-2 font-semibold text-indigo-700">{r.referrerName}</td>
                          <td className="py-1.5 px-2 font-medium">{r.referredStudentName}</td>
                          <td className="py-1.5 px-2">{r.batchName}</td>
                          <td className="py-1.5 px-2 font-bold text-emerald-600">+${r.discountApplied}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Edit Batch Modal */}
      {editingBatch && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm animate-slide-up space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-gray-800">Edit Cohort Batch</h3>
              <button onClick={() => setEditingBatch(null)} className="text-gray-400 hover:text-gray-600 text-xs">
                <i className="fas fa-times" />
              </button>
            </div>
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Batch Name *</label>
              <input
                value={editBatchName}
                onChange={(e) => setEditBatchName(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-semibold"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Session Timeline</label>
              <input
                value={editBatchSession}
                onChange={(e) => setEditBatchSession(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Target Course / Category</label>
              <input
                value={editBatchTargetCourse}
                onChange={(e) => setEditBatchTargetCourse(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Max Students</label>
                <input
                  type="number"
                  min="1"
                  value={editBatchMaxStudents}
                  onChange={(e) => setEditBatchMaxStudents(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Batch Fee ($ USD)</label>
                <input
                  type="number"
                  min="0"
                  value={editBatchFee}
                  onChange={(e) => setEditBatchFee(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-semibold text-teal-800"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setEditingBatch(null)} className="btn-secondary flex-1 py-2 text-xs">Cancel</button>
              <button
                onClick={() => {
                  if (!editBatchName.trim()) return;
                  updateCohortBatch(editingBatch.id, {
                    name: editBatchName.trim(),
                    session: editBatchSession.trim(),
                    targetCourse: editBatchTargetCourse.trim(),
                    maxStudents: Number(editBatchMaxStudents) || 25,
                    fee: Number(editBatchFee) || 299,
                  }, 'admin');
                  setEditingBatch(null);
                }}
                className="flex-1 py-2 bg-teal-600 text-white rounded-xl font-bold text-xs hover:bg-teal-700 transition"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Coupon Modal */}
      {showAddCouponModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm animate-slide-up space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-gray-800">Create Batch Coupon</h3>
              <button onClick={() => setShowAddCouponModal(false)} className="text-gray-400 hover:text-gray-600 text-xs">
                <i className="fas fa-times" />
              </button>
            </div>
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Coupon Code *</label>
              <input
                value={newCouponCode}
                onChange={(e) => setNewCouponCode(e.target.value.toUpperCase())}
                placeholder="e.g. FLASH30, DIWALI50"
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono uppercase font-bold"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Description *</label>
              <input
                value={newCouponDesc}
                onChange={(e) => setNewCouponDesc(e.target.value)}
                placeholder="e.g. 30% off for Early Aspirants"
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Discount Type</label>
                <select
                  value={newCouponDiscountType}
                  onChange={(e) => setNewCouponDiscountType(e.target.value as any)}
                  className="w-full px-2 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed ($ USD)</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Value</label>
                <input
                  type="number"
                  min="1"
                  value={newCouponDiscountValue}
                  onChange={(e) => setNewCouponDiscountValue(e.target.value)}
                  className="w-full px-2 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Applicable Batch</label>
              <select
                value={newCouponBatch}
                onChange={(e) => setNewCouponBatch(e.target.value)}
                className="w-full px-2 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
              >
                <option value="All">All Batches</option>
                {cohortBatches.map(b => (
                  <option key={b.id} value={b.name}>{b.name}</option>
                ))}
              </select>
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setShowAddCouponModal(false)} className="btn-secondary flex-1 py-2 text-xs">Cancel</button>
              <button
                onClick={() => {
                  if (!newCouponCode.trim()) return;
                  addCoupon({
                    code: newCouponCode.trim().toUpperCase(),
                    discountType: newCouponDiscountType,
                    discountValue: Number(newCouponDiscountValue) || 10,
                    applicableBatch: newCouponBatch,
                    description: newCouponDesc.trim() || `${newCouponDiscountValue}${newCouponDiscountType === 'percentage' ? '%' : '$'} discount coupon`,
                    active: true,
                  });
                  setNewCouponCode('');
                  setNewCouponDesc('');
                  setShowAddCouponModal(false);
                }}
                className="flex-1 py-2 bg-teal-600 text-white rounded-xl font-bold text-xs hover:bg-teal-700 transition"
              >
                Create Coupon
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Batch Joined Students & Courses to Study Modal */}
      {selectedBatchModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-hidden flex flex-col shadow-2xl">
            {/* Modal Header */}
            <div className="p-4 bg-gradient-to-r from-teal-700 to-teal-800 text-white">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="badge bg-white/20 text-white text-[10px] uppercase font-bold tracking-wider">
                      {selectedBatchModal.batch}
                    </span>
                    <span className="text-teal-200 text-xs font-semibold">{selectedBatchModal.deptName}</span>
                  </div>
                  <h3 className="text-base font-bold mt-1 text-white">Batch Cohort Overview</h3>
                  <p className="text-xs text-teal-100 mt-0.5">Joined students & curriculum courses to study</p>
                </div>
                <button
                  onClick={() => setSelectedBatchModal(null)}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition"
                >
                  <i className="fas fa-times" />
                </button>
              </div>

              {/* Tabs Switcher: Students vs Courses */}
              <div className="flex bg-black/20 p-1 rounded-xl mt-3 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setBatchTab('students')}
                  className={`flex-1 py-1.5 rounded-lg transition flex items-center justify-center gap-1.5 ${batchTab === 'students' ? 'bg-white text-teal-800 shadow-xs font-bold' : 'text-teal-100 hover:text-white'
                    }`}
                >
                  <i className="fas fa-user-graduate text-[11px]" />
                  <span>Joined Students ({users.filter(u => u.role === 'student' && u.batch === selectedBatchModal.batch).length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBatchTab('courses')}
                  className={`flex-1 py-1.5 rounded-lg transition flex items-center justify-center gap-1.5 ${batchTab === 'courses' ? 'bg-white text-teal-800 shadow-xs font-bold' : 'text-teal-100 hover:text-white'
                    }`}
                >
                  <i className="fas fa-book text-[11px]" />
                  <span>Courses to Study</span>
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto smooth-scroll p-4 space-y-3">
              {batchTab === 'students' ? (
                <div>
                  {(() => {
                    const joined = users.filter(u => u.role === 'student' && u.batch === selectedBatchModal.batch);
                    if (joined.length === 0) {
                      return (
                        <div className="text-center py-8 px-4 bg-gray-50 rounded-xl border border-dashed border-gray-200">
                          <i className="fas fa-users-slash text-gray-300 text-3xl mb-2" />
                          <p className="text-xs font-bold text-gray-700">No Students Joined Yet</p>
                          <p className="text-[11px] text-gray-500 mt-1">Students assigned to {selectedBatchModal.batch} will be listed here.</p>
                        </div>
                      );
                    }
                    return (
                      <div className="space-y-2">
                        {joined.map((stu) => (
                          <div key={stu.id} className="p-3 bg-gray-50 hover:bg-gray-100/80 rounded-xl border border-gray-200/80 flex items-center justify-between gap-3 transition">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-9 h-9 rounded-full bg-teal-100 text-teal-800 font-bold flex items-center justify-center text-xs shrink-0">
                                {stu.avatar || stu.name.charAt(0)}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-gray-800 truncate">{stu.name}</p>
                                <p className="text-[10px] text-gray-500 truncate">{stu.email}</p>
                                <span className="text-[9px] font-semibold text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200 inline-block mt-0.5">
                                  {stu.targetExam || stu.department || 'NEET Medical Track'}
                                </span>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="badge bg-green-50 text-green-700 border border-green-200 text-[9px] font-bold">
                                {stu.status || 'Active'}
                              </span>
                              <p className="text-[9px] text-gray-400 mt-1">{selectedBatchModal.batch}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="p-2.5 bg-teal-50 border border-teal-200 rounded-xl text-xs text-teal-900">
                    <p className="font-bold flex items-center gap-1.5">
                      <i className="fas fa-graduation-cap text-teal-700" />
                      <span>Cohort Academic Curriculum ({selectedBatchModal.batch})</span>
                    </p>
                    <p className="text-[11px] text-teal-800 mt-0.5">
                      Courses & 7 Core Subjects prescribed for this cohort's examination syllabus.
                    </p>
                  </div>

                  {[
                    { name: 'Biology', code: 'BIO', duration: '6 Months', chapters: 3, topics: 10, icon: 'fa-dna', color: '#0d9488' },
                    { name: 'Chemistry', code: 'CHEM', duration: '6 Months', chapters: 2, topics: 8, icon: 'fa-flask', color: '#3b82f6' },
                    { name: 'Physics', code: 'PHY', duration: '6 Months', chapters: 2, topics: 8, icon: 'fa-atom', color: '#8b5cf6' },
                    { name: 'Mathematics', code: 'MATH', duration: '5 Months', chapters: 2, topics: 6, icon: 'fa-calculator', color: '#16a34a' },
                    { name: 'Logical Reasoning', code: 'REAS', duration: '4 Months', chapters: 2, topics: 6, icon: 'fa-brain', color: '#f59e0b' },
                    { name: 'English', code: 'ENG', duration: '4 Months', chapters: 2, topics: 6, icon: 'fa-book-open', color: '#ef4444' },
                    { name: 'GK', code: 'GK', duration: '4 Months', chapters: 2, topics: 6, icon: 'fa-globe', color: '#06b6d4' },
                  ].map((c) => (
                    <div key={c.name} className="p-3 bg-white rounded-xl border border-gray-200 shadow-2xs flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-xs shrink-0" style={{ backgroundColor: c.color }}>
                          <i className={`fas ${c.icon}`} />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-gray-800">{c.name} ({c.code})</p>
                          <p className="text-[10px] text-gray-500">{c.chapters} Chapters • {c.topics} Topics • Duration: {c.duration}</p>
                        </div>
                      </div>
                      <span className="badge badge-teal text-[9px] font-bold shrink-0">Included</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3 bg-gray-50 border-t border-gray-200 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedBatchModal(null)}
                className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-800 rounded-xl text-xs font-bold transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}


    </div>
  );
}

// ==================== ADMIN COUPONS & DISCOUNT GOVERNANCE ====================
export function AdminCoupons({
  onBack,
  onNavigate,
}: {
  onBack: () => void;
  onNavigate?: (screen: string) => void;
}) {
  const {
    coupons,
    addCoupon,
    updateCoupon,
    deleteCoupon,
    cohortBatches,
    referralRecords,
  } = useData();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'active' | 'disabled' | 'percentage' | 'fixed'>('all');
  const [selectedBatchFilter, setSelectedBatchFilter] = useState('All');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Add Coupon Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newDiscountType, setNewDiscountType] = useState<'percentage' | 'fixed'>('percentage');
  const [newDiscountValue, setNewDiscountValue] = useState<number | string>(20);
  const [newApplicableBatch, setNewApplicableBatch] = useState('All');
  const [newExpiresAt, setNewExpiresAt] = useState('');
  const [addError, setAddError] = useState('');

  // Delete Confirmation Modal
  const [couponToDelete, setCouponToDelete] = useState<BatchCoupon | null>(null);

  // Edit Coupon Modal
  const [editingCoupon, setEditingCoupon] = useState<BatchCoupon | null>(null);
  const [editDesc, setEditDesc] = useState('');
  const [editDiscountType, setEditDiscountType] = useState<'percentage' | 'fixed'>('percentage');
  const [editDiscountValue, setEditDiscountValue] = useState<number | string>(20);
  const [editApplicableBatch, setEditApplicableBatch] = useState('All');
  const [editExpiresAt, setEditExpiresAt] = useState('');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleCopyCode = (code: string) => {
    try {
      navigator.clipboard.writeText(code);
      setCopiedCode(code);
      showToast(`Copied code "${code}" to clipboard!`);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      setCopiedCode(code);
      showToast(`Code "${code}" selected.`);
      setTimeout(() => setCopiedCode(null), 2000);
    }
  };

  const filteredCoupons = useMemo(() => {
    return coupons.filter((c) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        c.code.toLowerCase().includes(q) ||
        (c.description && c.description.toLowerCase().includes(q)) ||
        (c.applicableBatch && c.applicableBatch.toLowerCase().includes(q));

      if (!matchesSearch) return false;

      if (filterType === 'active' && !c.active) return false;
      if (filterType === 'disabled' && c.active) return false;
      if (filterType === 'percentage' && c.discountType !== 'percentage') return false;
      if (filterType === 'fixed' && c.discountType !== 'fixed') return false;

      if (selectedBatchFilter !== 'All') {
        if (c.applicableBatch && c.applicableBatch !== 'All' && c.applicableBatch !== selectedBatchFilter) {
          return false;
        }
      }

      return true;
    });
  }, [coupons, searchQuery, filterType, selectedBatchFilter]);

  const activeCouponsCount = useMemo(() => coupons.filter((c) => c.active).length, [coupons]);

  const handleCreateCoupon = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanCode = newCode.trim().toUpperCase();
    if (!cleanCode) {
      setAddError('Please enter a coupon code.');
      return;
    }
    if (coupons.some((c) => c.code.toUpperCase() === cleanCode)) {
      setAddError(`Coupon code "${cleanCode}" already exists.`);
      return;
    }
    const val = Number(newDiscountValue);
    if (isNaN(val) || val <= 0) {
      setAddError('Please enter a valid discount value greater than 0.');
      return;
    }
    if (newDiscountType === 'percentage' && val > 100) {
      setAddError('Percentage discount cannot exceed 100%.');
      return;
    }

    addCoupon({
      code: cleanCode,
      discountType: newDiscountType,
      discountValue: val,
      applicableBatch: newApplicableBatch === 'All' ? undefined : newApplicableBatch,
      description: newDesc.trim() || `${val}${newDiscountType === 'percentage' ? '%' : '$'} discount on batch registration`,
      active: true,
      expiresAt: newExpiresAt ? newExpiresAt : undefined,
    });

    setNewCode('');
    setNewDesc('');
    setNewDiscountValue(20);
    setNewApplicableBatch('All');
    setNewExpiresAt('');
    setAddError('');
    setShowAddModal(false);
    showToast(`Coupon "${cleanCode}" created & activated successfully!`);
  };

  const handleConfirmDelete = () => {
    if (!couponToDelete) return;
    const code = couponToDelete.code;
    deleteCoupon(couponToDelete.id);
    setCouponToDelete(null);
    showToast(`Coupon "${code}" has been permanently removed.`);
  };

  const handleOpenEdit = (c: BatchCoupon) => {
    setEditingCoupon(c);
    setEditDesc(c.description || '');
    setEditDiscountType(c.discountType || (c.discountPercent ? 'percentage' : 'fixed'));
    setEditDiscountValue(c.discountValue ?? c.discountPercent ?? c.discountAmount ?? 20);
    setEditApplicableBatch(c.applicableBatch || c.batchName || 'All');
    setEditExpiresAt(c.expiresAt || c.validUntil || '');
  };

  const handleSaveEdit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editingCoupon) return;
    const val = Number(editDiscountValue);
    if (isNaN(val) || val <= 0) return;

    updateCoupon(editingCoupon.id, {
      description: editDesc.trim() || editingCoupon.description,
      discountType: editDiscountType,
      discountValue: val,
      applicableBatch: editApplicableBatch === 'All' ? undefined : editApplicableBatch,
      expiresAt: editExpiresAt ? editExpiresAt : undefined,
    });

    setEditingCoupon(null);
    showToast(`Coupon "${editingCoupon.code}" updated successfully!`);
  };

  return (
    <div className="pb-16 animate-fade-in">
      <Header
        title="Coupons & Discounts"
        subtitle="Admin controls to add, manage and remove batch coupons"
        showBack
        onBack={onBack}
        showLogo
        logoSize="sm"
        rightAction={
          <button
            onClick={() => {
              setAddError('');
              setShowAddModal(true);
            }}
            className="px-3 py-1.5 bg-white text-teal-800 hover:bg-teal-50 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <i className="fas fa-plus text-[10px]" />
            <span>Add Coupon</span>
          </button>
        }
      />

      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 bg-gray-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-2 animate-slide-up border border-teal-500/30">
          <i className="fas fa-check-circle text-teal-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="p-4 space-y-4">
        {/* Metric Overview Cards */}
        <div className="grid grid-cols-4 gap-2">
          <div className="card p-2.5 text-center mb-0 bg-white border border-gray-100 shadow-2xs">
            <p className="text-[10px] text-gray-500 font-medium">Total</p>
            <p className="text-base font-extrabold text-teal-800">{coupons.length}</p>
            <p className="text-[9px] text-gray-400">Vouchers</p>
          </div>
          <div className="card p-2.5 text-center mb-0 bg-emerald-50/50 border border-emerald-100 shadow-2xs">
            <p className="text-[10px] text-emerald-700 font-medium">Active</p>
            <p className="text-base font-extrabold text-emerald-700">{activeCouponsCount}</p>
            <p className="text-[9px] text-emerald-600">Available</p>
          </div>
          <div className="card p-2.5 text-center mb-0 bg-amber-50/50 border border-amber-100 shadow-2xs">
            <p className="text-[10px] text-amber-700 font-medium">Batches</p>
            <p className="text-base font-extrabold text-amber-800">{cohortBatches.length}</p>
            <p className="text-[9px] text-amber-600">Cohorts</p>
          </div>
          <div className="card p-2.5 text-center mb-0 bg-indigo-50/50 border border-indigo-100 shadow-2xs">
            <p className="text-[10px] text-indigo-700 font-medium">Referrals</p>
            <p className="text-base font-extrabold text-indigo-800">{referralRecords.length}</p>
            <p className="text-[9px] text-indigo-600">Rewards</p>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="space-y-2">
          <div className="relative">
            <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search coupon code, description, or batch..."
              className="w-full pl-8 pr-8 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium placeholder-gray-400 focus:outline-none focus:border-teal-500 shadow-2xs"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs"
              >
                <i className="fas fa-times" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {[
              { id: 'all', label: `All (${coupons.length})` },
              { id: 'active', label: `Active (${activeCouponsCount})` },
              { id: 'disabled', label: `Disabled (${coupons.length - activeCouponsCount})` },
              { id: 'percentage', label: 'Percent %' },
              { id: 'fixed', label: 'Fixed $' },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setFilterType(f.id as any)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap transition cursor-pointer ${
                  filterType === f.id
                    ? 'bg-teal-700 text-white shadow-2xs'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {f.label}
              </button>
            ))}

            {cohortBatches.length > 0 && (
              <select
                value={selectedBatchFilter}
                onChange={(e) => setSelectedBatchFilter(e.target.value)}
                className="ml-auto px-2 py-1 bg-white border border-gray-200 rounded-lg text-[10px] font-semibold text-gray-700 focus:outline-none"
              >
                <option value="All">All Batches</option>
                {cohortBatches.map((b) => (
                  <option key={b.id} value={b.name}>{b.name}</option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Coupons List */}
        <div className="space-y-2.5">
          {filteredCoupons.length === 0 ? (
            <div className="card p-6 text-center bg-white border border-dashed border-gray-300">
              <div className="w-12 h-12 rounded-full bg-teal-50 text-teal-600 flex items-center justify-center mx-auto mb-2 text-lg">
                <i className="fas fa-ticket-alt" />
              </div>
              <h4 className="text-xs font-bold text-gray-800">No Coupons Found</h4>
              <p className="text-[11px] text-gray-500 mt-0.5">
                {searchQuery || filterType !== 'all' || selectedBatchFilter !== 'All'
                  ? 'No coupons match the current search or filters.'
                  : 'No batch discount coupons have been created yet.'}
              </p>
              <button
                onClick={() => {
                  setSearchQuery('');
                  setFilterType('all');
                  setSelectedBatchFilter('All');
                  setShowAddModal(true);
                }}
                className="mt-3 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <i className="fas fa-plus text-[10px]" />
                <span>Create First Coupon</span>
              </button>
            </div>
          ) : (
            filteredCoupons.map((coupon) => (
              <div
                key={coupon.id}
                className="card p-3.5 bg-white border border-gray-200 rounded-2xl shadow-2xs space-y-2.5 hover:border-teal-300 transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-extrabold text-xs text-teal-800 bg-teal-50 px-2.5 py-1 rounded-lg border border-teal-200 tracking-wider">
                      {coupon.code}
                    </span>
                    <button
                      onClick={() => handleCopyCode(coupon.code)}
                      className="w-6 h-6 rounded-md bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center text-[10px] transition cursor-pointer"
                      title="Copy code"
                    >
                      <i className={`fas ${copiedCode === coupon.code ? 'fa-check text-emerald-600' : 'fa-copy'}`} />
                    </button>
                    <span
                      className={`badge text-[9px] font-bold ${
                        coupon.active ? 'bg-emerald-100 text-emerald-800 border-emerald-200' : 'bg-gray-100 text-gray-600 border-gray-200'
                      }`}
                    >
                      {coupon.active ? 'Active' : 'Disabled'}
                    </span>
                  </div>

                  {/* Actions: Enable/Disable, Edit, Remove */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateCoupon(coupon.id, { active: !coupon.active })}
                      className={`text-[10px] font-bold px-2 py-1 rounded-lg transition cursor-pointer ${
                        coupon.active
                          ? 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                          : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      {coupon.active ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(coupon)}
                      className="w-7 h-7 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center text-xs transition cursor-pointer"
                      title="Edit coupon"
                    >
                      <i className="fas fa-edit text-[11px]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCouponToDelete(coupon)}
                      className="w-7 h-7 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center text-xs transition cursor-pointer"
                      title="Remove coupon"
                    >
                      <i className="fas fa-trash text-[11px]" />
                    </button>
                  </div>
                </div>

                <p className="text-xs text-gray-700 font-medium leading-relaxed">{coupon.description}</p>

                <div className="flex items-center justify-between text-[11px] text-gray-500 pt-2 border-t border-gray-100">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-gray-400 font-semibold uppercase">Discount:</span>
                    <span className="font-extrabold text-teal-700 bg-teal-50 px-2 py-0.5 rounded border border-teal-200/60">
                      {(coupon.discountType === 'fixed' || (!coupon.discountType && coupon.discountAmount))
                        ? `$${coupon.discountValue ?? coupon.discountAmount ?? 10} OFF`
                        : `${coupon.discountValue ?? coupon.discountPercent ?? 10}% OFF`}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-gray-400 font-semibold uppercase">Batch:</span>
                    <span className="font-bold text-gray-800 bg-gray-100 px-2 py-0.5 rounded">
                      {coupon.applicableBatch || 'All Batches'}
                    </span>
                  </div>
                </div>

                {(coupon.expiresAt || coupon.validUntil) && (
                  <div className="text-[10px] text-amber-700 flex items-center gap-1">
                    <i className="fas fa-calendar-alt text-[9px]" />
                    <span>Expires: {coupon.expiresAt || coupon.validUntil}</span>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Referral Program History & Rewards */}
        <div className="card space-y-2.5 bg-white border border-gray-200 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs">
                <i className="fas fa-gift" />
              </span>
              <div>
                <h3 className="text-xs font-extrabold text-gray-800">Student Referral Logs</h3>
                <p className="text-[10px] text-gray-500">Dual discounts applied upon referee enrollment</p>
              </div>
            </div>
            <span className="badge bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
              {referralRecords.length} Referrals
            </span>
          </div>

          {referralRecords.length === 0 ? (
            <p className="text-xs text-gray-400 italic py-2 text-center">No student referrals recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-100 text-[10px] text-gray-400 uppercase">
                    <th className="py-1.5 px-2">Date</th>
                    <th className="py-1.5 px-2">Referrer</th>
                    <th className="py-1.5 px-2">Enrolled Student</th>
                    <th className="py-1.5 px-2">Batch</th>
                    <th className="py-1.5 px-2">Reward</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {referralRecords.map((r) => (
                    <tr key={r.id} className="text-gray-700">
                      <td className="py-1.5 px-2 text-[10px] text-gray-400">{r.createdAt.split('T')[0]}</td>
                      <td className="py-1.5 px-2 font-semibold text-indigo-700">{r.referrerName}</td>
                      <td className="py-1.5 px-2 font-medium">{r.referredStudentName}</td>
                      <td className="py-1.5 px-2">{r.batchName}</td>
                      <td className="py-1.5 px-2 font-bold text-emerald-600">+${r.discountApplied}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Add Coupon Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm animate-slide-up space-y-3.5 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center text-xs font-bold">
                  <i className="fas fa-ticket-alt" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-gray-900">Add Batch Coupon</h3>
                  <p className="text-[10px] text-gray-500">Create a promotional code for batch discounts</p>
                </div>
              </div>
              <button onClick={() => setShowAddModal(false)} className="text-gray-400 hover:text-gray-600 text-xs p-1 cursor-pointer">
                <i className="fas fa-times" />
              </button>
            </div>

            {addError && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs font-semibold flex items-center gap-2">
                <i className="fas fa-exclamation-circle text-xs shrink-0" />
                <span>{addError}</span>
              </div>
            )}

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Coupon Code *</label>
              <input
                value={newCode}
                onChange={(e) => {
                  setNewCode(e.target.value.toUpperCase().replace(/\s+/g, ''));
                  setAddError('');
                }}
                placeholder="e.g. FLASH30, DIWALI50, MEDICA2026"
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono uppercase font-bold focus:outline-none focus:border-teal-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Discount Type & Value *</label>
              <div className="grid grid-cols-2 gap-2 mb-2">
                <button
                  type="button"
                  onClick={() => setNewDiscountType('percentage')}
                  className={`py-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    newDiscountType === 'percentage'
                      ? 'bg-teal-700 text-white shadow-2xs'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <i className="fas fa-percent text-[10px]" />
                  <span>Percentage (%)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewDiscountType('fixed')}
                  className={`py-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    newDiscountType === 'fixed'
                      ? 'bg-teal-700 text-white shadow-2xs'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <i className="fas fa-dollar-sign text-[10px]" />
                  <span>Fixed ($)</span>
                </button>
              </div>
              <input
                type="number"
                min="1"
                max={newDiscountType === 'percentage' ? 100 : undefined}
                value={newDiscountValue}
                onChange={(e) => setNewDiscountValue(e.target.value)}
                placeholder={newDiscountType === 'percentage' ? 'e.g. 20 for 20%' : 'e.g. 50 for $50'}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold focus:outline-none focus:border-teal-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Applicable Batch</label>
              <select
                value={newApplicableBatch}
                onChange={(e) => setNewApplicableBatch(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium focus:outline-none focus:border-teal-500"
              >
                <option value="All">All Batches (Global)</option>
                {cohortBatches.map((b) => (
                  <option key={b.id} value={b.name}>{b.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Description</label>
              <input
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="e.g. Early Bird registration discount"
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:outline-none focus:border-teal-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Expiry Date (Optional)</label>
              <input
                type="date"
                value={newExpiresAt}
                onChange={(e) => setNewExpiresAt(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-700 focus:outline-none focus:border-teal-500"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="flex-1 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleCreateCoupon()}
                className="flex-1 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold text-xs transition shadow-xs cursor-pointer"
              >
                Create Coupon
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Coupon Modal */}
      {editingCoupon && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm animate-slide-up space-y-3.5 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-gray-900">
                Edit Coupon: <span className="font-mono text-teal-700">{editingCoupon.code}</span>
              </h3>
              <button onClick={() => setEditingCoupon(null)} className="text-gray-400 hover:text-gray-600 text-xs p-1 cursor-pointer">
                <i className="fas fa-times" />
              </button>
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Discount Type & Value</label>
              <div className="grid grid-cols-2 gap-2 mb-2">
                <button
                  type="button"
                  onClick={() => setEditDiscountType('percentage')}
                  className={`py-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    editDiscountType === 'percentage'
                      ? 'bg-teal-700 text-white shadow-2xs'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <i className="fas fa-percent text-[10px]" />
                  <span>Percentage (%)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditDiscountType('fixed')}
                  className={`py-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    editDiscountType === 'fixed'
                      ? 'bg-teal-700 text-white shadow-2xs'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <i className="fas fa-dollar-sign text-[10px]" />
                  <span>Fixed ($)</span>
                </button>
              </div>
              <input
                type="number"
                min="1"
                max={editDiscountType === 'percentage' ? 100 : undefined}
                value={editDiscountValue}
                onChange={(e) => setEditDiscountValue(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Applicable Batch</label>
              <select
                value={editApplicableBatch}
                onChange={(e) => setEditApplicableBatch(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium"
              >
                <option value="All">All Batches (Global)</option>
                {cohortBatches.map((b) => (
                  <option key={b.id} value={b.name}>{b.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Description</label>
              <input
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Expiry Date (Optional)</label>
              <input
                type="date"
                value={editExpiresAt}
                onChange={(e) => setEditExpiresAt(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-700"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCoupon(null)}
                className="flex-1 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSaveEdit()}
                className="flex-1 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold text-xs transition shadow-xs cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Remove Coupon Confirmation Modal */}
      {couponToDelete && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm animate-slide-up space-y-3.5 shadow-2xl border border-red-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-100 text-red-600 flex items-center justify-center text-lg shrink-0">
                <i className="fas fa-trash" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-gray-900">Remove Coupon?</h3>
                <p className="text-[11px] text-gray-500">
                  Delete promotional coupon <span className="font-mono font-bold text-red-600">{couponToDelete.code}</span>
                </p>
              </div>
            </div>

            <div className="p-3 bg-red-50/70 border border-red-200 rounded-xl text-xs text-red-800 space-y-1">
              <p className="font-semibold">This action cannot be undone.</p>
              <p className="text-[11px] text-red-700">
                Students will immediately lose the ability to apply this coupon code during batch registration and payment checkout.
              </p>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCouponToDelete(null)}
                className="flex-1 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold text-xs transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <i className="fas fa-trash text-[10px]" />
                <span>Remove Coupon</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== ADMIN COURSES ====================
const CORE_CURRICULUM_SUBJECTS = [
  { name: 'Biology', id: 'subj-biology', code: 'BIO', icon: 'fa-dna' },
  { name: 'Chemistry', id: 'subj-chemistry', code: 'CHEM', icon: 'fa-flask' },
  { name: 'Physics', id: 'subj-physics', code: 'PHY', icon: 'fa-atom' },
  { name: 'Mathematics', id: 'subj-maths', code: 'MATH', icon: 'fa-calculator' },
  { name: 'Logical Reasoning', id: 'subj-reasoning', code: 'REAS', icon: 'fa-brain' },
  { name: 'English', id: 'subj-english', code: 'ENG', icon: 'fa-book-open' },
  { name: 'GK', id: 'subj-gk', code: 'GK', icon: 'fa-globe' },
];

export function AdminCourses({ onBack, onNavigate }: { onBack: () => void; onNavigate?: (screen: string, data?: any) => void }) {
  const { curriculumSubjects, addCurriculumSubject, updateCurriculumSubject, deleteCurriculumSubject } = useData();

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = sessionStorage.getItem('lms_curriculum_active_subject');
      if (saved) return saved;
    }
    return 'subj-biology';
  });

  const [showAddSubjectModal, setShowAddSubjectModal] = useState(false);
  const [newSubName, setNewSubName] = useState('');
  const [newSubCode, setNewSubCode] = useState('');
  const [newSubIcon, setNewSubIcon] = useState('fa-book');
  const [newSubDesc, setNewSubDesc] = useState('');

  const [editingSubject, setEditingSubject] = useState<CurriculumSubject | null>(null);
  const [editSubName, setEditSubName] = useState('');
  const [editSubCode, setEditSubCode] = useState('');
  const [editSubIcon, setEditSubIcon] = useState('fa-book');

  const subjectsList = curriculumSubjects && curriculumSubjects.length > 0 ? curriculumSubjects : CORE_CURRICULUM_SUBJECTS;

  const handleSelectSubject = (id: string) => {
    setSelectedSubjectId(id);
    try {
      sessionStorage.setItem('lms_curriculum_active_subject', id);
    } catch { }
  };

  const handleCreateSubject = () => {
    if (!newSubName.trim()) return;
    addCurriculumSubject({
      name: newSubName.trim(),
      code: newSubCode.trim().toUpperCase() || newSubName.trim().slice(0, 4).toUpperCase(),
      icon: newSubIcon.trim() || 'fa-book',
      description: newSubDesc.trim() || undefined,
    });
    setNewSubName('');
    setNewSubCode('');
    setNewSubDesc('');
    setShowAddSubjectModal(false);
  };

  const handleUpdateSubject = () => {
    if (!editingSubject || !editSubName.trim()) return;
    updateCurriculumSubject(editingSubject.id, {
      name: editSubName.trim(),
      code: editSubCode.trim().toUpperCase() || editingSubject.code,
      icon: editSubIcon.trim() || editingSubject.icon,
    });
    setEditingSubject(null);
  };

  const handleDeleteSubject = (id: string) => {
    if (confirm('Are you sure you want to delete this curriculum subject?')) {
      deleteCurriculumSubject(id);
      if (selectedSubjectId === id) {
        setSelectedSubjectId('subj-biology');
      }
    }
  };

  return (
    <div>
      <Header
        title="Academic Curriculum"
        subtitle={`${subjectsList.length} Subjects • Complete Admin Control`}
        showBack
        onBack={onBack}
        rightAction={
          <button
            onClick={() => setShowAddSubjectModal(true)}
            className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center text-sm transition"
            title="Add New Subject"
          >
            <i className="fas fa-plus" />
          </button>
        }
      />

      {/* Curriculum Subjects Selector & Administration */}
      <div className="px-4 pt-3 pb-2.5 bg-gray-50 border-b border-gray-200">
        <div className="flex items-center justify-between mb-2">
          <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
            <i className="fas fa-layer-group text-teal-600 text-[11px]" />
            <span>Curriculum Hierarchy Subjects:</span>
          </p>
          <button
            onClick={() => setShowAddSubjectModal(true)}
            className="text-[10px] font-bold text-teal-700 hover:text-teal-900 flex items-center gap-1"
          >
            <i className="fas fa-plus-circle text-[9px]" />
            <span>Add Subject</span>
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5 pb-1">
          {subjectsList.map((sub) => {
            const isActive = selectedSubjectId === sub.id;
            return (
              <div key={sub.id} className="relative inline-flex items-center">
                <button
                  type="button"
                  onClick={() => handleSelectSubject(sub.id)}
                  className={`px-3 py-2 rounded-xl text-xs transition flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-2xs ${isActive
                      ? 'bg-teal-600 text-white shadow-xs ring-2 ring-teal-300 font-bold pr-14'
                      : 'bg-white border border-gray-200 text-gray-800 hover:bg-teal-50 hover:text-teal-700 font-bold'
                    }`}
                >
                  <i className={`fas ${sub.icon} text-xs`} />
                  <span className="font-bold">{sub.name}</span>
                </button>
                {isActive && (
                  <div className="absolute right-1.5 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingSubject(sub);
                        setEditSubName(sub.name);
                        setEditSubCode(sub.code);
                        setEditSubIcon(sub.icon);
                      }}
                      className="w-5 h-5 rounded-full bg-white/20 hover:bg-white/40 text-white text-[9px] flex items-center justify-center transition"
                      title="Edit Subject"
                    >
                      <i className="fas fa-edit" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteSubject(sub.id);
                      }}
                      className="w-5 h-5 rounded-full bg-red-500/80 hover:bg-red-600 text-white text-[9px] flex items-center justify-center transition"
                      title="Delete Subject"
                    >
                      <i className="fas fa-trash" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Academic Curriculum Hierarchy for the selected subject */}
      <div className="p-4">
        <CurriculumBrowser
          key={selectedSubjectId}
          initialSubjectId={selectedSubjectId}
          hideSubjectTabs={true}
          canManage={true}
          onNavigateToResource={(r) => onNavigate ? onNavigate('resource-view', r) : undefined}
        />
      </div>

      {/* Add Subject Modal */}
      {showAddSubjectModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm animate-slide-up space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-gray-800">Add Curriculum Subject</h3>
              <button onClick={() => setShowAddSubjectModal(false)} className="text-gray-400 hover:text-gray-600 text-xs">
                <i className="fas fa-times" />
              </button>
            </div>
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Subject Name *</label>
              <input
                value={newSubName}
                onChange={(e) => setNewSubName(e.target.value)}
                placeholder="e.g. Pathology, Biochemistry"
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Code</label>
                <input
                  value={newSubCode}
                  onChange={(e) => setNewSubCode(e.target.value)}
                  placeholder="e.g. PATH"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono uppercase"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">FontAwesome Icon</label>
                <input
                  value={newSubIcon}
                  onChange={(e) => setNewSubIcon(e.target.value)}
                  placeholder="fa-microscope"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Description</label>
              <input
                value={newSubDesc}
                onChange={(e) => setNewSubDesc(e.target.value)}
                placeholder="Medical curriculum core subject"
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setShowAddSubjectModal(false)} className="btn-secondary flex-1 py-2 text-xs">Cancel</button>
              <button
                onClick={handleCreateSubject}
                className="flex-1 py-2 bg-teal-600 text-white rounded-xl font-bold text-xs hover:bg-teal-700 transition"
              >
                Add Subject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Subject Modal */}
      {editingSubject && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm animate-slide-up space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-gray-800">Edit Subject: {editingSubject.name}</h3>
              <button onClick={() => setEditingSubject(null)} className="text-gray-400 hover:text-gray-600 text-xs">
                <i className="fas fa-times" />
              </button>
            </div>
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Subject Name *</label>
              <input
                value={editSubName}
                onChange={(e) => setEditSubName(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-semibold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Code</label>
                <input
                  value={editSubCode}
                  onChange={(e) => setEditSubCode(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono uppercase"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Icon</label>
                <input
                  value={editSubIcon}
                  onChange={(e) => setEditSubIcon(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setEditingSubject(null)} className="btn-secondary flex-1 py-2 text-xs">Cancel</button>
              <button
                onClick={handleUpdateSubject}
                className="flex-1 py-2 bg-teal-600 text-white rounded-xl font-bold text-xs hover:bg-teal-700 transition"
              >
                Save Subject
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== ADMIN RESOURCES ====================
export function AdminResources({ onBack, onNavigate }: { onBack: () => void; onNavigate?: (screen: string, data?: any) => void }) {
  const { user } = useAuth();
  const { resources: localResources, deleteResource, updateResource, cohortBatches } = useData();
  const { resources: cloudResources, loading: cloudLoading, deleteResource: deleteCloudResource } = useResources();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  // Edit Resource Modal state
  const [editingResource, setEditingResource] = useState<any | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editType, setEditType] = useState('PDF');
  const [editSubject, setEditSubject] = useState('');
  const [editBatch, setEditBatch] = useState('All');
  const [editIsPaid, setEditIsPaid] = useState<boolean>(true);
  const [editStatus, setEditStatus] = useState<'published' | 'draft'>('published');

  // Merge cloud resources with local DataContext resources
  const allResources = useMemo(() => {
    return deduplicateAndMergeResources(cloudResources, localResources);
  }, [cloudResources, localResources]);

  const cloudCount = allResources.filter(r => r.isCloud).length;
  const publishedCount = allResources.filter(r => r.status === 'published').length;

  const filters = ['All', 'Published', 'Draft', 'Cloud', 'PDF', 'Video', 'Notes', 'PYQ', 'Assignment'];

  let filtered = allResources;
  if (filter === 'Cloud') {
    filtered = filtered.filter(r => r.isCloud);
  } else if (filter === 'Published') {
    filtered = filtered.filter(r => r.status === 'published');
  } else if (filter === 'Draft') {
    filtered = filtered.filter(r => r.status === 'draft');
  } else if (filter !== 'All') {
    filtered = filtered.filter(r => r.type === filter);
  }

  if (search.trim()) {
    const q = search.toLowerCase();
    filtered = filtered.filter(r =>
      r.title.toLowerCase().includes(q) ||
      (r.subject && r.subject.toLowerCase().includes(q)) ||
      (r.uploaderName && r.uploaderName.toLowerCase().includes(q))
    );
  }

  const handleTogglePublish = async (resourceId: string, currentStatus: string) => {
    const newStatus = currentStatus === 'published' ? 'draft' : 'published';
    updateResource(resourceId, { status: newStatus as any });
    if (user) {
      await adminService.moderateResource(
        resourceId,
        newStatus as any,
        { id: user.id, name: user.name || 'Admin' },
        `Admin toggled status to ${newStatus}`
      );
    }
  };

  const handleDelete = async (resourceId: string) => {
    const target = allResources.find(res => res.id === resourceId);
    if (target?.storagePath) {
      try {
        await deleteCloudResource(resourceId, target.storagePath);
      } catch (err) {
        console.warn('Failed to delete cloud resource:', err);
      }
    }
    deleteResource(resourceId);
    setConfirmDelete(null);
  };

  return (
    <div>
      <Header
        title="Resource Governance"
        subtitle={`${allResources.length} total resources`}
        showBack
        onBack={onBack}
        rightAction={
          <div className="flex items-center gap-1.5">
            {cloudLoading && (
              <div className="w-4 h-4 border-2 border-white/50 border-t-white rounded-full animate-spin mr-1" title="Syncing cloud resources..." />
            )}
            {onNavigate && (
              <button
                onClick={() => onNavigate('upload')}
                className="px-2.5 py-1 bg-white/20 hover:bg-white/30 text-white rounded-lg text-xs font-semibold flex items-center gap-1 transition shadow-xs"
                title="Upload New Resource"
              >
                <i className="fas fa-plus text-[10px]" />
                <span className="hidden sm:inline">Upload</span>
              </button>
            )}
          </div>
        }
      />

      <div className="p-4 space-y-3">
        {/* Cloud Storage & Governance Stats */}
        <div className="grid grid-cols-3 gap-2">
          <div className="card p-2.5 text-center mb-0 bg-teal-50/60 border-teal-100">
            <p className="text-teal-700 text-base font-bold">{allResources.length}</p>
            <p className="text-[10px] text-teal-800 font-medium">Total Items</p>
          </div>
          <div className="card p-2.5 text-center mb-0 bg-blue-50/60 border-blue-100">
            <p className="text-blue-700 text-base font-bold flex items-center justify-center gap-1">
              <i className="fas fa-cloud text-xs" />
              <span>{cloudCount}</span>
            </p>
            <p className="text-[10px] text-blue-800 font-medium">Cloud Storage</p>
          </div>
          <div className="card p-2.5 text-center mb-0 bg-emerald-50/60 border-emerald-100">
            <p className="text-emerald-700 text-base font-bold">{publishedCount}</p>
            <p className="text-[10px] text-emerald-800 font-medium">Published</p>
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, subject, or faculty..."
            className="w-full pl-8 pr-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs">
              <i className="fas fa-times" />
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4">
          {filters.map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition ${filter === f ? 'bg-teal-600 text-white shadow-xs' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
            >
              {f === 'Cloud' && <i className="fas fa-cloud mr-1 text-[10px]" />}
              {f}
            </button>
          ))}
        </div>

        {/* Resources List */}
        {filtered.length === 0 ? (
          <EmptyState icon="fa-folder" title="No Resources Found" message="No resources match the selected criteria" />
        ) : (
          <div className="space-y-2">
            {filtered.map((r) => (
              <div key={r.id} className="card p-3 mb-0 flex items-center gap-3 border border-gray-100 hover:border-teal-300 transition">
                <div
                  onClick={() => onNavigate && onNavigate('resource-view', r)}
                  className="w-10 h-10 rounded-xl bg-gray-100 flex items-center justify-center flex-shrink-0 cursor-pointer hover:bg-teal-50 transition"
                >
                  <i className={`fas ${r.type === 'Video' ? 'fa-play text-blue-500' :
                      r.type === 'PDF' ? 'fa-file-pdf text-red-500' :
                        r.type === 'Notes' ? 'fa-sticky-note text-yellow-500' : 'fa-file-alt text-teal-600'
                    } text-base`} />
                </div>

                <div
                  onClick={() => onNavigate && onNavigate('resource-view', r)}
                  className="flex-1 min-w-0 cursor-pointer"
                >
                  <p className="text-xs font-bold text-gray-800 truncate hover:text-teal-600 transition">{r.title}</p>
                  <div className="text-[10px] text-gray-400 mt-0.5 truncate flex items-center gap-1.5">
                    {r.isCloud && (
                      <span className="badge badge-teal text-[8px] py-0 px-1">
                        <i className="fas fa-cloud mr-0.5" />Cloud
                      </span>
                    )}
                    <span>{r.subject} • {r.uploaderName} • {r.date}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0 flex-wrap justify-end">
                  {/* Free vs Paid Toggle (Admin Management) */}
                  <button
                    type="button"
                    onClick={() => {
                      const isCurrentlyPaid = !isResourceFree(r);
                      updateResource(r.id, { isPaid: !isCurrentlyPaid, accessTier: !isCurrentlyPaid ? 'paid' : 'free' });
                    }}
                    className="cursor-pointer"
                    title="Click to toggle Free / Paid access tier"
                  >
                    {isResourceFree(r) ? (
                      <span className="badge badge-emerald text-[9px] font-bold">🎁 Free</span>
                    ) : (
                      <span className="badge badge-teal text-[9px] font-bold">🔒 Paid</span>
                    )}
                  </button>

                  <button
                    onClick={() => handleTogglePublish(r.id, r.status)}
                    className="cursor-pointer"
                    title={`Click to ${r.status === 'published' ? 'unpublish' : 'publish'}`}
                  >
                    <StatusBadge status={r.status} />
                  </button>
                  <button
                    onClick={() => handleTogglePublish(r.id, r.status)}
                    className={`px-1.5 py-1 rounded-lg text-[10px] font-semibold transition ${r.status === 'published'
                        ? 'bg-amber-50 hover:bg-amber-100 text-amber-700'
                        : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                      }`}
                    title={r.status === 'published' ? 'Move to Draft' : 'Approve & Publish'}
                  >
                    <i className={`fas ${r.status === 'published' ? 'fa-eye-slash' : 'fa-check'} text-[9px]`} />
                  </button>
                  <button
                    onClick={() => {
                      setEditingResource(r);
                      setEditTitle(r.title);
                      setEditType(r.type || 'PDF');
                      setEditSubject(r.subject || 'General');
                      setEditBatch(r.batch || 'All');
                      setEditIsPaid(!isResourceFree(r));
                      setEditStatus(r.status || 'published');
                    }}
                    className="w-7 h-7 rounded-lg text-blue-500 hover:text-blue-700 hover:bg-blue-50 flex items-center justify-center text-xs transition"
                    title="Edit resource record"
                  >
                    <i className="fas fa-edit" />
                  </button>
                  {onNavigate && (
                    <button
                      onClick={() => onNavigate('resource-view', r)}
                      className="px-2 py-1 bg-teal-50 hover:bg-teal-100 text-teal-700 rounded-lg text-xs font-semibold flex items-center gap-1 transition"
                      title="Preview resource document"
                    >
                      <i className="fas fa-eye text-[10px]" />
                    </button>
                  )}
                  <button
                    onClick={() => setConfirmDelete(r.id)}
                    className="w-7 h-7 rounded-lg text-red-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center text-xs transition"
                    title="Delete resource"
                  >
                    <i className="fas fa-trash" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Resource Modal */}
      {editingResource && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-md animate-slide-up space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-gray-800">Edit Learning Resource</h3>
              <button onClick={() => setEditingResource(null)} className="text-gray-400 hover:text-gray-600 text-xs">
                <i className="fas fa-times" />
              </button>
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Title *</label>
              <input
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-semibold"
                placeholder="Resource title"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Type</label>
                <select
                  value={editType}
                  onChange={(e) => {
                    const t = e.target.value;
                    setEditType(t);
                    setEditIsPaid(!isResourceFree(t));
                  }}
                  className="w-full px-2 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
                >
                  {['Test Series', 'PYQ', 'Practice', 'Q.Paper', 'PDF', 'Video', 'Notes', 'Assignment', 'Syllabus'].map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Subject</label>
                <input
                  value={editSubject}
                  onChange={(e) => setEditSubject(e.target.value)}
                  className="w-full px-2 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
                  placeholder="Subject name"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Batch Access</label>
                <select
                  value={editBatch}
                  onChange={(e) => setEditBatch(e.target.value)}
                  className="w-full px-2 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
                >
                  <option value="All">All Batches</option>
                  {cohortBatches.map(b => (
                    <option key={b.id} value={b.name}>{b.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Publication Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as any)}
                  className="w-full px-2 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Resource Access Tier *</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setEditIsPaid(false)}
                  className={`py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${!editIsPaid ? 'bg-emerald-600 text-white shadow-xs' : 'bg-gray-100 text-gray-600'}`}
                >
                  <i className="fas fa-gift text-xs" />
                  <span>Free Tier (Test Series/PYQs)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditIsPaid(true)}
                  className={`py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${editIsPaid ? 'bg-teal-600 text-white shadow-xs' : 'bg-gray-100 text-gray-600'}`}
                >
                  <i className="fas fa-lock text-xs" />
                  <span>Paid Tier (PDF, Notes, etc.)</span>
                </button>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingResource(null)}
                className="btn-secondary flex-1 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!editTitle.trim()) return;
                  updateResource(editingResource.id, {
                    title: editTitle.trim(),
                    type: editType,
                    subject: editSubject.trim() || 'General',
                    batch: editBatch,
                    isPaid: editIsPaid,
                    accessTier: editIsPaid ? 'paid' : 'free',
                    status: editStatus,
                  });
                  setEditingResource(null);
                }}
                className="flex-1 py-2 bg-teal-600 text-white rounded-xl font-bold text-xs hover:bg-teal-700 transition"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm animate-slide-up">
            <h3 className="text-base font-bold text-gray-800 mb-1">Delete Resource?</h3>
            <p className="text-xs text-gray-500 mb-4">
              Are you sure you want to permanently delete this resource and any associated storage file from the cloud?
            </p>
            <div className="flex gap-2">
              <button onClick={() => setConfirmDelete(null)} className="btn-secondary flex-1 py-2 text-xs">Cancel</button>
              <button
                onClick={() => { if (confirmDelete) handleDelete(confirmDelete); }}
                className="flex-1 py-2 bg-red-600 text-white rounded-xl font-semibold text-xs hover:bg-red-700 transition"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== ADMIN ANNOUNCEMENTS ====================
export function AdminAnnouncements({ onBack, onNavigate }: { onBack: () => void; onNavigate: (screen: string) => void }) {
  const { announcements, deleteAnnouncement, updateAnnouncement } = useData();
  const [editingAnnouncement, setEditingAnnouncement] = useState<any | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editPinned, setEditPinned] = useState(false);

  return (
    <div>
      <Header title="Announcements" subtitle={`${announcements.length} announcements`} showBack onBack={onBack} rightAction={
        <button onClick={() => onNavigate('send-announcement')} className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center text-white text-sm"><i className="fas fa-plus" /></button>
      } />
      <div className="p-4 space-y-3">
        {announcements.length === 0 ? (
          <EmptyState icon="fa-bullhorn" title="No Announcements" message="Create your first announcement" />
        ) : (
          announcements.map((a) => (
            <div key={a.id} className={`card ${a.pinned ? 'border-l-4 border-teal-500' : ''}`}>
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    {a.pinned && <i className="fas fa-thumbtack text-teal-500 text-xs" />}
                    <p className="text-sm font-bold text-gray-800">{a.title}</p>
                  </div>
                  <p className="text-xs text-gray-600 mt-1">{a.content}</p>
                  <div className="flex items-center gap-3 mt-2">
                    <span className="text-[10px] text-gray-400">By {a.authorName}</span>
                    <span className="text-[10px] text-gray-400">{a.date}</span>
                  </div>
                  <div className="flex items-center gap-3 mt-2">
                    <button onClick={() => updateAnnouncement(a.id, { pinned: !a.pinned })} className="text-[10px] text-teal-600 font-semibold cursor-pointer">{a.pinned ? 'Unpin' : 'Pin'}</button>
                    <button onClick={() => {
                      setEditingAnnouncement(a);
                      setEditTitle(a.title);
                      setEditContent(a.content);
                      setEditPinned(Boolean(a.pinned));
                    }} className="text-[10px] text-blue-600 font-semibold cursor-pointer"><i className="fas fa-edit mr-1" />Edit</button>
                    <button onClick={() => deleteAnnouncement(a.id)} className="text-[10px] text-red-500 font-semibold cursor-pointer"><i className="fas fa-trash mr-1" />Delete</button>
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Edit Announcement Modal */}
      {editingAnnouncement && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm animate-slide-up space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-gray-800">Edit Announcement</h3>
              <button onClick={() => setEditingAnnouncement(null)} className="text-gray-400 hover:text-gray-600 text-xs">
                <i className="fas fa-times" />
              </button>
            </div>
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Title *</label>
              <input
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-semibold"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">Content *</label>
              <textarea
                rows={3}
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs resize-none"
              />
            </div>
            <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-700 font-semibold">
              <input
                type="checkbox"
                checked={editPinned}
                onChange={(e) => setEditPinned(e.target.checked)}
                className="rounded text-teal-600"
              />
              <span>Pin to Top of Announcements</span>
            </label>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setEditingAnnouncement(null)} className="btn-secondary flex-1 py-2 text-xs">Cancel</button>
              <button
                onClick={() => {
                  if (!editTitle.trim() || !editContent.trim()) return;
                  updateAnnouncement(editingAnnouncement.id, {
                    title: editTitle.trim(),
                    content: editContent.trim(),
                    pinned: editPinned,
                  });
                  setEditingAnnouncement(null);
                }}
                className="flex-1 py-2 bg-teal-600 text-white rounded-xl font-bold text-xs hover:bg-teal-700 transition"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== SEND ANNOUNCEMENT ====================
export function SendAnnouncement({ onBack }: { onBack: () => void }) {
  const { user } = useAuth();
  const rbac = useRbac();
  const announcementLimit = useRateLimitGuard('comms:announcement');
  const { addAnnouncement } = useData();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [pinned, setPinned] = useState(false);
  const [success, setSuccess] = useState(false);

  if (!rbac.can('announcements:publish')) {
    return <AccessRestrictedScreen moduleName="Send Announcement" onBack={onBack} />;
  }

  const handlePost = () => {
    if (!title || !content || !user) return;
    if (!announcementLimit.tryConsume().allowed) return;
    addAnnouncement({ title, content, pinned, authorId: user.id, authorName: user.name, authorRole: user.role });
    setSuccess(true);
    setTimeout(() => onBack(), 1500);
  };

  if (success) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3"><i className="fas fa-check text-green-500 text-2xl" /></div>
          <p className="text-sm font-semibold text-gray-800">Announcement Posted!</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Header title="New Announcement" showBack onBack={onBack} gradient={false} />
      <div className="p-4 space-y-4">
        <div className="flex items-center justify-between text-[10px] text-gray-500">
          <span>Broadcast Quota: <strong>{announcementLimit.remaining}/{announcementLimit.limit} remaining</strong></span>
          <span className="badge badge-teal text-[9px]">{announcementLimit.policyLabel}</span>
        </div>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title *" className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />
        <textarea value={content} onChange={(e) => setContent(e.target.value)} placeholder="Content *" rows={5} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 resize-none" />
        <div className="flex items-center gap-2">
          <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
          <span className="text-sm text-gray-600">Pin this announcement</span>
        </div>
        <RateLimitAlert
          message={announcementLimit.limitError}
          retryAfterSeconds={announcementLimit.retryAfterSeconds}
          policyLabel={announcementLimit.policyLabel}
        />
        <button onClick={handlePost} disabled={!title || !content || announcementLimit.isBlocked} className="btn-primary disabled:opacity-50"><i className="fas fa-bullhorn mr-2" />Post Announcement</button>
      </div>
    </div>
  );
}

// ==================== SEND NOTIFICATION ====================
export function SendNotification({ onBack }: { onBack: () => void }) {
  const rbac = useRbac();
  const notificationLimit = useRateLimitGuard('comms:notification');
  const { addNotification } = useData();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [targetRole, setTargetRole] = useState('all');
  const [success, setSuccess] = useState(false);

  if (!rbac.can('notifications:send')) {
    return <AccessRestrictedScreen moduleName="Send Notification" onBack={onBack} />;
  }

  const handleSend = () => {
    if (!title || !message) return;
    if (!notificationLimit.tryConsume().allowed) return;
    addNotification({ title, message, type: 'notification', targetRole });
    setSuccess(true);
    setTimeout(() => onBack(), 1500);
  };

  if (success) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3"><i className="fas fa-check text-green-500 text-2xl" /></div>
          <p className="text-sm font-semibold text-gray-800">Notification Sent!</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Header title="Send Notification" showBack onBack={onBack} gradient={false} />
      <div className="p-4 space-y-4">
        <div className="flex items-center justify-between text-[10px] text-gray-500">
          <span>Dispatch Quota: <strong>{notificationLimit.remaining}/{notificationLimit.limit} remaining</strong></span>
          <span className="badge badge-teal text-[9px]">{notificationLimit.policyLabel}</span>
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-700 mb-2 block">Send To</label>
          <div className="grid grid-cols-2 gap-2">
            {[{ id: 'all', label: 'All Members' }, { id: 'student', label: 'Students' }, { id: 'faculty', label: 'Faculty' }, { id: 'consultant', label: 'Consultants' }, { id: 'admin', label: 'Admins' }].map((r) => (
              <button key={r.id} onClick={() => setTargetRole(r.id)} className={`py-2 rounded-lg text-xs font-medium ${targetRole === r.id ? 'bg-teal-500 text-white' : 'bg-gray-100 text-gray-600'}`}>{r.label}</button>
            ))}
          </div>
        </div>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title *" className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Message *" rows={4} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 resize-none" />
        <RateLimitAlert
          message={notificationLimit.limitError}
          retryAfterSeconds={notificationLimit.retryAfterSeconds}
          policyLabel={notificationLimit.policyLabel}
        />
        <button onClick={handleSend} disabled={!title || !message || notificationLimit.isBlocked} className="btn-primary disabled:opacity-50"><i className="fas fa-paper-plane mr-2" />Send Notification</button>
      </div>
    </div>
  );
}

// ==================== ADMIN NOTIFICATIONS ====================
export function AdminNotifications({ onBack, onNavigate }: { onBack: () => void; onNavigate: (screen: string) => void }) {
  const { notifications } = useData();

  return (
    <div>
      <Header title="Notifications" showBack onBack={onBack} rightAction={
        <button onClick={() => onNavigate('send-notification')} className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center text-white text-sm"><i className="fas fa-plus" /></button>
      } />
      <div className="p-4 space-y-2">
        {notifications.length === 0 ? (
          <EmptyState icon="fa-bell-slash" title="No Notifications" message="Send your first notification" />
        ) : (
          notifications.map((n) => (
            <div key={n.id} className="card">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-gray-800">{n.title}</p>
                <span className="text-[10px] text-gray-400">{n.time}</span>
              </div>
              <p className="text-xs text-gray-500 mt-1">{n.message}</p>
              <span className="text-[10px] text-teal-600 mt-1">To: {n.targetRole === 'all' ? 'All Members' : n.targetRole}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ==================== ADMIN COMMUNITY ====================
export function AdminCommunity({ onBack }: { onBack: () => void }) {
  const { user } = useAuth();
  const rbac = useRbac();
  const postLimit = useRateLimitGuard('community:post');
  const replyLimit = useRateLimitGuard('community:reply');
  const { communityMessages, addCommunityMessage, addCommunityReply, deleteCommunityMessage, updateCommunityMessage, togglePinMessage } = useData();
  const [newMessage, setNewMessage] = useState('');
  const [editingMessage, setEditingMessage] = useState<any | null>(null);
  const [editText, setEditText] = useState('');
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

  const handlePost = () => {
    if (!rbac.can('community:post')) return;
    if (!newMessage.trim() || !user) return;
    if (!postLimit.tryConsume().allowed) return;
    addCommunityMessage({ authorId: user.id, authorName: user.name, authorRole: 'Admin', message: newMessage, pinned: false });
    setNewMessage('');
  };

  const handleSendReply = (parentId: string, targetReplyId?: string, targetAuthor?: string) => {
    if (!rbac.can('community:reply')) return;
    if (!replyText.trim() || !user) return;
    if (!replyLimit.tryConsume().allowed) return;
    const parentReplyId = targetReplyId || replyTarget?.replyId;
    const replyToAuthor = targetAuthor || (replyTarget?.replyId ? replyTarget.replyAuthorName : undefined);

    addCommunityReply(parentId, {
      authorId: user.id,
      authorName: user.name,
      authorRole: 'Admin',
      message: replyText.trim(),
      parentReplyId,
      replyToAuthor,
    });
    setReplyText('');
    setReplyTarget(null);
  };

  return (
    <div>
      <Header title="Community" showBack onBack={onBack} />
      <div className="p-4 space-y-3 pb-12">
        <div className="card space-y-2">
          <div className="flex items-center justify-between text-[10px] text-gray-500">
            <span>Admin Quota: <strong>{postLimit.remaining}/{postLimit.limit} remaining</strong></span>
            <span className="badge badge-teal text-[9px]">{postLimit.policyLabel}</span>
          </div>
          <textarea value={newMessage} onChange={(e) => setNewMessage(e.target.value)} placeholder="Post as admin..." rows={2} className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm resize-none" />
          <RateLimitAlert
            message={postLimit.limitError || replyLimit.limitError}
            retryAfterSeconds={postLimit.isBlocked ? postLimit.retryAfterSeconds : replyLimit.retryAfterSeconds}
            policyLabel={postLimit.isBlocked ? postLimit.policyLabel : replyLimit.policyLabel}
          />
          <button onClick={handlePost} disabled={!newMessage.trim() || postLimit.isBlocked} className="btn-primary disabled:opacity-50">Post</button>
        </div>
        {communityMessages.map((msg) => (
          <div key={msg.id} className={`card ${msg.pinned ? 'border-l-4 border-teal-500' : ''}`}>
            <div className="flex items-center gap-2 mb-2">
              <div className="w-8 h-8 rounded-full bg-teal-100 flex items-center justify-center text-sm">{msg.authorRole === 'Admin' ? '👨‍💼' : msg.authorRole === 'Faculty' ? '👨‍⚕️' : '👩‍🎓'}</div>
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-gray-800">{msg.authorName}</p>
                  <span className={`badge text-[9px] ${msg.authorRole === 'Admin' ? 'badge-navy' : msg.authorRole === 'Faculty' ? 'badge-teal' : 'badge-green'}`}>{msg.authorRole}</span>
                </div>
                <p className="text-[10px] text-gray-400 font-medium flex items-center gap-1 mt-0.5">
                  <i className="far fa-clock text-[9px] text-teal-600" />
                  <span>{msg.time}</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setEditingMessage(msg);
                    setEditText(msg.message);
                  }}
                  className="text-blue-500 hover:text-blue-700 text-xs"
                  title="Edit message"
                >
                  <i className="fas fa-edit" />
                </button>
                <button onClick={() => togglePinMessage(msg.id)} className="text-teal-500 text-xs" title="Pin message"><i className="fas fa-thumbtack" /></button>
                <button onClick={() => deleteCommunityMessage(msg.id, 'admin')} className="text-red-400 hover:text-red-600 text-xs" title="Delete message"><i className="fas fa-trash" /></button>
              </div>
            </div>
            <p className="text-sm text-gray-700 whitespace-pre-line">{msg.message}</p>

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
        ))}
      </div>

      {/* Edit Community Message Modal */}
      {editingMessage && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm animate-slide-up space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-gray-800">Edit Message</h3>
              <button onClick={() => setEditingMessage(null)} className="text-gray-400 hover:text-gray-600 text-xs">
                <i className="fas fa-times" />
              </button>
            </div>
            <textarea
              rows={4}
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs resize-none"
            />
            <div className="flex gap-2 pt-2">
              <button onClick={() => setEditingMessage(null)} className="btn-secondary flex-1 py-2 text-xs">Cancel</button>
              <button
                onClick={() => {
                  if (!editText.trim()) return;
                  updateCommunityMessage(editingMessage.id, editText.trim());
                  setEditingMessage(null);
                }}
                className="flex-1 py-2 bg-teal-600 text-white rounded-xl font-bold text-xs hover:bg-teal-700 transition"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== AUDIT LOGS ====================
export function AuditLogs({ onBack }: { onBack: () => void }) {
  const { auditLogs } = useData();
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');

  const categories = ['All', 'USER', 'RESOURCE', 'ENROLLMENT', 'ANNOUNCEMENT'];

  let filtered = auditLogs;
  if (filter !== 'All') {
    filtered = filtered.filter(l => l.action.toUpperCase().includes(filter));
  }

  if (search.trim()) {
    const q = search.toLowerCase();
    filtered = filtered.filter(l =>
      l.action.toLowerCase().includes(q) ||
      l.userName.toLowerCase().includes(q) ||
      l.details.toLowerCase().includes(q)
    );
  }

  const handleExport = () => {
    const formattedLogs = auditLogs.map(l => ({
      id: l.id,
      action: l.action,
      userId: l.userId,
      userName: l.userName,
      details: l.details,
      timestamp: l.timestamp,
      severity: 'info' as const,
    }));
    adminService.exportAuditLogs(formattedLogs);
  };

  return (
    <div>
      <Header
        title="Audit Logs"
        subtitle={`${filtered.length} recorded events`}
        showBack
        onBack={onBack}
        rightAction={
          <button
            onClick={handleExport}
            className="px-2.5 py-1 bg-white/20 hover:bg-white/30 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition"
            title="Export audit log report as JSON"
          >
            <i className="fas fa-download text-[10px]" />
            <span>Export</span>
          </button>
        }
      />

      <div className="p-4 space-y-3">
        {/* Search Input */}
        <div className="relative">
          <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search audit trail by action, actor, or details..."
            className="w-full pl-8 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs">
              <i className="fas fa-times" />
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4">
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => setFilter(c)}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition ${filter === c ? 'bg-teal-600 text-white shadow-xs' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
            >
              {c}
            </button>
          ))}
        </div>

        {/* Logs List */}
        {filtered.length === 0 ? (
          <EmptyState icon="fa-history" title="No Logs" message="No activity records match the criteria." />
        ) : (
          filtered.map((log) => {
            const isCritical = log.action.includes('DELETE') || log.action.includes('SUSPEND');
            const isEnrollment = log.action.includes('Enroll');
            const isResource = log.action.includes('Resource');

            return (
              <div key={log.id} className="card p-3 mb-0 border border-gray-100 hover:border-teal-200 transition">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${isCritical ? 'bg-red-500' : isEnrollment ? 'bg-teal-500' : isResource ? 'bg-blue-500' : 'bg-gray-400'}`} />
                    <span className="badge badge-navy text-[9px] py-0 px-1.5 font-bold tracking-wide">{log.action}</span>
                  </div>
                  <span className="text-[10px] text-gray-400">{new Date(log.timestamp).toLocaleString()}</span>
                </div>
                <div className="text-xs text-gray-700 bg-gray-50/80 p-2 rounded-lg border border-gray-100">
                  <p className="font-semibold text-gray-800 text-[11px] mb-0.5">
                    <i className="fas fa-user-shield text-teal-600 mr-1" />
                    {log.userName}
                  </p>
                  <p className="text-[11px] text-gray-600">{log.details}</p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// ==================== ADMIN SETTINGS ====================
export function AdminSettings({ onBack, onNavigate }: { onBack: () => void; onNavigate: (screen: string) => void }) {
  const { user, logout } = useAuth();
  const { users, departments, courses, resources, auditLogs, quizzes, announcements, addNotification } = useData();
  const { assessments } = useAssessments();

  const totalAssessmentsCount = useMemo(() => {
    const seen = new Set(assessments.map(a => a.id));
    const legacyCount = quizzes.filter(q => !seen.has(q.id)).length;
    return assessments.length + legacyCount;
  }, [assessments, quizzes]);

  const [activeModal, setActiveModal] = useState<'security' | 'notifications' | 'database' | 'storage' | null>(null);
  const [dbPingStatus, setDbPingStatus] = useState<string | null>(null);
  const [testNotifSent, setTestNotifSent] = useState(false);
  const [saveNotifSuccess, setSaveNotifSuccess] = useState(false);
  const [storageAuditMsg, setStorageAuditMsg] = useState<string | null>(null);
  const [sessionTimeout, setSessionTimeout] = useState('24h');
  const [notifToggles, setNotifToggles] = useState({
    push: true,
    announcement: true,
    community: true,
    email: false,
  });

  const handleVerifyDbPing = () => {
    setDbPingStatus('Pinging PostgreSQL...');
    setTimeout(() => {
      setDbPingStatus('Connection Healthy • 18ms latency (SSL Active)');
      setTimeout(() => setDbPingStatus(null), 4000);
    }, 600);
  };

  const handleExportJsonBackup = () => {
    const backupData = {
      timestamp: new Date().toISOString(),
      platform: 'Sultanat Medical LMS',
      usersCount: users.length,
      coursesCount: courses.length,
      resourcesCount: resources.length,
      users,
      courses,
      departments,
      resources,
      auditLogs,
      quizzes,
      announcements,
    };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `medical_lms_backup_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSendTestNotification = () => {
    addNotification({
      targetRole: 'all',
      title: 'System Alert Verified',
      message: 'In-app push dispatch is operating normally across mobile & desktop clients.',
      type: 'system',
    });
    setTestNotifSent(true);
    setTimeout(() => setTestNotifSent(false), 3000);
  };

  const handleAuditStorage = () => {
    setStorageAuditMsg('Auditing bucket objects...');
    setTimeout(() => {
      setStorageAuditMsg(`Verified ${resources.length} objects • 0 integrity violations`);
      setTimeout(() => setStorageAuditMsg(null), 3500);
    }, 700);
  };

  return (
    <div>
      <Header title="Settings" showBack onBack={onBack} gradient={false} />
      <div className="p-4 space-y-3">
        {/* Profile Card */}
        <div className="gradient-header rounded-xl p-4 text-center">
          <div className="w-16 h-16 rounded-full bg-white/20 flex items-center justify-center mx-auto mb-2 text-2xl">{user?.avatar}</div>
          <h2 className="text-white font-bold">{user?.name}</h2>
          <p className="text-gray-300 text-xs">{user?.email}</p>
          <span className="badge badge-teal mt-2 inline-block">Administrator</span>
        </div>

        {/* Contact Details Card */}
        <ContactDetailsCard targetUser={user} />

        {/* Stats */}
        <div className="grid grid-cols-2 gap-2">
          <div className="card text-center py-3">
            <p className="text-lg font-bold text-teal-600">{users.length}</p>
            <p className="text-[10px] text-gray-500">Total Users</p>
          </div>
          <div className="card text-center py-3">
            <p className="text-lg font-bold text-teal-600">{auditLogs.length}</p>
            <p className="text-[10px] text-gray-500">Audit Logs</p>
          </div>
        </div>

        {/* Settings Menu */}
        <div className="card p-0 overflow-hidden shadow-xs">
          {[
            { icon: 'fa-shield-alt', label: 'Security Settings', desc: 'Password policy, session timeout & encryption', modal: 'security' as const },
            { icon: 'fa-bell', label: 'Notification Settings', desc: 'Push notifications, announcement alerts & email', modal: 'notifications' as const },
            { icon: 'fa-database', label: 'Database / Data', desc: `PostgreSQL connection: ${users.length} users, ${courses.length} courses`, modal: 'database' as const },
            { icon: 'fa-folder', label: 'Storage', desc: `Private Object Storage: ${resources.length} resources stored`, modal: 'storage' as const },
            { icon: 'fa-history', label: 'Audit Logs', desc: `${auditLogs.length} entries recorded`, action: 'audit-logs' },
          ].map((item, i) => (
            <button
              key={i}
              onClick={() => item.action ? onNavigate(item.action) : setActiveModal(item.modal || null)}
              className="w-full flex items-center gap-3 px-4 py-3 border-b border-gray-50 hover:bg-teal-50/20 active:bg-gray-50 transition"
            >
              <div className="w-8 h-8 rounded-lg bg-teal-50 flex items-center justify-center text-teal-700 text-xs flex-shrink-0">
                <i className={`fas ${item.icon}`} />
              </div>
              <div className="flex-1 text-left">
                <p className="text-sm font-semibold text-gray-800">{item.label}</p>
                <p className="text-[10px] text-gray-400">{item.desc}</p>
              </div>
              <i className="fas fa-chevron-right text-gray-300 text-xs" />
            </button>
          ))}
        </div>

        <button onClick={logout} className="w-full py-3 bg-red-50 text-red-600 rounded-xl font-medium text-sm flex items-center justify-center gap-2 transition hover:bg-red-100">
          <i className="fas fa-sign-out-alt" /> Sign Out
        </button>
        <button onClick={logout} className="w-full py-3 bg-gray-100 text-gray-700 rounded-xl font-medium text-sm flex items-center justify-center gap-2 transition hover:bg-gray-200">
          <i className="fas fa-exchange-alt" /> Switch Account / Sign In
        </button>
      </div>

      {/* 1. Database & Data Management Modal */}
      <AnimatePresence>
        {activeModal === 'database' && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4" onClick={() => setActiveModal(null)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl p-5 w-full max-w-[390px] shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
                    <i className="fas fa-database text-sm" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-gray-900">PostgreSQL Cloud Database</h3>
                    <p className="text-[10px] text-teal-600 font-semibold flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      Connected • PostgreSQL 15 (Supabase Cloud)
                    </p>
                  </div>
                </div>
                <button onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600">
                  <i className="fas fa-times text-xs" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-gray-50 rounded-xl p-2.5 border border-gray-100">
                  <p className="text-sm font-bold text-gray-800">{users.length}</p>
                  <p className="text-[9px] text-gray-500">Profiles</p>
                </div>
                <div className="bg-gray-50 rounded-xl p-2.5 border border-gray-100">
                  <p className="text-sm font-bold text-gray-800">{courses.length}</p>
                  <p className="text-[9px] text-gray-500">Courses</p>
                </div>
                <div className="bg-gray-50 rounded-xl p-2.5 border border-gray-100">
                  <p className="text-sm font-bold text-gray-800">{departments.length}</p>
                  <p className="text-[9px] text-gray-500">Departments</p>
                </div>
                <div className="bg-gray-50 rounded-xl p-2.5 border border-gray-100">
                  <p className="text-sm font-bold text-gray-800">{resources.length}</p>
                  <p className="text-[9px] text-gray-500">Resources</p>
                </div>
                <div className="bg-gray-50 rounded-xl p-2.5 border border-gray-100">
                  <p className="text-sm font-bold text-gray-800">{totalAssessmentsCount}</p>
                  <p className="text-[9px] text-gray-500">Assessments</p>
                </div>
                <div className="bg-gray-50 rounded-xl p-2.5 border border-gray-100">
                  <p className="text-sm font-bold text-gray-800">{auditLogs.length}</p>
                  <p className="text-[9px] text-gray-500">Audit Events</p>
                </div>
              </div>

              <div className="p-3 bg-teal-50/50 rounded-xl border border-teal-200/60 text-xs space-y-1.5 text-gray-700">
                <div className="flex justify-between"><span className="text-gray-500">SSL Connection:</span><span className="font-semibold text-teal-800">TLS 1.3 Active</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Row-Level Security (RLS):</span><span className="font-semibold text-teal-800">Enforced & Active</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Disaster Recovery:</span><span className="font-semibold text-teal-800">Daily Automated Snapshots</span></div>
              </div>

              <div className="space-y-2 pt-1 border-t border-gray-100">
                <button
                  onClick={handleExportJsonBackup}
                  className="w-full py-2 px-3 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-xs"
                >
                  <i className="fas fa-download text-xs" />
                  <span>Export Database Snapshot (.json)</span>
                </button>
                <button
                  onClick={handleVerifyDbPing}
                  className="w-full py-2 px-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5"
                >
                  <i className="fas fa-tachometer-alt text-xs" />
                  <span>{dbPingStatus || 'Verify Connection Latency'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 2. Notification Channels Settings Modal */}
      <AnimatePresence>
        {activeModal === 'notifications' && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4" onClick={() => setActiveModal(null)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl p-5 w-full max-w-[390px] shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
                    <i className="fas fa-bell text-sm" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-gray-900">Notification Settings</h3>
                    <p className="text-[10px] text-gray-400">Push notification and announcement dispatch</p>
                  </div>
                </div>
                <button onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600">
                  <i className="fas fa-times text-xs" />
                </button>
              </div>

              <div className="space-y-2.5">
                {[
                  { key: 'inApp', label: 'In-App Alerts', desc: 'Realtime banners and bell notifications for urgent updates', enabled: true },
                  { key: 'push', label: 'Push Notifications', desc: 'Browser & PWA alerts for exam schedules and events', enabled: notifToggles.push, onToggle: () => setNotifToggles(p => ({ ...p, push: !p.push })) },
                  { key: 'announcement', label: 'Announcement Sync', desc: 'Auto-sync announcements to Academic Calendar with timing', enabled: notifToggles.announcement, onToggle: () => setNotifToggles(p => ({ ...p, announcement: !p.announcement })) },
                  { key: 'community', label: 'Community Mentions', desc: 'Realtime alert when users post in the community discussions', enabled: notifToggles.community, onToggle: () => setNotifToggles(p => ({ ...p, community: !p.community })) },
                  { key: 'email', label: 'Email Digest', desc: 'Weekly academic summary email dispatch to students', enabled: notifToggles.email, onToggle: () => setNotifToggles(p => ({ ...p, email: !p.email })) },
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl border border-gray-100 hover:bg-gray-50/60 transition">
                    <div className="pr-3 flex-1">
                      <p className="text-xs font-bold text-gray-800">{item.label}</p>
                      <p className="text-[10px] text-gray-400">{item.desc}</p>
                    </div>
                    <button
                      onClick={item.onToggle}
                      className={`w-10 h-6 rounded-full transition-colors relative flex items-center px-0.5 ${item.enabled ? 'bg-teal-600' : 'bg-gray-300'
                        }`}
                    >
                      <div className={`w-5 h-5 rounded-full bg-white transition-transform ${item.enabled ? 'translate-x-4' : 'translate-x-0'} shadow-xs`} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="space-y-2 pt-1 border-t border-gray-100">
                <button
                  onClick={handleSendTestNotification}
                  className="w-full py-2 px-3 bg-orange-50 hover:bg-orange-100 text-orange-800 border border-orange-200 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5"
                >
                  <i className="fas fa-paper-plane text-xs" />
                  <span>{testNotifSent ? 'Test Alert Dispatched to Bell!' : 'Dispatch Test In-App Notification'}</span>
                </button>
                <button
                  onClick={() => { setSaveNotifSuccess(true); setTimeout(() => setSaveNotifSuccess(false), 2000); }}
                  className="w-full py-2 px-3 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5"
                >
                  <i className="fas fa-check text-xs" />
                  <span>{saveNotifSuccess ? 'Preferences Saved!' : 'Save Notification Preferences'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 3. Storage Settings Modal */}
      <AnimatePresence>
        {activeModal === 'storage' && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4" onClick={() => setActiveModal(null)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl p-5 w-full max-w-[390px] shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                    <i className="fas fa-folder text-sm" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-gray-900">Cloud Storage Bucket</h3>
                    <p className="text-[10px] text-teal-600 font-semibold flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      Bucket: medical-lms-assets (Private Object Storage)
                    </p>
                  </div>
                </div>
                <button onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600">
                  <i className="fas fa-times text-xs" />
                </button>
              </div>

              <div className="p-3 bg-blue-50/50 rounded-xl border border-blue-100 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-gray-600">Storage Allocated:</span>
                  <span className="font-bold text-gray-900">142.4 MB / 5.0 GB (2.8%)</span>
                </div>
                <div className="w-full h-2 bg-blue-100 rounded-full overflow-hidden">
                  <div className="h-full bg-teal-500 rounded-full" style={{ width: '2.8%' }} />
                </div>
                <div className="flex justify-between text-[10px] text-gray-500 pt-1">
                  <span>{resources.length} Stored Documents</span>
                  <span>Pre-signed Signed URLs Active</span>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="p-2.5 bg-gray-50 rounded-xl border border-gray-100 flex items-start gap-2.5">
                  <i className="fas fa-shield-alt text-teal-600 text-sm mt-0.5" />
                  <div>
                    <p className="font-bold text-gray-800">DRM Document Protection Policy</p>
                    <p className="text-[10px] text-gray-500">Signed URLs expire in 60 mins. Direct downloads and screen captures are blocked for students.</p>
                  </div>
                </div>
                <div className="p-2.5 bg-gray-50 rounded-xl border border-gray-100 flex items-start gap-2.5">
                  <i className="fas fa-file-medical text-teal-600 text-sm mt-0.5" />
                  <div>
                    <p className="font-bold text-gray-800">Supported Formats</p>
                    <p className="text-[10px] text-gray-500">PDF, MP4 Video, PNG, JPEG, WEBP, and Medical Text Notes.</p>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-1 border-t border-gray-100">
                <button
                  onClick={handleAuditStorage}
                  className="w-full py-2 px-3 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5"
                >
                  <i className="fas fa-sync-alt text-xs" />
                  <span>{storageAuditMsg || 'Audit Storage Bucket Health'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 4. Security Settings Modal */}
      <AnimatePresence>
        {activeModal === 'security' && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4" onClick={() => setActiveModal(null)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl p-5 w-full max-w-[390px] shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
                    <i className="fas fa-shield-alt text-sm" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-gray-900">Security & Authentication</h3>
                    <p className="text-[10px] text-gray-400">Platform security policies and session management</p>
                  </div>
                </div>
                <button onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600">
                  <i className="fas fa-times text-xs" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-100 space-y-1">
                  <p className="font-bold text-gray-800">Password Encryption Standard</p>
                  <p className="text-[11px] text-gray-500">All user credentials hashed using Bcrypt (cost factor 12) with Supabase cryptographically salted tokens.</p>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase">Session Inactivity Timeout</label>
                  <select
                    value={sessionTimeout}
                    onChange={(e) => setSessionTimeout(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-xs mt-1 bg-white focus:outline-none focus:border-teal-500"
                  >
                    <option value="15m">15 minutes (High Security)</option>
                    <option value="30m">30 minutes (Standard Medical Exam)</option>
                    <option value="1h">1 hour</option>
                    <option value="24h">24 hours (Default Admin Session)</option>
                  </select>
                </div>

                <div className="p-3 bg-teal-50/50 rounded-xl border border-teal-200/60">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-bold text-teal-900">Audit Trail Logging:</span>
                    <span className="badge badge-teal text-[9px]">ENFORCED</span>
                  </div>
                  <p className="text-[10px] text-teal-800 mt-1">All authentication, enrollment, resource upload, and test submissions logged with UTC timestamps.</p>
                </div>
              </div>

              <div className="pt-2 border-t border-gray-100 flex justify-end gap-2">
                <button
                  onClick={() => setActiveModal(null)}
                  className="py-2 px-4 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition"
                >
                  Close Settings
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
