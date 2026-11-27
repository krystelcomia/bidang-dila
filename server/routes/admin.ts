import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import {
  createNotification,
  getClientIp,
  hashPassword,
  logActivity,
  requireAdmin,
  validatePasswordStrength,
  verifyPassword,
  type AuthRequest,
} from '../auth.js';
import { getAudioStorageDir, getDb } from '../db.js';
import { getSystemSettings } from '../seed.js';
import type { EvaluationCriterion } from '../types.js';

const router = Router();
router.use(requireAdmin);

function deleteAudioFilesFromDisk(storageKeys: string[]): void {
  const dir = getAudioStorageDir();
  for (const key of storageKeys) {
    const filePath = path.join(dir, path.basename(key));
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // best effort cleanup
      }
    }
  }
}

router.get('/dashboard', (req: AuthRequest, res) => {
  const db = getDb();

  const totalRegisteredStudents = Number(
    (db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'student'").get() as { cnt: number }).cnt
  );
  const totalActiveStudents = Number(
    (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'student' AND status = 'active'")
        .get() as { cnt: number }
    ).cnt
  );
  const totalQuestions = Number(
    (db.prepare('SELECT COUNT(*) AS cnt FROM questions').get() as { cnt: number }).cnt
  );
  const activeQuestions = Number(
    (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM questions WHERE status = 'active' AND is_published = 1")
        .get() as { cnt: number }
    ).cnt
  );
  const totalSubmittedResponses = Number(
    (db.prepare('SELECT COUNT(*) AS cnt FROM voice_responses').get() as { cnt: number }).cnt
  );
  const pendingEvaluations = Number(
    (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM voice_responses WHERE status = 'pending_review'")
        .get() as { cnt: number }
    ).cnt
  );
  const completedEvaluations = Number(
    (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM voice_responses WHERE status = 'evaluated'")
        .get() as { cnt: number }
    ).cnt
  );
  const needsRevisionCount = Number(
    (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM voice_responses WHERE status = 'needs_revision'")
        .get() as { cnt: number }
    ).cnt
  );

  // Responses over last 14 days
  const rawDaily = db
    .prepare(
      `SELECT substr(submitted_at, 1, 10) AS day, COUNT(*) AS cnt
       FROM voice_responses
       WHERE date(submitted_at) >= date('now', '-13 days')
       GROUP BY day
       ORDER BY day ASC`
    )
    .all() as Array<{ day: string; cnt: number }>;

  const dailyMap = new Map(rawDaily.map((r) => [r.day, Number(r.cnt)]));
  const responsesOverTime: Array<{ date: string; label: string; count: number }> = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    responsesOverTime.push({
      date: iso,
      label,
      count: dailyMap.get(iso) ?? 0,
    });
  }

  const participatedStudents = Number(
    (
      db
        .prepare(
          `SELECT COUNT(DISTINCT vr.student_user_id) AS cnt
           FROM voice_responses vr
           JOIN users u ON u.id = vr.student_user_id
           WHERE u.role = 'student' AND u.status = 'active'`
        )
        .get() as { cnt: number }
    ).cnt
  );

  const mostAnsweredQuestions = db
    .prepare(
      `SELECT
         q.id,
         q.title,
         q.difficulty,
         qc.name AS category_name,
         COUNT(vr.id) AS response_count,
         AVG(CASE WHEN e.status = 'evaluated' THEN e.score END) AS avg_score
       FROM questions q
       JOIN question_categories qc ON qc.id = q.category_id
       LEFT JOIN voice_responses vr ON vr.question_id = q.id
       LEFT JOIN evaluations e ON e.response_id = vr.id
       GROUP BY q.id
       ORDER BY response_count DESC, q.created_at DESC
       LIMIT 8`
    )
    .all();

  const categoryTrends = db
    .prepare(
      `SELECT
         qc.id,
         qc.name AS category_name,
         COUNT(DISTINCT q.id) AS question_count,
         COUNT(vr.id) AS response_count,
         AVG(CASE WHEN e.status = 'evaluated' THEN e.score END) AS avg_score
       FROM question_categories qc
       LEFT JOIN questions q ON q.category_id = qc.id
       LEFT JOIN voice_responses vr ON vr.question_id = q.id
       LEFT JOIN evaluations e ON e.response_id = vr.id
       GROUP BY qc.id
       ORDER BY response_count DESC, qc.name ASC`
    )
    .all();

  const recentPendingResponses = db
    .prepare(
      `SELECT
         vr.id,
         vr.duration_seconds,
         vr.status,
         vr.submitted_at,
         u.full_name AS student_name,
         sp.student_id_number,
         q.title AS question_title,
         qc.name AS category_name,
         t.word_count
       FROM voice_responses vr
       JOIN users u ON u.id = vr.student_user_id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       JOIN questions q ON q.id = vr.question_id
       JOIN question_categories qc ON qc.id = q.category_id
       LEFT JOIN transcriptions t ON t.response_id = vr.id
       WHERE vr.status = 'pending_review'
       ORDER BY vr.submitted_at DESC
       LIMIT 6`
    )
    .all();

  const unreadNotifications = Number(
    (
      db
        .prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE recipient_user_id = ? AND is_read = 0')
        .get(req.user!.id) as { cnt: number }
    ).cnt
  );

  const recentNotifications = db
    .prepare(
      `SELECT id, type, title, message, related_entity_type, related_entity_id, is_read, created_at
       FROM notifications
       WHERE recipient_user_id = ?
       ORDER BY created_at DESC
       LIMIT 5`
    )
    .all(req.user!.id);

  res.json({
    stats: {
      totalRegisteredStudents,
      totalActiveStudents,
      totalQuestions,
      activeQuestions,
      totalSubmittedResponses,
      pendingEvaluations,
      completedEvaluations,
      needsRevisionCount,
      unreadNotifications,
    },
    charts: {
      responsesOverTime,
      studentParticipation: {
        participatedActive: participatedStudents,
        notParticipatedActive: Math.max(0, totalActiveStudents - participatedStudents),
        inactiveStudents: Math.max(0, totalRegisteredStudents - totalActiveStudents),
        evaluatedResponses: completedEvaluations,
        pendingResponses: pendingEvaluations,
        needsRevisionResponses: needsRevisionCount,
      },
      mostAnsweredQuestions,
      categoryTrends,
    },
    recentPendingResponses,
    recentNotifications,
  });
});

