import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import type http from 'node:http';
import { createApp } from '../server/app.js';
import { closeDb } from '../server/db.js';
import { initDatabase, resetSeedCache } from '../server/seed.js';

let server: http.Server;
let baseUrl = '';
let tempDir = '';

class CookieClient {
  private cookies = new Map<string, string>();

  async fetch(urlPath: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.cookies.size > 0) {
      const cookieHeader = Array.from(this.cookies.entries())
        .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
        .join('; ');
      headers.set('Cookie', cookieHeader);
    }
    const res = await fetch(`${baseUrl}${urlPath}`, { ...init, headers });
    const setCookies =
      typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const sc of setCookies) {
      const [pair] = sc.split(';');
      const eq = pair.indexOf('=');
      if (eq !== -1) {
        const key = pair.slice(0, eq).trim();
        const val = decodeURIComponent(pair.slice(eq + 1).trim());
        if (!val || sc.toLowerCase().includes('max-age=0')) {
          this.cookies.delete(key);
        } else {
          this.cookies.set(key, val);
        }
      }
    }
    return res;
  }

  async json<T>(urlPath: string, init: RequestInit = {}): Promise<{ status: number; data: T }> {
    const headers = new Headers(init.headers);
    if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const res = await this.fetch(urlPath, { ...init, headers });
    const data = (await res.json()) as T;
    return { status: res.status, data };
  }
}

