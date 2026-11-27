import crypto from 'node:crypto';
import { Router } from 'express';
import {
  clearSessionCookie,
  createSessionForUser,
  getClientIp,
  hashPassword,
  hashToken,
  logActivity,
  notifyAllAdmins,
  requireAuth,
  resolveAuthenticatedUser,
  setSessionCookie,
  validatePasswordStrength,
  verifyPassword,
  type AuthRequest,
} from '../auth.js';
import { getDb } from '../db.js';
import { getSystemSettings } from '../seed.js';

const router = Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,32}$/;

router.get('/me', (req, res) => {
  const { user } = resolveAuthenticatedUser(req);
  const settings = getSystemSettings();
  res.json({
    user,
    publicSettings: {
      questionAssignmentMode: settings.question_assignment_mode,
      defaultPrepSeconds: settings.default_prep_seconds,
      allowTranscriptEditBeforeSubmit: settings.allow_transcript_edit_before_submit,
    },
  });
});

router.post('/register', (req, res) => {
  const {
    fullName,
    studentId,
    email,
    username,
    password,
    confirmPassword,
    gradeLevel,
    section,
  } = req.body ?? {};

  const cleanName = typeof fullName === 'string' ? fullName.trim() : '';
  const cleanStudentId = typeof studentId === 'string' ? studentId.trim().toUpperCase() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanUsername = typeof username === 'string' ? username.trim().toLowerCase() : '';
  const cleanPassword = typeof password === 'string' ? password : '';
  const cleanConfirm = typeof confirmPassword === 'string' ? confirmPassword : '';
  const cleanGrade = typeof gradeLevel === 'string' ? gradeLevel.trim() : '';
  const cleanSection = typeof section === 'string' ? section.trim() : '';

  if (!cleanName || !cleanStudentId || !cleanEmail || !cleanUsername || !cleanPassword || !cleanConfirm) {
    res.status(400).json({ error: 'Pakipunan ang lahat ng kinakailangang impormasyon.' });
    return;
  }
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Ang buong pangalan ay dapat may hindi bababa sa 2 letra.' });
    return;
  }
  if (!EMAIL_REGEX.test(cleanEmail)) {
    res.status(400).json({ error: 'Maglagay ng wastong email address.' });
    return;
  }
  if (!USERNAME_REGEX.test(cleanUsername)) {
    res.status(400).json({
      error: 'Ang username ay dapat 3–32 karakter at gumamit lamang ng letra, numero, tuldok, o gitling.',
    });
    return;
  }
  const passwordErr = validatePasswordStrength(cleanPassword);
  if (passwordErr) {
    res.status(400).json({ error: passwordErr });
    return;
  }
  if (cleanPassword !== cleanConfirm) {
    res.status(400).json({ error: 'Hindi magkatugma ang password at kumpirmasyon.' });
    return;
  }

  const db = getDb();
  const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existingEmail) {
    res.status(409).json({ error: 'Ginagamit na ang email address na ito.' });
    return;
  }
  const existingUsername = db.prepare('SELECT id FROM users WHERE username = ?').get(cleanUsername);
  if (existingUsername) {
    res.status(409).json({ error: 'Ginagamit na ang username na ito.' });
    return;
  }
  const existingStudentId = db
    .prepare('SELECT id FROM student_profiles WHERE student_id_number = ?')
    .get(cleanStudentId);
  if (existingStudentId) {
    res.status(409).json({ error: 'May nakarehistro nang account gamit ang Student ID na ito.' });
    return;
  }

  const passwordHash = hashPassword(cleanPassword);
  let createdUserId = 0;

  db.exec('BEGIN');
  try {
    const userResult = db
      .prepare(
        `INSERT INTO users (email, username, password_hash, role, full_name, status, last_login_at)
         VALUES (?, ?, ?, 'student', ?, 'active', datetime('now'))`
      )
      .run(cleanEmail, cleanUsername, passwordHash, cleanName);

    createdUserId = Number(userResult.lastInsertRowid);

    db.prepare(
      `INSERT INTO student_profiles (user_id, student_id_number, grade_level, section, avatar_color)
       VALUES (?, ?, ?, ?, '#2563EB')`
    ).run(createdUserId, cleanStudentId, cleanGrade, cleanSection);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const { rawToken, maxAgeMs } = createSessionForUser(createdUserId, true);
  setSessionCookie(req, res, rawToken, true, maxAgeMs);

  notifyAllAdmins({
    type: 'new_student',
    title: 'Bagong Rehistradong Mag-aaral',
    message: `${cleanName} (${cleanStudentId}) ay matagumpay na nagparehistro sa Bidang-Dila.`,
    relatedEntityType: 'student',
    relatedEntityId: createdUserId,
  });

  logActivity({
    actorUserId: createdUserId,
    actorRole: 'student',
    action: 'student_registered',
    entityType: 'user',
    entityId: createdUserId,
    details: { studentIdNumber: cleanStudentId, username: cleanUsername },
    ipAddress: getClientIp(req),
  });

  const user = {
    id: createdUserId,
    email: cleanEmail,
    username: cleanUsername,
    role: 'student' as const,
    fullName: cleanName,
    status: 'active' as const,
    studentIdNumber: cleanStudentId,
    gradeLevel: cleanGrade,
    section: cleanSection,
    bio: '',
    avatarColor: '#2563EB',
    createdAt: new Date().toISOString(),
  };

  res.status(201).json({ user });
});