// ========================
// STUDENT ACCOUNT MANAGEMENT
// ========================
router.get('/students', (req, res) => {
  const db = getDb();
  const { q, status } = req.query;

  const rows = db
    .prepare(
      `SELECT
         u.id,
         u.email,
         u.username,
         u.full_name,
         u.status,
         u.last_login_at,
         u.created_at,
         sp.student_id_number,
         sp.grade_level,
         sp.section,
         sp.bio,
         (SELECT COUNT(*) FROM voice_responses vr WHERE vr.student_user_id = u.id) AS total_responses,
         (SELECT COUNT(DISTINCT vr.question_id) FROM voice_responses vr WHERE vr.student_user_id = u.id) AS questions_answered,
         (SELECT AVG(e.score) FROM voice_responses vr JOIN evaluations e ON e.response_id = vr.id WHERE vr.student_user_id = u.id AND e.status = 'evaluated') AS avg_score
       FROM users u
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.role = 'student'
       ORDER BY u.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const filtered = rows.filter((r) => {
    if (status && (status === 'active' || status === 'inactive') && r.status !== status) {
      return false;
    }
    if (typeof q === 'string' && q.trim()) {
      const term = q.trim().toLowerCase();
      const hay = `${r.full_name} ${r.student_id_number} ${r.email} ${r.username}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });

  res.json({ students: filtered });
});

