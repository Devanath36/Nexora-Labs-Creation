import crypto from 'node:crypto';
import {Router, type Response} from 'express';
import {
  getWritableAdminId,
  type AuthenticatedAdminRequest,
} from './auth.ts';
import {getDb} from './db.ts';
import {createNotification} from './notificationsHelper.ts';

export const INVOICE_STATUSES = [
  'DRAFT',
  'ISSUED',
  'PARTIALLY_PAID',
  'PAID',
  'OVERDUE',
  'CANCELLED',
] as const;

export const PAYMENT_TYPES = ['ADVANCE', 'MILESTONE', 'PARTIAL', 'FINAL'] as const;

const VALID_INVOICE_STATUS_SET = new Set<string>(INVOICE_STATUSES);
const VALID_PAYMENT_TYPE_SET = new Set<string>(PAYMENT_TYPES);
const ALLOWED_CURRENCIES = new Set(['INR', 'USD', 'EUR', 'GBP']);

function sanitizeLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeMultiline(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeDateInput(value: unknown): string | null {
  const raw = sanitizeLine(value, 30);
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  return null;
}

function toMinorUnits(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

function generateNextInvoiceNumber(): string {
  const db = getDb();
  const year = new Date().getUTCFullYear();
  db.prepare(
    `INSERT INTO invoice_sequences (year, last_seq)
     VALUES (?, 0)
     ON CONFLICT(year) DO NOTHING`
  ).run(year);
  db.prepare(
    'UPDATE invoice_sequences SET last_seq = last_seq + 1 WHERE year = ?'
  ).run(year);
  const row = db
    .prepare('SELECT last_seq FROM invoice_sequences WHERE year = ?')
    .get(year) as {last_seq: number};
  const seq = String(row.last_seq).padStart(4, '0');
  return `NLC-INV-${year}-${seq}`;
}

function syncInvoicePaymentTotals(invoiceId: string): {
  advanceAmountMinor: number;
  receivedAmountMinor: number;
  nextStatus: string;
} {
  const db = getDb();
  const inv = db
    .prepare(
      `SELECT id, agreed_amount_minor, UPPER(invoice_status) AS invoice_status, paid_at
       FROM project_invoices WHERE id = ?`
    )
    .get(invoiceId) as
    | {
        id: string;
        agreed_amount_minor: number;
        invoice_status: string;
        paid_at: string | null;
      }
    | undefined;
  if (!inv) {
    return {advanceAmountMinor: 0, receivedAmountMinor: 0, nextStatus: 'DRAFT'};
  }

  const sums = db
    .prepare(
      `SELECT
         COALESCE(SUM(amount_minor), 0) AS totalReceived,
         COALESCE(SUM(CASE WHEN UPPER(payment_type) = 'ADVANCE' THEN amount_minor ELSE 0 END), 0) AS totalAdvance
       FROM payment_transactions
       WHERE invoice_id = ?`
    )
    .get(invoiceId) as {totalReceived: number; totalAdvance: number};

  const received = Math.max(0, Number(sums?.totalReceived || 0));
  const advance = Math.max(0, Number(sums?.totalAdvance || 0));
  let nextStatus = inv.invoice_status;
  let paidAt = inv.paid_at;

  if (nextStatus !== 'CANCELLED') {
    if (inv.agreed_amount_minor > 0 && received >= inv.agreed_amount_minor) {
      nextStatus = 'PAID';
      paidAt = paidAt || new Date().toISOString();
    } else if (received > 0) {
      nextStatus = 'PARTIALLY_PAID';
      paidAt = null;
    } else if (nextStatus === 'PAID' || nextStatus === 'PARTIALLY_PAID') {
      nextStatus = 'ISSUED';
      paidAt = null;
    }
  }

  db.prepare(
    `UPDATE project_invoices
     SET advance_amount_minor = ?,
         received_amount_minor = ?,
         invoice_status = ?,
         paid_at = ?,
         updated_at = ?
     WHERE id = ?`
  ).run(
    advance,
    received,
    nextStatus,
    paidAt,
    new Date().toISOString(),
    invoiceId
  );

  return {
    advanceAmountMinor: advance,
    receivedAmountMinor: received,
    nextStatus,
  };
}

export interface CurrencyRevenueBucket {
  currency: string;
  quotedTotalMinor: number;
  agreedTotalMinor: number;
  advanceTotalMinor: number;
  receivedRevenueMinor: number;
  pendingPaymentsMinor: number;
  invoiceCount: number;
  paidInvoiceCount: number;
  overdueInvoiceCount: number;
}

export function computeRevenueSummaryByCurrency(): Record<
  string,
  CurrencyRevenueBucket
> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
         UPPER(currency) AS currency,
         UPPER(invoice_status) AS invoice_status,
         quoted_amount_minor,
         agreed_amount_minor,
         advance_amount_minor,
         received_amount_minor
       FROM project_invoices`
    )
    .all() as Array<{
    currency: string;
    invoice_status: string;
    quoted_amount_minor: number;
    agreed_amount_minor: number;
    advance_amount_minor: number;
    received_amount_minor: number;
  }>;

  const byCurrency: Record<string, CurrencyRevenueBucket> = {};
  for (const row of rows) {
    const cur = ALLOWED_CURRENCIES.has(row.currency) ? row.currency : 'INR';
    if (!byCurrency[cur]) {
      byCurrency[cur] = {
        currency: cur,
        quotedTotalMinor: 0,
        agreedTotalMinor: 0,
        advanceTotalMinor: 0,
        receivedRevenueMinor: 0,
        pendingPaymentsMinor: 0,
        invoiceCount: 0,
        paidInvoiceCount: 0,
        overdueInvoiceCount: 0,
      };
    }
    const bucket = byCurrency[cur];
    bucket.invoiceCount += 1;

    if (row.invoice_status === 'CANCELLED') {
      continue;
    }

    bucket.quotedTotalMinor += Math.max(0, row.quoted_amount_minor || 0);
    bucket.agreedTotalMinor += Math.max(0, row.agreed_amount_minor || 0);
    bucket.advanceTotalMinor += Math.max(0, row.advance_amount_minor || 0);

    // Strictly count ONLY verified received payments as received revenue — never quotes or unpaid balances
    const received = Math.max(0, row.received_amount_minor || 0);
    bucket.receivedRevenueMinor += received;

    const remaining = Math.max(
      0,
      Math.max(0, row.agreed_amount_minor || 0) - received
    );
    if (row.invoice_status !== 'PAID') {
      bucket.pendingPaymentsMinor += remaining;
    }
    if (row.invoice_status === 'PAID') {
      bucket.paidInvoiceCount += 1;
    }
    if (row.invoice_status === 'OVERDUE') {
      bucket.overdueInvoiceCount += 1;
    }
  }

  return byCurrency;
}

export function createAdminRevenueRouter(): Router {
  const router = Router();

  // ===========================================================================
  // 1. REVENUE & PAYMENT OVERVIEW
  // ===========================================================================
  router.get('/', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const statusFilter = sanitizeLine(req.query.status, 30).toUpperCase();

    const whereSql =
      statusFilter &&
      statusFilter !== 'ALL' &&
      VALID_INVOICE_STATUS_SET.has(statusFilter)
        ? 'WHERE UPPER(inv.invoice_status) = ?'
        : '';
    const params = whereSql ? [statusFilter] : [];

    const rawInvoices = db
      .prepare(
        `SELECT
           inv.*,
           UPPER(inv.invoice_status) AS invoice_status,
           p.project_ref,
           p.title AS project_title,
           UPPER(COALESCE(p.status, '')) AS project_status,
           c.full_name AS client_name,
           c.email AS client_email,
           c.company AS client_company,
           q.quote_number
         FROM project_invoices inv
         LEFT JOIN projects p ON p.id = inv.project_id
         LEFT JOIN clients c ON c.id = inv.client_id
         LEFT JOIN quotations q ON q.id = inv.quotation_id
         ${whereSql}
         ORDER BY inv.updated_at DESC, inv.created_at DESC
         LIMIT 200`
      )
      .all(...params) as Array<{
      id: string;
      agreed_amount_minor: number;
      received_amount_minor: number;
      invoice_status: string;
      [key: string]: unknown;
    }>;

    const invoices = rawInvoices.map((inv) => {
      const agreed = Math.max(0, Number(inv.agreed_amount_minor) || 0);
      const received = Math.max(0, Number(inv.received_amount_minor) || 0);
      const remainingBalanceMinor =
        inv.invoice_status === 'CANCELLED' ? 0 : Math.max(0, agreed - received);
      const pendingPaymentMinor =
        inv.invoice_status === 'PAID' || inv.invoice_status === 'CANCELLED'
          ? 0
          : remainingBalanceMinor;

      return {
        ...inv,
        remaining_balance_minor: remainingBalanceMinor,
        pending_payment_minor: pendingPaymentMinor,
      };
    });

    const recentPayments = db
      .prepare(
        `SELECT
           pt.*,
           inv.invoice_number,
           inv.project_name_snapshot,
           inv.client_name_snapshot
         FROM payment_transactions pt
         INNER JOIN project_invoices inv ON inv.id = pt.invoice_id
         ORDER BY pt.payment_date DESC, pt.created_at DESC
         LIMIT 60`
      )
      .all();

    const projectsWithoutInvoice = db
      .prepare(
        `SELECT
           p.id, p.project_ref, p.title, p.client_id, p.quotation_id,
           p.budget_minor, p.currency, UPPER(p.status) AS status,
           c.full_name AS client_name,
           q.total_amount_minor AS quoted_amount_minor,
           q.quote_number
         FROM projects p
         LEFT JOIN project_invoices inv ON inv.project_id = p.id
         LEFT JOIN clients c ON c.id = p.client_id
         LEFT JOIN quotations q ON q.id = p.quotation_id
         WHERE inv.id IS NULL
         ORDER BY p.created_at DESC`
      )
      .all();

    const byCurrency = computeRevenueSummaryByCurrency();

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      byCurrency,
      invoices,
      recentPayments,
      projectsWithoutInvoice,
    });
  });

  // ===========================================================================
  // 2. CREATE PROJECT INVOICE / PAYMENT RECORD
  // ===========================================================================
  router.post('/invoices', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const body = (req.body ?? {}) as {
      projectId?: unknown;
      clientId?: unknown;
      quotationId?: unknown;
      projectName?: unknown;
      clientName?: unknown;
      currency?: unknown;
      quotedAmount?: unknown;
      agreedAmount?: unknown;
      advanceAmount?: unknown;
      invoiceStatus?: unknown;
      dueDate?: unknown;
      paymentMethod?: unknown;
      paymentDate?: unknown;
      referenceCode?: unknown;
      notes?: unknown;
    };

    const projectId = sanitizeLine(body.projectId, 80) || null;
    let clientId = sanitizeLine(body.clientId, 80) || null;
    let quotationId = sanitizeLine(body.quotationId, 80) || null;
    let projectName = sanitizeLine(body.projectName, 180);
    let clientName = sanitizeLine(body.clientName, 140);
    let currency = sanitizeLine(body.currency, 10).toUpperCase() || 'INR';
    if (!ALLOWED_CURRENCIES.has(currency)) currency = 'INR';

    let quotedMinor = toMinorUnits(body.quotedAmount ?? 0);
    let agreedMinor = toMinorUnits(body.agreedAmount ?? 0);

    if (projectId) {
      const existingForProj = db
        .prepare('SELECT id, invoice_number FROM project_invoices WHERE project_id = ?')
        .get(projectId) as {id: string; invoice_number: string} | undefined;
      if (existingForProj) {
        res.status(409).json({
          error: `An invoice (${existingForProj.invoice_number}) already exists for this project.`,
        });
        return;
      }

      const project = db
        .prepare(
          `SELECT p.id, p.title, p.client_id, p.quotation_id, p.budget_minor, p.currency,
                  c.full_name AS client_name,
                  q.total_amount_minor AS quote_total_minor
           FROM projects p
           LEFT JOIN clients c ON c.id = p.client_id
           LEFT JOIN quotations q ON q.id = p.quotation_id
           WHERE p.id = ?`
        )
        .get(projectId) as
        | {
            id: string;
            title: string;
            client_id: string | null;
            quotation_id: string | null;
            budget_minor: number;
            currency: string;
            client_name: string | null;
            quote_total_minor: number | null;
          }
        | undefined;

      if (!project) {
        res.status(404).json({error: 'Selected project not found.'});
        return;
      }

      if (!clientId) clientId = project.client_id;
      if (!quotationId) quotationId = project.quotation_id;
      if (!projectName) projectName = project.title;
      if (!clientName) clientName = project.client_name || 'Client';
      if (!body.currency && ALLOWED_CURRENCIES.has(project.currency)) {
        currency = project.currency;
      }
      if (body.quotedAmount === undefined || body.quotedAmount === '') {
        quotedMinor = project.quote_total_minor ?? project.budget_minor ?? 0;
      }
      if (body.agreedAmount === undefined || body.agreedAmount === '') {
        agreedMinor = project.budget_minor ?? 0;
      }
    }

    if (clientId && !clientName) {
      const client = db
        .prepare('SELECT full_name FROM clients WHERE id = ?')
        .get(clientId) as {full_name: string} | undefined;
      if (client) clientName = client.full_name;
    }

    if (!projectName || projectName.length < 2) {
      res.status(400).json({error: 'Project name is required.'});
      return;
    }
    if (!clientName || clientName.length < 2) {
      res.status(400).json({error: 'Client name is required.'});
      return;
    }

    const advanceMinor = toMinorUnits(body.advanceAmount ?? 0);
    if (agreedMinor > 0 && advanceMinor > agreedMinor) {
      res.status(400).json({
        error: 'Advance payment cannot exceed the agreed project amount.',
      });
      return;
    }

    const rawStatus =
      sanitizeLine(body.invoiceStatus, 30).toUpperCase() || 'ISSUED';
    let invoiceStatus = VALID_INVOICE_STATUS_SET.has(rawStatus)
      ? rawStatus
      : 'ISSUED';

    // Never allow creating a PAID invoice with 0 received payment
    if (invoiceStatus === 'PAID' && advanceMinor === 0 && agreedMinor > 0) {
      res.status(400).json({
        error:
          'Cannot mark invoice PAID without recording the received payment amount.',
      });
      return;
    }

    const dueDate = sanitizeDateInput(body.dueDate);
    const notes = sanitizeMultiline(body.notes, 1500) || null;
    const nowIso = new Date().toISOString();
    const invoiceId = `inv_${crypto.randomUUID()}`;
    let invoiceNumber = '';

    db.exec('BEGIN IMMEDIATE');
    try {
      invoiceNumber = generateNextInvoiceNumber();

      if (invoiceStatus !== 'CANCELLED') {
        if (agreedMinor > 0 && advanceMinor >= agreedMinor) {
          invoiceStatus = 'PAID';
        } else if (advanceMinor > 0) {
          invoiceStatus = 'PARTIALLY_PAID';
        }
      }

      db.prepare(
        `INSERT INTO project_invoices (
           id, invoice_number, project_id, client_id, quotation_id,
           project_name_snapshot, client_name_snapshot, currency,
           quoted_amount_minor, agreed_amount_minor, advance_amount_minor, received_amount_minor,
           invoice_status, issued_at, due_date, paid_at, notes,
           created_by_admin_id, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        invoiceId,
        invoiceNumber,
        projectId,
        clientId,
        quotationId,
        projectName,
        clientName,
        currency,
        quotedMinor,
        agreedMinor,
        advanceMinor,
        advanceMinor,
        invoiceStatus,
        invoiceStatus === 'DRAFT' ? null : nowIso,
        dueDate,
        invoiceStatus === 'PAID' ? nowIso : null,
        notes,
        getWritableAdminId(req),
        nowIso,
        nowIso
      );

      if (advanceMinor > 0) {
        const payDate = sanitizeDateInput(body.paymentDate) || nowIso.slice(0, 10);
        db.prepare(
          `INSERT INTO payment_transactions (
             id, invoice_id, project_id, client_id, payment_type,
             amount_minor, currency, payment_method, reference_code,
             payment_date, notes, recorded_by_admin_id, created_at
           ) VALUES (?, ?, ?, ?, 'ADVANCE', ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `pay_${crypto.randomUUID()}`,
          invoiceId,
          projectId,
          clientId,
          advanceMinor,
          currency,
          sanitizeLine(body.paymentMethod, 60) || 'Bank Transfer',
          sanitizeLine(body.referenceCode, 80) || null,
          payDate,
          'Initial advance payment recorded on invoice creation.',
          getWritableAdminId(req),
          nowIso
        );
      }

      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'revenue.invoice_created', ?, ?, ?)`
      ).run(
        `aud_${crypto.randomUUID()}`,
        getWritableAdminId(req),
        sanitizeLine(req.ip || '', 80),
        JSON.stringify({
          invoiceId,
          invoiceNumber,
          agreedMinor,
          advanceMinor,
          currency,
        }),
        nowIso
      );

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const created = db
      .prepare('SELECT * FROM project_invoices WHERE id = ?')
      .get(invoiceId);
    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({invoice: created});
  });

  // ===========================================================================
  // 3. UPDATE INVOICE METADATA / STATUS
  // ===========================================================================
  router.patch(
    '/invoices/:id',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const id = sanitizeLine(req.params.id, 80);
      const existing = db
        .prepare(
          `SELECT id, agreed_amount_minor, received_amount_minor, UPPER(invoice_status) AS invoice_status
           FROM project_invoices WHERE id = ?`
        )
        .get(id) as
        | {
            id: string;
            agreed_amount_minor: number;
            received_amount_minor: number;
            invoice_status: string;
          }
        | undefined;

      if (!existing) {
        res.status(404).json({error: 'Invoice record not found.'});
        return;
      }

      const body = (req.body ?? {}) as {
        quotedAmount?: unknown;
        agreedAmount?: unknown;
        invoiceStatus?: unknown;
        dueDate?: unknown;
        notes?: unknown;
      };

      const nextAgreedMinor =
        body.agreedAmount !== undefined
          ? toMinorUnits(body.agreedAmount)
          : existing.agreed_amount_minor;

      const requestedStatus = sanitizeLine(body.invoiceStatus, 30).toUpperCase();
      let nextStatus = VALID_INVOICE_STATUS_SET.has(requestedStatus)
        ? requestedStatus
        : existing.invoice_status;

      if (
        nextStatus === 'PAID' &&
        nextAgreedMinor > 0 &&
        existing.received_amount_minor < nextAgreedMinor
      ) {
        res.status(400).json({
          error:
            'Cannot mark invoice PAID while remaining balance is unpaid. Record received payments first.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      db.prepare(
        `UPDATE project_invoices
         SET quoted_amount_minor = COALESCE(?, quoted_amount_minor),
             agreed_amount_minor = ?,
             invoice_status = ?,
             due_date = ?,
             notes = ?,
             issued_at = CASE WHEN issued_at IS NULL AND ? != 'DRAFT' THEN ? ELSE issued_at END,
             updated_at = ?
         WHERE id = ?`
      ).run(
        body.quotedAmount !== undefined ? toMinorUnits(body.quotedAmount) : null,
        nextAgreedMinor,
        nextStatus,
        body.dueDate !== undefined ? sanitizeDateInput(body.dueDate) : null,
        body.notes !== undefined
          ? sanitizeMultiline(body.notes, 1500) || null
          : null,
        nextStatus,
        nowIso,
        nowIso,
        existing.id
      );

      syncInvoicePaymentTotals(existing.id);

      const updated = db
        .prepare('SELECT * FROM project_invoices WHERE id = ?')
        .get(existing.id);

      res.setHeader('Cache-Control', 'no-store');
      res.json({invoice: updated});
    }
  );

  // ===========================================================================
  // 4. LIST & RECORD VERIFIED PAYMENTS FOR AN INVOICE
  // ===========================================================================
  router.get(
    '/invoices/:id/payments',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const id = sanitizeLine(req.params.id, 80);
      const payments = db
        .prepare(
          `SELECT * FROM payment_transactions
           WHERE invoice_id = ?
           ORDER BY payment_date DESC, created_at DESC`
        )
        .all(id);
      res.setHeader('Cache-Control', 'no-store');
      res.json({payments});
    }
  );

  router.post(
    '/invoices/:id/payments',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const invoiceId = sanitizeLine(req.params.id, 80);
      const inv = db
        .prepare(
          `SELECT id, invoice_number, project_id, client_id, project_name_snapshot,
                  currency, agreed_amount_minor, received_amount_minor,
                  UPPER(invoice_status) AS invoice_status
           FROM project_invoices WHERE id = ?`
        )
        .get(invoiceId) as
        | {
            id: string;
            invoice_number: string;
            project_id: string | null;
            client_id: string | null;
            project_name_snapshot: string;
            currency: string;
            agreed_amount_minor: number;
            received_amount_minor: number;
            invoice_status: string;
          }
        | undefined;

      if (!inv) {
        res.status(404).json({error: 'Invoice not found.'});
        return;
      }
      if (inv.invoice_status === 'CANCELLED') {
        res
          .status(409)
          .json({error: 'Cannot record payments on a cancelled invoice.'});
        return;
      }

      const body = (req.body ?? {}) as {
        amount?: unknown;
        paymentType?: unknown;
        paymentMethod?: unknown;
        referenceCode?: unknown;
        paymentDate?: unknown;
        notes?: unknown;
      };

      const amountMinor = toMinorUnits(body.amount);
      if (amountMinor <= 0) {
        res
          .status(400)
          .json({error: 'Payment amount must be greater than zero.'});
        return;
      }

      const remainingBefore = Math.max(
        0,
        inv.agreed_amount_minor - inv.received_amount_minor
      );
      if (inv.agreed_amount_minor > 0 && amountMinor > remainingBefore) {
        res.status(400).json({
          error:
            'Payment amount exceeds the remaining balance on this invoice.',
        });
        return;
      }

      const rawType = sanitizeLine(body.paymentType, 20).toUpperCase() || 'PARTIAL';
      const paymentType = VALID_PAYMENT_TYPE_SET.has(rawType)
        ? rawType
        : 'PARTIAL';
      const paymentMethod =
        sanitizeLine(body.paymentMethod, 60) || 'Bank Transfer';
      const referenceCode = sanitizeLine(body.referenceCode, 80) || null;
      const nowIso = new Date().toISOString();
      const paymentDate =
        sanitizeDateInput(body.paymentDate) || nowIso.slice(0, 10);
      const notes = sanitizeMultiline(body.notes, 500) || null;
      const paymentId = `pay_${crypto.randomUUID()}`;

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `INSERT INTO payment_transactions (
             id, invoice_id, project_id, client_id, payment_type,
             amount_minor, currency, payment_method, reference_code,
             payment_date, notes, recorded_by_admin_id, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          paymentId,
          inv.id,
          inv.project_id,
          inv.client_id,
          paymentType,
          amountMinor,
          inv.currency,
          paymentMethod,
          referenceCode,
          paymentDate,
          notes,
          getWritableAdminId(req),
          nowIso
        );

        const totals = syncInvoicePaymentTotals(inv.id);

        createNotification({
          recipientType: 'admin',
          type: 'payment_received',
          title: `Payment Received (${inv.invoice_number})`,
          message: `Recorded ${inv.currency} ${(amountMinor / 100).toFixed(2)} for "${inv.project_name_snapshot}".`,
          entityType: 'revenue',
          entityId: inv.id,
          createdAt: nowIso,
        });

        db.prepare(
          `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
           VALUES (?, ?, 'revenue.payment_recorded', ?, ?, ?)`
        ).run(
          `aud_${crypto.randomUUID()}`,
          getWritableAdminId(req),
          sanitizeLine(req.ip || '', 80),
          JSON.stringify({
            invoiceId: inv.id,
            paymentId,
            amountMinor,
            paymentType,
            nextStatus: totals.nextStatus,
          }),
          nowIso
        );

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      const payment = db
        .prepare('SELECT * FROM payment_transactions WHERE id = ?')
        .get(paymentId);
      const updatedInvoice = db
        .prepare('SELECT * FROM project_invoices WHERE id = ?')
        .get(inv.id);

      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({payment, invoice: updatedInvoice});
    }
  );

  router.delete(
    '/invoices/:id/payments/:paymentId',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const invoiceId = sanitizeLine(req.params.id, 80);
      const paymentId = sanitizeLine(req.params.paymentId, 80);

      const existing = db
        .prepare(
          'SELECT id FROM payment_transactions WHERE id = ? AND invoice_id = ?'
        )
        .get(paymentId, invoiceId) as {id: string} | undefined;
      if (!existing) {
        res.status(404).json({error: 'Payment entry not found.'});
        return;
      }

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('DELETE FROM payment_transactions WHERE id = ?').run(
          existing.id
        );
        syncInvoicePaymentTotals(invoiceId);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      const updatedInvoice = db
        .prepare('SELECT * FROM project_invoices WHERE id = ?')
        .get(invoiceId);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ok: true, invoice: updatedInvoice});
    }
  );

  return router;
}
