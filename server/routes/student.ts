import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import {
  getClientIp,
  hashPassword,
  logActivity,
  notifyAllAdmins,
  requireStudent,
  validatePasswordStrength,
  verifyPassword,
  type AuthRequest,
} from '../auth.js';
import { getDb, nowIso } from '../db.js';
import { getSystemSettings } from '../seed.js';
import { deleteAudioFiles, saveAudioFile } from '../storage.js';

const router = Router();
router.use(requireStudent);

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/webm;codecs=opus',
  'video/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/ogg;codecs=opus',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
]);

function inferExtension(mimeType: string, originalName: string): string {
  const lowerMime = mimeType.toLowerCase();
  if (lowerMime.includes('webm')) return '.webm';
  if (lowerMime.includes('ogg')) return '.ogg';
  if (lowerMime.includes('mp4')) return '.m4a';
  if (lowerMime.includes('mpeg') || lowerMime.includes('mp3')) return '.mp3';
  if (lowerMime.includes('wav')) return '.wav';
  const ext = path.extname(originalName).toLowerCase();
  return ['.webm', '.ogg', '.m4a', '.mp3', '.wav'].includes(ext) ? ext : '.webm';
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024,
  },
});

async function pickAndAssignRandomQuestion(
  studentUserId: number,
  excludeQuestionId?: number
): Promise<Record<string, unknown> | null> {
  const db = await getDb();

  const existingQuery = excludeQuestionId
    ? `SELECT
         sqa.id AS assignment_id,
         sqa.assignment_mode,
         sqa.status AS assignment_status,
         sqa.allow_resubmit,
         q.id,
         q.title,
         q.content,
         q.difficulty,
         q.prep_seconds,
         q.created_at,
         qc.id AS category_id,
         qc.name AS category_name
       FROM student_question_assignments sqa
       JOIN questions q ON q.id = sqa.question_id
       JOIN question_categories qc ON qc.id = q.category_id
       WHERE sqa.student_user_id = ?
         AND sqa.status IN ('pending', 'in_progress')
         AND q.status = 'active'
         AND q.is_published = 1
         AND q.id != ?
       ORDER BY sqa.assigned_at DESC
       LIMIT 1`
    : `SELECT
         sqa.id AS assignment_id,
         sqa.assignment_mode,
         sqa.status AS assignment_status,
         sqa.allow_resubmit,
         q.id,
         q.title,
         q.content,
         q.difficulty,
         q.prep_seconds,
         q.created_at,
         qc.id AS category_id,
         qc.name AS category_name
       FROM student_question_assignments sqa
       JOIN questions q ON q.id = sqa.question_id
       JOIN question_categories qc ON qc.id = q.category_id
       WHERE sqa.student_user_id = ?
         AND sqa.status IN ('pending', 'in_progress')
         AND q.status = 'active'
         AND q.is_published = 1
       ORDER BY sqa.assigned_at DESC
       LIMIT 1`;

  const existing = excludeQuestionId
    ? await db.get<Record<string, unknown>>(existingQuery, studentUserId, excludeQuestionId)
    : await db.get<Record<string, unknown>>(existingQuery, studentUserId);

  if (existing && !excludeQuestionId) {
    return existing;
  }

  const settings = await getSystemSettings();
  if (settings.question_assignment_mode !== 'random') {
    return existing ?? null;
  }

  const candidateSql = excludeQuestionId
    ? `SELECT
         q.id,
         q.title,
         q.content,
         q.difficulty,
         q.prep_seconds,
         q.created_at,
         qc.id AS category_id,
         qc.name AS category_name
       FROM questions q
       JOIN question_categories qc ON qc.id = q.category_id
       WHERE q.status = 'active'
         AND q.is_published = 1
         AND q.id != ?
         AND q.id NOT IN (
           SELECT vr.question_id FROM voice_responses vr WHERE vr.student_user_id = ?
         )
       ORDER BY RANDOM()
       LIMIT 1`
    : `SELECT
         q.id,
         q.title,
         q.content,
         q.difficulty,
         q.prep_seconds,
         q.created_at,
         qc.id AS category_id,
         qc.name AS category_name
       FROM questions q
       JOIN question_categories qc ON qc.id = q.category_id
       WHERE q.status = 'active'
         AND q.is_published = 1
         AND q.id NOT IN (
           SELECT vr.question_id FROM voice_responses vr WHERE vr.student_user_id = ?
         )
       ORDER BY RANDOM()
       LIMIT 1`;

  const candidate = excludeQuestionId
    ? await db.get<Record<string, unknown>>(candidateSql, excludeQuestionId, studentUserId)
    : await db.get<Record<string, unknown>>(candidateSql, studentUserId);

  if (!candidate) {
    return existing ?? null;
  }

  if (excludeQuestionId) {
    await db.run(
      `DELETE FROM student_question_assignments
       WHERE student_user_id = ? AND question_id = ? AND assignment_mode = 'random' AND status = 'pending'`,
      studentUserId,
      excludeQuestionId
    );
  }

  await db.run(
    `INSERT INTO student_question_assignments (student_user_id, question_id, assignment_mode, status, assigned_at)
     VALUES (?, ?, 'random', 'pending', ?)
     ON CONFLICT (student_user_id, question_id) DO NOTHING`,
    studentUserId,
    Number(candidate.id),
    nowIso()
  );

  const assigned = await db.get<Record<string, unknown>>(
    `SELECT
       sqa.id AS assignment_id,
       sqa.assignment_mode,
       sqa.status AS assignment_status,
       sqa.allow_resubmit,
       q.id,
       q.title,
       q.content,
       q.difficulty,
       q.prep_seconds,
       q.created_at,
       qc.id AS category_id,
       qc.name AS category_name
     FROM student_question_assignments sqa
     JOIN questions q ON q.id = sqa.question_id
     JOIN question_categories qc ON qc.id = q.category_id
     WHERE sqa.student_user_id = ? AND sqa.question_id = ?`,
    studentUserId,
    Number(candidate.id)
  );

  return assigned ?? null;
}