router.get('/students/:id', (req, res) => {
  const studentId = Number(req.params.id);
  const db = getDb();

  const student = db
    .prepare(
      `SELECT
         u.id,
         u.email,
         u.username,
         u.full_name,
         u.status,
         u.last_login_at,
         u.created_at,
         sp.student_id_number,
         sp.grade_level,
         sp.section,
         sp.bio,
         sp.avatar_color
       FROM users u
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.id = ? AND u.role = 'student'`
    )
    .get(studentId);

  if (!student) {
    res.status(404).json({ error: 'Hindi nahanap ang mag-aaral.' });
    return;
  }

  const assignments = db
    .prepare(
      `SELECT
         sqa.id,
         sqa.question_id,
         sqa.assignment_mode,
         sqa.status,
         sqa.allow_resubmit,
         sqa.assigned_at,
         sqa.completed_at,
         q.title AS question_title,
         q.content AS question_content,
         q.difficulty,
         qc.name AS category_name
       FROM student_question_assignments sqa
       JOIN questions q ON q.id = sqa.question_id
       JOIN question_categories qc ON qc.id = q.category_id
       WHERE sqa.student_user_id = ?
       ORDER BY sqa.assigned_at DESC`
    )
    .all(studentId);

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
         qc.name AS category_name,
         t.final_transcript,
         t.word_count,
         e.score,
         e.rating_label,
         e.status AS evaluation_status,
         af.feedback_text
       FROM voice_responses vr
       JOIN questions q ON q.id = vr.question_id
       JOIN question_categories qc ON qc.id = q.category_id
       LEFT JOIN transcriptions t ON t.response_id = vr.id
       LEFT JOIN evaluations e ON e.response_id = vr.id
       LEFT JOIN admin_feedback af ON af.response_id = vr.id
       WHERE vr.student_user_id = ?
       ORDER BY vr.submitted_at DESC`
    )
    .all(studentId);

  res.json({ student, assignments, responses });
});

router.patch('/students/:id', (req: AuthRequest, res) => {
  const studentId = Number(req.params.id);
  const { fullName, studentIdNumber, email, username, gradeLevel, section, bio, status } = req.body ?? {};
  const db = getDb();

  const existing = db
    .prepare(
      `SELECT u.id, u.email, u.username, u.full_name, u.status, sp.student_id_number, sp.grade_level, sp.section, sp.bio
       FROM users u
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.id = ? AND u.role = 'student'`
    )
    .get(studentId) as Record<string, unknown> | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Hindi nahanap ang mag-aaral.' });
    return;
  }

  const cleanName = typeof fullName === 'string' ? fullName.trim() : String(existing.full_name);
  const cleanEmail =
    typeof email === 'string' ? email.trim().toLowerCase() : String(existing.email);
  const cleanUsername =
    typeof username === 'string' ? username.trim().toLowerCase() : String(existing.username);
  const cleanStudentNo =
    typeof studentIdNumber === 'string'
      ? studentIdNumber.trim().toUpperCase()
      : String(existing.student_id_number ?? '');
  const cleanStatus =
    status === 'active' || status === 'inactive' ? status : String(existing.status);

  if (!cleanName || !cleanEmail || !cleanUsername || !cleanStudentNo) {
    res.status(400).json({ error: 'Pakipunan ang pangalan, Student ID, email, at username.' });
    return;
  }

  if (db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(cleanEmail, studentId)) {
    res.status(409).json({ error: 'Ginagamit na ang email address na ito.' });
    return;
  }
  if (db.prepare('SELECT id FROM users WHERE username = ? AND id != ?').get(cleanUsername, studentId)) {
    res.status(409).json({ error: 'Ginagamit na ang username na ito.' });
    return;
  }
  if (
    db
      .prepare('SELECT id FROM student_profiles WHERE student_id_number = ? AND user_id != ?')
      .get(cleanStudentNo, studentId)
  ) {
    res.status(409).json({ error: 'Ginagamit na ang Student ID na ito.' });
    return;
  }

  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE users
       SET full_name = ?, email = ?, username = ?, status = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(cleanName, cleanEmail, cleanUsername, cleanStatus, studentId);

    db.prepare(
      `UPDATE student_profiles
       SET student_id_number = ?, grade_level = ?, section = ?, bio = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(
      cleanStudentNo,
      typeof gradeLevel === 'string' ? gradeLevel.trim() : String(existing.grade_level ?? ''),
      typeof section === 'string' ? section.trim() : String(existing.section ?? ''),
      typeof bio === 'string' ? bio.trim() : String(existing.bio ?? ''),
      studentId
    );

    if (cleanStatus === 'inactive') {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(studentId);
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  logActivity({
    actorUserId: req.user!.id,
    actorRole: 'admin',
    action: 'student_updated',
    entityType: 'user',
    entityId: studentId,
    details: { status: cleanStatus, studentIdNumber: cleanStudentNo },
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true, message: 'Na-update ang account ng mag-aaral.' });
});

router.delete('/students/:id', (req: AuthRequest, res) => {
  const studentId = Number(req.params.id);
  const db = getDb();

  const existing = db
    .prepare("SELECT id, full_name FROM users WHERE id = ? AND role = 'student'")
    .get(studentId) as { id: number; full_name: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Hindi nahanap ang mag-aaral.' });
    return;
  }

  const audioKeys = db
    .prepare(
      `SELECT afr.storage_key
       FROM audio_file_references afr
       JOIN voice_responses vr ON vr.id = afr.response_id
       WHERE vr.student_user_id = ?`
    )
    .all(studentId) as Array<{ storage_key: string }>;

  db.prepare('DELETE FROM users WHERE id = ?').run(studentId);
  deleteAudioFilesFromDisk(audioKeys.map((k) => k.storage_key));

  logActivity({
    actorUserId: req.user!.id,
    actorRole: 'admin',
    action: 'student_deleted',
    entityType: 'user',
    entityId: studentId,
    details: { fullName: existing.full_name },
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true, message: 'Tuluyang nabura ang account ng mag-aaral.' });
});

router.post('/students/:id/assign-question', (req: AuthRequest, res) => {
  const studentId = Number(req.params.id);
  const questionId = Number(req.body?.questionId);
  const allowResubmit = Boolean(req.body?.allowResubmit);
  const db = getDb();

  const student = db
    .prepare("SELECT id, full_name FROM users WHERE id = ? AND role = 'student'")
    .get(studentId) as { id: number; full_name: string } | undefined;
  const question = db
    .prepare('SELECT id, title FROM questions WHERE id = ?')
    .get(questionId) as { id: number; title: string } | undefined;

  if (!student || !question) {
    res.status(404).json({ error: 'Hindi nahanap ang mag-aaral o tanong.' });
    return;
  }

  db.prepare(
    `INSERT INTO student_question_assignments
       (student_user_id, question_id, assignment_mode, status, allow_resubmit, assigned_by)
     VALUES (?, ?, 'manual', 'pending', ?, ?)
     ON CONFLICT(student_user_id, question_id) DO UPDATE SET
       assignment_mode = 'manual',
       status = CASE WHEN ? = 1 THEN 'pending' ELSE status END,
       allow_resubmit = ?,
       assigned_by = ?,
       assigned_at = datetime('now')`
  ).run(
    studentId,
    questionId,
    allowResubmit ? 1 : 0,
    req.user!.id,
    allowResubmit ? 1 : 0,
    allowResubmit ? 1 : 0,
    req.user!.id
  );

  createNotification({
    recipientUserId: studentId,
    type: 'question_assigned',
    title: 'Bagong Nakatalagang Tanong',
    message: `Itinalaga sa iyo ng Admin ang tanong na "${question.title}".`,
    relatedEntityType: 'question',
    relatedEntityId: questionId,
  });

  logActivity({
    actorUserId: req.user!.id,
    actorRole: 'admin',
    action: 'question_assigned_to_student',
    entityType: 'question',
    entityId: questionId,
    details: { studentId, allowResubmit },
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true, message: 'Matagumpay na naitalaga ang tanong sa mag-aaral.' });
});

// ========================
// QUESTION MANAGEMENT
// ========================
router.get('/categories', (_req, res) => {
  const db = getDb();
  const categories = db
    .prepare('SELECT id, name, slug, description, created_at FROM question_categories ORDER BY name ASC')
    .all();
  res.json({ categories });
});

router.post('/categories', (req: AuthRequest, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  if (!name) {
    res.status(400).json({ error: 'Ilagay ang pangalan ng kategorya.' });
    return;
  }
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const db = getDb();
  const existing = db
    .prepare('SELECT id FROM question_categories WHERE slug = ? OR lower(name) = lower(?)')
    .get(slug, name);
  if (existing) {
    res.status(409).json({ error: 'Mayroon nang ganitong kategorya.' });
    return;
  }

  const result = db
    .prepare('INSERT INTO question_categories (name, slug, description) VALUES (?, ?, ?)')
    .run(name, slug, description);

  logActivity({
    actorUserId: req.user!.id,
    actorRole: 'admin',
    action: 'category_created',
    entityType: 'category',
    entityId: Number(result.lastInsertRowid),
    details: { name },
    ipAddress: getClientIp(req),
  });

  res.status(201).json({
    category: { id: Number(result.lastInsertRowid), name, slug, description },
  });
});

router.get('/questions', (req, res) => {
  const db = getDb();
  const { search, categoryId, difficulty, status, published } = req.query;

  const rows = db
    .prepare(
      `SELECT
         q.id,
         q.title,
         q.content,
         q.category_id,
         qc.name AS category_name,
         q.difficulty,
         q.status,
         q.is_published,
         q.prep_seconds,
         q.created_at,
         q.updated_at,
         (SELECT COUNT(*) FROM voice_responses vr WHERE vr.question_id = q.id) AS response_count,
         (SELECT COUNT(DISTINCT vr.student_user_id) FROM voice_responses vr WHERE vr.question_id = q.id) AS unique_students_count
       FROM questions q
       JOIN question_categories qc ON qc.id = q.category_id
       ORDER BY q.created_at DESC, q.id DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const filtered = rows.filter((q) => {
    if (categoryId && String(q.category_id) !== String(categoryId)) return false;
    if (difficulty && String(q.difficulty) !== String(difficulty)) return false;
    if (status && String(q.status) !== String(status)) return false;
    if (published === 'true' && Number(q.is_published) !== 1) return false;
    if (published === 'false' && Number(q.is_published) !== 0) return false;
    if (typeof search === 'string' && search.trim()) {
      const term = search.trim().toLowerCase();
      const hay = `${q.title} ${q.content} ${q.category_name}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });

  res.json({ questions: filtered });
});

