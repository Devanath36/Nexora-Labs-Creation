import crypto from 'node:crypto';
import {Router, type Response} from 'express';
import type {AuthenticatedAdminRequest} from './auth.ts';
import {
  createDatabaseBackup,
  getAdminOverviewCounts,
  getDatabaseStatus,
  getDb,
  listDatabaseBackups,
} from './db.ts';
import {isSmtpConfigured} from './emailService.ts';

export function createAdminSystemRouter(): Router {
  const router = Router();

  router.get('/status', (_req: AuthenticatedAdminRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      database: getDatabaseStatus(),
      counts: getAdminOverviewCounts(),
      backups: listDatabaseBackups(),
      smtpConfigured: isSmtpConfigured(),
    });
  });

  router.post('/backup', (req: AuthenticatedAdminRequest, res: Response) => {
    const backup = createDatabaseBackup();
    const db = getDb();
    db.prepare(
      `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
       VALUES (?, ?, 'system.backup_created', ?, ?, ?)`
    ).run(
      `aud_${crypto.randomUUID()}`,
      req.admin?.id ?? null,
      (req.ip || req.socket.remoteAddress || '').slice(0, 80),
      JSON.stringify({fileName: backup.fileName, sizeBytes: backup.sizeBytes}),
      backup.createdAt
    );

    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({
      backup,
      backups: listDatabaseBackups(),
    });
  });

  return router;
}