router.get('/dashboard', async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const db = await getDb();
  const settings = await getSystemSettings();

  const totalPublished = Number(
    (
      await db.get<{ cnt: number | string }>(
        "SELECT COUNT(*) AS cnt FROM questions WHERE status = 'active' AND is_published = 1"
      )
    )?.cnt ?? 0
  );

  const answeredDistinct = Number(
    (
      await db.get<{ cnt: number | string }>(
        'SELECT COUNT(DISTINCT question_id) AS cnt FROM voice_responses WHERE student_user_id = ?',
        userId
      )
    )?.cnt ?? 0
  );

  const completedActivities = Number(
    (
      await db.get<{ cnt: number | string }>(
        'SELECT COUNT(*) AS cnt FROM voice_responses WHERE student_user_id = ?',
        userId
      )
    )?.cnt ?? 0
  );

  let pendingQuestions = 0;
  if (settings.question_assignment_mode === 'random') {
    pendingQuestions = Number(
      (
        await db.get<{ cnt: number | string }>(
          `SELECT COUNT(*) AS cnt
           FROM questions
           WHERE status = 'active' AND is_published = 1
             AND id NOT IN (SELECT question_id FROM voice_responses WHERE student_user_id = ?)`,
          userId
        )
      )?.cnt ?? 0
    );
  } else {
    pendingQuestions = Number(
      (
        await db.get<{ cnt: number | string }>(
          `SELECT COUNT(*) AS cnt
           FROM student_question_assignments sqa
           JOIN questions q ON q.id = sqa.question_id
           WHERE sqa.student_user_id = ?
             AND (sqa.status IN ('pending', 'in_progress') OR sqa.allow_resubmit = 1)
             AND q.status = 'active' AND q.is_published = 1`,
          userId
        )
      )?.cnt ?? 0
    );
  }

  const assignedQuestion = await pickAndAssignRandomQuestion(userId);

  const recentResponses = await db.all(
    `SELECT
       vr.id,
       vr.question_id,
       vr.duration_seconds,
       vr.status,
       vr.submitted_at,
       q.title AS question_title,
       q.content AS question_content,
       qc.name AS category_name,
       t.final_transcript,
       e.score,
       e.rating_label,
       e.status AS evaluation_status
     FROM voice_responses vr
     JOIN questions q ON q.id = vr.question_id
     JOIN question_categories qc ON qc.id = q.category_id
     LEFT JOIN transcriptions t ON t.response_id = vr.id
     LEFT JOIN evaluations e ON e.response_id = vr.id
     WHERE vr.student_user_id = ?
     ORDER BY vr.submitted_at DESC
     LIMIT 5`,
    userId
  );

  const unreadNotifications = Number(
    (
      await db.get<{ cnt: number | string }>(
        'SELECT COUNT(*) AS cnt FROM notifications WHERE recipient_user_id = ? AND is_read = 0',
        userId
      )
    )?.cnt ?? 0
  );

  res.json({
    assignmentMode: settings.question_assignment_mode,
    defaultPrepSeconds: settings.default_prep_seconds,
    stats: {
      totalQuestionsAnswered: answeredDistinct,
      completedActivities,
      pendingQuestions,
      totalSpeakingActivities:
        settings.question_assignment_mode === 'random'
          ? totalPublished
          : answeredDistinct + pendingQuestions,
    },
    assignedQuestion,
    recentResponses,
    unreadNotifications,
  });
});