router.get('/questions/:id', (req, res) => {
  const questionId = Number(req.params.id);
  const db = getDb();

  const question = db
    .prepare(
      `SELECT
         q.*,
         qc.name AS category_name
       FROM questions q
       JOIN question_categories qc ON qc.id = q.category_id
       WHERE q.id = ?`
    )
    .get(questionId);

  if (!question) {
    res.status(404).json({ error: 'Hindi nahanap ang tanong.' });
    return;
  }

  const responses = db
    .prepare(
      `SELECT
         vr.id,
         vr.student_user_id,
         vr.duration_seconds,
         vr.status,
         vr.submitted_at,
         u.full_name AS student_name,
         u.email AS student_email,
         sp.student_id_number,
         t.final_transcript,
         t.word_count,
         e.score,
         e.rating_label,
         e.status AS evaluation_status
       FROM voice_responses vr
       JOIN users u ON u.id = vr.student_user_id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN transcriptions t ON t.response_id = vr.id
       LEFT JOIN evaluations e ON e.response_id = vr.id
       WHERE vr.question_id = ?
       ORDER BY vr.submitted_at DESC`
    )
    .all(questionId);

  res.json({ question, responses });
});

router.post('/questions', (req: AuthRequest, res) => {
  const { title, content, categoryId, difficulty, status, isPublished, prepSeconds } = req.body ?? {};
  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  const cleanContent = typeof content === 'string' ? content.trim() : '';
  const catId = Number(categoryId);
  const cleanDifficulty =
    difficulty === 'Easy' || difficulty === 'Intermediate' || difficulty === 'Advanced'
      ? difficulty
      : 'Intermediate';
  const cleanStatus =
    status === 'active' || status === 'inactive' || status === 'archived' ? status : 'active';
  const pub = isPublished === false ? 0 : 1;
  const prep = Math.max(0, Math.min(180, Number(prepSeconds ?? 15) || 15));

  if (!cleanTitle || !cleanContent || !Number.isInteger(catId)) {
    res.status(400).json({ error: 'Kinakailangan ang pamagat, tanong, at kategorya.' });
    return;
  }

  const db = getDb();
  const catExists = db.prepare('SELECT id FROM question_categories WHERE id = ?').get(catId);
  if (!catExists) {
    res.status(400).json({ error: 'Hindi wastong kategorya.' });
    return;
  }

  const result = db
    .prepare(
      `INSERT INTO questions (title, content, category_id, difficulty, status, is_published, prep_seconds, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(cleanTitle, cleanContent, catId, cleanDifficulty, cleanStatus, pub, prep, req.user!.id);

  const newId = Number(result.lastInsertRowid);
  logActivity({
    actorUserId: req.user!.id,
    actorRole: 'admin',
    action: 'question_created',
    entityType: 'question',
    entityId: newId,
    details: { title: cleanTitle, difficulty: cleanDifficulty, status: cleanStatus, isPublished: pub === 1 },
    ipAddress: getClientIp(req),
  });

  const created = db
    .prepare(
      `SELECT q.*, qc.name AS category_name
       FROM questions q
       JOIN question_categories qc ON qc.id = q.category_id
       WHERE q.id = ?`
    )
    .get(newId);

  res.status(201).json({ question: created });
});

router.patch('/questions/:id', (req: AuthRequest, res) => {
  const questionId = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM questions WHERE id = ?').get(questionId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Hindi nahanap ang tanong.' });
    return;
  }

  const { title, content, categoryId, difficulty, status, isPublished, prepSeconds } = req.body ?? {};
  const cleanTitle = typeof title === 'string' ? title.trim() : String(existing.title);
  const cleanContent = typeof content === 'string' ? content.trim() : String(existing.content);
  const catId = categoryId !== undefined ? Number(categoryId) : Number(existing.category_id);
  const cleanDifficulty =
    difficulty === 'Easy' || difficulty === 'Intermediate' || difficulty === 'Advanced'
      ? difficulty
      : String(existing.difficulty);
  const cleanStatus =
    status === 'active' || status === 'inactive' || status === 'archived'
      ? status
      : String(existing.status);
  const pub =
    typeof isPublished === 'boolean' ? (isPublished ? 1 : 0) : Number(existing.is_published);
  const prep =
    prepSeconds !== undefined
      ? Math.max(0, Math.min(180, Number(prepSeconds) || 0))
      : Number(existing.prep_seconds);

  if (!cleanTitle || !cleanContent) {
    res.status(400).json({ error: 'Hindi maaaring walang laman ang pamagat o tanong.' });
    return;
  }

  db.prepare(
    `UPDATE questions
     SET title = ?, content = ?, category_id = ?, difficulty = ?, status = ?, is_published = ?, prep_seconds = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(cleanTitle, cleanContent, catId, cleanDifficulty, cleanStatus, pub, prep, questionId);

  logActivity({
    actorUserId: req.user!.id,
    actorRole: 'admin',
    action: 'question_updated',
    entityType: 'question',
    entityId: questionId,
    details: { status: cleanStatus, isPublished: pub === 1 },
    ipAddress: getClientIp(req),
  });

  const updated = db
    .prepare(
      `SELECT q.*, qc.name AS category_name
       FROM questions q
       JOIN question_categories qc ON qc.id = q.category_id
       WHERE q.id = ?`
    )
    .get(questionId);

  res.json({ question: updated });
});

router.delete('/questions/:id', (req: AuthRequest, res) => {
  const questionId = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT id, title FROM questions WHERE id = ?').get(questionId) as
    | { id: number; title: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Hindi nahanap ang tanong.' });
    return;
  }

  const audioKeys = db
    .prepare(
      `SELECT afr.storage_key
       FROM audio_file_references afr
       JOIN voice_responses vr ON vr.id = afr.response_id
       WHERE vr.question_id = ?`
    )
    .all(questionId) as Array<{ storage_key: string }>;

  db.prepare('DELETE FROM questions WHERE id = ?').run(questionId);
  deleteAudioFilesFromDisk(audioKeys.map((k) => k.storage_key));

  logActivity({
    actorUserId: req.user!.id,
    actorRole: 'admin',
    action: 'question_deleted',
    entityType: 'question',
    entityId: questionId,
    details: { title: existing.title },
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true, message: 'Nabura na ang tanong.' });
});

router.post('/questions/:id/assign', (req: AuthRequest, res) => {
  const questionId = Number(req.params.id);
  const { studentIds, assignAllActive, allowResubmit } = req.body ?? {};
  const db = getDb();

  const question = db
    .prepare('SELECT id, title FROM questions WHERE id = ?')
    .get(questionId) as { id: number; title: string } | undefined;
  if (!question) {
    res.status(404).json({ error: 'Hindi nahanap ang tanong.' });
    return;
  }

  let targetStudentIds: number[] = [];
  if (assignAllActive) {
    const activeStudents = db
      .prepare("SELECT id FROM users WHERE role = 'student' AND status = 'active'")
      .all() as Array<{ id: number }>;
    targetStudentIds = activeStudents.map((s) => Number(s.id));
  } else if (Array.isArray(studentIds)) {
    targetStudentIds = studentIds.map((id) => Number(id)).filter((n) => Number.isInteger(n) && n > 0);
  }

  if (targetStudentIds.length === 0) {
    res.status(400).json({ error: 'Pumili ng kahit isang aktibong mag-aaral.' });
    return;
  }

  const stmt = db.prepare(
    `INSERT INTO student_question_assignments
       (student_user_id, question_id, assignment_mode, status, allow_resubmit, assigned_by)
     VALUES (?, ?, 'manual', 'pending', ?, ?)
     ON CONFLICT(student_user_id, question_id) DO UPDATE SET
       assignment_mode = 'manual',
       status = CASE WHEN ? = 1 THEN 'pending' ELSE status END,
       allow_resubmit = ?,
       assigned_by = ?,
       assigned_at = datetime('now')`
  );

  const resubmitFlag = allowResubmit ? 1 : 0;
  for (const sid of targetStudentIds) {
    stmt.run(sid, questionId, resubmitFlag, req.user!.id, resubmitFlag, resubmitFlag, req.user!.id);
    createNotification({
      recipientUserId: sid,
      type: 'question_assigned',
      title: 'Bagong Tanong para sa Pagsasalita',
      message: `Itinalaga sa iyo ang tanong na "${question.title}".`,
      relatedEntityType: 'question',
      relatedEntityId: questionId,
    });
  }

  logActivity({
    actorUserId: req.user!.id,
    actorRole: 'admin',
    action: 'question_assigned_bulk',
    entityType: 'question',
    entityId: questionId,
    details: { studentCount: targetStudentIds.length, allowResubmit: Boolean(allowResubmit) },
    ipAddress: getClientIp(req),
  });

  res.json({
    ok: true,
    assignedCount: targetStudentIds.length,
    message: `Matagumpay na naitalaga ang tanong sa ${targetStudentIds.length} mag-aaral.`,
  });
});

// ========================
// STUDENT RESPONSES & EVALUATION
// ========================
router.get('/responses', (req, res) => {
  const db = getDb();
  const { search, studentUserId, questionId, categoryId, status, dateFrom, dateTo } = req.query;

  const rows = db
    .prepare(
      `SELECT
         vr.id,
         vr.student_user_id,
         vr.question_id,
         vr.attempt_number,
         vr.duration_seconds,
         vr.status,
         vr.submitted_at,
         u.full_name AS student_name,
         u.email AS student_email,
         u.username AS student_username,
         sp.student_id_number,
         q.title AS question_title,
         q.content AS question_content,
         q.difficulty,
         q.category_id,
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
         e.status AS evaluation_status,
         e.evaluated_at,
         af.feedback_text
       FROM voice_responses vr
       JOIN users u ON u.id = vr.student_user_id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       JOIN questions q ON q.id = vr.question_id
       JOIN question_categories qc ON qc.id = q.category_id
       LEFT JOIN audio_file_references afr ON afr.response_id = vr.id
       LEFT JOIN transcriptions t ON t.response_id = vr.id
       LEFT JOIN evaluations e ON e.response_id = vr.id
       LEFT JOIN admin_feedback af ON af.response_id = vr.id
       ORDER BY vr.submitted_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const filtered = rows.filter((r) => {
    if (studentUserId && String(r.student_user_id) !== String(studentUserId)) return false;
    if (questionId && String(r.question_id) !== String(questionId)) return false;
    if (categoryId && String(r.category_id) !== String(categoryId)) return false;
    if (status && String(r.status) !== String(status)) return false;
    if (typeof dateFrom === 'string' && dateFrom && String(r.submitted_at).slice(0, 10) < dateFrom) {
      return false;
    }
    if (typeof dateTo === 'string' && dateTo && String(r.submitted_at).slice(0, 10) > dateTo) {
      return false;
    }
    if (typeof search === 'string' && search.trim()) {
      const term = search.trim().toLowerCase();
      const hay = `${r.student_name} ${r.student_id_number} ${r.student_email} ${r.question_title} ${r.question_content} ${r.final_transcript}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });

  res.json({ responses: filtered });
});

