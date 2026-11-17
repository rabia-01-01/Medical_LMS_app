import type { UserAccessPermissions, AccountStatus } from './types';

export type AccessModuleKey = keyof UserAccessPermissions;

export const FULL_USER_PERMISSIONS: UserAccessPermissions = {
  resources: true,
  resourcesFree: true,
  resourcesPaid: true,
  branch: true,
  courses: true,
  quizzes: true,
  announcements: true,
  notifications: true,
};

export const EMPTY_USER_PERMISSIONS: UserAccessPermissions = {
  resources: false,
  resourcesFree: false,
  resourcesPaid: false,
  branch: false,
  courses: false,
  quizzes: false,
  announcements: false,
  notifications: false,
};

export const RESOURCE_ACCESS_MODULES: {
  key: AccessModuleKey;
  label: string;
  shortLabel: string;
  description: string;
  icon: string;
}[] = [
  {
    key: 'resourcesFree',
    label: 'Resources (Test series & PYQs)',
    shortLabel: 'Test Series & PYQs',
    description: 'Free test series, PYQs & practice questions',
    icon: 'fa-clipboard-list',
  },
  {
    key: 'resourcesPaid',
    label: 'Resources (other materials)',
    shortLabel: 'Other Materials',
    description: 'Notes, PDFs, DPPs, video lectures & assignments',
    icon: 'fa-folder-open',
  },
  {
    key: 'branch',
    label: 'Branch / Batches',
    shortLabel: 'Branch',
    description: 'Academic cohort batches & branch schedules',
    icon: 'fa-layer-group',
  },
  {
    key: 'courses',
    label: 'Courses & Curriculum',
    shortLabel: 'Courses',
    description: 'Courses & 7-subject syllabus hierarchy',
    icon: 'fa-book-medical',
  },
  {
    key: 'quizzes',
    label: 'Quizzes & Examinations',
    shortLabel: 'Quizzes',
    description: 'Assessments, mock tests, DPPs & results',
    icon: 'fa-clipboard-check',
  },
  {
    key: 'announcements',
    label: 'Announcements & Calendar',
    shortLabel: 'Announcements',
    description: 'Official broadcasts & academic calendar events',
    icon: 'fa-bullhorn',
  },
  {
    key: 'notifications',
    label: 'Notifications & Alerts',
    shortLabel: 'Notifications',
    description: 'Real-time alerts & system notifications',
    icon: 'fa-bell',
  },
];

export function normalizePermissions(
  perms?: Partial<UserAccessPermissions> | null,
  fallbackAllowed = false
): UserAccessPermissions {
  if (!perms) {
    return fallbackAllowed ? { ...FULL_USER_PERMISSIONS } : { ...EMPTY_USER_PERMISSIONS };
  }
  const baseRes = perms.resources ?? fallbackAllowed;
  const resFree = perms.resourcesFree ?? baseRes;
  const resPaid = perms.resourcesPaid ?? baseRes;
  return {
    resources: resFree || resPaid,
    resourcesFree: resFree,
    resourcesPaid: resPaid,
    branch: perms.branch ?? fallbackAllowed,
    courses: perms.courses ?? fallbackAllowed,
    quizzes: perms.quizzes ?? fallbackAllowed,
    announcements: perms.announcements ?? fallbackAllowed,
    notifications: perms.notifications ?? fallbackAllowed,
  };
}

export function isUserApproved(
  user?: { role?: string; status?: AccountStatus } | null
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return user.status === 'active';
}

export function hasResourceAccess(
  user: {
    role?: string;
    status?: AccountStatus;
    accessPermissions?: Partial<UserAccessPermissions> | null;
  } | null | undefined,
  moduleKey: AccessModuleKey | string
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.status !== 'active') return false;
  if (!user.accessPermissions) return true;
  if (moduleKey === 'resources') {
    return Boolean(
      user.accessPermissions.resources ??
      (user.accessPermissions.resourcesFree || user.accessPermissions.resourcesPaid)
    );
  }
  if (moduleKey === 'resourcesFree') {
    return Boolean(user.accessPermissions.resourcesFree ?? user.accessPermissions.resources);
  }
  if (moduleKey === 'resourcesPaid') {
    return Boolean(user.accessPermissions.resourcesPaid ?? user.accessPermissions.resources);
  }
  return Boolean(user.accessPermissions[moduleKey as AccessModuleKey]);
}

export function hasAnyPermissionEnabled(
  perms?: Partial<UserAccessPermissions> | null
): boolean {
  if (!perms) return false;
  return RESOURCE_ACCESS_MODULES.some((m) => Boolean(perms[m.key]));
}

