import {Router, type Request, type Response} from 'express';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

interface GmailMessageHeader {
  name?: string;
  value?: string;
}

interface GmailMessagePart {
  mimeType?: string;
  body?: {data?: string};
  parts?: GmailMessagePart[];
}

interface GmailRawMessage {
  id: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: {
    mimeType?: string;
    headers?: GmailMessageHeader[];
    body?: {data?: string};
    parts?: GmailMessagePart[];
  };
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function getHeaderValue(
  headers: GmailMessageHeader[] | undefined,
  name: string
): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  return headers.find((h) => h.name?.toLowerCase() === target)?.value || '';
}

function decodeBase64Url(encoded?: string): string {
  if (!encoded) return '';
  const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64').toString('utf-8');
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractReadableBody(payload?: GmailRawMessage['payload']): string {
  if (!payload) return '';

  const findPart = (
    part: GmailMessagePart | GmailRawMessage['payload'],
    targetMime: string
  ): string | null => {
    if (!part) return null;
    if (part.mimeType === targetMime && part.body?.data) {
      return decodeBase64Url(part.body.data);
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        const found = findPart(child, targetMime);
        if (found !== null) return found;
      }
    }
    return null;
  };

  const plain = findPart(payload, 'text/plain');
  if (plain) return plain.trim();

  const html = findPart(payload, 'text/html');
  if (html) return stripHtmlTags(html);

  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data).trim();
  }

  return '';
}

function sanitizeHeaderLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