router.get('/responses/:id', (req, res) => {
  const responseId = Number(req.params.id);
  const db = getDb();
  const settings = getSystemSettings();

  const response = db
    .prepare(
      `SELECT
         vr.id,
         vr.student_user_id,
         vr.question_id,
         vr.assignment_id,
         vr.attempt_number,
         vr.duration_seconds,
         vr.status,
         vr.submitted_at,
         u.full_name AS student_name,
         u.email AS student_email,
         u.username AS student_username,
         sp.student_id_number,
         sp.grade_level,
         sp.section,
         q.title AS question_title,
         q.content AS question_content,
         q.difficulty,
         qc.name AS category_name,
         afr.original_filename,
         afr.mime_type,
         afr.file_size_bytes,
         t.raw_transcript,
         t.final_transcript,
         t.language_code,
         t.recognition_method,
         t.word_count,
         t.was_edited,
         e.id AS evaluation_id,
         e.score,
         e.rating_label,
         e.criteria_scores_json,
         e.status AS evaluation_status,
         e.evaluated_at,
         af.feedback_text,
         COALESCE(sqa.allow_resubmit, 0) AS allow_resubmit
       FROM voice_responses vr
       JOIN users u ON u.id = vr.student_user_id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       JOIN questions q ON q.id = vr.question_id
       JOIN question_categories qc ON qc.id = q.category_id
       LEFT JOIN audio_file_references afr ON afr.response_id = vr.id
       LEFT JOIN transcriptions t ON t.response_id = vr.id
       LEFT JOIN evaluations e ON e.response_id = vr.id
       LEFT JOIN admin_feedback af ON af.response_id = vr.id
       LEFT JOIN student_question_assignments sqa ON sqa.id = vr.assignment_id
       WHERE vr.id = ?`
    )
    .get(responseId);

  if (!response) {
    res.status(404).json({ error: 'Hindi nahanap ang tugon ng mag-aaral.' });
    return;
  }

  const nextPending = db
    .prepare(
      `SELECT id FROM voice_responses
       WHERE status = 'pending_review' AND id != ?
       ORDER BY submitted_at ASC LIMIT 1`
    )
    .get(responseId) as { id: number } | undefined;

  res.json({
    response,
    evaluationCriteria: settings.evaluation_criteria,
    nextPendingId: nextPending?.id ?? null,
  });
});

