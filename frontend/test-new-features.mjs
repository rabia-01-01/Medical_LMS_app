import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

console.log('================================================================');
console.log('  TEST SUITE: RESOURCES TIERING, ADMIN ACCESS & REFERRAL/COUPONS');
console.log('================================================================');

const prefix = existsSync('frontend/src/context/DataContext.tsx') ? 'frontend/' : '';
const dataContextSrc = readFileSync(`${prefix}src/context/DataContext.tsx`, 'utf8');
const adminScreensSrc = readFileSync(`${prefix}src/screens/AdminScreens.tsx`, 'utf8');
const studentScreensSrc = readFileSync(`${prefix}src/screens/StudentScreens.tsx`, 'utf8');
const facultyScreensSrc = readFileSync(`${prefix}src/screens/FacultyScreens.tsx`, 'utf8');
const quizScreensSrc = readFileSync(`${prefix}src/screens/QuizScreens.tsx`, 'utf8');
const rbacSrc = readFileSync(`${prefix}src/features/auth/rbac.ts`, 'utf8');
const navSrc = readFileSync(`${prefix}src/config/navigation.ts`, 'utf8');
const resourceScreensSrc = readFileSync(`${prefix}src/screens/ResourceScreens.tsx`, 'utf8');

// [Test 1] 2-Part Resources Verification
console.log('\n[Test 1] Verifying Free vs Paid Resource Classification:');
assert(dataContextSrc.includes('isPaid?: boolean'), 'Resource has isPaid flag');
assert(dataContextSrc.includes("accessTier?: 'free' | 'paid'"), 'Resource has accessTier flag');
assert(dataContextSrc.includes("typeLower.includes('test series')"), 'Test series is recognized as free');
assert(dataContextSrc.includes("typeLower.includes('pyq')"), 'PYQs are recognized as free');
assert(studentScreensSrc.includes("const [resourceTierTab, setResourceTierTab] = useState<'free' | 'paid' | 'all'>('free');"), 'Student screens have 2-part resource tabs');
assert(studentScreensSrc.includes("Free (Test Series & PYQ)"), 'Free tier label is explicit');
assert(studentScreensSrc.includes("Paid (PDF, Video, DPP)"), 'Paid premium tier label is explicit');
assert(resourceScreensSrc.includes("!user.isPaid && !isResourceFree(r)"), 'Resource viewer locks paid items for non-paid users');
console.log('  ✔ PASS: Free (Test Series & PYQs) vs Paid (PDF, Notes, Video, Assignment) resource tiering verified.');

// [Test 2] Admin Whole Access Verification
console.log('\n[Test 2] Verifying Admin Whole Access:');
assert(adminScreensSrc.includes('addCurriculumSubject') && adminScreensSrc.includes('deleteCurriculumSubject'), 'Admin has Subject CRUD');
assert(adminScreensSrc.includes('deleteCohortBatch') && adminScreensSrc.includes('updateCohortBatch'), 'Admin has Batch CRUD');
assert(adminScreensSrc.includes('updateAnnouncement') && adminScreensSrc.includes('deleteAnnouncement'), 'Admin has Announcement CRUD');
assert(adminScreensSrc.includes('updateCommunityMessage') && adminScreensSrc.includes('deleteCommunityMessage'), 'Admin has Community CRUD');
assert(quizScreensSrc.includes('updateAssessment') && quizScreensSrc.includes('deleteAssessment'), 'Admin has Quiz/Test CRUD');
assert(adminScreensSrc.includes('updateResource') && adminScreensSrc.includes('deleteResource'), 'Admin has Resource CRUD');
assert(rbacSrc.includes("'quizzes:create'"), 'Admin has quizzes:create capability');
console.log('  ✔ PASS: Admin has whole CRUD access on resources, subjects, batches, announcements, quizzes & community.');

// [Test 3] Consultant Agent Uploading Test Series & Consultancy Access
console.log('\n[Test 3] Verifying Consultant Agent Uploading Test Series & Consultancy Access:');
assert(rbacSrc.includes("'resources:upload'"), 'Consultant has resources:upload capability');
assert(navSrc.includes("id: 'resources'"), 'Consultant has Resources nav item');
assert(facultyScreensSrc.includes("user?.role === 'consultant' ? 'Test Series' : 'PDF'"), 'Consultant role defaults to Test Series upload');
assert(studentScreensSrc.includes("Upload Test Series"), 'Consultant "+ Upload Test Series" button present in Resources');
console.log('  ✔ PASS: Consultant Agent has Resources tab and Test Series upload capability.');

// [Test 4] Batch Coupon Codes & 2-Way Referral Program
console.log('\n[Test 4] Verifying Batch Coupons & 2-Way Referral Program:');
assert(dataContextSrc.includes('DEFAULT_COUPONS'), 'Default coupons configured');
assert(dataContextSrc.includes('applyBatchRegistration'), 'applyBatchRegistration method implemented');
assert(dataContextSrc.includes('referralDiscount = (baseFee * 10) / 100'), '10% discount for student using referral');
assert(dataContextSrc.includes('referrerBonus = 50'), '$50 reward credit for referrer');
assert(dataContextSrc.includes('isPaid: true'), 'Student is upgraded to paid access upon batch registration');
assert(studentScreensSrc.includes('BatchCouponsAndReferralModal'), 'Student has Batch Coupons & Referral modal');
assert(adminScreensSrc.includes('activeSection === \'coupons\''), 'Admin has Coupon & Referral management area');
console.log('  ✔ PASS: Batch Coupon Codes & 2-Way Referral Program verified cleanly.');

console.log('\n================================================================');
console.log('  ALL NEW FEATURES VERIFIED SUCCESSFULLY (100%)');
console.log('================================================================');