async function gmailFetch(
  path: string,
  accessToken: string,
  init?: RequestInit
): Promise<globalThis.Response> {
  return fetch(`${GMAIL_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers ?? {}),
    },
  });
}

export function createGmailRouter(): Router {
  const router = Router();

  router.get('/labels', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({error: 'Google sign-in required.'});
      return;
    }

    try {
      const upstream = await gmailFetch('/labels', token);
      const data = (await upstream.json().catch(() => ({}))) as {
        labels?: Array<{id: string; name: string; type?: string}>;
        error?: {message?: string};
      };

      if (!upstream.ok) {
        res.status(upstream.status).json({
          error: data.error?.message || 'Unable to load Gmail labels.',
        });
        return;
      }

      res.json({labels: data.labels ?? []});
    } catch {
      res.status(502).json({error: 'Failed to reach Gmail API for labels.'});
    }
  });

  router.get('/messages', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({error: 'Google sign-in required.'});
      return;
    }

    const label = sanitizeHeaderLine(req.query.label, 40);
    const query = sanitizeHeaderLine(req.query.q, 200);
    const parsedMax = Number(req.query.maxResults || 15);
    const maxResults =
      Number.isFinite(parsedMax) && parsedMax >= 1 && parsedMax <= 30
        ? parsedMax
        : 15;

    const params = new URLSearchParams();
    params.set('maxResults', String(maxResults));
    if (label && label !== 'ALL') {
      params.set('labelIds', label);
    }
    if (query) {
      params.set('q', query);
    }

    try {
      const listRes = await gmailFetch(`/messages?${params.toString()}`, token);
      const listJson = (await listRes.json().catch(() => ({}))) as {
        messages?: Array<{id: string; threadId: string}>;
        error?: {message?: string};
      };

      if (!listRes.ok) {
        res.status(listRes.status).json({
          error: listJson.error?.message || 'Unable to load Gmail messages.',
        });
        return;
      }

      const refs = listJson.messages ?? [];
      const detailed = await Promise.all(
        refs.map(async (ref) => {
          const itemRes = await gmailFetch(
            `/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`,
            token
          );
          if (!itemRes.ok) return null;
          const msg = (await itemRes.json()) as GmailRawMessage;
          const headers = msg.payload?.headers;
          return {
            id: msg.id,
            threadId: msg.threadId || ref.threadId,
            subject: getHeaderValue(headers, 'Subject') || '(No subject)',
            from: getHeaderValue(headers, 'From') || 'Unknown sender',
            to: getHeaderValue(headers, 'To'),
            date: getHeaderValue(headers, 'Date'),
            snippet: msg.snippet || '',
            labelIds: msg.labelIds ?? [],
            isUnread: (msg.labelIds ?? []).includes('UNREAD'),
          };
        })
      );

      res.json({messages: detailed.filter(Boolean)});
    } catch {
      res.status(502).json({error: 'Failed to reach Gmail API for messages.'});
    }
  });

  router.get('/messages/:id', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({error: 'Google sign-in required.'});
      return;
    }

    const messageId = sanitizeHeaderLine(req.params.id, 128);
    if (!messageId) {
      res.status(400).json({error: 'Invalid message ID.'});
      return;
    }

    try {
      const upstream = await gmailFetch(
        `/messages/${encodeURIComponent(messageId)}?format=full`,
        token
      );
      const data = (await upstream.json().catch(() => ({}))) as
        | GmailRawMessage
        | {error?: {message?: string}};

      if (!upstream.ok || !('id' in data)) {
        const errMessage =
          'error' in data ? data.error?.message : undefined;
        res.status(upstream.status).json({
          error: errMessage || 'Unable to load message details.',
        });
        return;
      }

      const headers = data.payload?.headers;
      res.json({
        id: data.id,
        threadId: data.threadId || '',
        subject: getHeaderValue(headers, 'Subject') || '(No subject)',
        from: getHeaderValue(headers, 'From') || 'Unknown sender',
        to: getHeaderValue(headers, 'To'),
        date: getHeaderValue(headers, 'Date'),
        snippet: data.snippet || '',
        bodyText: extractReadableBody(data.payload) || data.snippet || '',
        labelIds: data.labelIds ?? [],
      });
    } catch {
      res.status(502).json({error: 'Failed to read Gmail message.'});
    }
  });

  router.post('/send', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({error: 'Google sign-in required.'});
      return;
    }

    const body = (req.body ?? {}) as {
      to?: unknown;
      subject?: unknown;
      message?: unknown;
      replyTo?: unknown;
      threadId?: unknown;
    };

    const to = sanitizeHeaderLine(body.to, 200);
    const subject = sanitizeHeaderLine(body.subject, 240);
    const replyTo = sanitizeHeaderLine(body.replyTo, 200);
    const threadId = sanitizeHeaderLine(body.threadId, 128);
    const message =
      typeof body.message === 'string' ? body.message.trim().slice(0, 10_000) : '';

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const extractedTo = to.match(/<([^>]+)>/)?.[1] || to;
    if (!extractedTo || !emailRegex.test(extractedTo)) {
      res.status(400).json({error: 'Please enter a valid recipient email address.'});
      return;
    }

    if (!subject) {
      res.status(400).json({error: 'Please enter an email subject.'});
      return;
    }

    if (!message) {
      res.status(400).json({error: 'Please enter an email message.'});
      return;
    }

    const mimeLines = [
      `To: ${to}`,
      `Subject: ${subject}`,
      ...(replyTo ? [`Reply-To: ${replyTo}`] : []),
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      message,
    ];

    const raw = Buffer.from(mimeLines.join('\r\n'), 'utf-8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    try {
      const upstream = await gmailFetch('/messages/send', token, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          raw,
          ...(threadId ? {threadId} : {}),
        }),
      });

      const data = (await upstream.json().catch(() => ({}))) as {
        id?: string;
        threadId?: string;
        error?: {message?: string};
      };

      if (!upstream.ok || !data.id) {
        res.status(upstream.status).json({
          error: data.error?.message || 'Unable to send email via Gmail.',
        });
        return;
      }

      res.status(201).json({
        id: data.id,
        threadId: data.threadId || '',
      });
    } catch {
      res.status(502).json({error: 'Failed to send email via Gmail API.'});
    }
  });

  router.post('/messages/:id/trash', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({error: 'Google sign-in required.'});
      return;
    }

    const messageId = sanitizeHeaderLine(req.params.id, 128);
    if (!messageId) {
      res.status(400).json({error: 'Invalid message ID.'});
      return;
    }

    try {
      const upstream = await gmailFetch(
        `/messages/${encodeURIComponent(messageId)}/trash`,
        token,
        {method: 'POST'}
      );
      const data = (await upstream.json().catch(() => ({}))) as {
        id?: string;
        error?: {message?: string};
      };

      if (!upstream.ok) {
        res.status(upstream.status).json({
          error: data.error?.message || 'Unable to move message to Trash.',
        });
        return;
      }

      res.json({ok: true, id: data.id || messageId});
    } catch {
      res.status(502).json({error: 'Failed to move message to Trash.'});
    }
  });

  return router;
}