function createSilentWavBuffer(): Buffer {
  // Valid 44-byte WAV header + 1600 bytes of PCM audio samples
  const dataSize = 1600;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(8000, 24); // sample rate
  buf.writeUInt32LE(8000, 28); // byte rate
  buf.writeUInt16LE(1, 32); // block align
  buf.writeUInt16LE(8, 34); // bits per sample
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bidang-dila-test-'));
  process.env.DATABASE_PATH = path.join(tempDir, 'test.db');
  process.env.AUDIO_STORAGE_DIR = path.join(tempDir, 'audio');
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  process.env.ADMIN_EMAIL = 'admin.test@bidangdila.edu.ph';
  process.env.ADMIN_USERNAME = 'admintest';
  process.env.ADMIN_PASSWORD = 'AdminTest@2026!';
  resetSeedCache();
  await initDatabase();

  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDb();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('End-to-end Bidang-Dila auth, RBAC, Tagalog question delivery, voice upload, evaluation & reports', async () => {
  const student1 = new CookieClient();
  const student2 = new CookieClient();
  const admin = new CookieClient();

  // 0. Health & Vercel rewrite path normalization checks
  const healthRes = await student1.json<{ ok: boolean; database: string; audioStorage: string }>(
    '/api/health'
  );
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.data.ok, true);

  const vpathHealthRes = await student1.json<{ ok: boolean }>('/api/index?__vpath=health');
  assert.equal(vpathHealthRes.status, 200);
  assert.equal(vpathHealthRes.data.ok, true);

  // 1. Register student 1 -> auto authenticated immediately
  const regRes = await student1.json<{ user: { id: number; role: string; studentIdNumber: string } }>(
    '/api/auth/register',
    {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Juan Dela Cruz',
        studentId: '2026-0001',
        email: 'juan@school.edu.ph',
        username: 'juandc',
        password: 'Student@2026',
        confirmPassword: 'Student@2026',
        gradeLevel: 'Baitang 10',
        section: 'Rizal',
      }),
    }
  );
  assert.equal(regRes.status, 201);
  assert.equal(regRes.data.user.role, 'student');
  assert.equal(regRes.data.user.studentIdNumber, '2026-0001');

  // 2. Duplicate email / username / studentId rejected
  const dupRes = await student2.json<{ error: string }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'Duplicate User',
      studentId: '2026-0001',
      email: 'other@school.edu.ph',
      username: 'otheruser',
      password: 'Student@2026',
      confirmPassword: 'Student@2026',
    }),
  });
  assert.equal(dupRes.status, 409);

  // Register student 2 legitimately
  const reg2 = await student2.json<{ user: { id: number } }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'Maria Santos',
      studentId: '2026-0002',
      email: 'maria@school.edu.ph',
      username: 'marias',
      password: 'Student@2026',
      confirmPassword: 'Student@2026',
    }),
  });
  assert.equal(reg2.status, 201);

  // 3. Session persistence check (/api/auth/me)
  const me1 = await student1.json<{ user: { username: string; role: string } }>('/api/auth/me');
  assert.equal(me1.status, 200);
  assert.equal(me1.data.user.username, 'juandc');

  // 4. RBAC check: student cannot access admin endpoints
  const forbiddenAdmin = await student1.json('/api/admin/dashboard');
  assert.equal(forbiddenAdmin.status, 403);

  // 5. Student dashboard delivers an active published random Tagalog question
  const stuDash = await student1.json<{
    assignedQuestion: { id: number; title: string; content: string } | null;
    stats: { totalQuestionsAnswered: number; pendingQuestions: number };
  }>('/api/student/dashboard');
  assert.equal(stuDash.status, 200);
  assert.ok(stuDash.data.assignedQuestion);
  const assignedQId = stuDash.data.assignedQuestion!.id;
  assert.equal(stuDash.data.stats.totalQuestionsAnswered, 0);
  assert.ok(stuDash.data.stats.pendingQuestions >= 12);

  // 6. Student submits voice recording + Tagalog transcription
  const wavBuf = createSilentWavBuffer();
  const form = new FormData();
  form.append('audio', new Blob([wavBuf], { type: 'audio/wav' }), 'sagot.wav');
  form.append('questionId', String(assignedQId));
  form.append('durationSeconds', '12');
  form.append(
    'rawTranscript',
    'Mahalaga ang pagtutulungan sa paaralan upang umunlad ang bawat mag-aaral.'
  );
  form.append(
    'finalTranscript',
    'Mahalaga ang pagtutulungan sa paaralan upang umunlad ang bawat mag-aaral.'
  );
  form.append('languageCode', 'fil-PH');
  form.append('recognitionMethod', 'web_speech_fil_ph');
  form.append('wasEdited', 'false');

  const uploadRes = await student1.fetch('/api/student/responses', {
    method: 'POST',
    body: form,
  });
  assert.equal(uploadRes.status, 201);
  const uploaded = (await uploadRes.json()) as { id: number };
  assert.ok(uploaded.id > 0);

  // 7. Duplicate submission for same question blocked
  const formDup = new FormData();
  formDup.append('audio', new Blob([wavBuf], { type: 'audio/wav' }), 'sagot2.wav');
  formDup.append('questionId', String(assignedQId));
  formDup.append('durationSeconds', '5');
  formDup.append('finalTranscript', 'Pang-alawang subok.');
  const dupSubmit = await student1.fetch('/api/student/responses', {
    method: 'POST',
    body: formDup,
  });
  assert.equal(dupSubmit.status, 409);

  // 8. Student 2 cannot listen to Student 1's audio recording
  const unauthorizedAudio = await student2.fetch(`/api/responses/${uploaded.id}/audio`);
  assert.equal(unauthorizedAudio.status, 403);

  // Student 1 CAN stream their own audio with Range support (206)
  const ownAudio = await student1.fetch(`/api/responses/${uploaded.id}/audio`, {
    headers: { Range: 'bytes=0-99' },
  });
  assert.equal(ownAudio.status, 206);
  const ownChunk = Buffer.from(await ownAudio.arrayBuffer());
  assert.equal(ownChunk.length, 100);

  // 9. Admin logs in and verifies notifications + question management + evaluation
  const adminLogin = await admin.json<{ user: { role: string } }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      identifier: 'admintest',
      password: 'AdminTest@2026!',
      rememberMe: true,
    }),
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.data.user.role, 'admin');

  const adminDash = await admin.json<{
    stats: {
      totalRegisteredStudents: number;
      totalSubmittedResponses: number;
      pendingEvaluations: number;
      unreadNotifications: number;
    };
  }>('/api/admin/dashboard');
  assert.equal(adminDash.data.stats.totalRegisteredStudents, 2);
  assert.equal(adminDash.data.stats.totalSubmittedResponses, 1);
  assert.equal(adminDash.data.stats.pendingEvaluations, 1);
  assert.ok(adminDash.data.stats.unreadNotifications >= 3);

  // Admin creates a new Filipino question
  const catRes = await admin.json<{ categories: Array<{ id: number; name: string }> }>(
    '/api/admin/categories'
  );
  const newQ = await admin.json<{ question: { id: number; title: string } }>('/api/admin/questions', {
    method: 'POST',
    body: JSON.stringify({
      title: 'Wikang Filipino sa Makabagong Panahon',
      content: 'Paano mo mapapanatiling buhay ang wikang Filipino sa social media?',
      categoryId: catRes.data.categories[0].id,
      difficulty: 'Intermediate',
      status: 'active',
      isPublished: true,
      prepSeconds: 15,
    }),
  });
  assert.equal(newQ.status, 201);

  // Admin streams student audio directly
  const adminAudio = await admin.fetch(`/api/responses/${uploaded.id}/audio`);
  assert.equal(adminAudio.status, 200);
  assert.equal((await adminAudio.arrayBuffer()).byteLength, wavBuf.byteLength);

  // Admin evaluates student response
  const evalRes = await admin.json('/api/admin/responses/' + uploaded.id + '/evaluate', {
    method: 'PUT',
    body: JSON.stringify({
      score: 92,
      criteriaScores: { katatasan: 23, nilalaman: 28, balarila: 23, kumpiyansa: 18 },
      ratingLabel: 'Napakahusay',
      status: 'evaluated',
      feedbackText: 'Napakalinaw ng bigkas at maayos ang organisasyon ng ideya.',
      allowResubmit: false,
    }),
  });
  assert.equal(evalRes.status, 200);

  // Student sees evaluation & feedback
  const stuResponses = await student1.json<{
    responses: Array<{ id: number; score: number; feedback_text: string; evaluation_status: string }>;
  }>('/api/student/responses');
  assert.equal(stuResponses.data.responses[0].score, 92);
  assert.equal(stuResponses.data.responses[0].evaluation_status, 'evaluated');
  assert.match(stuResponses.data.responses[0].feedback_text, /Napakalinaw/);

  // 10. Reports & Real Excel / PDF Exports
  const reportJson = await admin.json<{
    summary: { evaluatedCount: number; averageScore: number };
  }>('/api/admin/reports');
  assert.equal(reportJson.data.summary.evaluatedCount, 1);
  assert.equal(reportJson.data.summary.averageScore, 92);

  const xlsxRes = await admin.fetch('/api/admin/reports/export?format=xlsx');
  assert.equal(xlsxRes.status, 200);
  const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
  assert.equal(xlsxBuf.subarray(0, 2).toString('hex'), '504b'); // PK zip header

  const pdfRes = await admin.fetch('/api/admin/reports/export?format=pdf');
  assert.equal(pdfRes.status, 200);
  const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
  assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');

  // 11. Forgot Password & Reset Password flow
  const fpRes = await student1.json<{ devResetUrl?: string }>('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ identifier: 'juandc' }),
  });
  assert.equal(fpRes.status, 200);
  assert.ok(fpRes.data.devResetUrl);
  const resetToken = new URL('http://localhost' + fpRes.data.devResetUrl!).searchParams.get('token');
  assert.ok(resetToken);

  const rpRes = await student1.json('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({
      token: resetToken,
      password: 'NewStudent@2026',
      confirmPassword: 'NewStudent@2026',
    }),
  });
  assert.equal(rpRes.status, 200);

  // Old session invalidated; login with new password works
  const oldSessCheck = await student1.json('/api/auth/me');
  assert.equal((oldSessCheck.data as { user: null }).user, null);

  const relogin = await student1.json<{ user: { username: string } }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: 'juan@school.edu.ph', password: 'NewStudent@2026' }),
  });
  assert.equal(relogin.status, 200);
  assert.equal(relogin.data.user.username, 'juandc');

  // 12. Admin edits & unpublishes question, switches to manual mode, assigns + allows resubmit
  const unpub = await admin.json<{ question: { is_published: number } }>(
    `/api/admin/questions/${newQ.data.question.id}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        title: 'Wikang Filipino Ngayon',
        isPublished: false,
      }),
    }
  );
  assert.equal(unpub.status, 200);
  assert.equal(unpub.data.question.is_published, 0);

  const hiddenFromStu = await student1.json(`/api/student/questions/${newQ.data.question.id}`);
  assert.equal(hiddenFromStu.status, 404);

  // Allow resubmit on the previously answered question & verify attempt #2 succeeds
  const allowRes = await admin.json(
    `/api/admin/responses/${uploaded.id}/evaluate`,
    {
      method: 'PUT',
      body: JSON.stringify({
        score: 88,
        status: 'needs_revision',
        feedbackText: 'Subukan muling mag-record nang mas malinaw.',
        allowResubmit: true,
      }),
    }
  );
  assert.equal(allowRes.status, 200);

  const formAttempt2 = new FormData();
  formAttempt2.append('audio', new Blob([wavBuf], { type: 'audio/wav' }), 'sagot-retry.wav');
  formAttempt2.append('questionId', String(assignedQId));
  formAttempt2.append('durationSeconds', '15');
  formAttempt2.append('finalTranscript', 'Pangalawang sagot na mas maayos at malinaw.');
  const retryUpload = await student1.fetch('/api/student/responses', {
    method: 'POST',
    body: formAttempt2,
  });
  assert.equal(retryUpload.status, 201);

  // Switch assignment mode to manual and assign question to student 2
  const settingsRes = await admin.json<{ settings: { question_assignment_mode: string } }>(
    '/api/admin/settings',
    {
      method: 'PUT',
      body: JSON.stringify({ questionAssignmentMode: 'manual', defaultPrepSeconds: 10 }),
    }
  );
  assert.equal(settingsRes.status, 200);
  assert.equal(settingsRes.data.settings.question_assignment_mode, 'manual');

  const stu2Empty = await student2.json<{ questions: unknown[] }>('/api/student/questions');
  assert.equal(stu2Empty.data.questions.length, 0);

  const assignRes = await admin.json<{ assignedCount: number }>(
    `/api/admin/questions/${assignedQId}/assign`,
    {
      method: 'POST',
      body: JSON.stringify({ studentIds: [reg2.data.user.id] }),
    }
  );
  assert.equal(assignRes.status, 200);
  assert.equal(assignRes.data.assignedCount, 1);

  const stu2Assigned = await student2.json<{ questions: Array<{ id: number }> }>(
    '/api/student/questions'
  );
  assert.equal(stu2Assigned.data.questions.length, 1);

  // 13. Admin deactivates student 1 -> session revoked immediately & login blocked
  const deact = await admin.json(`/api/admin/students/${regRes.data.user.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'inactive' }),
  });
  assert.equal(deact.status, 200);

  const revokedSess = await student1.json('/api/student/dashboard');
  assert.equal(revokedSess.status, 401);

  const blockedLogin = await student1.json('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: 'juandc', password: 'NewStudent@2026' }),
  });
  assert.equal(blockedLogin.status, 403);

  // 14. Admin deletes student 1 & deletes temporary question cleanly
  const delStu = await admin.json(`/api/admin/students/${regRes.data.user.id}`, {
    method: 'DELETE',
  });
  assert.equal(delStu.status, 200);

  const delQ = await admin.json(`/api/admin/questions/${newQ.data.question.id}`, {
    method: 'DELETE',
  });
  assert.equal(delQ.status, 200);

  // 15. Admin notifications read-all & logs check
  const markReadAll = await admin.json('/api/admin/notifications/read-all', { method: 'PATCH' });
  assert.equal(markReadAll.status, 200);
  const logsRes = await admin.json<{ logs: Array<{ action: string }> }>('/api/admin/logs');
  assert.ok(logsRes.data.logs.length > 5);
});