router.post('/login', (req, res) => {
  const { identifier, password, rememberMe } = req.body ?? {};
  const cleanIdentifier = typeof identifier === 'string' ? identifier.trim().toLowerCase() : '';
  const cleanPassword = typeof password === 'string' ? password : '';

  if (!cleanIdentifier || !cleanPassword) {
    res.status(400).json({ error: 'Ilagay ang iyong email o username at password.' });
    return;
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT
        u.id,
        u.email,
        u.username,
        u.password_hash,
        u.role,
        u.full_name,
        u.status,
        u.created_at,
        sp.student_id_number,
        sp.grade_level,
        sp.section,
        sp.bio,
        sp.avatar_color
      FROM users u
      LEFT JOIN student_profiles sp ON sp.user_id = u.id
      WHERE u.email = ? OR u.username = ?
      LIMIT 1`
    )
    .get(cleanIdentifier, cleanIdentifier) as Record<string, unknown> | undefined;

  if (!row || !verifyPassword(cleanPassword, String(row.password_hash))) {
    res.status(401).json({ error: 'Maling email/username o password.' });
    return;
  }

  if (row.status !== 'active') {
    res.status(403).json({
      error: 'Ang iyong account ay kasalukuyang hindi aktibo. Makipag-ugnayan sa iyong Admin.',
    });
    return;
  }

  const userId = Number(row.id);
  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(userId);

  const remember = Boolean(rememberMe);
  const { rawToken, maxAgeMs } = createSessionForUser(userId, remember);
  setSessionCookie(req, res, rawToken, remember, maxAgeMs);

  logActivity({
    actorUserId: userId,
    actorRole: String(row.role),
    action: 'user_login',
    entityType: 'user',
    entityId: userId,
    details: { rememberMe: remember },
    ipAddress: getClientIp(req),
  });

  res.json({
    user: {
      id: userId,
      email: String(row.email),
      username: String(row.username),
      role: row.role as 'admin' | 'student',
      fullName: String(row.full_name),
      status: row.status as 'active' | 'inactive',
      studentIdNumber: row.student_id_number ? String(row.student_id_number) : null,
      gradeLevel: row.grade_level ? String(row.grade_level) : null,
      section: row.section ? String(row.section) : null,
      bio: row.bio ? String(row.bio) : null,
      avatarColor: row.avatar_color ? String(row.avatar_color) : null,
      createdAt: String(row.created_at),
    },
  });
});

router.post('/logout', requireAuth, (req: AuthRequest, res) => {
  const db = getDb();
  if (req.sessionId) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(req.sessionId);
  }
  if (req.user) {
    logActivity({
      actorUserId: req.user.id,
      actorRole: req.user.role,
      action: 'user_logout',
      entityType: 'user',
      entityId: req.user.id,
      ipAddress: getClientIp(req),
    });
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.post('/forgot-password', (req, res) => {
  const { identifier } = req.body ?? {};
  const cleanIdentifier = typeof identifier === 'string' ? identifier.trim().toLowerCase() : '';
  if (!cleanIdentifier) {
    res.status(400).json({ error: 'Ilagay ang iyong email address o username.' });
    return;
  }

  const db = getDb();
  const user = db
    .prepare('SELECT id, email, role, status FROM users WHERE email = ? OR username = ? LIMIT 1')
    .get(cleanIdentifier, cleanIdentifier) as
    | { id: number; email: string; role: string; status: string }
    | undefined;

  let devResetUrl: string | undefined;

  if (user && user.status === 'active') {
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ? AND used_at IS NULL').run(
      Number(user.id)
    );
    db.prepare(
      'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)'
    ).run(Number(user.id), tokenHash, expiresAt);

    logActivity({
      actorUserId: Number(user.id),
      actorRole: user.role,
      action: 'password_reset_requested',
      entityType: 'user',
      entityId: Number(user.id),
      ipAddress: getClientIp(req),
    });

    if (process.env.NODE_ENV !== 'production') {
      devResetUrl = `/reset-password?token=${rawToken}`;
    }
  }

  res.json({
    message:
      'Kung may nakarehistrong aktibong account na tumutugma sa impormasyong iyan, nakagawa na ng tagubilin para sa pag-reset ng password.',
    ...(devResetUrl ? { devResetUrl } : {}),
  });
});

router.post('/reset-password', (req, res) => {
  const { token, password, confirmPassword } = req.body ?? {};
  const rawToken = typeof token === 'string' ? token.trim() : '';
  const newPassword = typeof password === 'string' ? password : '';
  const confirm = typeof confirmPassword === 'string' ? confirmPassword : '';

  if (!rawToken || !newPassword || !confirm) {
    res.status(400).json({ error: 'Pakipunan ang lahat ng kinakailangang field.' });
    return;
  }
  const strengthErr = validatePasswordStrength(newPassword);
  if (strengthErr) {
    res.status(400).json({ error: strengthErr });
    return;
  }
  if (newPassword !== confirm) {
    res.status(400).json({ error: 'Hindi magkatugma ang password at kumpirmasyon.' });
    return;
  }

  const db = getDb();
  const tokenHash = hashToken(rawToken);
  const resetRow = db
    .prepare(
      `SELECT prt.id, prt.user_id, prt.expires_at, prt.used_at, u.role
       FROM password_reset_tokens prt
       JOIN users u ON u.id = prt.user_id
       WHERE prt.token_hash = ?`
    )
    .get(tokenHash) as
    | { id: number; user_id: number; expires_at: string; used_at: string | null; role: string }
    | undefined;

  if (!resetRow || resetRow.used_at || new Date(resetRow.expires_at).getTime() <= Date.now()) {
    res.status(400).json({ error: 'Hindi wasto o paso na ang reset token.' });
    return;
  }

  const passwordHash = hashPassword(newPassword);
  db.exec('BEGIN');
  try {
    db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
      passwordHash,
      Number(resetRow.user_id)
    );
    db.prepare("UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ?").run(
      Number(resetRow.id)
    );
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(Number(resetRow.user_id));
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  logActivity({
    actorUserId: Number(resetRow.user_id),
    actorRole: resetRow.role,
    action: 'password_reset_completed',
    entityType: 'user',
    entityId: Number(resetRow.user_id),
    ipAddress: getClientIp(req),
  });

  res.json({ message: 'Matagumpay na napalitan ang iyong password. Maaari ka nang mag-login.' });
});

export default router;
