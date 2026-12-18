import crypto from 'node:crypto';
import {Router, type Response} from 'express';
import {
  getWritableAdminId,
  isSessionSecretConfigured,
  type AuthenticatedAdminRequest,
} from './auth.ts';
import {
  createDatabaseBackup,
  getAdminOverviewCounts,
  getDatabaseStatus,
  getDb,
  listDatabaseBackups,
} from './db.ts';
import {
  isSmtpConfigured,
  sendSmtpTestEmail,
  verifySmtpConnection,
} from './emailService.ts';

export function createAdminSystemRouter(): Router {
  const router = Router();

  router.get('/status', (_req: AuthenticatedAdminRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      database: getDatabaseStatus(),
      counts: getAdminOverviewCounts(),
      backups: listDatabaseBackups(),
      smtpConfigured: isSmtpConfigured(),
      sessionSecretConfigured: isSessionSecretConfigured(),
    });
  });

  router.get(
    '/smtp/diagnostics',
    async (_req: AuthenticatedAdminRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const result = await verifySmtpConnection();
      const checkedAt = new Date().toISOString();

      res.status(result.ok ? 200 : 503).json({
        ok: result.ok,
        configured: result.configured,
        smtpVerified: result.ok,
        host: result.host,
        port: result.port,
        secure: result.secure,
        requireTLS: Boolean(result.requireTLS),
        smtpUser: result.user,
        recipientEmail: result.recipientEmail,
        userSource: result.userSource || 'default',
        passwordSource: result.passwordSource || 'unset',
        passwordLength: result.passwordLength ?? 0,
        has16CharAppPassword: Boolean(result.has16CharAppPassword),
        looksLikeGoogleAppPassword: Boolean(result.looksLikeGoogleAppPassword),
        checkedAt,
        ...(result.errorCode ? {errorCode: result.errorCode} : {}),
        ...(result.responseCode ? {responseCode: result.responseCode} : {}),
        ...(result.command ? {command: result.command} : {}),
        message: result.ok
          ? 'Gmail SMTP connection and authentication verified.'
          : result.safeMessage || 'Gmail SMTP verification failed.',
      });
    }
  );

  router.post(
    '/smtp/test-email',
    async (req: AuthenticatedAdminRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const body = (req.body ?? {}) as {recipientEmail?: unknown};
      const rawRecipient =
        typeof body.recipientEmail === 'string'
          ? body.recipientEmail.trim()
          : undefined;

      const result = await sendSmtpTestEmail({
        recipientEmail: rawRecipient || req.admin?.email,
        requestedByAdmin: req.admin?.email,
      });

      const db = getDb();
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        `aud_${crypto.randomUUID()}`,
        getWritableAdminId(req),
        result.ok ? 'system.smtp_test_sent' : 'system.smtp_test_failed',
        (req.ip || req.socket.remoteAddress || '').slice(0, 80),
        JSON.stringify({
          host: result.host,
          port: result.port,
          recipientEmail: result.recipientEmail,
          ok: result.ok,
          errorCode: result.errorCode ?? null,
          responseCode: result.responseCode ?? null,
        }),
        result.sentAt
      );

      if (!result.ok) {
        res
          .status(result.errorCode === 'INVALID_RECIPIENT_EMAIL' ? 400 : 502)
          .json(result);
        return;
      }

      res.status(200).json(result);
    }
  );

  router.post('/backup', (req: AuthenticatedAdminRequest, res: Response) => {
    const backup = createDatabaseBackup();
    const db = getDb();
    db.prepare(
      `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
       VALUES (?, ?, 'system.backup_created', ?, ?, ?)`
    ).run(
      `aud_${crypto.randomUUID()}`,
      getWritableAdminId(req),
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