router.put('/responses/:id/evaluate', (req: AuthRequest, res) => {
  const responseId = Number(req.params.id);
  const { score, criteriaScores, ratingLabel, status, feedbackText, allowResubmit } = req.body ?? {};

  const db = getDb();
  const existing = db
    .prepare(
      `SELECT vr.id, vr.student_user_id, vr.assignment_id, q.title AS question_title
       FROM voice_responses vr
       JOIN questions q ON q.id = vr.question_id
       WHERE vr.id = ?`
    )
    .get(responseId) as
    | { id: number; student_user_id: number; assignment_id: number | null; question_title: string }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Hindi nahanap ang tugon.' });
    return;
  }

  const evalStatus =
    status === 'evaluated' || status === 'needs_revision' || status === 'pending'
      ? status
      : 'evaluated';
  const responseStatus =
    evalStatus === 'evaluated'
      ? 'evaluated'
      : evalStatus === 'needs_revision'
        ? 'needs_revision'
        : 'pending_review';

  const numericScore =
    score !== null && score !== undefined && score !== ''
      ? Math.max(0, Math.min(100, Number(score)))
      : null;

  let derivedRating = typeof ratingLabel === 'string' ? ratingLabel.trim() : '';
  if (!derivedRating && numericScore !== null) {
    if (numericScore >= 90) derivedRating = 'Napakahusay';
    else if (numericScore >= 75) derivedRating = 'Mahusay';
    else if (numericScore >= 60) derivedRating = 'Katamtaman';
    else derivedRating = 'Kailangan ng Pagsasanay';
  }

  const criteriaJson = JSON.stringify(
    criteriaScores && typeof criteriaScores === 'object' ? criteriaScores : {}
  );
  const cleanFeedback = typeof feedbackText === 'string' ? feedbackText.trim() : '';

  db.exec('BEGIN');
  try {
    db.prepare('UPDATE voice_responses SET status = ? WHERE id = ?').run(responseStatus, responseId);

    db.prepare(
      `INSERT INTO evaluations (response_id, evaluator_user_id, score, rating_label, criteria_scores_json, status, evaluated_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
       ON CONFLICT(response_id) DO UPDATE SET
         evaluator_user_id = ?,
         score = ?,
         rating_label = ?,
         criteria_scores_json = ?,
         status = ?,
         evaluated_at = datetime('now'),
         updated_at = datetime('now')`
    ).run(
      responseId,
      req.user!.id,
      numericScore,
      derivedRating,
      criteriaJson,
      evalStatus,
      req.user!.id,
      numericScore,
      derivedRating,
      criteriaJson,
      evalStatus
    );

    const evalRow = db
      .prepare('SELECT id FROM evaluations WHERE response_id = ?')
      .get(responseId) as { id: number };

    db.prepare(
      `INSERT INTO admin_feedback (evaluation_id, response_id, author_user_id, feedback_text, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(response_id) DO UPDATE SET
         evaluation_id = ?,
         author_user_id = ?,
         feedback_text = ?,
         updated_at = datetime('now')`
    ).run(
      evalRow.id,
      responseId,
      req.user!.id,
      cleanFeedback,
      evalRow.id,
      req.user!.id,
      cleanFeedback
    );

    if (existing.assignment_id) {
      db.prepare('UPDATE student_question_assignments SET allow_resubmit = ? WHERE id = ?').run(
        allowResubmit ? 1 : 0,
        existing.assignment_id
      );
    }

    // Mark admin notifications referencing this response as read
    db.prepare(
      `UPDATE notifications SET is_read = 1
       WHERE recipient_user_id = ? AND related_entity_type = 'response' AND related_entity_id = ?`
    ).run(req.user!.id, responseId);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  createNotification({
    recipientUserId: existing.student_user_id,
    type: 'evaluation_completed',
    title: 'Nasuri na ang Iyong Sagot',
    message: `Nasuri na ng Admin ang iyong tugon sa "${existing.question_title}"${
      numericScore !== null ? ` (Marka: ${numericScore}/100)` : ''
    }.`,
    relatedEntityType: 'response',
    relatedEntityId: responseId,
  });

  logActivity({
    actorUserId: req.user!.id,
    actorRole: 'admin',
    action: 'response_evaluated',
    entityType: 'voice_response',
    entityId: responseId,
    details: { score: numericScore, status: evalStatus, allowResubmit: Boolean(allowResubmit) },
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true, message: 'Matagumpay na na-save ang pagsusuri at puna!' });
});

