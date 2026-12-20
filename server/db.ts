import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';

export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.AWS_LAMBDA_FUNCTION_NAME
  );
}

export function resolveWritableDataDir(): string {
  if (isServerlessRuntime()) {
    return path.join(os.tmpdir(), 'nexora-studio');
  }
  return path.resolve(process.cwd(), 'data');
}

export interface DatabaseStatusInfo {
  engine: 'sqlite';
  driver: 'node:sqlite';
  dbPath: string;
  ephemeralWarning: string | null;
  migrationVersion: number;
  appliedMigrations: string[];
}

export interface BackupResult {
  fileName: string;
  sizeBytes: number;
  createdAt: string;
}

const DEFAULT_DB_FILE_NAME = 'nexora-studio.db';

let dbInstance: DatabaseSync | null = null;
let activeDbPath = '';

interface MigrationDefinition {
  version: number;
  name: string;
  sql?: string;
  migrate?: (db: DatabaseSync) => void;
}

function addColumnIfMissing(
  db: DatabaseSync,
  table: string,
  column: string,
  definition: string
): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{
    name: string;
  }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

const MIGRATIONS: MigrationDefinition[] = [
  {
    version: 1,
    name: '001_initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admins (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        full_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'admin',
        is_active INTEGER NOT NULL DEFAULT 1,
        failed_login_count INTEGER NOT NULL DEFAULT 0,
        locked_until TEXT,
        last_login_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_sessions (
        id TEXT PRIMARY KEY,
        admin_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        csrf_token TEXT NOT NULL,
        ip_address TEXT,
        user_agent TEXT,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_admin_sessions_admin_id ON admin_sessions(admin_id);
      CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires_at ON admin_sessions(expires_at);

      CREATE TABLE IF NOT EXISTS clients (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        phone TEXT,
        company TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS enquiries (
        id TEXT PRIMARY KEY,
        reference_id TEXT NOT NULL UNIQUE,
        client_id TEXT,
        full_name TEXT NOT NULL,
        email TEXT NOT NULL,
        company_or_organization TEXT,
        project_name TEXT,
        service_interest TEXT NOT NULL,
        budget_range TEXT NOT NULL,
        target_timeline TEXT NOT NULL,
        project_summary TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'new',
        smtp_message_id TEXT,
        client_ack_sent INTEGER NOT NULL DEFAULT 0,
        submitted_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS idx_enquiries_status ON enquiries(status);
      CREATE INDEX IF NOT EXISTS idx_enquiries_email ON enquiries(email);

      CREATE TABLE IF NOT EXISTS quotations (
        id TEXT PRIMARY KEY,
        quote_number TEXT NOT NULL UNIQUE,
        client_id TEXT,
        enquiry_id TEXT,
        title TEXT NOT NULL,
        scope_summary TEXT NOT NULL,
        deliverables_json TEXT NOT NULL,
        amount REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'INR',
        timeline TEXT NOT NULL,
        valid_until TEXT,
        status TEXT NOT NULL DEFAULT 'draft',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
        FOREIGN KEY (enquiry_id) REFERENCES enquiries(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        project_ref TEXT NOT NULL UNIQUE,
        client_id TEXT,
        quotation_id TEXT,
        title TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'planned',
        progress_percent INTEGER NOT NULL DEFAULT 0,
        delivery_notes TEXT,
        deadline TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
        FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS project_milestones (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        title TEXT NOT NULL,
        due_date TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        client_id TEXT NOT NULL,
        project_id TEXT,
        sender_type TEXT NOT NULL,
        sender_label TEXT NOT NULL,
        body TEXT NOT NULL,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        entity_type TEXT,
        entity_id TEXT,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_audit_logs (
        id TEXT PRIMARY KEY,
        admin_id TEXT,
        action TEXT NOT NULL,
        ip_address TEXT,
        metadata_json TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE SET NULL
      );
    `,
  },
  {
    version: 2,
    name: '002_phase3_enquiry_client_workflow',
    migrate: (db: DatabaseSync) => {
      addColumnIfMissing(db, 'enquiries', 'phone', 'TEXT');
      // Normalize any legacy lowercase 'new' status values to uppercase 'NEW'
      db.exec(`UPDATE enquiries SET status = 'NEW' WHERE status = 'new'`);

      db.exec(`
        CREATE TABLE IF NOT EXISTS enquiry_status_history (
          id TEXT PRIMARY KEY,
          enquiry_id TEXT NOT NULL,
          from_status TEXT,
          to_status TEXT NOT NULL,
          note TEXT,
          changed_by_admin_id TEXT,
          changed_by_email TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (enquiry_id) REFERENCES enquiries(id) ON DELETE CASCADE,
          FOREIGN KEY (changed_by_admin_id) REFERENCES admins(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_enquiry_history_enquiry_id
          ON enquiry_status_history(enquiry_id);

        CREATE TABLE IF NOT EXISTS studio_settings (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL,
          updated_by_admin_id TEXT,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (updated_by_admin_id) REFERENCES admins(id) ON DELETE SET NULL
        );

        CREATE INDEX IF NOT EXISTS idx_clients_created_at ON clients(created_at);
        CREATE INDEX IF NOT EXISTS idx_enquiries_client_id ON enquiries(client_id);
        CREATE INDEX IF NOT EXISTS idx_enquiries_submitted_at ON enquiries(submitted_at);
        CREATE INDEX IF NOT EXISTS idx_notifications_read_created
          ON notifications(is_read, created_at);
      `);
    },
  },
  {
    version: 3,
    name: '003_phase4_quotations',
    migrate: (db: DatabaseSync) => {
      addColumnIfMissing(db, 'quotations', 'current_version', 'INTEGER NOT NULL DEFAULT 1');
      addColumnIfMissing(db, 'quotations', 'client_name', "TEXT NOT NULL DEFAULT ''");
      addColumnIfMissing(db, 'quotations', 'client_company', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'client_email', "TEXT NOT NULL DEFAULT ''");
      addColumnIfMissing(db, 'quotations', 'client_phone', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'enquiry_reference', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'requested_service', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'project_description', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'expected_timeline', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'estimated_completion_date', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'assumptions', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'exclusions', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'subtotal_minor', 'INTEGER NOT NULL DEFAULT 0');
      addColumnIfMissing(db, 'quotations', 'discount_type', "TEXT NOT NULL DEFAULT 'NONE'");
      addColumnIfMissing(db, 'quotations', 'discount_value', 'REAL NOT NULL DEFAULT 0');
      addColumnIfMissing(db, 'quotations', 'discount_amount_minor', 'INTEGER NOT NULL DEFAULT 0');
      addColumnIfMissing(db, 'quotations', 'tax_rate', 'REAL NOT NULL DEFAULT 0');
      addColumnIfMissing(db, 'quotations', 'tax_amount_minor', 'INTEGER NOT NULL DEFAULT 0');
      addColumnIfMissing(db, 'quotations', 'total_amount_minor', 'INTEGER NOT NULL DEFAULT 0');
      addColumnIfMissing(db, 'quotations', 'payment_terms_json', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'created_by_admin_id', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'sent_at', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'first_viewed_at', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'responded_at', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'accepted_version', 'INTEGER');
      db.exec(`UPDATE quotations SET status = 'DRAFT' WHERE status = 'draft'`);

      db.exec(`
        CREATE TABLE IF NOT EXISTS quotation_sequences (
          year INTEGER PRIMARY KEY,
          last_seq INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS quotation_items (
          id TEXT PRIMARY KEY,
          quotation_id TEXT NOT NULL,
          version_number INTEGER NOT NULL,
          sort_order INTEGER NOT NULL,
          name TEXT NOT NULL,
          description TEXT,
          quantity REAL NOT NULL,
          unit_price_minor INTEGER NOT NULL,
          line_total_minor INTEGER NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_quotation_items_quote_version
          ON quotation_items(quotation_id, version_number);

        CREATE TABLE IF NOT EXISTS quotation_versions (
          id TEXT PRIMARY KEY,
          quotation_id TEXT NOT NULL,
          version_number INTEGER NOT NULL,
          snapshot_json TEXT NOT NULL,
          change_summary TEXT,
          created_by_admin_id TEXT,
          created_by_email TEXT,
          created_at TEXT NOT NULL,
          UNIQUE (quotation_id, version_number),
          FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE,
          FOREIGN KEY (created_by_admin_id) REFERENCES admins(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS quotation_responses (
          id TEXT PRIMARY KEY,
          quotation_id TEXT NOT NULL,
          version_number INTEGER NOT NULL,
          action TEXT NOT NULL,
          message TEXT,
          actor_identity TEXT,
          ip_address TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_quotation_responses_quote_id
          ON quotation_responses(quotation_id);

        CREATE TABLE IF NOT EXISTS quotation_access_tokens (
          id TEXT PRIMARY KEY,
          quotation_id TEXT NOT NULL,
          client_id TEXT,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at TEXT NOT NULL,
          revoked_at TEXT,
          last_used_at TEXT,
          created_by_admin_id TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE,
          FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
          FOREIGN KEY (created_by_admin_id) REFERENCES admins(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_quotation_tokens_hash
          ON quotation_access_tokens(token_hash);
        CREATE INDEX IF NOT EXISTS idx_quotation_tokens_quote
          ON quotation_access_tokens(quotation_id);

        CREATE TABLE IF NOT EXISTS quotation_status_history (
          id TEXT PRIMARY KEY,
          quotation_id TEXT NOT NULL,
          from_status TEXT,
          to_status TEXT NOT NULL,
          note TEXT,
          actor_type TEXT NOT NULL,
          actor_label TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_quotation_status_history_quote
          ON quotation_status_history(quotation_id);

        CREATE INDEX IF NOT EXISTS idx_quotations_status ON quotations(status);
        CREATE INDEX IF NOT EXISTS idx_quotations_client_id ON quotations(client_id);
        CREATE INDEX IF NOT EXISTS idx_quotations_enquiry_id ON quotations(enquiry_id);
      `);
    },
  },
  {
    version: 4,
    name: '004_phase5_6_projects_client_portal',
    migrate: (db: DatabaseSync) => {
      // Upgrade projects table non-destructively
      addColumnIfMissing(db, 'projects', 'enquiry_id', 'TEXT');
      addColumnIfMissing(db, 'projects', 'description', 'TEXT');
      addColumnIfMissing(db, 'projects', 'scope', 'TEXT');
      addColumnIfMissing(db, 'projects', 'start_date', 'TEXT');
      addColumnIfMissing(
        db,
        'projects',
        'budget_minor',
        'INTEGER NOT NULL DEFAULT 0'
      );
      addColumnIfMissing(
        db,
        'projects',
        'currency',
        "TEXT NOT NULL DEFAULT 'INR'"
      );
      addColumnIfMissing(db, 'projects', 'internal_notes', 'TEXT');
      addColumnIfMissing(db, 'projects', 'created_by_admin_id', 'TEXT');
      addColumnIfMissing(db, 'projects', 'started_at', 'TEXT');
      addColumnIfMissing(db, 'projects', 'completed_at', 'TEXT');
      db.exec(
        `UPDATE projects SET status = 'NOT_STARTED' WHERE LOWER(status) = 'planned'`
      );

      // Upgrade project_milestones table non-destructively
      addColumnIfMissing(db, 'project_milestones', 'description', 'TEXT');
      addColumnIfMissing(db, 'project_milestones', 'start_date', 'TEXT');
      addColumnIfMissing(
        db,
        'project_milestones',
        'completion_percent',
        'INTEGER NOT NULL DEFAULT 0'
      );
      addColumnIfMissing(
        db,
        'project_milestones',
        'sort_order',
        'INTEGER NOT NULL DEFAULT 1'
      );
      addColumnIfMissing(db, 'project_milestones', 'completed_at', 'TEXT');
      db.exec(
        `UPDATE project_milestones SET status = 'PENDING' WHERE LOWER(status) = 'pending'`
      );

      // Upgrade messages table non-destructively
      addColumnIfMissing(db, 'messages', 'conversation_id', 'TEXT');
      addColumnIfMissing(db, 'messages', 'sender_account_id', 'TEXT');
      addColumnIfMissing(
        db,
        'messages',
        'read_by_admin',
        'INTEGER NOT NULL DEFAULT 0'
      );
      addColumnIfMissing(
        db,
        'messages',
        'read_by_client',
        'INTEGER NOT NULL DEFAULT 0'
      );

      // Upgrade notifications table with recipient scoping
      addColumnIfMissing(
        db,
        'notifications',
        'recipient_type',
        "TEXT NOT NULL DEFAULT 'admin'"
      );
      addColumnIfMissing(db, 'notifications', 'client_id', 'TEXT');

      db.exec(`
        CREATE TABLE IF NOT EXISTS project_sequences (
          year INTEGER PRIMARY KEY,
          last_seq INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS project_tasks (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT,
          priority TEXT NOT NULL DEFAULT 'MEDIUM',
          assigned_to TEXT,
          due_date TEXT,
          status TEXT NOT NULL DEFAULT 'TODO',
          is_client_visible INTEGER NOT NULL DEFAULT 1,
          completed_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS project_activity_logs (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          entity_type TEXT NOT NULL,
          entity_id TEXT,
          action TEXT NOT NULL,
          summary TEXT NOT NULL,
          details_json TEXT,
          is_client_visible INTEGER NOT NULL DEFAULT 1,
          actor_type TEXT NOT NULL,
          actor_label TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS client_accounts (
          id TEXT PRIMARY KEY,
          client_id TEXT NOT NULL UNIQUE,
          email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          password_hash TEXT,
          is_active INTEGER NOT NULL DEFAULT 1,
          invite_token_hash TEXT UNIQUE,
          invite_expires_at TEXT,
          reset_token_hash TEXT UNIQUE,
          reset_expires_at TEXT,
          failed_login_count INTEGER NOT NULL DEFAULT 0,
          locked_until TEXT,
          last_login_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS client_sessions (
          id TEXT PRIMARY KEY,
          client_account_id TEXT NOT NULL,
          client_id TEXT NOT NULL,
          token_hash TEXT NOT NULL UNIQUE,
          csrf_token TEXT NOT NULL,
          ip_address TEXT,
          user_agent TEXT,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          last_seen_at TEXT NOT NULL,
          FOREIGN KEY (client_account_id) REFERENCES client_accounts(id) ON DELETE CASCADE,
          FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS conversations (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL UNIQUE,
          client_id TEXT NOT NULL,
          subject TEXT NOT NULL,
          last_message_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
          FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS message_attachments (
          id TEXT PRIMARY KEY,
          message_id TEXT NOT NULL,
          project_id TEXT NOT NULL,
          client_id TEXT NOT NULL,
          original_name TEXT NOT NULL,
          stored_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
          FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_projects_client_id ON projects(client_id);
        CREATE INDEX IF NOT EXISTS idx_projects_quotation_id ON projects(quotation_id);
        CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
        CREATE INDEX IF NOT EXISTS idx_project_milestones_project_id ON project_milestones(project_id);
        CREATE INDEX IF NOT EXISTS idx_project_tasks_project_id ON project_tasks(project_id);
        CREATE INDEX IF NOT EXISTS idx_project_tasks_due_date ON project_tasks(due_date);
        CREATE INDEX IF NOT EXISTS idx_project_activity_project_id ON project_activity_logs(project_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_client_sessions_account ON client_sessions(client_account_id);
        CREATE INDEX IF NOT EXISTS idx_client_sessions_expires ON client_sessions(expires_at);
        CREATE INDEX IF NOT EXISTS idx_conversations_client_id ON conversations(client_id);
        CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_messages_project_id ON messages(project_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_message_attachments_msg ON message_attachments(message_id);
        CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_type, client_id, is_read, created_at);
      `);
    },
  },
  {
    version: 5,
    name: '005_admin_account_security',
    migrate: (db) => {
      addColumnIfMissing(db, 'admins', 'password_changed_at', 'TEXT');
      db.exec(`
        CREATE TABLE IF NOT EXISTS admin_recovery_tokens (
          id TEXT PRIMARY KEY,
          admin_id TEXT NOT NULL,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at TEXT NOT NULL,
          used_at TEXT,
          requested_ip TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_admin_recovery_tokens_admin ON admin_recovery_tokens(admin_id);
        CREATE INDEX IF NOT EXISTS idx_admin_recovery_tokens_expires ON admin_recovery_tokens(expires_at);
      `);
    },
  },
  {
    version: 6,
    name: '006_enquiry_messaging_workflow',
    migrate: (db) => {
      addColumnIfMissing(db, 'messages', 'enquiry_id', 'TEXT');

      // Rebuild conversations so project_id can be NULL for enquiry-only conversations
      db.exec(`
        ALTER TABLE conversations RENAME TO conversations_old;

        CREATE TABLE conversations (
          id TEXT PRIMARY KEY,
          conversation_type TEXT NOT NULL DEFAULT 'project',
          project_id TEXT UNIQUE,
          enquiry_id TEXT UNIQUE,
          client_id TEXT NOT NULL,
          subject TEXT NOT NULL,
          last_message_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
          FOREIGN KEY (enquiry_id) REFERENCES enquiries(id) ON DELETE CASCADE,
          FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
        );

        INSERT INTO conversations (
          id, conversation_type, project_id, enquiry_id, client_id, subject, last_message_at, created_at, updated_at
        )
        SELECT
          id, 'project', project_id, NULL, client_id, subject, last_message_at, created_at, updated_at
        FROM conversations_old;

        DROP TABLE conversations_old;

        -- Rebuild message_attachments so project_id is nullable and enquiry_id can be linked
        ALTER TABLE message_attachments RENAME TO message_attachments_old;

        CREATE TABLE message_attachments (
          id TEXT PRIMARY KEY,
          message_id TEXT NOT NULL,
          project_id TEXT,
          enquiry_id TEXT,
          client_id TEXT NOT NULL,
          original_name TEXT NOT NULL,
          stored_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
          FOREIGN KEY (enquiry_id) REFERENCES enquiries(id) ON DELETE CASCADE,
          FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
        );

        INSERT INTO message_attachments (
          id, message_id, project_id, enquiry_id, client_id, original_name, stored_name, mime_type, size_bytes, created_at
        )
        SELECT
          id, message_id, project_id, NULL, client_id, original_name, stored_name, mime_type, size_bytes, created_at
        FROM message_attachments_old;

        DROP TABLE message_attachments_old;

        CREATE INDEX IF NOT EXISTS idx_conversations_client_id ON conversations(client_id);
        CREATE INDEX IF NOT EXISTS idx_conversations_enquiry_id ON conversations(enquiry_id);
        CREATE INDEX IF NOT EXISTS idx_messages_enquiry_id ON messages(enquiry_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_message_attachments_msg ON message_attachments(message_id);
      `);
    },
  },
  {
    version: 7,
    name: '007_phase10_pdf_quotations',
    migrate: (db) => {
      // Extend quotations with PDF mode, file storage metadata, submission audit & messages
      addColumnIfMissing(db, 'quotations', 'pdf_mode', "TEXT NOT NULL DEFAULT 'GENERATED'");
      addColumnIfMissing(db, 'quotations', 'pdf_original_name', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'pdf_stored_name', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'pdf_mime_type', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'pdf_size_bytes', 'INTEGER');
      addColumnIfMissing(db, 'quotations', 'pdf_sha256', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'client_message', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'internal_notes', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'submitted_by_admin_id', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'submitted_by_email', 'TEXT');
      addColumnIfMissing(db, 'quotations', 'submitted_at', 'TEXT');

      // Extend quotation_versions so every submitted version stores an immutable PDF record
      addColumnIfMissing(db, 'quotation_versions', 'pdf_mode', "TEXT NOT NULL DEFAULT 'GENERATED'");
      addColumnIfMissing(db, 'quotation_versions', 'pdf_original_name', 'TEXT');
      addColumnIfMissing(db, 'quotation_versions', 'pdf_stored_name', 'TEXT');
      addColumnIfMissing(db, 'quotation_versions', 'pdf_mime_type', 'TEXT');
      addColumnIfMissing(db, 'quotation_versions', 'pdf_size_bytes', 'INTEGER');
      addColumnIfMissing(db, 'quotation_versions', 'pdf_sha256', 'TEXT');
      addColumnIfMissing(db, 'quotation_versions', 'client_message', 'TEXT');
      addColumnIfMissing(db, 'quotation_versions', 'internal_notes', 'TEXT');
      addColumnIfMissing(db, 'quotation_versions', 'submitted_by_admin_id', 'TEXT');
      addColumnIfMissing(db, 'quotation_versions', 'submitted_by_email', 'TEXT');
      addColumnIfMissing(db, 'quotation_versions', 'submitted_at', 'TEXT');

      // Extend messages with quotation_id linkage
      addColumnIfMissing(db, 'messages', 'quotation_id', 'TEXT');

      // Rebuild conversations and message_attachments cleanly to support quotation discussions
      db.exec(`
        ALTER TABLE conversations RENAME TO conversations_old;

        CREATE TABLE conversations (
          id TEXT PRIMARY KEY,
          conversation_type TEXT NOT NULL DEFAULT 'project',
          project_id TEXT UNIQUE,
          enquiry_id TEXT UNIQUE,
          quotation_id TEXT UNIQUE,
          client_id TEXT NOT NULL,
          subject TEXT NOT NULL,
          last_message_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
          FOREIGN KEY (enquiry_id) REFERENCES enquiries(id) ON DELETE CASCADE,
          FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE,
          FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
        );

        INSERT INTO conversations (
          id, conversation_type, project_id, enquiry_id, quotation_id, client_id, subject, last_message_at, created_at, updated_at
        )
        SELECT
          id, conversation_type, project_id, enquiry_id, NULL, client_id, subject, last_message_at, created_at, updated_at
        FROM conversations_old;

        DROP TABLE conversations_old;

        ALTER TABLE message_attachments RENAME TO message_attachments_old;

        CREATE TABLE message_attachments (
          id TEXT PRIMARY KEY,
          message_id TEXT NOT NULL,
          project_id TEXT,
          enquiry_id TEXT,
          quotation_id TEXT,
          client_id TEXT NOT NULL,
          original_name TEXT NOT NULL,
          stored_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
          FOREIGN KEY (enquiry_id) REFERENCES enquiries(id) ON DELETE CASCADE,
          FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE,
          FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
        );

        INSERT INTO message_attachments (
          id, message_id, project_id, enquiry_id, quotation_id, client_id, original_name, stored_name, mime_type, size_bytes, created_at
        )
        SELECT
          id, message_id, project_id, enquiry_id, NULL, client_id, original_name, stored_name, mime_type, size_bytes, created_at
        FROM message_attachments_old;

        DROP TABLE message_attachments_old;

        CREATE INDEX IF NOT EXISTS idx_conversations_client_id ON conversations(client_id);
        CREATE INDEX IF NOT EXISTS idx_conversations_enquiry_id ON conversations(enquiry_id);
        CREATE INDEX IF NOT EXISTS idx_conversations_quotation_id ON conversations(quotation_id);
        CREATE INDEX IF NOT EXISTS idx_messages_quotation_id ON messages(quotation_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_message_attachments_msg ON message_attachments(message_id);
        CREATE INDEX IF NOT EXISTS idx_message_attachments_quote ON message_attachments(quotation_id);
      `);
    },
  },
  {
    version: 8,
    name: '008_launch_subscribers',
    sql: `
      CREATE TABLE IF NOT EXISTS launch_subscribers (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        launch_timestamp_utc TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING',
        source TEXT NOT NULL DEFAULT 'coming_soon_gate',
        ip_hash TEXT,
        subscribed_at TEXT NOT NULL,
        notified_at TEXT,
        last_attempt_at TEXT,
        attempt_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        smtp_message_id TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_launch_subscribers_status
        ON launch_subscribers(status, subscribed_at);
    `,
  },
  {
    version: 9,
    name: '009_launch_subscriber_unsubscribe',
    migrate: (db) => {
      addColumnIfMissing(db, 'launch_subscribers', 'unsubscribe_token', 'TEXT');
      addColumnIfMissing(db, 'launch_subscribers', 'unsubscribed_at', 'TEXT');
      db.exec(`
        UPDATE launch_subscribers
        SET unsubscribe_token = LOWER(HEX(RANDOMBLOB(24)))
        WHERE unsubscribe_token IS NULL OR TRIM(unsubscribe_token) = '';

        CREATE UNIQUE INDEX IF NOT EXISTS idx_launch_subscribers_unsub_token
          ON launch_subscribers(unsubscribe_token);
      `);
    },
  },
  {
    version: 10,
    name: '010_business_management_suite',
    migrate: (db) => {
      // 1. Expand clients with status, contact, requirements & communication notes
      addColumnIfMissing(db, 'clients', 'status', "TEXT NOT NULL DEFAULT 'LEAD'");
      addColumnIfMissing(db, 'clients', 'secondary_contact', 'TEXT');
      addColumnIfMissing(db, 'clients', 'project_requirements', 'TEXT');
      addColumnIfMissing(db, 'clients', 'communication_notes', 'TEXT');

      // 2. Expand projects with requirements and technologies
      addColumnIfMissing(db, 'projects', 'requirements', 'TEXT');
      addColumnIfMissing(db, 'projects', 'technologies', 'TEXT');

      db.exec(`
        -- 3. Privacy-safe first-party website analytics events
        CREATE TABLE IF NOT EXISTS site_analytics_events (
          id TEXT PRIMARY KEY,
          visitor_hash TEXT NOT NULL,
          session_id TEXT NOT NULL,
          event_type TEXT NOT NULL DEFAULT 'pageview',
          path TEXT NOT NULL,
          page_title TEXT,
          referrer_host TEXT,
          traffic_source TEXT NOT NULL DEFAULT 'Direct',
          utm_source TEXT,
          utm_medium TEXT,
          device_type TEXT,
          duration_ms INTEGER NOT NULL DEFAULT 0,
          is_returning INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_analytics_created_at ON site_analytics_events(created_at);
        CREATE INDEX IF NOT EXISTS idx_analytics_visitor_hash ON site_analytics_events(visitor_hash, created_at);
        CREATE INDEX IF NOT EXISTS idx_analytics_session_id ON site_analytics_events(session_id);
        CREATE INDEX IF NOT EXISTS idx_analytics_path ON site_analytics_events(path);
        CREATE INDEX IF NOT EXISTS idx_analytics_source ON site_analytics_events(traffic_source);

        -- 4. Revenue, Invoices & Payment Tracking (strictly separates quotes/pending from received payments)
        CREATE TABLE IF NOT EXISTS project_invoices (
          id TEXT PRIMARY KEY,
          invoice_number TEXT NOT NULL UNIQUE,
          project_id TEXT UNIQUE,
          client_id TEXT,
          quotation_id TEXT,
          project_name_snapshot TEXT NOT NULL,
          client_name_snapshot TEXT NOT NULL,
          currency TEXT NOT NULL DEFAULT 'INR',
          quoted_amount_minor INTEGER NOT NULL DEFAULT 0,
          agreed_amount_minor INTEGER NOT NULL DEFAULT 0,
          advance_amount_minor INTEGER NOT NULL DEFAULT 0,
          received_amount_minor INTEGER NOT NULL DEFAULT 0,
          invoice_status TEXT NOT NULL DEFAULT 'DRAFT',
          issued_at TEXT,
          due_date TEXT,
          paid_at TEXT,
          notes TEXT,
          created_by_admin_id TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
          FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
          FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE SET NULL,
          FOREIGN KEY (created_by_admin_id) REFERENCES admins(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_project_invoices_status ON project_invoices(invoice_status);
        CREATE INDEX IF NOT EXISTS idx_project_invoices_project ON project_invoices(project_id);
        CREATE INDEX IF NOT EXISTS idx_project_invoices_client ON project_invoices(client_id);

        CREATE TABLE IF NOT EXISTS invoice_sequences (
          year INTEGER PRIMARY KEY,
          last_seq INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS payment_transactions (
          id TEXT PRIMARY KEY,
          invoice_id TEXT NOT NULL,
          project_id TEXT,
          client_id TEXT,
          payment_type TEXT NOT NULL DEFAULT 'PARTIAL',
          amount_minor INTEGER NOT NULL,
          currency TEXT NOT NULL DEFAULT 'INR',
          payment_method TEXT,
          reference_code TEXT,
          payment_date TEXT NOT NULL,
          notes TEXT,
          recorded_by_admin_id TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (invoice_id) REFERENCES project_invoices(id) ON DELETE CASCADE,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
          FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
          FOREIGN KEY (recorded_by_admin_id) REFERENCES admins(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_payment_transactions_invoice ON payment_transactions(invoice_id, payment_date);
        CREATE INDEX IF NOT EXISTS idx_payment_transactions_project ON payment_transactions(project_id);

        -- 5. Client Reviews and Testimonials
        CREATE TABLE IF NOT EXISTS client_reviews (
          id TEXT PRIMARY KEY,
          client_id TEXT,
          project_id TEXT,
          client_name TEXT NOT NULL,
          project_name TEXT NOT NULL,
          rating INTEGER NOT NULL,
          feedback_text TEXT NOT NULL,
          review_date TEXT NOT NULL,
          permission_to_publish INTEGER NOT NULL DEFAULT 0,
          publication_status TEXT NOT NULL DEFAULT 'DRAFT',
          published_at TEXT,
          created_by_admin_id TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
          FOREIGN KEY (created_by_admin_id) REFERENCES admins(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_client_reviews_status ON client_reviews(publication_status, permission_to_publish, review_date);
      `);
    },
  },
  {
    version: 11,
    name: '011_enquiry_sequences',
    migrate: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS enquiry_sequences (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          last_number INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL
        );
      `);
      const existingRows = db
        .prepare(
          `SELECT reference_id FROM enquiries WHERE reference_id LIKE 'NXC-%'`
        )
        .all() as Array<{reference_id: string}>;
      let maxSeq = 0;
      for (const row of existingRows) {
        const match = /^NXC-(\d+)$/i.exec(row.reference_id || '');
        if (match) {
          const parsed = Number.parseInt(match[1], 10);
          if (Number.isFinite(parsed) && parsed > maxSeq) {
            maxSeq = parsed;
          }
        }
      }
      db.prepare(
        `INSERT INTO enquiry_sequences (id, last_number, updated_at)
         VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           last_number = CASE WHEN excluded.last_number > enquiry_sequences.last_number THEN excluded.last_number ELSE enquiry_sequences.last_number END,
           updated_at = excluded.updated_at`
      ).run(maxSeq, new Date().toISOString());
    },
  },
];

export function allocateNextEnquiryReference(
  db: DatabaseSync,
  nowIso: string
): string {
  // Caller should run inside BEGIN IMMEDIATE transaction for atomic uniqueness.
  let attempts = 0;
  while (attempts < 1000) {
    attempts += 1;
    const row = db
      .prepare(
        `INSERT INTO enquiry_sequences (id, last_number, updated_at)
         VALUES (1, 1, ?)
         ON CONFLICT(id) DO UPDATE SET
           last_number = enquiry_sequences.last_number + 1,
           updated_at = excluded.updated_at
         RETURNING last_number`
      )
      .get(nowIso) as {last_number: number} | undefined;
    const nextNum = Number(row?.last_number ?? 1);
    const candidate = `NXC-${String(nextNum).padStart(6, '0')}`;
    const existing = db
      .prepare('SELECT 1 FROM enquiries WHERE reference_id = ? LIMIT 1')
      .get(candidate);
    if (!existing) {
      return candidate;
    }
  }
  throw new Error('Unable to allocate a unique enquiry reference number.');
}

function resolveConfiguredDbPath(): string {
  const raw = process.env.SQLITE_DB_PATH?.trim();
  const baseDir = resolveWritableDataDir();
  if (raw) {
    if (path.isAbsolute(raw)) {
      return path.normalize(raw);
    }
    return isServerlessRuntime()
      ? path.resolve(baseDir, raw)
      : path.resolve(process.cwd(), raw);
  }
  return path.join(baseDir, DEFAULT_DB_FILE_NAME);
}

function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db
    .prepare('SELECT version FROM schema_migrations ORDER BY version ASC')
    .all() as Array<{version: number}>;
  const appliedSet = new Set(appliedRows.map((row) => row.version));

  for (const migration of MIGRATIONS) {
    if (appliedSet.has(migration.version)) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      if (migration.sql) {
        db.exec(migration.sql);
      }
      if (migration.migrate) {
        migration.migrate(db);
      }
      db.prepare(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
      ).run(migration.version, migration.name, new Date().toISOString());
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}

export function initializeDatabase(): DatabaseSync {
  if (dbInstance) {
    return dbInstance;
  }

  activeDbPath = resolveConfiguredDbPath();
  fs.mkdirSync(path.dirname(activeDbPath), {recursive: true});

  const db = new DatabaseSync(activeDbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');

  runMigrations(db);
  dbInstance = db;
  return db;
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    return initializeDatabase();
  }
  return dbInstance;
}

export function getDatabaseStatus(): DatabaseStatusInfo {
  const db = getDb();
  const rows = db
    .prepare('SELECT version, name FROM schema_migrations ORDER BY version ASC')
    .all() as Array<{version: number; name: string}>;

  const isProd = process.env.NODE_ENV === 'production';
  const hasCustomPath = Boolean(process.env.SQLITE_DB_PATH?.trim());
  const serverless = isServerlessRuntime();

  return {
    engine: 'sqlite',
    driver: 'node:sqlite',
    dbPath: serverless
      ? activeDbPath
      : path.relative(process.cwd(), activeDbPath) || activeDbPath,
    ephemeralWarning: serverless
      ? 'Running on Vercel serverless temporary storage (/tmp). SQLite data resets when serverless instances recycle; use a persistent external database or persistent Node host for durable production data.'
      : isProd && !hasCustomPath
        ? 'Production environment is using default container-local SQLite storage. Configure a persistent volume or migrate to PostgreSQL before production deployment.'
        : null,
    migrationVersion: rows.length > 0 ? rows[rows.length - 1].version : 0,
    appliedMigrations: rows.map((r) => r.name),
  };
}

export function createDatabaseBackup(): BackupResult {
  const db = getDb();
  const backupDir = path.join(resolveWritableDataDir(), 'backups');
  fs.mkdirSync(backupDir, {recursive: true});

  const timestamp = new Date()
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .replace('Z', '');
  const fileName = `nexora-studio-backup-${timestamp}.db`;
  const resolvedTarget = path.resolve(backupDir, fileName);

  if (!resolvedTarget.startsWith(backupDir + path.sep)) {
    throw new Error('Invalid backup target path.');
  }

  // Safely escape single quotes in file path for VACUUM INTO
  const safeSqlPath = resolvedTarget.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${safeSqlPath}'`);

  const stats = fs.statSync(resolvedTarget);
  return {
    fileName,
    sizeBytes: stats.size,
    createdAt: new Date().toISOString(),
  };
}

export function listDatabaseBackups(): BackupResult[] {
  const backupDir = path.join(resolveWritableDataDir(), 'backups');
  if (!fs.existsSync(backupDir)) {
    return [];
  }

  return fs
    .readdirSync(backupDir)
    .filter((name) => name.endsWith('.db'))
    .map((name) => {
      const full = path.resolve(backupDir, name);
      const stat = fs.statSync(full);
      return {
        fileName: name,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 10);
}

export function getAdminOverviewCounts(): Record<string, number> {
  const db = getDb();
  const countTable = (table: string): number => {
    const row = db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as {
      cnt: number;
    };
    return row?.cnt ?? 0;
  };

  return {
    admins: countTable('admins'),
    clients: countTable('clients'),
    enquiries: countTable('enquiries'),
    quotations: countTable('quotations'),
    projects: countTable('projects'),
    notifications: countTable('notifications'),
  };
}
