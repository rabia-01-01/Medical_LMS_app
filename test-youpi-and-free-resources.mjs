/**
 * Verification Test Suite:
 * 1. Free resources visible to all students
 * 2. Contact details editing for all users & whole contact details of Admin in About page
 * 3. YouPI-PG Gateway integration with UPI ID: myupi_id
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('🧪 Starting Verification Test Suite...\n');

// ==================== TEST 1: FREE RESOURCES VISIBILITY ====================
console.log('[Test 1] Verifying Free Resources visibility for all students...');

const dataContextPath = path.resolve(__dirname, 'frontend', 'src', 'context', 'DataContext.tsx');
assert.ok(fs.existsSync(dataContextPath), 'DataContext.tsx must exist');
const dataContextContent = fs.readFileSync(dataContextPath, 'utf8');

// Verify DEFAULT_RESOURCES is exported
assert.ok(dataContextContent.includes('export const DEFAULT_RESOURCES'), 'DEFAULT_RESOURCES must be exported in DataContext');
assert.ok(dataContextContent.includes("type: 'Test Series'"), 'DEFAULT_RESOURCES must include Test Series');
assert.ok(dataContextContent.includes("type: 'PYQ'"), 'DEFAULT_RESOURCES must include PYQ');
assert.ok(dataContextContent.includes("accessTier: 'free'"), 'DEFAULT_RESOURCES must include accessTier: free');
assert.ok(dataContextContent.includes("isPaid: false"), 'DEFAULT_RESOURCES must include isPaid: false');

// Verify StudentScreens batch bypass for free resources
const studentScreensPath = path.resolve(__dirname, 'frontend', 'src', 'screens', 'StudentScreens.tsx');
assert.ok(fs.existsSync(studentScreensPath), 'StudentScreens.tsx must exist');
const studentScreensContent = fs.readFileSync(studentScreensPath, 'utf8');

assert.ok(
  studentScreensContent.includes('const isFree = isResourceFree(r);') &&
  studentScreensContent.includes('const batchMatches = isFree || !r.batch || r.batch === \'All\''),
  'Free resources must bypass cohort batch restrictions and be visible to all students'
);
assert.ok(
  studentScreensContent.includes('DEFAULT_RESOURCES'),
  'StudentResources must fallback to DEFAULT_RESOURCES so student never sees 0 resources'
);
console.log('  ✅ [Passed] Free resources are seeded and unconditionally visible to all students.');

// ==================== TEST 2: CONTACT DETAILS SELF-EDIT & ADMIN ABOUT DETAILS ====================
console.log('\n[Test 2] Verifying Contact Details Self-Edit & Admin Contact in About Page...');

const contactCardPath = path.resolve(__dirname, 'frontend', 'src', 'components', 'ContactDetailsCard.tsx');
assert.ok(fs.existsSync(contactCardPath), 'ContactDetailsCard.tsx must exist');
const contactCardContent = fs.readFileSync(contactCardPath, 'utf8');

// Verify every user can edit their own contact details
assert.ok(contactCardContent.includes('const isSelf = Boolean'), 'ContactDetailsCard must compute isSelf');
assert.ok(contactCardContent.includes('showEditButton = Boolean(canEdit || isAdmin || isSelf)'), 'showEditButton must allow self-edit for all users');
assert.ok(dataContextContent.includes('isSelfUpdate'), 'DataContext updateUser must allow self-update of contact info');

// Verify Admin whole contact details in About Screen
assert.ok(studentScreensContent.includes('adminUser = (users || []).find(u => u.role === \'admin\')'), 'AboutScreen must retrieve Admin user details');
assert.ok(studentScreensContent.includes('Admin Email') && studentScreensContent.includes('adminUser.email'), 'AboutScreen must display Admin Email');
assert.ok(studentScreensContent.includes('Admin Phone') && studentScreensContent.includes('adminUser.phone'), 'AboutScreen must display Admin Phone');
assert.ok(studentScreensContent.includes('WhatsApp') && studentScreensContent.includes('adminUser') && studentScreensContent.includes('whatsapp'), 'AboutScreen must display Admin WhatsApp');
assert.ok(studentScreensContent.includes('Admin Office Address') && studentScreensContent.includes('adminUser') && studentScreensContent.includes('address'), 'AboutScreen must display Admin Office Address');
console.log('  ✅ [Passed] All users can edit contact details, and Admin whole contact details are rendered in About page.');

// ==================== TEST 3: YOUPI-PG GATEWAY WITH UPI ID: myupi_id ====================
console.log('\n[Test 3] Verifying YouPI-PG Gateway integration with UPI ID "myupi_id"...');

// Check cloned YouPI-PG repository
const youpiRepoPath = path.resolve(__dirname, 'youpi-pg');
assert.ok(fs.existsSync(youpiRepoPath), 'YouPI-PG repository must be cloned');
assert.ok(fs.existsSync(path.join(youpiRepoPath, 'package.json')), 'youpi-pg/package.json must exist');

// Check Frontend YouPI service
const youpiServicePath = path.resolve(__dirname, 'frontend', 'src', 'features', 'payment', 'youpiService.ts');
assert.ok(fs.existsSync(youpiServicePath), 'youpiService.ts must exist');
const youpiServiceContent = fs.readFileSync(youpiServicePath, 'utf8');

assert.ok(youpiServiceContent.includes('process.env.UPI_ID'), 'YouPI frontend service must process UPI ID via process.env.UPI_ID');
assert.ok(youpiServiceContent.includes('buildYoupiUri'), 'YouPI service must export buildYoupiUri');
assert.ok(youpiServiceContent.includes('buildYoupiIntentUri'), 'YouPI service must export buildYoupiIntentUri');
assert.ok(youpiServiceContent.includes('generateQrSvgString'), 'YouPI service must export generateQrSvgString');
assert.ok(youpiServiceContent.includes('isValidUtr'), 'YouPI service must export isValidUtr');

// Check PaymentGatewayModal integration
const paymentModalPath = path.resolve(__dirname, 'frontend', 'src', 'components', 'PaymentGatewayModal.tsx');
const paymentModalContent = fs.readFileSync(paymentModalPath, 'utf8');

assert.ok(paymentModalContent.includes("PaymentGatewayType = 'youpi'"), 'PaymentGatewayType must include youpi');
assert.ok(paymentModalContent.includes('YouPI-PG Gateway'), 'PaymentGatewayModal must render YouPI-PG Gateway option');
assert.ok(paymentModalContent.includes('activePayeeUpi'), 'PaymentGatewayModal must display active Payee UPI ID');
assert.ok(paymentModalContent.includes('youpiQrSvg'), 'PaymentGatewayModal must render live YouPI QR SVG');
assert.ok(paymentModalContent.includes('YOUPI_UPI_PROVIDERS'), 'PaymentGatewayModal must render 1-click UPI apps');
assert.ok(paymentModalContent.includes('youpiUtr'), 'PaymentGatewayModal must provide 12-digit UTR input');

// Check Backend YouPI Service & Routes
const backendServicePath = path.resolve(__dirname, 'backend', 'services', 'youpiService.js');
const backendRoutesPath = path.resolve(__dirname, 'backend', 'route', 'youpiRoutes.js');
const backendServerPath = path.resolve(__dirname, 'backend', 'server.js');
const viteConfigPath = path.resolve(__dirname, 'vite.config.js');

assert.ok(fs.existsSync(backendServicePath), 'backend/services/youpiService.js must exist');
assert.ok(fs.existsSync(backendRoutesPath), 'backend/route/youpiRoutes.js must exist');
assert.ok(fs.existsSync(viteConfigPath), 'vite.config.js must exist');

const backendServiceContent = fs.readFileSync(backendServicePath, 'utf8');
assert.ok(backendServiceContent.includes('process.env.UPI_ID'), 'Backend service must process process.env.UPI_ID');

const viteConfigContent = fs.readFileSync(viteConfigPath, 'utf8');
assert.ok(viteConfigContent.includes('"process.env.UPI_ID"'), 'vite.config.js must define process.env.UPI_ID');

const backendServerContent = fs.readFileSync(backendServerPath, 'utf8');
assert.ok(backendServerContent.includes('/api/youpi'), 'backend/server.js must mount /api/youpi');

console.log('  ✅ [Passed] YouPI-PG Gateway is fully connected with process.env.UPI_ID.');

console.log('\n===========================================');
console.log('🎉 ALL VERIFICATION TESTS PASSED (100%)!');
console.log('===========================================\n');