// ========================
// NOTIFICATIONS & LOGS
// ========================
router.get('/notifications', (req: AuthRequest, res) => {
  const db = getDb();
  const onlyUnread = req.query.unread === 'true';
  const sql = onlyUnread
    ? `SELECT * FROM notifications WHERE recipient_user_id = ? AND is_read = 0 ORDER BY created_at DESC LIMIT 100`
    : `SELECT * FROM notifications WHERE recipient_user_id = ? ORDER BY created_at DESC LIMIT 100`;
  const notifications = db.prepare(sql).all(req.user!.id);
  const unreadCount = Number(
    (
      db
        .prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE recipient_user_id = ? AND is_read = 0')
        .get(req.user!.id) as { cnt: number }
    ).cnt
  );
  res.json({ notifications, unreadCount });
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

router.get('/logs', (req, res) => {
  const db = getDb();
  const { role, action, q } = req.query;
  const rows = db
    .prepare(
      `SELECT
         al.id,
         al.actor_user_id,
         al.actor_role,
         al.action,
         al.entity_type,
         al.entity_id,
         al.details_json,
         al.ip_address,
         al.created_at,
         u.full_name AS actor_name,
         u.username AS actor_username
       FROM activity_logs al
       LEFT JOIN users u ON u.id = al.actor_user_id
       ORDER BY al.created_at DESC, al.id DESC
       LIMIT 200`
    )
    .all() as Array<Record<string, unknown>>;

  const filtered = rows.filter((r) => {
    if (role && r.actor_role !== role) return false;
    if (action && r.action !== action) return false;
    if (typeof q === 'string' && q.trim()) {
      const term = q.trim().toLowerCase();
      const hay = `${r.actor_name ?? ''} ${r.action} ${r.entity_type} ${r.details_json}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });

  res.json({ logs: filtered });
});

// ========================
// SETTINGS
// ========================
router.get('/settings', (_req, res) => {
  res.json({ settings: getSystemSettings() });
});

router.put('/settings', (req: AuthRequest, res) => {
  const {
    questionAssignmentMode,
    defaultPrepSeconds,
    allowTranscriptEditBeforeSubmit,
    evaluationCriteria,
  } = req.body ?? {};
  const db = getDb();

  const upsert = db.prepare(
    `INSERT INTO system_settings (key, value_json, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value_json = ?, updated_at = datetime('now')`
  );

  if (questionAssignmentMode === 'random' || questionAssignmentMode === 'manual') {
    const json = JSON.stringify(questionAssignmentMode);
    upsert.run('question_assignment_mode', json, json);
  }
  if (defaultPrepSeconds !== undefined) {
    const val = Math.max(0, Math.min(180, Number(defaultPrepSeconds) || 0));
    const json = JSON.stringify(val);
    upsert.run('default_prep_seconds', json, json);
  }
  if (typeof allowTranscriptEditBeforeSubmit === 'boolean') {
    const json = JSON.stringify(allowTranscriptEditBeforeSubmit);
    upsert.run('allow_transcript_edit_before_submit', json, json);
  }
  if (Array.isArray(evaluationCriteria) && evaluationCriteria.length > 0) {
    const sanitized: EvaluationCriterion[] = evaluationCriteria
      .map((c: Partial<EvaluationCriterion>, idx: number) => ({
        key:
          typeof c.key === 'string' && c.key.trim()
            ? c.key.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_')
            : `criterion_${idx + 1}`,
        label: typeof c.label === 'string' ? c.label.trim() : `Pamantayan ${idx + 1}`,
        description: typeof c.description === 'string' ? c.description.trim() : '',
        maxScore: Math.max(1, Math.min(100, Number(c.maxScore) || 25)),
      }))
      .filter((c) => c.label.length > 0);

    if (sanitized.length > 0) {
      const json = JSON.stringify(sanitized);
      upsert.run('evaluation_criteria', json, json);
    }
  }

  logActivity({
    actorUserId: req.user!.id,
    actorRole: 'admin',
    action: 'settings_updated',
    entityType: 'system_settings',
    details: { questionAssignmentMode, defaultPrepSeconds, allowTranscriptEditBeforeSubmit },
    ipAddress: getClientIp(req),
  });

  res.json({ settings: getSystemSettings(), message: 'Na-save ang mga setting ng sistema.' });
});

router.post('/change-password', (req: AuthRequest, res) => {
  const { currentPassword, newPassword, confirmPassword } = req.body ?? {};
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || typeof confirmPassword !== 'string') {
    res.status(400).json({ error: 'Pakipunan ang lahat ng field.' });
    return;
  }

  const db = getDb();
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as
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
    req.user!.id
  );

  logActivity({
    actorUserId: req.user!.id,
    actorRole: 'admin',
    action: 'admin_password_changed',
    entityType: 'user',
    entityId: req.user!.id,
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true, message: 'Matagumpay na napalitan ang Admin password.' });
});

export default router;
