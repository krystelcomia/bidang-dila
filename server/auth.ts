import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from './db.js';
import type { AuthenticatedUser } from './types.js';

export const SESSION_COOKIE_NAME = 'bd_session';

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
  sessionId?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, original);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

export async function createSessionForUser(
  userId: number,
  rememberMe: boolean
): Promise<{ rawToken: string; maxAgeMs: number }> {
  const db = await getDb();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const sessionHash = hashToken(rawToken);
  const ttlMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();

  await db.run(
    'INSERT INTO sessions (id, user_id, remember_me, expires_at) VALUES (?, ?, ?, ?)',
    sessionHash,
    userId,
    rememberMe ? 1 : 0,
    expiresAt
  );

  return { rawToken, maxAgeMs: ttlMs };
}

export function setSessionCookie(
  req: Request,
  res: Response,
  rawToken: string,
  rememberMe: boolean,
  maxAgeMs: number
): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
    ...(rememberMe ? { maxAge: maxAgeMs } : {}),
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
}

export async function resolveAuthenticatedUser(req: Request): Promise<{
  user: AuthenticatedUser | null;
  sessionId: string | null;
}> {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    return { user: null, sessionId: null };
  }

  const sessionHash = hashToken(rawToken);
  const db = await getDb();
  const row = await db.get<Record<string, unknown>>(
    `SELECT
      s.id AS session_id,
      s.expires_at,
      u.id,
      u.email,
      u.username,
      u.role,
      u.full_name,
      u.status,
      u.created_at,
      sp.student_id_number,
      sp.grade_level,
      sp.section,
      sp.bio,
      sp.avatar_color
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    LEFT JOIN student_profiles sp ON sp.user_id = u.id
    WHERE s.id = ?`,
    sessionHash
  );

  if (!row) {
    return { user: null, sessionId: null };
  }

  const expiresAt = String(row.expires_at);
  if (new Date(expiresAt).getTime() <= Date.now() || row.status !== 'active') {
    await db.run('DELETE FROM sessions WHERE id = ?', sessionHash);
    return { user: null, sessionId: null };
  }

  return {
    sessionId: sessionHash,
    user: {
      id: Number(row.id),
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
  };
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const { user, sessionId } = await resolveAuthenticatedUser(req);
  if (!user || !sessionId) {
    res.status(401).json({ error: 'Hindi awtorisado. Mangyaring mag-login muna.' });
    return;
  }
  req.user = user;
  req.sessionId = sessionId;
  next();
}

export async function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  await requireAuth(req, res, () => {
    if (req.user?.role !== 'admin') {
      res.status(403).json({ error: 'Para lamang sa Admin ang pahinang ito.' });
      return;
    }
    next();
  });
}

export async function requireStudent(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  await requireAuth(req, res, () => {
    if (req.user?.role !== 'student') {
      res.status(403).json({ error: 'Para lamang sa Mag-aaral ang pahinang ito.' });
      return;
    }
    next();
  });
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '';
}

export async function logActivity(params: {
  actorUserId: number | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: number | null;
  details?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  const db = await getDb();
  await db.run(
    `INSERT INTO activity_logs (actor_user_id, actor_role, action, entity_type, entity_id, details_json, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    params.actorUserId,
    params.actorRole,
    params.action,
    params.entityType,
    params.entityId ?? null,
    JSON.stringify(params.details ?? {}),
    params.ipAddress ?? ''
  );
}

export async function createNotification(params: {
  recipientUserId: number;
  type: string;
  title: string;
  message: string;
  relatedEntityType?: string | null;
  relatedEntityId?: number | null;
}): Promise<void> {
  const db = await getDb();
  await db.run(
    `INSERT INTO notifications (recipient_user_id, type, title, message, related_entity_type, related_entity_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    params.recipientUserId,
    params.type,
    params.title,
    params.message,
    params.relatedEntityType ?? null,
    params.relatedEntityId ?? null
  );
}

export async function notifyAllAdmins(params: {
  type: string;
  title: string;
  message: string;
  relatedEntityType?: string | null;
  relatedEntityId?: number | null;
}): Promise<void> {
  const db = await getDb();
  const admins = await db.all<{ id: number }>(
    "SELECT id FROM users WHERE role = 'admin' AND status = 'active'"
  );
  for (const admin of admins) {
    await createNotification({
      recipientUserId: Number(admin.id),
      type: params.type,
      title: params.title,
      message: params.message,
      relatedEntityType: params.relatedEntityType,
      relatedEntityId: params.relatedEntityId,
    });
  }
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return 'Ang password ay dapat may hindi bababa sa 8 karakter.';
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Ang password ay dapat maglaman ng malaking titik, maliit na titik, at numero.';
  }
  return null;
}