router.post('/questions/next-random', async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const settings = await getSystemSettings();
  if (settings.question_assignment_mode !== 'random') {
    res.status(400).json({
      error: 'Nakaset ang sistema sa Manual Question Assignment ng Admin.',
    });
    return;
  }
  const currentId = Number(req.body?.excludeQuestionId) || undefined;
  const nextQuestion = await pickAndAssignRandomQuestion(userId, currentId);
  res.json({ assignedQuestion: nextQuestion });
});

router.get('/questions', async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const db = await getDb();
  const settings = await getSystemSettings();
  const { categoryId, difficulty, status, search } = req.query;

  const categories = await db.all(
    'SELECT id, name, slug FROM question_categories ORDER BY name ASC'
  );

  let rows: Array<Record<string, unknown>>;
  if (settings.question_assignment_mode === 'random') {
    rows = await db.all(
      `SELECT
         q.id,
         q.title,
         q.content,
         q.difficulty,
         q.prep_seconds,
         q.created_at,
         qc.id AS category_id,
         qc.name AS category_name,
         sqa.id AS assignment_id,
         sqa.assignment_mode,
         COALESCE(sqa.status, 'available') AS assignment_status,
         COALESCE(sqa.allow_resubmit, 0) AS allow_resubmit,
         (SELECT COUNT(*) FROM voice_responses vr WHERE vr.student_user_id = ? AND vr.question_id = q.id) AS attempt_count,
         (SELECT MAX(submitted_at) FROM voice_responses vr WHERE vr.student_user_id = ? AND vr.question_id = q.id) AS last_submitted_at
       FROM questions q
       JOIN question_categories qc ON qc.id = q.category_id
       LEFT JOIN student_question_assignments sqa
         ON sqa.question_id = q.id AND sqa.student_user_id = ?
       WHERE q.status = 'active' AND q.is_published = 1
       ORDER BY q.created_at DESC`,
      userId,
      userId,
      userId
    );
  } else {
    rows = await db.all(
      `SELECT
         q.id,
         q.title,
         q.content,
         q.difficulty,
         q.prep_seconds,
         q.created_at,
         qc.id AS category_id,
         qc.name AS category_name,
         sqa.id AS assignment_id,
         sqa.assignment_mode,
         sqa.status AS assignment_status,
         sqa.allow_resubmit,
         (SELECT COUNT(*) FROM voice_responses vr WHERE vr.student_user_id = ? AND vr.question_id = q.id) AS attempt_count,
         (SELECT MAX(submitted_at) FROM voice_responses vr WHERE vr.student_user_id = ? AND vr.question_id = q.id) AS last_submitted_at
       FROM student_question_assignments sqa
       JOIN questions q ON q.id = sqa.question_id
       JOIN question_categories qc ON qc.id = q.category_id
       WHERE sqa.student_user_id = ?
         AND q.status = 'active' AND q.is_published = 1
       ORDER BY sqa.assigned_at DESC`,
      userId,
      userId,
      userId
    );
  }

  const normalized = rows.map((r) => ({
    ...r,
    attempt_count: Number(r.attempt_count ?? 0),
    allow_resubmit: Number(r.allow_resubmit ?? 0),
  }));

  normalized.sort((a, b) => {
    const aDone = a.attempt_count > 0 && a.allow_resubmit !== 1 ? 1 : 0;
    const bDone = b.attempt_count > 0 && b.allow_resubmit !== 1 ? 1 : 0;
    return aDone - bDone;
  });

  const filtered = normalized.filter((r) => {
    const row = r as Record<string, unknown>;
    if (categoryId && String(row.category_id) !== String(categoryId)) return false;
    if (difficulty && String(row.difficulty) !== String(difficulty)) return false;
    const isAnswered = r.attempt_count > 0 && r.allow_resubmit !== 1;
    if (status === 'pending' && isAnswered) return false;
    if (status === 'answered' && !isAnswered) return false;
    if (typeof search === 'string' && search.trim()) {
      const term = search.trim().toLowerCase();
      const hay = `${row.title} ${row.content} ${row.category_name}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });

  res.json({
    assignmentMode: settings.question_assignment_mode,
    categories,
    questions: filtered,
  });
});

router.get('/questions/:questionId', async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const questionId = Number(req.params.questionId);
  if (!Number.isInteger(questionId) || questionId <= 0) {
    res.status(400).json({ error: 'Hindi wastong question ID.' });
    return;
  }

  const db = await getDb();
  const settings = await getSystemSettings();

  const question = await db.get<Record<string, unknown>>(
    `SELECT
       q.id,
       q.title,
       q.content,
       q.difficulty,
       q.status,
       q.is_published,
       q.prep_seconds,
       q.created_at,
       qc.id AS category_id,
       qc.name AS category_name
     FROM questions q
     JOIN question_categories qc ON qc.id = q.category_id
     WHERE q.id = ?`,
    questionId
  );

  if (!question || question.status !== 'active' || Number(question.is_published) !== 1) {
    res.status(404).json({ error: 'Hindi available o hindi naka-publish ang tanong na ito.' });
    return;
  }

  const assignment = await db.get<{
    id: number;
    assignment_mode: string;
    status: string;
    allow_resubmit: number;
  }>(
    `SELECT id, assignment_mode, status, allow_resubmit
     FROM student_question_assignments
     WHERE student_user_id = ? AND question_id = ?`,
    userId,
    questionId
  );

  if (settings.question_assignment_mode === 'manual' && !assignment) {
    res.status(403).json({ error: 'Ang tanong na ito ay hindi nakatalaga sa iyo.' });
    return;
  }

  const existingResponse = await db.get<{ cnt: number | string }>(
    'SELECT COUNT(*) AS cnt FROM voice_responses WHERE student_user_id = ? AND question_id = ?',
    userId,
    questionId
  );

  const alreadySubmitted = Number(existingResponse?.cnt ?? 0) > 0;
  const allowResubmit = assignment ? Number(assignment.allow_resubmit) === 1 : false;

  res.json({
    question,
    assignment: assignment ?? null,
    canAnswer: !alreadySubmitted || allowResubmit,
    alreadySubmitted,
    allowResubmit,
    settings: {
      defaultPrepSeconds: settings.default_prep_seconds,
      allowTranscriptEditBeforeSubmit: settings.allow_transcript_edit_before_submit,
    },
  });
});

router.post('/responses', upload.single('audio'), async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const file = req.file;
  const questionId = Number(req.body?.questionId);
  const durationSeconds = Math.max(0, Number(req.body?.durationSeconds) || 0);
  const rawTranscript = typeof req.body?.rawTranscript === 'string' ? req.body.rawTranscript.trim() : '';
  const finalTranscript =
    typeof req.body?.finalTranscript === 'string' ? req.body.finalTranscript.trim() : '';
  const languageCode =
    typeof req.body?.languageCode === 'string' && req.body.languageCode.trim()
      ? req.body.languageCode.trim()
      : 'fil-PH';
  const recognitionMethod =
    typeof req.body?.recognitionMethod === 'string' && req.body.recognitionMethod.trim()
      ? req.body.recognitionMethod.trim()
      : 'web_speech_fil_ph';
  const wasEdited = req.body?.wasEdited === 'true' || req.body?.wasEdited === true ? 1 : 0;

  if (!file || file.size === 0) {
    res.status(400).json({ error: 'Kinakailangan ang na-record na boses bago magsumite.' });
    return;
  }
  const normalizedMime = file.mimetype.toLowerCase().split(';')[0].trim();
  if (!ALLOWED_AUDIO_MIMES.has(file.mimetype.toLowerCase()) && !ALLOWED_AUDIO_MIMES.has(normalizedMime)) {
    res.status(400).json({ error: `Hindi sinusuportahang uri ng audio file (${file.mimetype}).` });
    return;
  }
  if (!Number.isInteger(questionId) || questionId <= 0) {
    res.status(400).json({ error: 'Hindi wastong question ID.' });
    return;
  }

  const db = await getDb();
  const settings = await getSystemSettings();

  const question = await db.get<{ id: number; title: string }>(
    "SELECT id, title FROM questions WHERE id = ? AND status = 'active' AND is_published = 1",
    questionId
  );

  if (!question) {
    res.status(404).json({ error: 'Hindi available ang tanong na ito.' });
    return;
  }

  const assignment = await db.get<{ id: number; allow_resubmit: number }>(
    'SELECT id, allow_resubmit FROM student_question_assignments WHERE student_user_id = ? AND question_id = ?',
    userId,
    questionId
  );

  if (settings.question_assignment_mode === 'manual' && !assignment) {
    res.status(403).json({ error: 'Hindi nakatalaga sa iyo ang tanong na ito.' });
    return;
  }

  const existingAttempts = Number(
    (
      await db.get<{ cnt: number | string }>(
        'SELECT COUNT(*) AS cnt FROM voice_responses WHERE student_user_id = ? AND question_id = ?',
        userId,
        questionId
      )
    )?.cnt ?? 0
  );

  if (existingAttempts > 0 && (!assignment || Number(assignment.allow_resubmit) !== 1)) {
    res.status(409).json({
      error:
        'Nakapagsumite ka na ng sagot para sa tanong na ito. Maaari lamang magsumite muli kung pinahintulutan ng Admin.',
    });
    return;
  }

  const effectiveFinal = finalTranscript || rawTranscript;
  const effectiveRaw = rawTranscript || finalTranscript;
  const wordCount = effectiveFinal
    ? effectiveFinal.split(/\s+/).filter(Boolean).length
    : 0;

  const ext = inferExtension(file.mimetype, file.originalname);
  const { storageKey } = await saveAudioFile({
    buffer: file.buffer,
    mimeType: file.mimetype,
    extension: ext,
  });

  const now = nowIso();
  let responseId = 0;

  try {
    responseId = await db.transaction(async (tx) => {
      let assignmentId = assignment?.id ?? null;
      if (!assignmentId) {
        const assignRes = await tx.get<{ id: number }>(
          `INSERT INTO student_question_assignments (student_user_id, question_id, assignment_mode, status, assigned_at, completed_at)
           VALUES (?, ?, 'random', 'completed', ?, ?)
           RETURNING id`,
          userId,
          questionId,
          now,
          now
        );
        assignmentId = Number(assignRes!.id);
      } else {
        await tx.run(
          `UPDATE student_question_assignments
           SET status = 'completed', allow_resubmit = 0, completed_at = ?
           WHERE id = ?`,
          now,
          assignmentId
        );
      }

      const respRow = await tx.get<{ id: number }>(
        `INSERT INTO voice_responses (student_user_id, question_id, assignment_id, attempt_number, duration_seconds, status, submitted_at)
         VALUES (?, ?, ?, ?, ?, 'pending_review', ?)
         RETURNING id`,
        userId,
        questionId,
        assignmentId,
        existingAttempts + 1,
        durationSeconds,
        now
      );

      const newRespId = Number(respRow!.id);

      await tx.run(
        `INSERT INTO audio_file_references (response_id, storage_key, original_filename, mime_type, file_size_bytes, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        newRespId,
        storageKey,
        file.originalname || `recording${ext}`,
        file.mimetype,
        file.size,
        now
      );

      await tx.run(
        `INSERT INTO transcriptions (response_id, raw_transcript, final_transcript, language_code, recognition_method, word_count, was_edited, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newRespId,
        effectiveRaw,
        effectiveFinal,
        languageCode,
        recognitionMethod,
        wordCount,
        wasEdited,
        now,
        now
      );

      await tx.run(
        `INSERT INTO evaluations (response_id, status, criteria_scores_json, evaluated_at, updated_at)
         VALUES (?, 'pending', '{}', ?, ?)`,
        newRespId,
        now,
        now
      );

      return newRespId;
    });
  } catch (err) {
    await deleteAudioFiles([storageKey]);
    throw err;
  }

  await notifyAllAdmins({
    type: 'new_response',
    title: 'Bagong Tugon sa Pagsasalita',
    message: `Nagsumite si ${req.user!.fullName} ng voice response para sa "${question.title}" at naghihintay ng pagsusuri.`,
    relatedEntityType: 'response',
    relatedEntityId: responseId,
  });

  await logActivity({
    actorUserId: userId,
    actorRole: 'student',
    action: 'voice_response_submitted',
    entityType: 'voice_response',
    entityId: responseId,
    details: {
      questionId,
      durationSeconds,
      wordCount,
      recognitionMethod,
      attemptNumber: existingAttempts + 1,
    },
    ipAddress: getClientIp(req),
  });

  res.status(201).json({
    id: responseId,
    message: 'Matagumpay na naisumite ang iyong sagot at voice recording!',
  });
});

router.get('/responses', async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const db = await getDb();

  const responses = await db.all(
    `SELECT
       vr.id,
       vr.question_id,
       vr.attempt_number,
       vr.duration_seconds,
       vr.status,
       vr.submitted_at,
       q.title AS question_title,
       q.content AS question_content,
       q.difficulty,
       qc.name AS category_name,
       afr.mime_type,
       afr.file_size_bytes,
       t.raw_transcript,
       t.final_transcript,
       t.language_code,
       t.recognition_method,
       t.word_count,
       t.was_edited,
       e.score,
       e.rating_label,
       e.criteria_scores_json,
       e.status AS evaluation_status,
       e.evaluated_at,
       af.feedback_text,
       COALESCE(sqa.allow_resubmit, 0) AS allow_resubmit
     FROM voice_responses vr
     JOIN questions q ON q.id = vr.question_id
     JOIN question_categories qc ON qc.id = q.category_id
     LEFT JOIN audio_file_references afr ON afr.response_id = vr.id
     LEFT JOIN transcriptions t ON t.response_id = vr.id
     LEFT JOIN evaluations e ON e.response_id = vr.id
     LEFT JOIN admin_feedback af ON af.response_id = vr.id
     LEFT JOIN student_question_assignments sqa ON sqa.id = vr.assignment_id
     WHERE vr.student_user_id = ?
     ORDER BY vr.submitted_at DESC`,
    userId
  );

  res.json({ responses });
});

router.get('/responses/:id', async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const responseId = Number(req.params.id);
  const db = await getDb();

  const response = await db.get(
    `SELECT
       vr.*,
       q.title AS question_title,
       q.content AS question_content,
       q.difficulty,
       qc.name AS category_name,
       afr.mime_type,
       afr.file_size_bytes,
       t.raw_transcript,
       t.final_transcript,
       t.language_code,
       t.recognition_method,
       t.word_count,
       t.was_edited,
       e.score,
       e.rating_label,
       e.criteria_scores_json,
       e.status AS evaluation_status,
       e.evaluated_at,
       af.feedback_text,
       COALESCE(sqa.allow_resubmit, 0) AS allow_resubmit
     FROM voice_responses vr
     JOIN questions q ON q.id = vr.question_id
     JOIN question_categories qc ON qc.id = q.category_id
     LEFT JOIN audio_file_references afr ON afr.response_id = vr.id
     LEFT JOIN transcriptions t ON t.response_id = vr.id
     LEFT JOIN evaluations e ON e.response_id = vr.id
     LEFT JOIN admin_feedback af ON af.response_id = vr.id
     LEFT JOIN student_question_assignments sqa ON sqa.id = vr.assignment_id
     WHERE vr.id = ? AND vr.student_user_id = ?`,
    responseId,
    userId
  );

  if (!response) {
    res.status(404).json({ error: 'Hindi nahanap ang tugon.' });
    return;
  }

  res.json({ response });
});

router.get('/history', async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const db = await getDb();

  const rawSummary = await db.get<Record<string, unknown>>(
    `SELECT
       COUNT(vr.id) AS total_submissions,
       COALESCE(SUM(vr.duration_seconds), 0) AS total_duration_seconds,
       COALESCE(SUM(t.word_count), 0) AS total_words,
       AVG(CASE WHEN e.status = 'evaluated' THEN e.score END) AS average_score
     FROM voice_responses vr
     LEFT JOIN transcriptions t ON t.response_id = vr.id
     LEFT JOIN evaluations e ON e.response_id = vr.id
     WHERE vr.student_user_id = ?`,
    userId
  );

  const summary = {
    total_submissions: Number(rawSummary?.total_submissions ?? 0),
    total_duration_seconds: Number(rawSummary?.total_duration_seconds ?? 0),
    total_words: Number(rawSummary?.total_words ?? 0),
    average_score:
      rawSummary?.average_score !== null && rawSummary?.average_score !== undefined
        ? Number(rawSummary.average_score)
        : null,
  };

  const rawCategories = await db.all<Record<string, unknown>>(
    `SELECT
       qc.name AS category_name,
       COUNT(vr.id) AS count,
       AVG(CASE WHEN e.status = 'evaluated' THEN e.score END) AS avg_score
     FROM voice_responses vr
     JOIN questions q ON q.id = vr.question_id
     JOIN question_categories qc ON qc.id = q.category_id
     LEFT JOIN evaluations e ON e.response_id = vr.id
     WHERE vr.student_user_id = ?
     GROUP BY qc.id, qc.name
     ORDER BY count DESC`,
    userId
  );

  const categoryBreakdown = rawCategories.map((c) => ({
    category_name: String(c.category_name),
    count: Number(c.count ?? 0),
    avg_score: c.avg_score !== null && c.avg_score !== undefined ? Number(c.avg_score) : null,
  }));

  const logs = await db.all(
    `SELECT id, action, entity_type, entity_id, details_json, created_at
     FROM activity_logs
     WHERE actor_user_id = ?
     ORDER BY created_at DESC
     LIMIT 50`,
    userId
  );

  const timeline = await db.all(
    `SELECT
       vr.id,
       vr.submitted_at,
       vr.duration_seconds,
       vr.status,
       q.title AS question_title,
       qc.name AS category_name,
       e.score,
       e.rating_label,
       e.status AS evaluation_status,
       e.evaluated_at
     FROM voice_responses vr
     JOIN questions q ON q.id = vr.question_id
     JOIN question_categories qc ON qc.id = q.category_id
     LEFT JOIN evaluations e ON e.response_id = vr.id
     WHERE vr.student_user_id = ?
     ORDER BY vr.submitted_at DESC`,
    userId
  );

  res.json({ summary, categoryBreakdown, logs, timeline });
});

router.get('/notifications', async (req: AuthRequest, res) => {
  const db = await getDb();
  const notifications = await db.all(
    `SELECT id, type, title, message, related_entity_type, related_entity_id, is_read, created_at
     FROM notifications
     WHERE recipient_user_id = ?
     ORDER BY created_at DESC
     LIMIT 40`,
    req.user!.id
  );

  res.json({ notifications });
});

router.patch('/notifications/:id/read', async (req: AuthRequest, res) => {
  const db = await getDb();
  await db.run(
    'UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_user_id = ?',
    Number(req.params.id),
    req.user!.id
  );
  res.json({ ok: true });
});

router.patch('/notifications/read-all', async (req: AuthRequest, res) => {
  const db = await getDb();
  await db.run('UPDATE notifications SET is_read = 1 WHERE recipient_user_id = ?', req.user!.id);
  res.json({ ok: true });
});

router.patch('/profile', async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const { fullName, email, username, gradeLevel, section, bio, avatarColor } = req.body ?? {};
  const cleanName = typeof fullName === 'string' ? fullName.trim() : req.user!.fullName;
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : req.user!.email;
  const cleanUsername =
    typeof username === 'string' ? username.trim().toLowerCase() : req.user!.username;

  if (!cleanName || !cleanEmail || !cleanUsername) {
    res.status(400).json({ error: 'Hindi maaaring walang laman ang pangalan, email, o username.' });
    return;
  }

  const db = await getDb();
  if (await db.get('SELECT id FROM users WHERE email = ? AND id != ?', cleanEmail, userId)) {
    res.status(409).json({ error: 'Ginagamit na ng iba ang email address na ito.' });
    return;
  }
  if (await db.get('SELECT id FROM users WHERE username = ? AND id != ?', cleanUsername, userId)) {
    res.status(409).json({ error: 'Ginagamit na ng iba ang username na ito.' });
    return;
  }

  const now = nowIso();
  await db.transaction(async (tx) => {
    await tx.run(
      `UPDATE users
       SET full_name = ?, email = ?, username = ?, updated_at = ?
       WHERE id = ?`,
      cleanName,
      cleanEmail,
      cleanUsername,
      now,
      userId
    );

    await tx.run(
      `UPDATE student_profiles
       SET grade_level = ?, section = ?, bio = ?, avatar_color = ?, updated_at = ?
       WHERE user_id = ?`,
      typeof gradeLevel === 'string' ? gradeLevel.trim() : req.user!.gradeLevel ?? '',
      typeof section === 'string' ? section.trim() : req.user!.section ?? '',
      typeof bio === 'string' ? bio.trim() : req.user!.bio ?? '',
      typeof avatarColor === 'string' ? avatarColor.trim() : req.user!.avatarColor ?? '#2563EB',
      now,
      userId
    );
  });

  await logActivity({
    actorUserId: userId,
    actorRole: 'student',
    action: 'profile_updated',
    entityType: 'user',
    entityId: userId,
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true, message: 'Na-update na ang iyong profile.' });
});

router.post('/change-password', async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const { currentPassword, newPassword, confirmPassword } = req.body ?? {};
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || typeof confirmPassword !== 'string') {
    res.status(400).json({ error: 'Pakipunan ang lahat ng password field.' });
    return;
  }

  const db = await getDb();
  const row = await db.get<{ password_hash: string }>(
    'SELECT password_hash FROM users WHERE id = ?',
    userId
  );
  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'Mali ang kasalukuyang password.' });
    return;
  }

  const errMsg = validatePasswordStrength(newPassword);
  if (errMsg) {
    res.status(400).json({ error: errMsg });
    return;
  }
  if (newPassword !== confirmPassword) {
    res.status(400).json({ error: 'Hindi magkatugma ang bagong password at kumpirmasyon.' });
    return;
  }

  await db.run(
    'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?',
    hashPassword(newPassword),
    nowIso(),
    userId
  );

  await logActivity({
    actorUserId: userId,
    actorRole: 'student',
    action: 'password_changed',
    entityType: 'user',
    entityId: userId,
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true, message: 'Matagumpay na napalitan ang password.' });
});

export default router;
