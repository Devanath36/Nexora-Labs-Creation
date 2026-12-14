import {apiUrl} from '../config/apiBase';
import {getAdminCsrfToken} from './adminAuthService';
import {getAccessToken} from './gmailAuthService';

export interface GmailLabel {
  id: string;
  name: string;
  type?: string;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
  labelIds: string[];
  isUnread: boolean;
}

export interface GmailMessageDetail extends GmailMessageSummary {
  bodyText: string;
}

export interface SendGmailPayload {
  to: string;
  subject: string;
  message: string;
  replyTo?: string;
  threadId?: string;
}

async function authorizedFetch(
  url: string,
  init?: RequestInit
): Promise<Response> {
  const token = await getAccessToken();
  if (!token) {
    throw new Error('AUTH_REQUIRED');
  }

  const csrfToken = getAdminCsrfToken();

  return fetch(apiUrl(url), {
    ...init,
    credentials: 'include',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(csrfToken ? {'X-CSRF-Token': csrfToken} : {}),
      ...(init?.headers ?? {}),
    },
  });
}

async function parseJsonOrThrow<T>(response: Response, fallback: string): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as T & {
    error?: string;
  };
  if (!response.ok) {
    if (response.status === 401 && data.error === 'Google sign-in required.') {
      throw new Error('AUTH_REQUIRED');
    }
    throw new Error(data.error || fallback);
  }
  return data;
}

export const gmailApiService = {
  async listLabels(): Promise<GmailLabel[]> {
    const res = await authorizedFetch('/api/gmail/labels');
    const data = await parseJsonOrThrow<{labels: GmailLabel[]}>(
      res,
      'Unable to fetch Gmail labels.'
    );
    return data.labels;
  },

  async listMessages(options: {
    label?: string;
    query?: string;
    maxResults?: number;
  }): Promise<GmailMessageSummary[]> {
    const params = new URLSearchParams();
    if (options.label) params.set('label', options.label);
    if (options.query) params.set('q', options.query);
    if (options.maxResults) params.set('maxResults', String(options.maxResults));

    const res = await authorizedFetch(`/api/gmail/messages?${params.toString()}`);
    const data = await parseJsonOrThrow<{messages: GmailMessageSummary[]}>(
      res,
      'Unable to fetch Gmail messages.'
    );
    return data.messages;
  },

  async getMessage(id: string): Promise<GmailMessageDetail> {
    const res = await authorizedFetch(
      `/api/gmail/messages/${encodeURIComponent(id)}`
    );
    return parseJsonOrThrow<GmailMessageDetail>(
      res,
      'Unable to load email content.'
    );
  },

  async sendEmail(
    payload: SendGmailPayload
  ): Promise<{id: string; threadId: string}> {
    const res = await authorizedFetch('/api/gmail/send', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow<{id: string; threadId: string}>(
      res,
      'Unable to send email via Gmail.'
    );
  },

  async trashMessage(id: string): Promise<{ok: boolean; id: string}> {
    const res = await authorizedFetch(
      `/api/gmail/messages/${encodeURIComponent(id)}/trash`,
      {method: 'POST'}
    );
    return parseJsonOrThrow<{ok: boolean; id: string}>(
      res,
      'Unable to move email to Trash.'
    );
  },
};
