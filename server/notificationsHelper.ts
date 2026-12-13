import crypto from 'node:crypto';
import {getDb} from './db.ts';

export type NotificationRecipientType = 'admin' | 'client';

export function createNotification(params: {
  recipientType: NotificationRecipientType;
  clientId?: string | null;
  type: string;
  title: string;
  message: string;
  entityType?: string | null;
  entityId?: string | null;
  createdAt?: string;
}): string {
  const db = getDb();
  const id = `ntf_${crypto.randomUUID()}`;
  const nowIso = params.createdAt || new Date().toISOString();

  db.prepare(
    `INSERT INTO notifications
       (id, recipient_type, client_id, type, title, message, entity_type, entity_id, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    id,
    params.recipientType,
    params.recipientType === 'client' ? (params.clientId ?? null) : null,
    params.type,
    params.title,
    params.message,
    params.entityType ?? null,
    params.entityId ?? null,
    nowIso
  );

  return id;
}

/**
 * Emits idempotent notifications for tasks due within the next 48 hours
 * (or already overdue today) so admins and clients see timely alerts without duplicates.
 */
export function syncApproachingTaskDeadlineNotifications(): void {
  const db = getDb();
  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const soonDate = new Date(now.getTime() + 48 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const tasks = db
    .prepare(
      `SELECT t.id, t.title, t.due_date, t.is_client_visible, t.project_id,
              p.project_ref, p.title AS project_title, p.client_id
       FROM project_tasks t
       INNER JOIN projects p ON p.id = t.project_id
       WHERE t.status != 'COMPLETED'
         AND p.status NOT IN ('COMPLETED', 'CANCELLED')
         AND t.due_date IS NOT NULL
         AND t.due_date != ''
         AND t.due_date <= ?`
    )
    .all(soonDate) as Array<{
    id: string;
    title: string;
    due_date: string;
    is_client_visible: number;
    project_id: string;
    project_ref: string;
    project_title: string;
    client_id: string | null;
  }>;

  if (tasks.length === 0) return;

  const existingStmt = db.prepare(
    `SELECT id FROM notifications
     WHERE recipient_type = ? AND entity_type = 'task_deadline' AND entity_id = ?
     LIMIT 1`
  );

  for (const task of tasks) {
    const isOverdue = task.due_date < todayIso;
    const label = isOverdue ? 'Task Overdue' : 'Task Deadline Approaching';

    const existingAdmin = existingStmt.get('admin', task.id) as
      | {id: string}
      | undefined;
    if (!existingAdmin) {
      createNotification({
        recipientType: 'admin',
        type: 'task_deadline',
        title: `${label} (${task.project_ref})`,
        message: `"${task.title}" in ${task.project_title} is due ${task.due_date}.`,
        entityType: 'task_deadline',
        entityId: task.id,
      });
    }

    if (task.client_id && task.is_client_visible === 1) {
      const existingClient = existingStmt.get('client', task.id) as
        | {id: string}
        | undefined;
      if (!existingClient) {
        createNotification({
          recipientType: 'client',
          clientId: task.client_id,
          type: 'task_deadline',
          title: `${label} (${task.project_ref})`,
          message: `Milestone deliverable "${task.title}" has target date ${task.due_date}.`,
          entityType: 'task_deadline',
          entityId: task.id,
        });
      }
    }
  }
}
