import nodemailer from 'nodemailer';

export interface ValidatedEnquiry {
  fullName: string;
  email: string;
  companyOrOrganization: string;
  projectName?: string;
  serviceInterest: string;
  budgetRange: string;
  targetTimeline: string;
  projectSummary: string;
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  user: string;
  password: string;
  recipientEmail: string;
}

export interface SendEnquiryResult {
  messageId: string;
  submittedAt: string;
  clientAcknowledgementSent: boolean;
  clientAcknowledgementMessageId?: string;
}

export interface SmtpVerifyResult {
  ok: boolean;
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  requireTLS?: boolean;
  user: string;
  recipientEmail: string;
  userSource?: 'env' | 'default';
  passwordSource?: 'env' | 'unset';
  passwordLength?: number;
  has16CharAppPassword?: boolean;
  looksLikeGoogleAppPassword?: boolean;
  errorCode?: string;
  responseCode?: number;
  command?: string;
  safeMessage?: string;
}

export interface SmtpTestEmailResult {
  ok: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  recipientEmail: string;
  sentAt: string;
  messageId?: string;
  accepted?: string[];
  rejected?: string[];
  errorCode?: string;
  responseCode?: number;
  command?: string;
  safeMessage?: string;
}

export interface SmtpErrorDetails {
  code: string;
  responseCode?: number;
  command?: string;
  safeSummary: string;
  statusCode: number;
  userMessage: string;
}

const DEFAULT_SMTP_HOST = 'smtp.gmail.com';
const DEFAULT_SMTP_PORT = 465;
const DEFAULT_SMTP_USER = 'devanathdevanath36@gmail.com';
const DEFAULT_RECIPIENT_EMAIL = 'devanathdevanath36@gmail.com';
const EMAIL_SUBJECT = 'New Project Enquiry – Nexora Labs Creation';

const PLACEHOLDER_PASSWORD_VALUES = new Set([
  'GMAIL_APP_PASSWORD',
  'MY_GMAIL_APP_PASSWORD',
  'YOUR_GMAIL_APP_PASSWORD',
  'MY_SMTP_PASSWORD',
  'YOUR_SMTP_PASSWORD',
  'SMTP_PASSWORD',
  'APP_PASSWORD',
]);

