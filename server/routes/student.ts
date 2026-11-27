import crypto from 'node:crypto';
import fs from 'node:fs';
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
import { getAudioStorageDir, getDb } from '../db.js';
import { getSystemSettings } from '../seed.js';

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
    fileSize: 25 * 1024 * 1024, // 25MB max voice recording
  },
});

function pickAndAssignRandomQuestion(studentUserId: number, excludeQuestionId?: number): Record<string, unknown> | null {
  const db = getDb();

  // Check if there's an existing pending/in_progress assignment whose question is still active & published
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
    ? (db.prepare(existingQuery).get(studentUserId, excludeQuestionId) as Record<string, unknown> | undefined)
    : (db.prepare(existingQuery).get(studentUserId) as Record<string, unknown> | undefined);

  if (existing && !excludeQuestionId) {
    return existing;
  }

  const settings = getSystemSettings();
  if (settings.question_assignment_mode !== 'random') {
    return existing ?? null;
  }

  // Pick a random active & published question NOT yet answered by this student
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
    ? (db.prepare(candidateSql).get(excludeQuestionId, studentUserId) as Record<string, unknown> | undefined)
    : (db.prepare(candidateSql).get(studentUserId) as Record<string, unknown> | undefined);

  if (!candidate) {
    return existing ?? null;
  }

  // If swapping from an existing pending random assignment, remove old uncompleted random assignment so pending queue stays clean
  if (excludeQuestionId) {
    db.prepare(
      `DELETE FROM student_question_assignments
       WHERE student_user_id = ? AND question_id = ? AND assignment_mode = 'random' AND status = 'pending'`
    ).run(studentUserId, excludeQuestionId);
  }

  db.prepare(
    `INSERT OR IGNORE INTO student_question_assignments (student_user_id, question_id, assignment_mode, status)
     VALUES (?, ?, 'random', 'pending')`
  ).run(studentUserId, Number(candidate.id));

  const assigned = db
    .prepare(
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
       WHERE sqa.student_user_id = ? AND sqa.question_id = ?`
    )
    .get(studentUserId, Number(candidate.id)) as Record<string, unknown> | undefined;

  return assigned ?? null;
}

router.get('/dashboard', (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const db = getDb();
  const settings = getSystemSettings();

  const totalPublished = Number(
    (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM questions WHERE status = 'active' AND is_published = 1")
        .get() as { cnt: number }
    ).cnt
  );

  const answeredDistinct = Number(
    (
      db
        .prepare('SELECT COUNT(DISTINCT question_id) AS cnt FROM voice_responses WHERE student_user_id = ?')
        .get(userId) as { cnt: number }
    ).cnt
  );

  const completedActivities = Number(
    (
      db
        .prepare('SELECT COUNT(*) AS cnt FROM voice_responses WHERE student_user_id = ?')
        .get(userId) as { cnt: number }
    ).cnt
  );

  let pendingQuestions = 0;
  if (settings.question_assignment_mode === 'random') {
    pendingQuestions = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt
             FROM questions
             WHERE status = 'active' AND is_published = 1
               AND id NOT IN (SELECT question_id FROM voice_responses WHERE student_user_id = ?)`
          )
          .get(userId) as { cnt: number }
      ).cnt
    );
  } else {
    pendingQuestions = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt
             FROM student_question_assignments sqa
             JOIN questions q ON q.id = sqa.question_id
             WHERE sqa.student_user_id = ?
               AND (sqa.status IN ('pending', 'in_progress') OR sqa.allow_resubmit = 1)
               AND q.status = 'active' AND q.is_published = 1`
          )
          .get(userId) as { cnt: number }
      ).cnt
    );
  }

  const assignedQuestion = pickAndAssignRandomQuestion(userId);

  const recentResponses = db
    .prepare(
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
       LIMIT 5`
    )
    .all(userId);

  const unreadNotifications = Number(
    (
      db
        .prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE recipient_user_id = ? AND is_read = 0')
        .get(userId) as { cnt: number }
    ).cnt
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

router.post('/questions/next-random', (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const settings = getSystemSettings();
  if (settings.question_assignment_mode !== 'random') {
    res.status(400).json({
      error: 'Nakaset ang sistema sa Manual Question Assignment ng Admin.',
    });
    return;
  }
  const currentId = Number(req.body?.excludeQuestionId) || undefined;
  const nextQuestion = pickAndAssignRandomQuestion(userId, currentId);
  res.json({ assignedQuestion: nextQuestion });
});

router.get('/questions', (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const db = getDb();
  const settings = getSystemSettings();
  const { categoryId, difficulty, status, search } = req.query;

  const categories = db.prepare('SELECT id, name, slug FROM question_categories ORDER BY name ASC').all();

  let rows: Array<Record<string, unknown>>;
  if (settings.question_assignment_mode === 'random') {
    rows = db
      .prepare(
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
         ORDER BY
           CASE WHEN attempt_count = 0 THEN 0 ELSE 1 END ASC,
           q.created_at DESC`
      )
      .all(userId, userId, userId);
  } else {
    rows = db
      .prepare(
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
         ORDER BY
           CASE WHEN sqa.status = 'completed' AND sqa.allow_resubmit = 0 THEN 1 ELSE 0 END ASC,
           sqa.assigned_at DESC`
      )
      .all(userId, userId, userId);
  }

  const filtered = rows.filter((r) => {
    if (categoryId && String(r.category_id) !== String(categoryId)) return false;
    if (difficulty && String(r.difficulty) !== String(difficulty)) return false;
    const isAnswered = Number(r.attempt_count) > 0 && Number(r.allow_resubmit) !== 1;
    if (status === 'pending' && isAnswered) return false;
    if (status === 'answered' && !isAnswered) return false;
    if (typeof search === 'string' && search.trim()) {
      const term = search.trim().toLowerCase();
      const hay = `${r.title} ${r.content} ${r.category_name}`.toLowerCase();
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

router.get('/questions/:questionId', (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const questionId = Number(req.params.questionId);
  if (!Number.isInteger(questionId) || questionId <= 0) {
    res.status(400).json({ error: 'Hindi wastong question ID.' });
    return;
  }

  const db = getDb();
  const settings = getSystemSettings();

  const question = db
    .prepare(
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
       WHERE q.id = ?`
    )
    .get(questionId) as Record<string, unknown> | undefined;

  if (!question || question.status !== 'active' || Number(question.is_published) !== 1) {
    res.status(404).json({ error: 'Hindi available o hindi naka-publish ang tanong na ito.' });
    return;
  }

  const assignment = db
    .prepare(
      `SELECT id, assignment_mode, status, allow_resubmit
       FROM student_question_assignments
       WHERE student_user_id = ? AND question_id = ?`
    )
    .get(userId, questionId) as
    | { id: number; assignment_mode: string; status: string; allow_resubmit: number }
    | undefined;

  if (settings.question_assignment_mode === 'manual' && !assignment) {
    res.status(403).json({ error: 'Ang tanong na ito ay hindi nakatalaga sa iyo.' });
    return;
  }

  const existingResponse = db
    .prepare('SELECT COUNT(*) AS cnt FROM voice_responses WHERE student_user_id = ? AND question_id = ?')
    .get(userId, questionId) as { cnt: number };

  const alreadySubmitted = Number(existingResponse.cnt) > 0;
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

router.post('/responses', upload.single('audio'), (req: AuthRequest, res) => {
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

  const db = getDb();
  const settings = getSystemSettings();

  const question = db
    .prepare(
      "SELECT id, title, status, is_published FROM questions WHERE id = ? AND status = 'active' AND is_published = 1"
    )
    .get(questionId) as { id: number; title: string } | undefined;

  if (!question) {
    res.status(404).json({ error: 'Hindi available ang tanong na ito.' });
    return;
  }

  const assignment = db
    .prepare(
      'SELECT id, allow_resubmit FROM student_question_assignments WHERE student_user_id = ? AND question_id = ?'
    )
    .get(userId, questionId) as { id: number; allow_resubmit: number } | undefined;

  if (settings.question_assignment_mode === 'manual' && !assignment) {
    res.status(403).json({ error: 'Hindi nakatalaga sa iyo ang tanong na ito.' });
    return;
  }

  const existingAttempts = Number(
    (
      db
        .prepare('SELECT COUNT(*) AS cnt FROM voice_responses WHERE student_user_id = ? AND question_id = ?')
        .get(userId, questionId) as { cnt: number }
    ).cnt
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

  const storageDir = getAudioStorageDir();
  const ext = inferExtension(file.mimetype, file.originalname);
  const storageKey = `${crypto.randomUUID()}${ext}`;
  const fullPath = path.join(storageDir, storageKey);
  fs.writeFileSync(fullPath, file.buffer);

  let responseId = 0;

  try {
    db.exec('BEGIN');

    let assignmentId = assignment?.id ?? null;
    if (!assignmentId) {
      const assignRes = db
        .prepare(
          `INSERT INTO student_question_assignments (student_user_id, question_id, assignment_mode, status, completed_at)
           VALUES (?, ?, 'random', 'completed', datetime('now'))`
        )
        .run(userId, questionId);
      assignmentId = Number(assignRes.lastInsertRowid);
    } else {
      db.prepare(
        `UPDATE student_question_assignments
         SET status = 'completed', allow_resubmit = 0, completed_at = datetime('now')
         WHERE id = ?`
      ).run(assignmentId);
    }

    const respRes = db
      .prepare(
        `INSERT INTO voice_responses (student_user_id, question_id, assignment_id, attempt_number, duration_seconds, status)
         VALUES (?, ?, ?, ?, ?, 'pending_review')`
      )
      .run(userId, questionId, assignmentId, existingAttempts + 1, durationSeconds);

    responseId = Number(respRes.lastInsertRowid);

    db.prepare(
      `INSERT INTO audio_file_references (response_id, storage_key, original_filename, mime_type, file_size_bytes)
       VALUES (?, ?, ?, ?, ?)`
    ).run(responseId, storageKey, file.originalname || `recording${ext}`, file.mimetype, file.size);

    db.prepare(
      `INSERT INTO transcriptions (response_id, raw_transcript, final_transcript, language_code, recognition_method, word_count, was_edited)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(responseId, effectiveRaw, effectiveFinal, languageCode, recognitionMethod, wordCount, wasEdited);

    db.prepare(
      `INSERT INTO evaluations (response_id, status, criteria_scores_json)
       VALUES (?, 'pending', '{}')`
    ).run(responseId);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
    throw err;
  }

  notifyAllAdmins({
    type: 'new_response',
    title: 'Bagong Tugon sa Pagsasalita',
    message: `Nagsumite si ${req.user!.fullName} ng voice response para sa "${question.title}" at naghihintay ng pagsusuri.`,
    relatedEntityType: 'response',
    relatedEntityId: responseId,
  });

  logActivity({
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

router.get('/responses', (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const db = getDb();

  const responses = db
    .prepare(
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
       ORDER BY vr.submitted_at DESC`
    )
    .all(userId);

  res.json({ responses });
});

router.get('/responses/:id', (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const responseId = Number(req.params.id);
  const db = getDb();

  const response = db
    .prepare(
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
       WHERE vr.id = ? AND vr.student_user_id = ?`
    )
    .get(responseId, userId);

  if (!response) {
    res.status(404).json({ error: 'Hindi nahanap ang tugon.' });
    return;
  }

  res.json({ response });
});

router.get('/history', (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const db = getDb();

  const summary = db
    .prepare(
      `SELECT
         COUNT(vr.id) AS total_submissions,
         COALESCE(SUM(vr.duration_seconds), 0) AS total_duration_seconds,
         COALESCE(SUM(t.word_count), 0) AS total_words,
         AVG(CASE WHEN e.status = 'evaluated' THEN e.score END) AS average_score
       FROM voice_responses vr
       LEFT JOIN transcriptions t ON t.response_id = vr.id
       LEFT JOIN evaluations e ON e.response_id = vr.id
       WHERE vr.student_user_id = ?`
    )
    .get(userId);

  const categoryBreakdown = db
    .prepare(
      `SELECT
         qc.name AS category_name,
         COUNT(vr.id) AS count,
         AVG(CASE WHEN e.status = 'evaluated' THEN e.score END) AS avg_score
       FROM voice_responses vr
       JOIN questions q ON q.id = vr.question_id
       JOIN question_categories qc ON qc.id = q.category_id
       LEFT JOIN evaluations e ON e.response_id = vr.id
       WHERE vr.student_user_id = ?
       GROUP BY qc.id
       ORDER BY count DESC`
    )
    .all(userId);

  const logs = db
    .prepare(
      `SELECT id, action, entity_type, entity_id, details_json, created_at
       FROM activity_logs
       WHERE actor_user_id = ?
       ORDER BY created_at DESC
       LIMIT 50`
    )
    .all(userId);

  const timeline = db
    .prepare(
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
       ORDER BY vr.submitted_at DESC`
    )
    .all(userId);

  res.json({ summary, categoryBreakdown, logs, timeline });
});

router.get('/notifications', (req: AuthRequest, res) => {
  const db = getDb();
  const notifications = db
    .prepare(
      `SELECT id, type, title, message, related_entity_type, related_entity_id, is_read, created_at
       FROM notifications
       WHERE recipient_user_id = ?
       ORDER BY created_at DESC
       LIMIT 40`
    )
    .all(req.user!.id);

  res.json({ notifications });
});

router.patch('/notifications/:id/read', (req: AuthRequest, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_user_id = ?').run(
    Number(req.params.id),
    req.user!.id
  );
  res.json({ ok: true });
});

router.patch('/notifications/read-all', (req: AuthRequest, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE recipient_user_id = ?').run(req.user!.id);
  res.json({ ok: true });
});

router.patch('/profile', (req: AuthRequest, res) => {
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

  const db = getDb();
  const dupEmail = db
    .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
    .get(cleanEmail, userId);
  if (dupEmail) {
    res.status(409).json({ error: 'Ginagamit na ng iba ang email address na ito.' });
    return;
  }
  const dupUser = db
    .prepare('SELECT id FROM users WHERE username = ? AND id != ?')
    .get(cleanUsername, userId);
  if (dupUser) {
    res.status(409).json({ error: 'Ginagamit na ng iba ang username na ito.' });
    return;
  }

  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE users
       SET full_name = ?, email = ?, username = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(cleanName, cleanEmail, cleanUsername, userId);

    db.prepare(
      `UPDATE student_profiles
       SET grade_level = ?, section = ?, bio = ?, avatar_color = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(
      typeof gradeLevel === 'string' ? gradeLevel.trim() : req.user!.gradeLevel ?? '',
      typeof section === 'string' ? section.trim() : req.user!.section ?? '',
      typeof bio === 'string' ? bio.trim() : req.user!.bio ?? '',
      typeof avatarColor === 'string' ? avatarColor.trim() : req.user!.avatarColor ?? '#2563EB',
      userId
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  logActivity({
    actorUserId: userId,
    actorRole: 'student',
    action: 'profile_updated',
    entityType: 'user',
    entityId: userId,
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true, message: 'Na-update na ang iyong profile.' });
});

router.post('/change-password', (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const { currentPassword, newPassword, confirmPassword } = req.body ?? {};
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || typeof confirmPassword !== 'string') {
    res.status(400).json({ error: 'Pakipunan ang lahat ng password field.' });
    return;
  }

  const db = getDb();
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as
    | { password_hash: string }
    | undefined;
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

  db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
    hashPassword(newPassword),
    userId
  );

  logActivity({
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
