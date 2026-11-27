import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { del, get, put } from '@vercel/blob';
import { getAudioStorageDir, getDb } from './db.js';

export type AudioStorageBackend = 'vercel_blob' | 'postgres_bytea' | 'local_fs';

export function hasVercelBlobCredentials(): boolean {
  return Boolean(
    process.env.BLOB_READ_WRITE_TOKEN ||
      (process.env.VERCEL_OIDC_TOKEN && process.env.BLOB_STORE_ID)
  );
}

export async function getAudioStorageBackend(): Promise<AudioStorageBackend> {
  if (hasVercelBlobCredentials()) {
    return 'vercel_blob';
  }
  const db = await getDb();
  if (db.dialect === 'postgres') {
    return 'postgres_bytea';
  }
  return 'local_fs';
}

export async function saveAudioFile(params: {
  buffer: Buffer;
  mimeType: string;
  extension: string;
}): Promise<{ storageKey: string }> {
  const filename = `${crypto.randomUUID()}${params.extension}`;
  const backend = await getAudioStorageBackend();

  if (backend === 'vercel_blob') {
    const pathname = `audio/${filename}`;
    const blob = await put(pathname, params.buffer, {
      access: 'private',
      contentType: params.mimeType,
      addRandomSuffix: false,
    });
    return { storageKey: `blob:${blob.pathname}` };
  }

  if (backend === 'postgres_bytea') {
    const db = await getDb();
    const key = `pg:${filename}`;
    await db.run(
      'INSERT INTO audio_blobs (storage_key, mime_type, data) VALUES (?, ?, ?)',
      key,
      params.mimeType,
      params.buffer
    );
    return { storageKey: key };
  }

  const dir = getAudioStorageDir();
  const fullPath = path.join(dir, filename);
  fs.writeFileSync(fullPath, params.buffer);
  return { storageKey: filename };
}

export async function readAudioBuffer(
  storageKey: string
): Promise<{ buffer: Buffer; mimeType?: string } | null> {
  if (storageKey.startsWith('blob:')) {
    const pathname = storageKey.slice(5);
    const result = await get(pathname, { access: 'private' });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return null;
    }
    const arrayBuf = await new Response(result.stream).arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuf),
      mimeType: result.blob.contentType,
    };
  }

  if (storageKey.startsWith('pg:')) {
    const db = await getDb();
    const row = await db.get<{ data: Uint8Array | Buffer; mime_type: string }>(
      'SELECT data, mime_type FROM audio_blobs WHERE storage_key = ?',
      storageKey
    );
    if (!row) return null;
    return {
      buffer: Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data),
      mimeType: row.mime_type,
    };
  }

  const filePath = path.join(getAudioStorageDir(), path.basename(storageKey));
  if (!fs.existsSync(filePath)) {
    return null;
  }
  return { buffer: fs.readFileSync(filePath) };
}

export async function deleteAudioFiles(storageKeys: string[]): Promise<void> {
  for (const key of storageKeys) {
    if (!key) continue;
    try {
      if (key.startsWith('blob:')) {
        if (hasVercelBlobCredentials()) {
          await del(key.slice(5));
        }
      } else if (key.startsWith('pg:')) {
        const db = await getDb();
        if (db.dialect === 'postgres') {
          await db.run('DELETE FROM audio_blobs WHERE storage_key = ?', key);
        }
      } else {
        const filePath = path.join(getAudioStorageDir(), path.basename(key));
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
    } catch {
      // best-effort cleanup
    }
  }
}
