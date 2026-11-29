import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const require = createRequire(import.meta.url);

console.log('================================================================');
console.log('  GEMINI MULTIMODAL STUDY STUDIO & TTS VERIFICATION SUITE       ');
console.log('================================================================\n');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lms-gemini-test-'));
const inFrontendDir = fs.existsSync(path.resolve('src/App.tsx'));
const rootDir = inFrontendDir ? path.resolve('..') : process.cwd();
const frontendDir = inFrontendDir ? process.cwd() : path.resolve('frontend');

try {
  // 1. Model Hygiene & Current SDK Check
  console.log('[Step 1] Verifying Gemini Models, Config & Non-Deprecated SDK Usage:');
  const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const backendPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'backend/package.json'), 'utf8'));
  const geminiConfig = require(path.join(rootDir, 'backend/config/geminiConfig.js'));
  const geminiServiceSrc = fs.readFileSync(path.join(rootDir, 'backend/services/geminiService.js'), 'utf8');
  const serverSrc = fs.readFileSync(path.join(rootDir, 'backend/server.js'), 'utf8');
  const routeSrc = fs.readFileSync(path.join(rootDir, 'backend/route/geminiRoutes.js'), 'utf8');

  assert.ok(rootPkg.dependencies['@google/genai'], 'Root package.json includes @google/genai');
  assert.ok(backendPkg.dependencies['@google/genai'], 'Backend package.json includes @google/genai');
  assert.equal(geminiConfig.GEMINI_STUDY_MODELS[0], 'gemini-4-hydrogen', 'Primary reasoning model is gemini-4-hydrogen');
  assert.equal(geminiConfig.GEMINI_TTS_MODELS[0], 'gemini-3.8-flash-tts', 'Primary TTS model is gemini-3.8-flash-tts');

  const deprecatedPattern = /gemini-(1\.5|2\.0|2\.5)|@google\/generative-ai/;
  assert.ok(!deprecatedPattern.test(geminiServiceSrc), 'geminiService avoids deprecated models and legacy SDK');
  assert.ok(geminiServiceSrc.includes('interactions.create'), 'Uses Gemini Interactions API (interactions.create)');
  assert.ok(geminiServiceSrc.includes('previous_interaction_id'), 'Uses server-side state via previous_interaction_id');
  assert.ok(geminiServiceSrc.includes('speech_metadata'), 'Uses Gemini 3.8 TTS speech_metadata annotations');
  assert.ok(serverSrc.includes('/api/gemini') && serverSrc.includes('15mb'), 'backend/server.js mounts /api/gemini with 15mb multimodal body limit');
  assert.ok(routeSrc.includes('/study-analyze') && routeSrc.includes('/study-followup') && routeSrc.includes('/study-audio'), 'geminiRoutes exposes study-analyze, study-followup, and study-audio');
  console.log('  ✔ PASS: Current @google/genai SDK, Gemini 4 Hydrogen, Gemini 3.8 TTS & routes verified');

  // 2. Backend Controller & Mocked Interactions API Tests
  console.log('\n[Step 2] Testing Gemini Controller Validation, Fallback & Mocked Interactions API:');
  const geminiController = require(path.join(rootDir, 'backend/controllers/geminiController.js'));
  const geminiService = require(path.join(rootDir, 'backend/services/geminiService.js'));

  const createMockRes = () => {
    const out = { statusCode: 200, body: null };
    return {
      status(code) {
        out.statusCode = code;
        return this;
      },
      json(payload) {
        out.body = payload;
        return out;
      },
      _out: out,
    };
  };

  // Status when key unset
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const statusRes = createMockRes();
    geminiController.handleGeminiStatus({}, statusRes);
    assert.equal(statusRes._out.statusCode, 200);
    assert.equal(statusRes._out.body.configured, false);

    // Invalid body -> 400
    const badRes = createMockRes();
    await geminiController.handleStudyAnalyze({ body: { subject: 'Biology' } }, badRes);
    assert.equal(badRes._out.statusCode, 400);

    // Missing key -> 503 with fallbackRecommended
    const noKeyRes = createMockRes();
    await geminiController.handleStudyAnalyze(
      { body: { subject: 'Biology', notes: 'Explain nephron countercurrent multiplier', questionCount: 3 } },
      noKeyRes
    );
    assert.equal(noKeyRes._out.statusCode, 503);
    assert.equal(noKeyRes._out.body.fallbackRecommended, true);

    // Mock @google/genai SDK calls with GEMINI_API_KEY set
    process.env.GEMINI_API_KEY = 'mock-gemini-key';
    const capturedCalls = [];
    geminiService.setSdkLoader(async () => ({
      GoogleGenAI: class MockGoogleGenAI {
        constructor(opts) {
          this.opts = opts;
          this.interactions = {
            create: async (params) => {
              capturedCalls.push({ apiVersion: opts.apiVersion || 'v1', params });
              if (params.model === 'gemini-3.8-flash-tts') {
                return {
                  id: 'int-tts-1',
                  output_audio: {
                    data: Buffer.from('RIFFmockwav').toString('base64'),
                    mime_type: 'audio/wav',
                  },
                };
              }
              if (params.previous_interaction_id) {
                return {
                  id: 'int-followup-2',
                  output_text: JSON.stringify({
                    reply: '**Descending limb** is permeable to water via AQP1.',
                    followUps: ['Contrast with ascending limb'],
                  }),
                };
              }
              return {
                id: 'int-study-1',
                output_text: JSON.stringify({
                  title: 'Nephron Countercurrent Multiplier',
                  examRelevance: 'High-Yield IMAT Biology',
                  clinicalSummary: 'Loop of Henle establishes a corticomedullary osmotic gradient.',
                  keyConcepts: [{ term: 'NKCC2 Cotransporter', explanation: 'Reabsorbs Na+, K+, 2Cl- in thick ascending limb.' }],
                  highYieldPearls: ['Descending limb concentrates filtrate passively.'],
                  commonTraps: ['Thick ascending limb is impermeable to water.'],
                  mnemonics: ['D-Water, A-Salt'],
                  audioScript: 'Welcome to your nephron revision brief.',
                  questions: [
                    {
                      question: 'Which nephron segment actively transports NaCl while remaining water-impermeable?',
                      options: ['Thick ascending limb', 'Descending thin limb', 'Proximal tubule', 'Collecting duct with ADH', 'Bowman capsule'],
                      correctAnswer: 0,
                      explanation: 'The thick ascending limb uses NKCC2 and lacks aquaporins.',
                    },
                  ],
                }),
              };
            },
          };
        }
      },
    }));

    const studyRes = createMockRes();
    await geminiController.handleStudyAnalyze(
      {
        body: {
          subject: 'Biology',
          chapter: 'Human Physiology',
          examTrack: 'IMAT',
          notes: 'Explain Loop of Henle diagram',
          questionCount: 1,
          attachment: {
            fileName: 'nephron.png',
            mimeType: 'image/png',
            dataBase64: Buffer.from('fake-png-bytes').toString('base64'),
          },
        },
      },
      studyRes
    );
    assert.equal(studyRes._out.statusCode, 200);
    assert.equal(studyRes._out.body.success, true);
    assert.equal(studyRes._out.body.interactionId, 'int-study-1');
    assert.equal(studyRes._out.body.model, 'gemini-4-hydrogen');
    assert.equal(studyRes._out.body.analysis.questions[0].options.length, 5);
    assert.ok(capturedCalls[0].params.input.some((p) => p.type === 'image' && p.mime_type === 'image/png'));

    const followRes = createMockRes();
    await geminiController.handleStudyFollowUp(
      {
        body: {
          previousInteractionId: 'int-study-1',
          question: 'What happens in the descending limb?',
          subject: 'Biology',
        },
      },
      followRes
    );
    assert.equal(followRes._out.statusCode, 200);
    assert.equal(followRes._out.body.interactionId, 'int-followup-2');
    assert.equal(capturedCalls[1].params.previous_interaction_id, 'int-study-1');

    const ttsRes = createMockRes();
    await geminiController.handleStudyAudio(
      { body: { scriptText: 'Welcome to your nephron revision brief.', voice: 'Kore' } },
      ttsRes
    );
    assert.equal(ttsRes._out.statusCode, 200);
    assert.equal(ttsRes._out.body.mimeType, 'audio/wav');
    assert.equal(ttsRes._out.body.model, 'gemini-3.8-flash-tts');
    assert.equal(capturedCalls[2].apiVersion, 'v1beta');
  } finally {
    geminiService.setSdkLoader(null);
    if (prevKey !== undefined) {
      process.env.GEMINI_API_KEY = prevKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
  }
  console.log('  ✔ PASS: Validation, graceful 503 fallback, multimodal analysis, follow-up & TTS verified');

  // 3. Frontend RBAC, Rate Limiting & Offline Fallback Service Checks
  console.log('\n[Step 3] Verifying RBAC, Rate Limits & Frontend Gemini Study Service:');
  const rbacOut = path.join(tempDir, 'rbac.mjs');
  const rateOut = path.join(tempDir, 'rateLimiter.mjs');
  const geminiSvcOut = path.join(tempDir, 'geminiStudyService.mjs');

  await Promise.all([
    esbuild.build({
      entryPoints: [path.join(frontendDir, 'src/features/auth/rbac.ts')],
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      outfile: rbacOut,
    }),
    esbuild.build({
      entryPoints: [path.join(frontendDir, 'src/features/auth/rateLimiter.ts')],
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      outfile: rateOut,
    }),
    esbuild.build({
      entryPoints: [path.join(frontendDir, 'src/features/ai/geminiStudyService.ts')],
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      outfile: geminiSvcOut,
    }),
  ]);

  const rbac = await import(pathToFileURL(rbacOut).href);
  const rl = await import(pathToFileURL(rateOut).href);
  const gsvc = await import(pathToFileURL(geminiSvcOut).href);

  const studentSnap = rbac.buildRbacSnapshot({ id: 's1', role: 'student', status: 'active' });
  const facultySnap = rbac.buildRbacSnapshot({ id: 'f1', role: 'faculty', status: 'active' });
  const consultantSnap = rbac.buildRbacSnapshot({ id: 'c1', role: 'consultant', status: 'active' });

  assert.equal(studentSnap.can('ai:gemini_studio'), true);
  assert.equal(facultySnap.can('ai:gemini_studio'), true);
  assert.equal(consultantSnap.can('ai:gemini_studio'), false);
  assert.equal(studentSnap.canOpenScreen('gemini-studio').allowed, true);
  assert.equal(consultantSnap.canOpenScreen('gemini-studio').allowed, false);

  rl.clearAllRateLimits();
  const sQuota = rl.getRoleRateLimitPolicy('ai:gemini_studio', 'student');
  const fQuota = rl.getRoleRateLimitPolicy('ai:gemini_studio', 'faculty');
  const aQuota = rl.getRoleRateLimitPolicy('ai:gemini_studio', 'admin');
  assert.ok(aQuota.maxRequests > fQuota.maxRequests && fQuota.maxRequests > sQuota.maxRequests);

  const offlineDemo = gsvc.buildOfflineStudyAnalysis({
    subject: 'Biology',
    chapter: 'Cell Biology',
    examTrack: 'IMAT',
    notes: 'ATP synthesis in mitochondria',
    questionCount: 3,
  });
  assert.equal(offlineDemo.questions.length, 3);
  assert.ok(offlineDemo.audioScript.length > 30);

  // 4. UI Integration Verification
  const appSrc = fs.readFileSync(path.join(frontendDir, 'src/App.tsx'), 'utf8');
  const studioSrc = fs.readFileSync(path.join(frontendDir, 'src/components/GeminiStudyStudio.tsx'), 'utf8');
  const studentSrc = fs.readFileSync(path.join(frontendDir, 'src/screens/StudentScreens.tsx'), 'utf8');
  const facultySrc = fs.readFileSync(path.join(frontendDir, 'src/screens/FacultyScreens.tsx'), 'utf8');
  const adminSrc = fs.readFileSync(path.join(frontendDir, 'src/screens/AdminScreens.tsx'), 'utf8');
  const resourceSrc = fs.readFileSync(path.join(frontendDir, 'src/screens/ResourceScreens.tsx'), 'utf8');

  assert.ok(appSrc.includes("case 'gemini-studio':") && appSrc.includes('<GeminiStudyStudio'), 'App.tsx routes gemini-studio');
  assert.ok(studioSrc.includes('useRateLimitGuard') && studioSrc.includes('generateGeminiStudyAudio') && studioSrc.includes('Gemini 3.8 Flash TTS'), 'GeminiStudyStudio integrates rate limits & TTS');
  assert.ok(studentSrc.includes("onNavigate('gemini-studio')"), 'StudentHome provides 1-tap Gemini Study Studio CTA');
  assert.ok(facultySrc.includes("onNavigate('gemini-studio')"), 'FacultyDashboard provides Gemini Study Studio launcher');
  assert.ok(adminSrc.includes("onNavigate('gemini-studio')"), 'AdminDashboard provides Gemini Study Studio launcher');
  assert.ok(resourceSrc.includes('buildGeminiContextFromResource'), 'ResourceScreens links PDFs/Images/Notes directly to Gemini Studio');

  console.log('  ✔ PASS: RBAC, rate limits, offline syllabus mode & cross-role UI wiring verified');
  console.log('\n================================================================');
  console.log('  SUMMARY: ALL GEMINI MULTIMODAL STUDIO CHECKS PASSED (100%)');
  console.log('================================================================\n');
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