function stripWrappingQuotes(value: string | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Safely trims leading/trailing whitespace from SMTP_PASSWORD without altering characters.
 * Collapses group spaces ONLY when the trimmed secret strictly matches Google's 4x4 App Password display format.
 */
function sanitizePasswordPreservingValue(
  rawValue: string | undefined,
  host: string
): string {
  if (typeof rawValue !== 'string') return '';
  const trimmed = rawValue.trim();
  if (!trimmed) return '';

  if (
    host.toLowerCase() === 'smtp.gmail.com' &&
    /^[a-z]{4}(?:[\s\u200B-\u200D\uFEFF]+[a-z]{4}){3}$/i.test(trimmed)
  ) {
    return trimmed.replace(/[\s\u200B-\u200D\uFEFF]+/g, '');
  }

  return trimmed;
}

function isGoogleAppPasswordShape(password: string): boolean {
  return /^[a-z]{16}$/i.test(password);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getSmtpConfig(): {
  config?: SmtpConfig;
  missingReason?: string;
  errorCode?: string;
  userSource: 'env' | 'default';
  passwordSource: 'env' | 'unset';
  passwordLength: number;
  has16CharAppPassword: boolean;
  looksLikeGoogleAppPassword: boolean;
} {
  const host = stripWrappingQuotes(process.env.SMTP_HOST) || DEFAULT_SMTP_HOST;
  const rawPort = stripWrappingQuotes(process.env.SMTP_PORT);
  const parsedPort = Number(rawPort || DEFAULT_SMTP_PORT);
  const port =
    Number.isFinite(parsedPort) && parsedPort > 0
      ? parsedPort
      : DEFAULT_SMTP_PORT;

  // Enforce standard TLS modes for Gmail ports 465 (SMTPS) and 587 (STARTTLS)
  const rawSecure = stripWrappingQuotes(process.env.SMTP_SECURE).toLowerCase();
  let secure = rawSecure ? rawSecure === 'true' : port === 465;
  let requireTLS = false;
  if (port === 465) {
    secure = true;
    requireTLS = false;
  } else if (port === 587) {
    secure = false;
    requireTLS = true;
  }

  const envUser = stripWrappingQuotes(process.env.SMTP_USER);
  const userSource: 'env' | 'default' = envUser ? 'env' : 'default';
  const user = (envUser || DEFAULT_SMTP_USER).trim();

  const password = sanitizePasswordPreservingValue(
    process.env.SMTP_PASSWORD,
    host
  );
  const passwordSource: 'env' | 'unset' = password ? 'env' : 'unset';
  const passwordLength = password.length;
  const has16CharAppPassword =
    passwordLength === 16 && /^[a-z0-9]{16}$/i.test(password);
  const looksLikeGoogleAppPassword =
    host.toLowerCase() !== 'smtp.gmail.com' ||
    isGoogleAppPasswordShape(password);

  const recipientEmail =
    stripWrappingQuotes(process.env.ENQUIRY_RECIPIENT_EMAIL) ||
    DEFAULT_RECIPIENT_EMAIL;

  const emailAddressPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (
    !emailAddressPattern.test(user) ||
    !emailAddressPattern.test(recipientEmail)
  ) {
    return {
      errorCode: 'INVALID_SMTP_EMAIL',
      missingReason:
        'SMTP_USER and ENQUIRY_RECIPIENT_EMAIL must be configured as valid email addresses.',
      userSource,
      passwordSource,
      passwordLength,
      has16CharAppPassword,
      looksLikeGoogleAppPassword,
    };
  }

  if (!password) {
    return {
      errorCode: 'MISSING_SMTP_PASSWORD',
      missingReason:
        'Email delivery is not configured on the server yet (missing SMTP_PASSWORD). Please configure a 16-character Google App Password in server environment secrets.',
      userSource,
      passwordSource,
      passwordLength: 0,
      has16CharAppPassword: false,
      looksLikeGoogleAppPassword: false,
    };
  }

  if (PLACEHOLDER_PASSWORD_VALUES.has(password.toUpperCase())) {
    return {
      errorCode: 'PLACEHOLDER_SMTP_PASSWORD',
      missingReason:
        'SMTP_PASSWORD is still set to a placeholder value. Please replace it with your 16-character Google App Password in server environment secrets.',
      userSource,
      passwordSource,
      passwordLength,
      has16CharAppPassword: false,
      looksLikeGoogleAppPassword: false,
    };
  }

  return {
    config: {
      host,
      port,
      secure,
      requireTLS,
      user,
      password,
      recipientEmail,
    },
    userSource,
    passwordSource,
    passwordLength,
    has16CharAppPassword,
    looksLikeGoogleAppPassword,
  };
}

export function isSmtpConfigured(): boolean {
  const {config} = getSmtpConfig();
  return Boolean(config);
}

function createSmtpTransporter(config: SmtpConfig) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: config.requireTLS,
    auth: {
      user: config.user,
      pass: config.password,
    },
    tls: {
      minVersion: 'TLSv1.2',
    },
    logger: false,
    debug: false,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
}

export function classifySmtpError(
  err: unknown,
  redactedSecret?: string
): SmtpErrorDetails {
  const errorObj = err as Error & {
    code?: string;
    responseCode?: number;
    command?: string;
    response?: string;
    statusCode?: number;
  };

  const code = errorObj.code || 'SMTP_ERROR';
  const responseCode = errorObj.responseCode;
  const command = errorObj.command;
  let rawMessage = errorObj.response || errorObj.message || 'Unknown SMTP error';

  if (redactedSecret && redactedSecret.length >= 4) {
    rawMessage = rawMessage.split(redactedSecret).join('[REDACTED]');
  }

  // Redact anything resembling a base64 auth token or credential string
  const safeSummary = rawMessage
    .replace(/AUTH\s+(PLAIN|LOGIN)\s+\S+/gi, 'AUTH $1 [REDACTED]')
    .slice(0, 260);

  if (errorObj.statusCode === 503) {
    return {
      code,
      responseCode,
      command,
      safeSummary,
      statusCode: 503,
      userMessage: safeSummary,
    };
  }

  if (code === 'EAUTH' || responseCode === 535 || responseCode === 534) {
    return {
      code,
      responseCode,
      command,
      safeSummary,
      statusCode: 502,
      userMessage:
        'Gmail SMTP authentication failed (535). Please ensure 2-Step Verification is enabled on the Google account and that SMTP_PASSWORD in server environment secrets is an active 16-character Google App Password (not a regular Gmail account password).',
    };
  }

  if (
    code === 'ECONNECTION' ||
    code === 'ETIMEDOUT' ||
    code === 'ESOCKET' ||
    code === 'ENOTFOUND' ||
    code === 'ECONNREFUSED'
  ) {
    return {
      code,
      responseCode,
      command,
      safeSummary,
      statusCode: 502,
      userMessage:
        'Could not establish an encrypted connection to Gmail SMTP (smtp.gmail.com). Please verify SMTP_HOST, SMTP_PORT (465/587), and SMTP_SECURE settings.',
    };
  }

  return {
    code,
    responseCode,
    command,
    safeSummary,
    statusCode: 502,
    userMessage:
      'Email delivery failed due to an SMTP server rejection. Please verify Gmail SMTP configuration and try again.',
  };
}

export async function verifySmtpConnection(): Promise<SmtpVerifyResult> {
  const {
    config,
    missingReason,
    errorCode,
    userSource,
    passwordSource,
    passwordLength,
    has16CharAppPassword,
    looksLikeGoogleAppPassword,
  } = getSmtpConfig();

  if (!config) {
    return {
      ok: false,
      configured: false,
      host: stripWrappingQuotes(process.env.SMTP_HOST) || DEFAULT_SMTP_HOST,
      port: Number(stripWrappingQuotes(process.env.SMTP_PORT) || DEFAULT_SMTP_PORT),
      secure: true,
      requireTLS: false,
      user: stripWrappingQuotes(process.env.SMTP_USER) || DEFAULT_SMTP_USER,
      recipientEmail:
        stripWrappingQuotes(process.env.ENQUIRY_RECIPIENT_EMAIL) ||
        DEFAULT_RECIPIENT_EMAIL,
      userSource,
      passwordSource,
      passwordLength,
      has16CharAppPassword,
      looksLikeGoogleAppPassword,
      errorCode: errorCode || 'MISSING_SMTP_PASSWORD',
      safeMessage: missingReason,
    };
  }

  const transporter = createSmtpTransporter(config);
  try {
    await transporter.verify();
    return {
      ok: true,
      configured: true,
      host: config.host,
      port: config.port,
      secure: config.secure,
      requireTLS: config.requireTLS,
      user: config.user,
      recipientEmail: config.recipientEmail,
      userSource,
      passwordSource,
      passwordLength,
      has16CharAppPassword,
      looksLikeGoogleAppPassword,
    };
  } catch (err) {
    const details = classifySmtpError(err, config.password);
    return {
      ok: false,
      configured: true,
      host: config.host,
      port: config.port,
      secure: config.secure,
      requireTLS: config.requireTLS,
      user: config.user,
      recipientEmail: config.recipientEmail,
      userSource,
      passwordSource,
      passwordLength,
      has16CharAppPassword,
      looksLikeGoogleAppPassword,
      errorCode: details.code,
      responseCode: details.responseCode,
      command: details.command,
      safeMessage: details.userMessage,
    };
  } finally {
    transporter.close();
  }
}

export async function sendSmtpTestEmail(params: {
  recipientEmail?: string;
  requestedByAdmin?: string;
}): Promise<SmtpTestEmailResult> {
  const {config, missingReason, errorCode} = getSmtpConfig();
  const sentAt = new Date().toISOString();

  if (!config) {
    return {
      ok: false,
      host: stripWrappingQuotes(process.env.SMTP_HOST) || DEFAULT_SMTP_HOST,
      port: Number(stripWrappingQuotes(process.env.SMTP_PORT) || DEFAULT_SMTP_PORT),
      secure: true,
      user: stripWrappingQuotes(process.env.SMTP_USER) || DEFAULT_SMTP_USER,
      recipientEmail:
        params.recipientEmail?.trim() ||
        stripWrappingQuotes(process.env.ENQUIRY_RECIPIENT_EMAIL) ||
        DEFAULT_RECIPIENT_EMAIL,
      sentAt,
      errorCode: errorCode || 'MISSING_SMTP_PASSWORD',
      safeMessage: missingReason,
    };
  }

  const targetEmail = (params.recipientEmail || config.recipientEmail).trim();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(targetEmail) || /[\r\n]/.test(targetEmail)) {
    return {
      ok: false,
      host: config.host,
      port: config.port,
      secure: config.secure,
      user: config.user,
      recipientEmail: targetEmail,
      sentAt,
      errorCode: 'INVALID_RECIPIENT_EMAIL',
      safeMessage: 'Recipient email address is invalid.',
    };
  }

  const transporter = createSmtpTransporter(config);
  try {
    await transporter.verify();
    const info = await transporter.sendMail({
      from: `"Nexora Labs Creation" <${config.user}>`,
      to: targetEmail,
      replyTo: config.recipientEmail,
      subject: 'SMTP Verification Test – Nexora Labs Creation',
      html: `
        <div style="font-family: Arial, Helvetica, sans-serif; color: #F5F3EF; max-width: 560px; margin: 0 auto; border: 1px solid #333330; border-radius: 12px; overflow: hidden; background-color: #080909;">
          <div style="background-color: #121313; padding: 22px 26px; border-bottom: 1px solid #B8955A;">
            <p style="margin: 0; font-size: 11px; color: #D7BD8A; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase;">Nexora Labs Creation · System Diagnostics</p>
            <h1 style="margin: 8px 0 0; font-size: 20px; color: #F5F3EF;">Gmail SMTP Delivery Verified</h1>
          </div>
          <div style="background-color: #121313; padding: 24px 26px; font-size: 14px; line-height: 1.6; color: #AAA9A3;">
            <p style="margin: 0 0 12px; color: #F5F3EF;">
              This diagnostic test confirms encrypted SMTP authentication and outbound mail delivery are functioning properly.
            </p>
            <p style="margin: 0;">Host: <strong style="color: #D7BD8A;">${escapeHtml(config.host)}:${config.port}</strong></p>
            <p style="margin: 4px 0 0;">Sender: <strong style="color: #F5F3EF;">${escapeHtml(config.user)}</strong></p>
            <p style="margin: 4px 0 0;">Timestamp (UTC): <strong style="color: #F5F3EF;">${escapeHtml(sentAt)}</strong></p>
            ${
              params.requestedByAdmin
                ? `<p style="margin: 4px 0 0;">Triggered by: <strong style="color: #F5F3EF;">${escapeHtml(params.requestedByAdmin)}</strong></p>`
                : ''
            }
          </div>
        </div>
      `.trim(),
      text: [
        'Nexora Labs Creation · Gmail SMTP Delivery Verified',
        '',
        `Host: ${config.host}:${config.port} (secure=${String(config.secure)})`,
        `Sender: ${config.user}`,
        `Timestamp (UTC): ${sentAt}`,
        params.requestedByAdmin ? `Triggered by: ${params.requestedByAdmin}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    });

    return {
      ok: Boolean(info.messageId),
      host: config.host,
      port: config.port,
      secure: config.secure,
      user: config.user,
      recipientEmail: targetEmail,
      sentAt,
      messageId: info.messageId,
      accepted: Array.isArray(info.accepted)
        ? info.accepted.map((a) => String(a))
        : [],
      rejected: Array.isArray(info.rejected)
        ? info.rejected.map((r) => String(r))
        : [],
    };
  } catch (err) {
    const details = classifySmtpError(err, config.password);
    return {
      ok: false,
      host: config.host,
      port: config.port,
      secure: config.secure,
      user: config.user,
      recipientEmail: targetEmail,
      sentAt,
      errorCode: details.code,
      responseCode: details.responseCode,
      command: details.command,
      safeMessage: details.userMessage,
    };
  } finally {
    transporter.close();
  }
}

function buildEmailHtml(
  enquiry: ValidatedEnquiry,
  referenceId: string,
  submittedAtFormatted: string
): string {
  const companyLabel = enquiry.companyOrOrganization || 'Not provided';
  const projectLabel = enquiry.projectName || 'Not specified';
  const summaryHtml = escapeHtml(enquiry.projectSummary).replace(/\n/g, '<br />');

  return `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #14231D; max-width: 640px; margin: 0 auto; border: 1px solid #d6cfb8; border-radius: 12px; overflow: hidden;">
      <div style="background-color: #14231D; color: #E7DDC2; padding: 24px 28px;">
        <p style="margin: 0; font-size: 12px; color: #B69A55; font-weight: 600;">Nexora Labs Creation · A D Hub Studios Initiative</p>
        <h1 style="margin: 8px 0 0; font-size: 20px; color: #E7DDC2;">New Project Enquiry</h1>
        <p style="margin: 6px 0 0; font-size: 12px; color: #B8B3A4;">Reference: ${escapeHtml(referenceId)}</p>
      </div>
      <div style="background-color: #ffffff; padding: 24px 28px;">
        <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
          <tr>
            <td style="padding: 8px 0; font-weight: 600; color: #254436; width: 210px; vertical-align: top;">Full Name</td>
            <td style="padding: 8px 0; color: #14231D;">${escapeHtml(enquiry.fullName)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; font-weight: 600; color: #254436; vertical-align: top;">Visitor Email Address</td>
            <td style="padding: 8px 0; color: #14231D;">${escapeHtml(enquiry.email)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; font-weight: 600; color: #254436; vertical-align: top;">Company or Organization</td>
            <td style="padding: 8px 0; color: #14231D;">${escapeHtml(companyLabel)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; font-weight: 600; color: #254436; vertical-align: top;">Project Name</td>
            <td style="padding: 8px 0; color: #14231D;">${escapeHtml(projectLabel)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; font-weight: 600; color: #254436; vertical-align: top;">Primary Service Needed</td>
            <td style="padding: 8px 0; color: #14231D;">${escapeHtml(enquiry.serviceInterest)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; font-weight: 600; color: #254436; vertical-align: top;">Scope / Budget Preference</td>
            <td style="padding: 8px 0; color: #14231D;">${escapeHtml(enquiry.budgetRange)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; font-weight: 600; color: #254436; vertical-align: top;">Target Timeline</td>
            <td style="padding: 8px 0; color: #14231D;">${escapeHtml(enquiry.targetTimeline)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; font-weight: 600; color: #254436; vertical-align: top;">Submission Date &amp; Time</td>
            <td style="padding: 8px 0; color: #14231D;">${escapeHtml(submittedAtFormatted)}</td>
          </tr>
        </table>

        <div style="margin-top: 20px; padding-top: 16px; border-top: 1px solid #e5e0cf;">
          <p style="margin: 0 0 8px; font-weight: 600; color: #254436; font-size: 14px;">Project Scope &amp; Goals</p>
          <div style="font-size: 14px; line-height: 1.6; color: #14231D;">${summaryHtml}</div>
        </div>
      </div>
    </div>
  `.trim();
}

function buildEmailText(
  enquiry: ValidatedEnquiry,
  referenceId: string,
  submittedAtFormatted: string
): string {
  return [
    EMAIL_SUBJECT,
    `Reference: ${referenceId}`,
    `Submission Date and Time: ${submittedAtFormatted}`,
    '',
    `Full Name: ${enquiry.fullName}`,
    `Visitor Email Address: ${enquiry.email}`,
    `Company or Organization: ${enquiry.companyOrOrganization || 'Not provided'}`,
    `Project Name: ${enquiry.projectName || 'Not specified'}`,
    `Primary Service Needed: ${enquiry.serviceInterest}`,
    `Scope / Budget Preference: ${enquiry.budgetRange}`,
    `Target Timeline: ${enquiry.targetTimeline}`,
    '',
    'Project Scope & Goals:',
    enquiry.projectSummary,
  ].join('\n');
}

function resolveSubmittedProjectName(enquiry: ValidatedEnquiry): string {
  if (enquiry.projectName && enquiry.projectName.trim()) {
    return enquiry.projectName.trim();
  }
  if (enquiry.companyOrOrganization && enquiry.companyOrOrganization.trim()) {
    return `${enquiry.companyOrOrganization.trim()} — ${enquiry.serviceInterest}`;
  }
  return enquiry.serviceInterest;
}

function buildClientAcknowledgementHtml(
  enquiry: ValidatedEnquiry,
  referenceId: string,
  submittedAtFormatted: string
): string {
  const projectLabel = resolveSubmittedProjectName(enquiry);
  return `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #121313; max-width: 640px; margin: 0 auto; border: 1px solid #333330; border-radius: 12px; overflow: hidden; background-color: #080909;">
      <div style="background-color: #121313; color: #F5F3EF; padding: 24px 28px; border-bottom: 1px solid #333330;">
        <p style="margin: 0; font-size: 12px; color: #D7BD8A; font-weight: 600;">Nexora Labs Creation · A D Hub Studios Initiative</p>
        <h1 style="margin: 8px 0 0; font-size: 20px; color: #F5F3EF;">We Received Your Project Enquiry</h1>
      </div>
      <div style="background-color: #121313; color: #F5F3EF; padding: 24px 28px; font-size: 14px; line-height: 1.6;">
        <p style="margin: 0 0 14px;">Hi ${escapeHtml(enquiry.fullName)},</p>
        <p style="margin: 0 0 18px; color: #AAA9A3;">
          Thank you for contacting Nexora Labs Creation. This automated message confirms that our studio has received your project enquiry and will review your requirements shortly.
        </p>
        <table style="width: 100%; border-collapse: collapse; font-size: 14px; background-color: #080909; border: 1px solid #333330; border-radius: 8px;">
          <tr>
            <td style="padding: 10px 14px; font-weight: 600; color: #D7BD8A; width: 190px;">Enquiry Reference ID</td>
            <td style="padding: 10px 14px; color: #F5F3EF; font-family: monospace;">${escapeHtml(referenceId)}</td>
          </tr>
          <tr>
            <td style="padding: 10px 14px; font-weight: 600; color: #D7BD8A;">Submitted Project Name</td>
            <td style="padding: 10px 14px; color: #F5F3EF;">${escapeHtml(projectLabel)}</td>
          </tr>
          <tr>
            <td style="padding: 10px 14px; font-weight: 600; color: #D7BD8A;">Requested Service</td>
            <td style="padding: 10px 14px; color: #F5F3EF;">${escapeHtml(enquiry.serviceInterest)}</td>
          </tr>
          <tr>
            <td style="padding: 10px 14px; font-weight: 600; color: #D7BD8A;">Submission Date</td>
            <td style="padding: 10px 14px; color: #F5F3EF;">${escapeHtml(submittedAtFormatted)}</td>
          </tr>
        </table>
        <p style="margin: 18px 0 0; font-size: 13px; color: #AAA9A3;">
          Need to add more details? Simply reply to this email and quote reference <strong style="color: #D7BD8A;">${escapeHtml(referenceId)}</strong>.
        </p>
      </div>
    </div>
  `.trim();
}

function buildClientAcknowledgementText(
  enquiry: ValidatedEnquiry,
  referenceId: string,
  submittedAtFormatted: string
): string {
  const projectLabel = resolveSubmittedProjectName(enquiry);
  return [
    'Nexora Labs Creation · A D Hub Studios Initiative',
    'We Received Your Project Enquiry',
    '',
    `Hi ${enquiry.fullName},`,
    '',
    'Thank you for contacting Nexora Labs Creation. This confirms that our studio has received your project enquiry and will review your requirements shortly.',
    '',
    `Enquiry Reference ID: ${referenceId}`,
    `Submitted Project Name: ${projectLabel}`,
    `Requested Service: ${enquiry.serviceInterest}`,
    `Submission Date: ${submittedAtFormatted}`,
    '',
    `If you have additional details to share, reply to this email and mention reference ${referenceId}.`,
  ].join('\n');
}

export async function sendEnquiryEmail(
  enquiry: ValidatedEnquiry,
  referenceId: string,
  submittedAt: Date
): Promise<SendEnquiryResult> {
  const {config, missingReason} = getSmtpConfig();
  if (!config) {
    const err = new Error(missingReason || 'SMTP configuration incomplete.');
    (err as Error & {statusCode?: number}).statusCode = 503;
    throw err;
  }

  const submittedAtIso = submittedAt.toISOString();
  const submittedAtFormatted = `${submittedAt.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  })} IST (${submittedAtIso})`;

  const transporter = createSmtpTransporter(config);

  try {
    await transporter.verify();

    const info = await transporter.sendMail({
      from: `"Nexora Labs Creation" <${config.user}>`,
      to: config.recipientEmail,
      replyTo: enquiry.email,
      subject: EMAIL_SUBJECT,
      html: buildEmailHtml(enquiry, referenceId, submittedAtFormatted),
      text: buildEmailText(enquiry, referenceId, submittedAtFormatted),
    });

    if (!info.messageId) {
      throw new Error('SMTP server did not return a message confirmation ID.');
    }

    let clientAcknowledgementSent = false;
    let clientAcknowledgementMessageId: string | undefined;

    if (process.env.ENABLE_CLIENT_ACKNOWLEDGEMENT !== 'false') {
      try {
        const ackInfo = await transporter.sendMail({
          from: `"Nexora Labs Creation" <${config.user}>`,
          to: enquiry.email,
          replyTo: config.recipientEmail,
          subject: `Enquiry Confirmation [${referenceId}] – Nexora Labs Creation`,
          html: buildClientAcknowledgementHtml(
            enquiry,
            referenceId,
            submittedAtFormatted
          ),
          text: buildClientAcknowledgementText(
            enquiry,
            referenceId,
            submittedAtFormatted
          ),
        });
        if (ackInfo.messageId) {
          clientAcknowledgementSent = true;
          clientAcknowledgementMessageId = ackInfo.messageId;
        }
      } catch (ackErr) {
        const ackDetails = classifySmtpError(ackErr, config.password);
        console.log(
          `[enquiry-smtp] client acknowledgement skipped (ref=${referenceId}, code=${ackDetails.code})`
        );
      }
    }

    return {
      messageId: info.messageId,
      submittedAt: submittedAtIso,
      clientAcknowledgementSent,
      clientAcknowledgementMessageId,
    };
  } finally {
    transporter.close();
  }
}

export async function sendQuotationEmail(params: {
  recipientEmail: string;
  clientName: string;
  quoteNumber: string;
  versionNumber: number;
  projectTitle: string;
  formattedTotal: string;
  validUntil: string | null;
  accessUrl: string;
  clientMessage?: string | null;
}): Promise<{sent: boolean; messageId?: string; reason?: string}> {
  const {config, missingReason} = getSmtpConfig();
  if (!config) {
    return {
      sent: false,
      reason:
        missingReason ||
        'SMTP not configured — quotation recorded in Client Portal.',
    };
  }
  const safeUrl = validateHttpUrl(params.accessUrl);
  if (!safeUrl) {
    return {sent: false, reason: 'Invalid quotation link URL.'};
  }

  const trimmedNote = params.clientMessage?.trim() || '';

  const transporter = createSmtpTransporter(config);
  try {
    await transporter.verify();
    const info = await transporter.sendMail({
      from: `"Nexora Labs Creation" <${config.user}>`,
      to: params.recipientEmail,
      replyTo: config.recipientEmail,
      subject: `Project Quotation ${params.quoteNumber} (v${params.versionNumber}) – Nexora Labs Creation`,
      html: `
        <div style="font-family: Arial, Helvetica, sans-serif; color: #F5F3EF; max-width: 640px; margin: 0 auto; border: 1px solid #333330; border-radius: 12px; overflow: hidden; background-color: #080909;">
          <div style="background-color: #121313; padding: 24px 28px; border-bottom: 1px solid #333330;">
            <p style="margin: 0; font-size: 12px; color: #D7BD8A; font-weight: 600;">Nexora Labs Creation · A D Hub Studios Initiative</p>
            <h1 style="margin: 8px 0 0; font-size: 20px; color: #F5F3EF;">Project Quotation ${escapeHtml(params.quoteNumber)} (v${params.versionNumber})</h1>
          </div>
          <div style="background-color: #121313; padding: 24px 28px; font-size: 14px; line-height: 1.6;">
            <p style="margin: 0 0 12px;">Hi ${escapeHtml(params.clientName)},</p>
            <p style="margin: 0 0 18px; color: #AAA9A3;">
              Your quotation for <strong style="color: #F5F3EF;">${escapeHtml(params.projectTitle)}</strong> is ready to view and download in your Client Portal.
            </p>
            ${
              trimmedNote
                ? `<div style="margin: 0 0 18px; padding: 12px 14px; border-left: 3px solid #B8955A; background-color: #080909; color: #F5F3EF; font-size: 13px;">${escapeHtml(trimmedNote)}</div>`
                : ''
            }
            <table style="width: 100%; border-collapse: collapse; font-size: 14px; background-color: #080909; border: 1px solid #333330;">
              <tr>
                <td style="padding: 10px 14px; font-weight: 600; color: #D7BD8A;">Reference</td>
                <td style="padding: 10px 14px; color: #F5F3EF; font-family: monospace;">${escapeHtml(params.quoteNumber)} · v${params.versionNumber}</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; font-weight: 600; color: #D7BD8A;">Quotation Total</td>
                <td style="padding: 10px 14px; color: #F5F3EF; font-weight: 700;">${escapeHtml(params.formattedTotal)}</td>
              </tr>
              ${
                params.validUntil
                  ? `<tr><td style="padding: 10px 14px; font-weight: 600; color: #D7BD8A;">Valid Until</td><td style="padding: 10px 14px; color: #F5F3EF;">${escapeHtml(params.validUntil)}</td></tr>`
                  : ''
              }
            </table>
            <p style="margin: 22px 0;">
              <a href="${escapeHtml(safeUrl)}" style="display: inline-block; background-color: #B8955A; color: #080909; padding: 12px 22px; border-radius: 8px; text-decoration: none; font-weight: 700;">View &amp; Respond to Quotation</a>
            </p>
            <p style="margin: 0; font-size: 12px; color: #AAA9A3;">
              If the button does not open, copy this link into your browser:<br />
              <span style="color: #D7BD8A; word-break: break-all;">${escapeHtml(safeUrl)}</span>
            </p>
          </div>
        </div>
      `.trim(),
      text: [
        'Nexora Labs Creation · A D Hub Studios Initiative',
        `Project Quotation ${params.quoteNumber} (v${params.versionNumber})`,
        '',
        `Hi ${params.clientName},`,
        `Your quotation for ${params.projectTitle} is ready to view and download in your Client Portal.`,
        trimmedNote ? `Note: ${trimmedNote}` : '',
        `Quotation Total: ${params.formattedTotal}`,
        params.validUntil ? `Valid Until: ${params.validUntil}` : '',
        '',
        `View & respond online: ${safeUrl}`,
      ]
        .filter(Boolean)
        .join('\n'),
    });
    return {sent: Boolean(info.messageId), messageId: info.messageId};
  } catch (err) {
    const details = classifySmtpError(err, config.password);
    return {sent: false, reason: details.userMessage};
  } finally {
    transporter.close();
  }
}

function validateHttpUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function sendClientInviteEmail(params: {
  recipientEmail: string;
  clientName: string;
  inviteUrl: string;
  expiresAt: string;
}): Promise<{sent: boolean; reason?: string}> {
  const {config, missingReason} = getSmtpConfig();
  if (!config) {
    return {sent: false, reason: missingReason || 'SMTP not configured.'};
  }
  const safeUrl = validateHttpUrl(params.inviteUrl);
  if (!safeUrl) {
    return {sent: false, reason: 'Invalid portal invite URL.'};
  }

  const transporter = createSmtpTransporter(config);
  try {
    await transporter.verify();
    const info = await transporter.sendMail({
      from: `"Nexora Labs Creation" <${config.user}>`,
      to: params.recipientEmail,
      replyTo: config.recipientEmail,
      subject: 'Your Client Portal Invitation – Nexora Labs Creation',
      html: `
        <div style="font-family: Arial, Helvetica, sans-serif; color: #F5F3EF; max-width: 600px; margin: 0 auto; border: 1px solid #333330; border-radius: 12px; overflow: hidden; background-color: #080909;">
          <div style="background-color: #121313; padding: 24px 28px; border-bottom: 1px solid #333330;">
            <p style="margin: 0; font-size: 12px; color: #D7BD8A; font-weight: 600;">Nexora Labs Creation · A D Hub Studios Initiative</p>
            <h1 style="margin: 8px 0 0; font-size: 20px; color: #F5F3EF;">Client Portal Access Ready</h1>
          </div>
          <div style="background-color: #121313; padding: 24px 28px; font-size: 14px; line-height: 1.6;">
            <p style="margin: 0 0 12px;">Hi ${escapeHtml(params.clientName)},</p>
            <p style="margin: 0 0 16px; color: #AAA9A3;">
              You have been invited to the Nexora Labs Creation Client Portal to track project progress, milestones, quotations, and direct studio messages.
            </p>
            <p style="margin: 20px 0;">
              <a href="${escapeHtml(safeUrl)}" style="display: inline-block; background-color: #B8955A; color: #080909; padding: 12px 22px; border-radius: 8px; text-decoration: none; font-weight: 700;">Activate Client Portal Account</a>
            </p>
            <p style="margin: 0; font-size: 12px; color: #AAA9A3;">
              This invitation expires on ${escapeHtml(params.expiresAt)}.<br />
              <span style="color: #D7BD8A; word-break: break-all;">${escapeHtml(safeUrl)}</span>
            </p>
          </div>
        </div>
      `.trim(),
      text: [
        'Nexora Labs Creation · Client Portal Invitation',
        '',
        `Hi ${params.clientName},`,
        'Activate your Client Portal account to view project progress, milestones, quotations, and direct studio messages:',
        safeUrl,
        `Expires: ${params.expiresAt}`,
      ].join('\n'),
    });
    return {sent: Boolean(info.messageId)};
  } catch (err) {
    const details = classifySmtpError(err, config.password);
    return {sent: false, reason: details.userMessage};
  } finally {
    transporter.close();
  }
}

export async function sendClientPasswordResetEmail(params: {
  recipientEmail: string;
  clientName: string;
  resetUrl: string;
  expiresAt: string;
}): Promise<{sent: boolean; reason?: string}> {
  const {config, missingReason} = getSmtpConfig();
  if (!config) {
    return {sent: false, reason: missingReason || 'SMTP not configured.'};
  }
  const safeUrl = validateHttpUrl(params.resetUrl);
  if (!safeUrl) {
    return {sent: false, reason: 'Invalid reset URL.'};
  }

  const transporter = createSmtpTransporter(config);
  try {
    await transporter.verify();
    const info = await transporter.sendMail({
      from: `"Nexora Labs Creation" <${config.user}>`,
      to: params.recipientEmail,
      replyTo: config.recipientEmail,
      subject: 'Client Portal Password Reset – Nexora Labs Creation',
      html: `
        <div style="font-family: Arial, Helvetica, sans-serif; color: #F5F3EF; max-width: 600px; margin: 0 auto; border: 1px solid #333330; border-radius: 12px; overflow: hidden; background-color: #080909;">
          <div style="background-color: #121313; padding: 24px 28px; border-bottom: 1px solid #333330;">
            <p style="margin: 0; font-size: 12px; color: #D7BD8A; font-weight: 600;">Nexora Labs Creation · Client Portal</p>
            <h1 style="margin: 8px 0 0; font-size: 20px; color: #F5F3EF;">Password Reset Request</h1>
          </div>
          <div style="background-color: #121313; padding: 24px 28px; font-size: 14px; line-height: 1.6;">
            <p style="margin: 0 0 12px;">Hi ${escapeHtml(params.clientName)},</p>
            <p style="margin: 0 0 16px; color: #AAA9A3;">
              We received a request to reset your Client Portal password. If you did not request this, you can safely ignore this email.
            </p>
            <p style="margin: 20px 0;">
              <a href="${escapeHtml(safeUrl)}" style="display: inline-block; background-color: #B8955A; color: #080909; padding: 12px 22px; border-radius: 8px; text-decoration: none; font-weight: 700;">Set New Password</a>
            </p>
            <p style="margin: 0; font-size: 12px; color: #AAA9A3;">
              Expires: ${escapeHtml(params.expiresAt)}
            </p>
          </div>
        </div>
      `.trim(),
      text: [
        'Nexora Labs Creation · Client Portal Password Reset',
        '',
        `Hi ${params.clientName},`,
        'Reset your Client Portal password using the link below:',
        safeUrl,
        `Expires: ${params.expiresAt}`,
      ].join('\n'),
    });
    return {sent: Boolean(info.messageId)};
  } catch (err) {
    const details = classifySmtpError(err, config.password);
    return {sent: false, reason: details.userMessage};
  } finally {
    transporter.close();
  }
}

export async function sendProjectNotificationEmail(params: {
  recipientEmail: string;
  recipientName: string;
  subject: string;
  heading: string;
  bodyText: string;
  portalUrl?: string;
}): Promise<{sent: boolean; reason?: string}> {
  const {config, missingReason} = getSmtpConfig();
  if (!config) {
    return {sent: false, reason: missingReason || 'SMTP not configured.'};
  }
  const safeUrl = params.portalUrl ? validateHttpUrl(params.portalUrl) : null;

  const transporter = createSmtpTransporter(config);
  try {
    await transporter.verify();
    const info = await transporter.sendMail({
      from: `"Nexora Labs Creation" <${config.user}>`,
      to: params.recipientEmail,
      replyTo: config.recipientEmail,
      subject: params.subject,
      html: `
        <div style="font-family: Arial, Helvetica, sans-serif; color: #F5F3EF; max-width: 600px; margin: 0 auto; border: 1px solid #333330; border-radius: 12px; overflow: hidden; background-color: #080909;">
          <div style="background-color: #121313; padding: 24px 28px; border-bottom: 1px solid #333330;">
            <p style="margin: 0; font-size: 12px; color: #D7BD8A; font-weight: 600;">Nexora Labs Creation · Client Portal Update</p>
            <h1 style="margin: 8px 0 0; font-size: 19px; color: #F5F3EF;">${escapeHtml(params.heading)}</h1>
          </div>
          <div style="background-color: #121313; padding: 24px 28px; font-size: 14px; line-height: 1.6;">
            <p style="margin: 0 0 12px;">Hi ${escapeHtml(params.recipientName)},</p>
            <p style="margin: 0 0 18px; color: #AAA9A3;">${escapeHtml(params.bodyText)}</p>
            ${
              safeUrl
                ? `<p style="margin: 18px 0 0;"><a href="${escapeHtml(safeUrl)}" style="display: inline-block; background-color: #B8955A; color: #080909; padding: 10px 18px; border-radius: 8px; text-decoration: none; font-weight: 700;">Open Client Portal</a></p>`
                : ''
            }
          </div>
        </div>
      `.trim(),
      text: [
        params.heading,
        '',
        `Hi ${params.recipientName},`,
        params.bodyText,
        safeUrl ? `\nOpen Client Portal: ${safeUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    });
    return {sent: Boolean(info.messageId)};
  } catch (err) {
    const details = classifySmtpError(err, config.password);
    return {sent: false, reason: details.userMessage};
  } finally {
    transporter.close();
  }
}

export async function sendAdminPasswordRecoveryEmail(params: {
  recipientEmail: string;
  adminName: string;
  recoveryUrl: string;
  expiresAt: string;
}): Promise<{sent: boolean; reason?: string}> {
  const {config, missingReason} = getSmtpConfig();
  if (!config) {
    return {sent: false, reason: missingReason || 'SMTP not configured.'};
  }
  const safeUrl = validateHttpUrl(params.recoveryUrl);
  if (!safeUrl) {
    return {sent: false, reason: 'Invalid recovery URL.'};
  }

  const transporter = createSmtpTransporter(config);
  try {
    await transporter.verify();
    const info = await transporter.sendMail({
      from: `"Nexora Labs Creation" <${config.user}>`,
      to: params.recipientEmail,
      replyTo: config.recipientEmail,
      subject: 'Studio Control Password Recovery – Nexora Labs Creation',
      html: `
        <div style="font-family: Arial, Helvetica, sans-serif; color: #F5F3EF; max-width: 600px; margin: 0 auto; border: 1px solid #333330; border-radius: 12px; overflow: hidden; background-color: #080909;">
          <div style="background-color: #121313; padding: 24px 28px; border-bottom: 1px solid #333330;">
            <p style="margin: 0; font-size: 12px; color: #D7BD8A; font-weight: 600;">D Hub Studios · Studio Control Security</p>
            <h1 style="margin: 8px 0 0; font-size: 20px; color: #F5F3EF;">Administrator Password Recovery</h1>
          </div>
          <div style="background-color: #121313; padding: 24px 28px; font-size: 14px; line-height: 1.6;">
            <p style="margin: 0 0 12px;">Hi ${escapeHtml(params.adminName)},</p>
            <p style="margin: 0 0 16px; color: #AAA9A3;">
              We received a request to recover access to your Studio Control administrator account. Use the one-time link below within 20 minutes to choose a new password.
            </p>
            <p style="margin: 20px 0;">
              <a href="${escapeHtml(safeUrl)}" style="display: inline-block; background-color: #B8955A; color: #080909; padding: 12px 22px; border-radius: 8px; text-decoration: none; font-weight: 700;">Reset Administrator Password</a>
            </p>
            <p style="margin: 0 0 12px; font-size: 12px; color: #AAA9A3;">
              If you did not request this recovery link, you can safely ignore this email. All active sessions will be invalidated once the password is reset.
            </p>
            <p style="margin: 0; font-size: 12px; color: #AAA9A3;">
              Expires: ${escapeHtml(params.expiresAt)}
            </p>
          </div>
        </div>
      `.trim(),
      text: [
        'D Hub Studios · Studio Control Password Recovery',
        '',
        `Hi ${params.adminName},`,
        'Use this one-time link within 20 minutes to reset your Studio Control administrator password:',
        safeUrl,
        `Expires: ${params.expiresAt}`,
        '',
        'If you did not request this, ignore this message.',
      ].join('\n'),
    });
    return {sent: Boolean(info.messageId)};
  } catch (err) {
    const details = classifySmtpError(err, config.password);
    return {sent: false, reason: details.userMessage};
  } finally {
    transporter.close();
  }
}

export async function sendLaunchLiveNotificationEmail(params: {
  recipientEmail: string;
  websiteUrl?: string;
  unsubscribeUrl?: string;
}): Promise<{sent: boolean; messageId?: string; reason?: string}> {
  const {config, missingReason} = getSmtpConfig();
  if (!config) {
    return {sent: false, reason: missingReason || 'SMTP not configured.'};
  }
  const safeUrl = params.websiteUrl ? validateHttpUrl(params.websiteUrl) : null;
  const safeUnsubscribeUrl = params.unsubscribeUrl
    ? validateHttpUrl(params.unsubscribeUrl)
    : null;

  const transporter = createSmtpTransporter(config);
  try {
    await transporter.verify();
    const info = await transporter.sendMail({
      from: `"Nexora Labs Creation" <${config.user}>`,
      to: params.recipientEmail,
      replyTo: config.recipientEmail,
      subject: 'Nexora Labs Creation is Officially LIVE!',
      html: `
        <div style="font-family: Arial, Helvetica, sans-serif; color: #F5F3EF; max-width: 600px; margin: 0 auto; border: 1px solid #333330; border-radius: 14px; overflow: hidden; background-color: #080909;">
          <div style="background-color: #121313; padding: 28px 28px 24px; border-bottom: 1px solid #B8955A;">
            <p style="margin: 0; font-size: 11px; color: #D7BD8A; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase;">Nexora Labs Creation · Official Live Launch</p>
            <h1 style="margin: 10px 0 0; font-size: 22px; line-height: 1.25; color: #F5F3EF;">Nexora Labs Creation is Officially LIVE!</h1>
          </div>
          <div style="background-color: #121313; padding: 28px; font-size: 15px; line-height: 1.7; color: #F5F3EF;">
            <p style="margin: 0 0 14px;">Hello!</p>
            <p style="margin: 0 0 14px; font-weight: 600; color: #D7BD8A;">The wait is over!</p>
            <p style="margin: 0 0 14px; color: #F5F3EF;">
              Nexora Labs Creation is officially live. Thank you for joining us before launch.
            </p>
            <p style="margin: 0 0 14px; color: #AAA9A3;">
              Visit our website and explore what's new.
            </p>
            <p style="margin: 0 0 22px; font-weight: 600; color: #F5F3EF;">
              Welcome to Nexora Labs Creation!
            </p>
            ${
              safeUrl
                ? `<p style="margin: 24px 0;"><a href="${escapeHtml(safeUrl)}" style="display: inline-block; background-color: #B8955A; color: #080909; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 700;">Visit Nexora Labs Creation</a></p>`
                : ''
            }
            <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #333330; font-size: 12px; line-height: 1.55; color: #AAA9A3;">
              <p style="margin: 0 0 8px;">
                You received this one-time message because you subscribed for Nexora Labs Creation launch updates.
              </p>
              ${
                safeUnsubscribeUrl
                  ? `<p style="margin: 0;">Don't want future launch emails? <a href="${escapeHtml(safeUnsubscribeUrl)}" style="color: #D7BD8A; text-decoration: underline;">Unsubscribe here</a>.</p>`
                  : ''
              }
            </div>
          </div>
        </div>
      `.trim(),
      text: [
        'Hello!',
        '',
        'The wait is over!',
        '',
        'Nexora Labs Creation is officially live. Thank you for joining us before launch.',
        '',
        "Visit our website and explore what's new.",
        '',
        'Welcome to Nexora Labs Creation!',
        safeUrl ? `\nVisit our website: ${safeUrl}` : '',
        safeUnsubscribeUrl ? `\nUnsubscribe: ${safeUnsubscribeUrl}` : '',
      ]
        .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
        .join('\n'),
    });
    return {sent: Boolean(info.messageId), messageId: info.messageId};
  } catch (err) {
    const details = classifySmtpError(err, config.password);
    return {sent: false, reason: details.userMessage};
  } finally {
    transporter.close();
  }
}