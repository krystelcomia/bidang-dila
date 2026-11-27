import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { requireAuth, type AuthRequest } from '../auth.js';
import { getAudioStorageDir, getDb } from '../db.js';

const router = Router();

router.get('/responses/:id/audio', requireAuth, (req: AuthRequest, res) => {
  const responseId = Number(req.params.id);
  if (!Number.isInteger(responseId) || responseId <= 0) {
    res.status(400).json({ error: 'Hindi wastong response ID.' });
    return;
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT
        vr.id,
        vr.student_user_id,
        afr.storage_key,
        afr.mime_type,
        afr.original_filename
      FROM voice_responses vr
      JOIN audio_file_references afr ON afr.response_id = vr.id
      WHERE vr.id = ?`
    )
    .get(responseId) as
    | {
        id: number;
        student_user_id: number;
        storage_key: string;
        mime_type: string;
        original_filename: string;
      }
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Hindi nahanap ang audio recording.' });
    return;
  }

  // Strict authorization: Admin or the owning Student only
  if (req.user?.role !== 'admin' && req.user?.id !== Number(row.student_user_id)) {
    res.status(403).json({ error: 'Wala kang pahintulot na pakinggan ang recording na ito.' });
    return;
  }

  const safeKey = path.basename(row.storage_key);
  const filePath = path.join(getAudioStorageDir(), safeKey);

  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Hindi na matagpuan ang audio file sa storage.' });
    return;
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const contentType = row.mime_type || 'audio/webm';
  const range = req.headers.range;

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=3600');

  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    if (!match) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    const start = parseInt(match[1], 10);
    const end = match[2] ? Math.min(parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
    if (start >= fileSize || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    const chunkSize = end - start + 1;
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    res.setHeader('Content-Length', String(chunkSize));
    res.setHeader('Content-Type', contentType);

    const stream = fs.createReadStream(filePath, { start, end });
    stream.pipe(res);
    return;
  }

  res.status(200);
  res.setHeader('Content-Length', String(fileSize));
  res.setHeader('Content-Type', contentType);
  fs.createReadStream(filePath).pipe(res);
});

export default router;
