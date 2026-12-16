import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {Response} from 'express';
import type {DatabaseSync} from 'node:sqlite';
import {resolveWritableDataDir} from './db.ts';

export const QUOTATION_PDF_ROOT_DIR = path.resolve(
  resolveWritableDataDir(),
  'quotation-pdfs'
);

export function getMaxQuotationPdfMb(): number {
  const raw = Number(process.env.QUOTATION_PDF_MAX_MB ?? 10);
  if (!Number.isFinite(raw) || raw < 1) return 10;
  return Math.min(50, Math.floor(raw));
}

export function getMaxQuotationPdfBytes(): number {
  return getMaxQuotationPdfMb() * 1024 * 1024;
}

export function sanitizePdfFilename(
  raw: unknown,
  fallback = 'quotation.pdf'
): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = path
    .basename(raw)
    .replace(/[\r\n"/\\<>:|?*]/g, '_')
    .trim()
    .slice(0, 160);
  if (!cleaned) return fallback;
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

export function hasValidPdfSignature(buffer: Buffer): boolean {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) {
    return false;
  }
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

export function resolveStoredQuotationPdfPath(storedName: string): string | null {
  if (!storedName || typeof storedName !== 'string') return null;
  const baseName = path.basename(storedName);
  if (baseName !== storedName || !/^[a-zA-Z0-9._-]+\.pdf$/i.test(baseName)) {
    return null;
  }
  const resolved = path.resolve(QUOTATION_PDF_ROOT_DIR, baseName);
  if (!resolved.startsWith(QUOTATION_PDF_ROOT_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

export interface SavedQuotationPdfInfo {
  originalName: string;
  storedName: string;
  mimeType: 'application/pdf';
  sizeBytes: number;
  sha256: string;
}

export function validateAndSaveQuotationPdfUpload(params: {
  fileName?: unknown;
  mimeType?: unknown;
  dataBase64?: unknown;
}): {
  error?: string;
  pdf?: SavedQuotationPdfInfo;
} {
  const rawName =
    typeof params.fileName === 'string'
      ? path.basename(params.fileName).replace(/[\r\n/\\<>:"|?*]/g, '_').trim()
      : '';
  const mimeType =
    typeof params.mimeType === 'string'
      ? params.mimeType.replace(/[\r\n]+/g, ' ').trim().toLowerCase()
      : '';
  const rawBase64 =
    typeof params.dataBase64 === 'string' ? params.dataBase64.trim() : '';

  if (!rawName || !rawBase64) {
    return {error: 'PDF file name and binary content are required.'};
  }

  if (!rawName.toLowerCase().endsWith('.pdf')) {
    return {error: 'Only .pdf files are accepted for quotation uploads.'};
  }

  if (mimeType && mimeType !== 'application/pdf') {
    return {
      error: `Invalid file MIME type (${mimeType}). Only application/pdf is allowed.`,
    };
  }

  const stripped = rawBase64.replace(/^data:[^;]+;base64,/i, '');
  if (!/^[A-Za-z0-9+/=\s]+$/.test(stripped)) {
    return {error: 'Uploaded PDF encoding is invalid.'};
  }

  const buffer = Buffer.from(stripped, 'base64');
  if (!buffer.length) {
    return {error: 'Uploaded PDF file is empty.'};
  }

  const maxBytes = getMaxQuotationPdfBytes();
  if (buffer.length > maxBytes) {
    return {
      error: `Quotation PDF exceeds the ${getMaxQuotationPdfMb()} MB limit.`,
    };
  }

  if (!hasValidPdfSignature(buffer)) {
    return {
      error:
        'Invalid PDF file content. File header failed %PDF- signature verification.',
    };
  }

  fs.mkdirSync(QUOTATION_PDF_ROOT_DIR, {recursive: true});
  const storedName = `${crypto.randomUUID()}.pdf`;
  const targetPath = resolveStoredQuotationPdfPath(storedName);
  if (!targetPath) {
    return {error: 'Unable to resolve safe quotation storage path.'};
  }

  fs.writeFileSync(targetPath, buffer);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  return {
    pdf: {
      originalName: sanitizePdfFilename(rawName),
      storedName,
      mimeType: 'application/pdf',
      sizeBytes: buffer.length,
      sha256,
    },
  };
}

export function saveGeneratedQuotationPdfBuffer(params: {
  buffer: Buffer;
  quoteNumber: string;
  versionNumber: number;
}): SavedQuotationPdfInfo {
  if (!hasValidPdfSignature(params.buffer)) {
    throw new Error('Generated PDF buffer failed signature verification.');
  }

  fs.mkdirSync(QUOTATION_PDF_ROOT_DIR, {recursive: true});
  const storedName = `${crypto.randomUUID()}.pdf`;
  const targetPath = resolveStoredQuotationPdfPath(storedName);
  if (!targetPath) {
    throw new Error('Unable to resolve safe quotation storage path.');
  }

  fs.writeFileSync(targetPath, params.buffer);
  const sha256 = crypto
    .createHash('sha256')
    .update(params.buffer)
    .digest('hex');

  return {
    originalName: sanitizePdfFilename(
      `${params.quoteNumber}-v${params.versionNumber}.pdf`
    ),
    storedName,
    mimeType: 'application/pdf',
    sizeBytes: params.buffer.length,
    sha256,
  };
}

export function deleteStoredQuotationPdfIfUnreferenced(
  db: DatabaseSync,
  storedName: string | null | undefined
): void {
  if (!storedName) return;
  const resolved = resolveStoredQuotationPdfPath(storedName);
  if (!resolved) return;

  const qRef = db
    .prepare('SELECT COUNT(*) AS cnt FROM quotations WHERE pdf_stored_name = ?')
    .get(storedName) as {cnt: number};
  const vRef = db
    .prepare(
      'SELECT COUNT(*) AS cnt FROM quotation_versions WHERE pdf_stored_name = ?'
    )
    .get(storedName) as {cnt: number};

  if ((qRef?.cnt || 0) === 0 && (vRef?.cnt || 0) === 0) {
    try {
      if (fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
    } catch {
      // ignore non-fatal cleanup failure
    }
  }
}

export function readStoredQuotationPdfBuffer(
  storedName: string | null | undefined
): Buffer | null {
  if (!storedName) return null;
  const resolved = resolveStoredQuotationPdfPath(storedName);
  if (!resolved || !fs.existsSync(resolved)) return null;
  return fs.readFileSync(resolved);
}

export function sendQuotationPdfResponse(
  res: Response,
  params: {
    buffer: Buffer;
    downloadFileName: string;
    disposition?: 'inline' | 'attachment';
  }
): void {
  const safeName = sanitizePdfFilename(params.downloadFileName);
  const mode = params.disposition === 'inline' ? 'inline' : 'attachment';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', String(params.buffer.length));
  res.setHeader(
    'Content-Disposition',
    `${mode}; filename="${safeName}"`
  );
  res.send(params.buffer);
}
