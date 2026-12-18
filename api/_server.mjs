// server/app.ts
import "dotenv/config";
import crypto13 from "node:crypto";
import express from "express";

// server/emailService.ts
import nodemailer from "nodemailer";
var DEFAULT_SMTP_HOST = "smtp.gmail.com";
var DEFAULT_SMTP_PORT = 465;
var DEFAULT_SMTP_USER = "devanathdevanath36@gmail.com";
var DEFAULT_RECIPIENT_EMAIL = "devanathdevanath36@gmail.com";
var EMAIL_SUBJECT = "New Project Enquiry \u2013 Nexora Labs Creation";
var PLACEHOLDER_PASSWORD_VALUES = /* @__PURE__ */ new Set([
  "GMAIL_APP_PASSWORD",
  "MY_GMAIL_APP_PASSWORD",
  "YOUR_GMAIL_APP_PASSWORD",
  "MY_SMTP_PASSWORD",
  "YOUR_SMTP_PASSWORD",
  "SMTP_PASSWORD",
  "APP_PASSWORD"
]);
function stripWrappingQuotes(value) {
  if (!value) return "";
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') || trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}
function sanitizePasswordPreservingValue(rawValue, host) {
  if (typeof rawValue !== "string") return "";
  const trimmed = rawValue.trim();
  if (!trimmed) return "";
  if (host.toLowerCase() === "smtp.gmail.com" && /^[a-z]{4}(?:[\s\u200B-\u200D\uFEFF]+[a-z]{4}){3}$/i.test(trimmed)) {
    return trimmed.replace(/[\s\u200B-\u200D\uFEFF]+/g, "");
  }
  return trimmed;
}
function isGoogleAppPasswordShape(password) {
  return /^[a-z]{16}$/i.test(password);
}
function escapeHtml(raw) {
  return raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function getSmtpConfig() {
  const host = stripWrappingQuotes(process.env.SMTP_HOST) || DEFAULT_SMTP_HOST;
  const rawPort = stripWrappingQuotes(process.env.SMTP_PORT);
  const parsedPort = Number(rawPort || DEFAULT_SMTP_PORT);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : DEFAULT_SMTP_PORT;
  const rawSecure = stripWrappingQuotes(process.env.SMTP_SECURE).toLowerCase();
  let secure = rawSecure ? rawSecure === "true" : port === 465;
  let requireTLS = false;
  if (port === 465) {
    secure = true;
    requireTLS = false;
  } else if (port === 587) {
    secure = false;
    requireTLS = true;
  }
  const envUser = stripWrappingQuotes(process.env.SMTP_USER);
  const userSource = envUser ? "env" : "default";
  const user = (envUser || DEFAULT_SMTP_USER).trim();
  const password = sanitizePasswordPreservingValue(
    process.env.SMTP_PASSWORD,
    host
  );
  const passwordSource = password ? "env" : "unset";
  const passwordLength = password.length;
  const has16CharAppPassword = passwordLength === 16 && /^[a-z0-9]{16}$/i.test(password);
  const looksLikeGoogleAppPassword = host.toLowerCase() !== "smtp.gmail.com" || isGoogleAppPasswordShape(password);
  const recipientEmail = stripWrappingQuotes(process.env.ENQUIRY_RECIPIENT_EMAIL) || DEFAULT_RECIPIENT_EMAIL;
  const emailAddressPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailAddressPattern.test(user) || !emailAddressPattern.test(recipientEmail)) {
    return {
      errorCode: "INVALID_SMTP_EMAIL",
      missingReason: "SMTP_USER and ENQUIRY_RECIPIENT_EMAIL must be configured as valid email addresses.",
      userSource,
      passwordSource,
      passwordLength,
      has16CharAppPassword,
      looksLikeGoogleAppPassword
    };
  }
  if (!password) {
    return {
      errorCode: "MISSING_SMTP_PASSWORD",
      missingReason: "Email delivery is not configured on the server yet (missing SMTP_PASSWORD). Please configure a 16-character Google App Password in server environment secrets.",
      userSource,
      passwordSource,
      passwordLength: 0,
      has16CharAppPassword: false,
      looksLikeGoogleAppPassword: false
    };
  }
  if (PLACEHOLDER_PASSWORD_VALUES.has(password.toUpperCase())) {
    return {
      errorCode: "PLACEHOLDER_SMTP_PASSWORD",
      missingReason: "SMTP_PASSWORD is still set to a placeholder value. Please replace it with your 16-character Google App Password in server environment secrets.",
      userSource,
      passwordSource,
      passwordLength,
      has16CharAppPassword: false,
      looksLikeGoogleAppPassword: false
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
      recipientEmail
    },
    userSource,
    passwordSource,
    passwordLength,
    has16CharAppPassword,
    looksLikeGoogleAppPassword
  };
}
function isSmtpConfigured() {
  const { config } = getSmtpConfig();
  return Boolean(config);
}
function createSmtpTransporter(config) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: config.requireTLS,
    auth: {
      user: config.user,
      pass: config.password
    },
    tls: {
      minVersion: "TLSv1.2"
    },
    logger: false,
    debug: false,
    connectionTimeout: 1e4,
    greetingTimeout: 1e4,
    socketTimeout: 15e3
  });
}
function classifySmtpError(err, redactedSecret) {
  const errorObj = err;
  const code = errorObj.code || "SMTP_ERROR";
  const responseCode = errorObj.responseCode;
  const command = errorObj.command;
  let rawMessage = errorObj.response || errorObj.message || "Unknown SMTP error";
  if (redactedSecret && redactedSecret.length >= 4) {
    rawMessage = rawMessage.split(redactedSecret).join("[REDACTED]");
  }
  const safeSummary = rawMessage.replace(/AUTH\s+(PLAIN|LOGIN)\s+\S+/gi, "AUTH $1 [REDACTED]").slice(0, 260);
  if (errorObj.statusCode === 503) {
    return {
      code,
      responseCode,
      command,
      safeSummary,
      statusCode: 503,
      userMessage: safeSummary
    };
  }
  if (code === "EAUTH" || responseCode === 535 || responseCode === 534) {
    return {
      code,
      responseCode,
      command,
      safeSummary,
      statusCode: 502,
      userMessage: "Gmail SMTP authentication failed (535). Please ensure 2-Step Verification is enabled on the Google account and that SMTP_PASSWORD in server environment secrets is an active 16-character Google App Password (not a regular Gmail account password)."
    };
  }
  if (code === "ECONNECTION" || code === "ETIMEDOUT" || code === "ESOCKET" || code === "ENOTFOUND" || code === "ECONNREFUSED") {
    return {
      code,
      responseCode,
      command,
      safeSummary,
      statusCode: 502,
      userMessage: "Could not establish an encrypted connection to Gmail SMTP (smtp.gmail.com). Please verify SMTP_HOST, SMTP_PORT (465/587), and SMTP_SECURE settings."
    };
  }
  return {
    code,
    responseCode,
    command,
    safeSummary,
    statusCode: 502,
    userMessage: "Email delivery failed due to an SMTP server rejection. Please verify Gmail SMTP configuration and try again."
  };
}
async function verifySmtpConnection() {
  const {
    config,
    missingReason,
    errorCode,
    userSource,
    passwordSource,
    passwordLength,
    has16CharAppPassword,
    looksLikeGoogleAppPassword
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
      recipientEmail: stripWrappingQuotes(process.env.ENQUIRY_RECIPIENT_EMAIL) || DEFAULT_RECIPIENT_EMAIL,
      userSource,
      passwordSource,
      passwordLength,
      has16CharAppPassword,
      looksLikeGoogleAppPassword,
      errorCode: errorCode || "MISSING_SMTP_PASSWORD",
      safeMessage: missingReason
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
      looksLikeGoogleAppPassword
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
      safeMessage: details.userMessage
    };
  } finally {
    transporter.close();
  }
}
async function sendSmtpTestEmail(params) {
  const { config, missingReason, errorCode } = getSmtpConfig();
  const sentAt = (/* @__PURE__ */ new Date()).toISOString();
  if (!config) {
    return {
      ok: false,
      host: stripWrappingQuotes(process.env.SMTP_HOST) || DEFAULT_SMTP_HOST,
      port: Number(stripWrappingQuotes(process.env.SMTP_PORT) || DEFAULT_SMTP_PORT),
      secure: true,
      user: stripWrappingQuotes(process.env.SMTP_USER) || DEFAULT_SMTP_USER,
      recipientEmail: params.recipientEmail?.trim() || stripWrappingQuotes(process.env.ENQUIRY_RECIPIENT_EMAIL) || DEFAULT_RECIPIENT_EMAIL,
      sentAt,
      errorCode: errorCode || "MISSING_SMTP_PASSWORD",
      safeMessage: missingReason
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
      errorCode: "INVALID_RECIPIENT_EMAIL",
      safeMessage: "Recipient email address is invalid."
    };
  }
  const transporter = createSmtpTransporter(config);
  try {
    await transporter.verify();
    const info = await transporter.sendMail({
      from: `"Nexora Labs Creation" <${config.user}>`,
      to: targetEmail,
      replyTo: config.recipientEmail,
      subject: "SMTP Verification Test \u2013 Nexora Labs Creation",
      html: `
        <div style="font-family: Arial, Helvetica, sans-serif; color: #F5F3EF; max-width: 560px; margin: 0 auto; border: 1px solid #333330; border-radius: 12px; overflow: hidden; background-color: #080909;">
          <div style="background-color: #121313; padding: 22px 26px; border-bottom: 1px solid #B8955A;">
            <p style="margin: 0; font-size: 11px; color: #D7BD8A; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase;">Nexora Labs Creation \xB7 System Diagnostics</p>
            <h1 style="margin: 8px 0 0; font-size: 20px; color: #F5F3EF;">Gmail SMTP Delivery Verified</h1>
          </div>
          <div style="background-color: #121313; padding: 24px 26px; font-size: 14px; line-height: 1.6; color: #AAA9A3;">
            <p style="margin: 0 0 12px; color: #F5F3EF;">
              This diagnostic test confirms encrypted SMTP authentication and outbound mail delivery are functioning properly.
            </p>
            <p style="margin: 0;">Host: <strong style="color: #D7BD8A;">${escapeHtml(config.host)}:${config.port}</strong></p>
            <p style="margin: 4px 0 0;">Sender: <strong style="color: #F5F3EF;">${escapeHtml(config.user)}</strong></p>
            <p style="margin: 4px 0 0;">Timestamp (UTC): <strong style="color: #F5F3EF;">${escapeHtml(sentAt)}</strong></p>
            ${params.requestedByAdmin ? `<p style="margin: 4px 0 0;">Triggered by: <strong style="color: #F5F3EF;">${escapeHtml(params.requestedByAdmin)}</strong></p>` : ""}
          </div>
        </div>
      `.trim(),
      text: [
        "Nexora Labs Creation \xB7 Gmail SMTP Delivery Verified",
        "",
        `Host: ${config.host}:${config.port} (secure=${String(config.secure)})`,
        `Sender: ${config.user}`,
        `Timestamp (UTC): ${sentAt}`,
        params.requestedByAdmin ? `Triggered by: ${params.requestedByAdmin}` : ""
      ].filter(Boolean).join("\n")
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
      accepted: Array.isArray(info.accepted) ? info.accepted.map((a) => String(a)) : [],
      rejected: Array.isArray(info.rejected) ? info.rejected.map((r) => String(r)) : []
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
      safeMessage: details.userMessage
    };
  } finally {
    transporter.close();
  }
}
function buildEmailHtml(enquiry, referenceId, submittedAtFormatted) {
  const companyLabel = enquiry.companyOrOrganization || "Not provided";
  const projectLabel = enquiry.projectName || "Not specified";
  const summaryHtml = escapeHtml(enquiry.projectSummary).replace(/\n/g, "<br />");
  return `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #14231D; max-width: 640px; margin: 0 auto; border: 1px solid #d6cfb8; border-radius: 12px; overflow: hidden;">
      <div style="background-color: #14231D; color: #E7DDC2; padding: 24px 28px;">
        <p style="margin: 0; font-size: 12px; color: #B69A55; font-weight: 600;">Nexora Labs Creation \xB7 A D Hub Studios Initiative</p>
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
function buildEmailText(enquiry, referenceId, submittedAtFormatted) {
  return [
    EMAIL_SUBJECT,
    `Reference: ${referenceId}`,
    `Submission Date and Time: ${submittedAtFormatted}`,
    "",
    `Full Name: ${enquiry.fullName}`,
    `Visitor Email Address: ${enquiry.email}`,
    `Company or Organization: ${enquiry.companyOrOrganization || "Not provided"}`,
    `Project Name: ${enquiry.projectName || "Not specified"}`,
    `Primary Service Needed: ${enquiry.serviceInterest}`,
    `Scope / Budget Preference: ${enquiry.budgetRange}`,
    `Target Timeline: ${enquiry.targetTimeline}`,
    "",
    "Project Scope & Goals:",
    enquiry.projectSummary
  ].join("\n");
}
function resolveSubmittedProjectName(enquiry) {
  if (enquiry.projectName && enquiry.projectName.trim()) {
    return enquiry.projectName.trim();
  }
  if (enquiry.companyOrOrganization && enquiry.companyOrOrganization.trim()) {
    return `${enquiry.companyOrOrganization.trim()} \u2014 ${enquiry.serviceInterest}`;
  }
  return enquiry.serviceInterest;
}
function buildClientAcknowledgementHtml(enquiry, referenceId, submittedAtFormatted) {
  const projectLabel = resolveSubmittedProjectName(enquiry);
  return `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #121313; max-width: 640px; margin: 0 auto; border: 1px solid #333330; border-radius: 12px; overflow: hidden; background-color: #080909;">
      <div style="background-color: #121313; color: #F5F3EF; padding: 24px 28px; border-bottom: 1px solid #333330;">
        <p style="margin: 0; font-size: 12px; color: #D7BD8A; font-weight: 600;">Nexora Labs Creation \xB7 A D Hub Studios Initiative</p>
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
function buildClientAcknowledgementText(enquiry, referenceId, submittedAtFormatted) {
  const projectLabel = resolveSubmittedProjectName(enquiry);
  return [
    "Nexora Labs Creation \xB7 A D Hub Studios Initiative",
    "We Received Your Project Enquiry",
    "",
    `Hi ${enquiry.fullName},`,
    "",
    "Thank you for contacting Nexora Labs Creation. This confirms that our studio has received your project enquiry and will review your requirements shortly.",
    "",
    `Enquiry Reference ID: ${referenceId}`,
    `Submitted Project Name: ${projectLabel}`,
    `Requested Service: ${enquiry.serviceInterest}`,
    `Submission Date: ${submittedAtFormatted}`,
    "",
    `If you have additional details to share, reply to this email and mention reference ${referenceId}.`
  ].join("\n");
}
async function sendEnquiryEmail(enquiry, referenceId, submittedAt) {
  const { config, missingReason } = getSmtpConfig();
  if (!config) {
    const err = new Error(missingReason || "SMTP configuration incomplete.");
    err.statusCode = 503;
    throw err;
  }
  const submittedAtIso = submittedAt.toISOString();
  const submittedAtFormatted = `${submittedAt.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata"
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
      text: buildEmailText(enquiry, referenceId, submittedAtFormatted)
    });
    if (!info.messageId) {
      throw new Error("SMTP server did not return a message confirmation ID.");
    }
    let clientAcknowledgementSent = false;
    let clientAcknowledgementMessageId;
    if (process.env.ENABLE_CLIENT_ACKNOWLEDGEMENT !== "false") {
      try {
        const ackInfo = await transporter.sendMail({
          from: `"Nexora Labs Creation" <${config.user}>`,
          to: enquiry.email,
          replyTo: config.recipientEmail,
          subject: `Enquiry Confirmation [${referenceId}] \u2013 Nexora Labs Creation`,
          html: buildClientAcknowledgementHtml(
            enquiry,
            referenceId,
            submittedAtFormatted
          ),
          text: buildClientAcknowledgementText(
            enquiry,
            referenceId,
            submittedAtFormatted
          )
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
      clientAcknowledgementMessageId
    };
  } finally {
    transporter.close();
  }
}
async function sendQuotationEmail(params) {
  const { config, missingReason } = getSmtpConfig();
  if (!config) {
    return {
      sent: false,
      reason: missingReason || "SMTP not configured \u2014 quotation recorded in Client Portal."
    };
  }
  const safeUrl = validateHttpUrl(params.accessUrl);
  if (!safeUrl) {
    return { sent: false, reason: "Invalid quotation link URL." };
  }
  const trimmedNote = params.clientMessage?.trim() || "";
  const transporter = createSmtpTransporter(config);
  try {
    await transporter.verify();
    const info = await transporter.sendMail({
      from: `"Nexora Labs Creation" <${config.user}>`,
      to: params.recipientEmail,
      replyTo: config.recipientEmail,
      subject: `Project Quotation ${params.quoteNumber} (v${params.versionNumber}) \u2013 Nexora Labs Creation`,
      html: `
        <div style="font-family: Arial, Helvetica, sans-serif; color: #F5F3EF; max-width: 640px; margin: 0 auto; border: 1px solid #333330; border-radius: 12px; overflow: hidden; background-color: #080909;">
          <div style="background-color: #121313; padding: 24px 28px; border-bottom: 1px solid #333330;">
            <p style="margin: 0; font-size: 12px; color: #D7BD8A; font-weight: 600;">Nexora Labs Creation \xB7 A D Hub Studios Initiative</p>
            <h1 style="margin: 8px 0 0; font-size: 20px; color: #F5F3EF;">Project Quotation ${escapeHtml(params.quoteNumber)} (v${params.versionNumber})</h1>
          </div>
          <div style="background-color: #121313; padding: 24px 28px; font-size: 14px; line-height: 1.6;">
            <p style="margin: 0 0 12px;">Hi ${escapeHtml(params.clientName)},</p>
            <p style="margin: 0 0 18px; color: #AAA9A3;">
              Your quotation for <strong style="color: #F5F3EF;">${escapeHtml(params.projectTitle)}</strong> is ready to view and download in your Client Portal.
            </p>
            ${trimmedNote ? `<div style="margin: 0 0 18px; padding: 12px 14px; border-left: 3px solid #B8955A; background-color: #080909; color: #F5F3EF; font-size: 13px;">${escapeHtml(trimmedNote)}</div>` : ""}
            <table style="width: 100%; border-collapse: collapse; font-size: 14px; background-color: #080909; border: 1px solid #333330;">
              <tr>
                <td style="padding: 10px 14px; font-weight: 600; color: #D7BD8A;">Reference</td>
                <td style="padding: 10px 14px; color: #F5F3EF; font-family: monospace;">${escapeHtml(params.quoteNumber)} \xB7 v${params.versionNumber}</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; font-weight: 600; color: #D7BD8A;">Quotation Total</td>
                <td style="padding: 10px 14px; color: #F5F3EF; font-weight: 700;">${escapeHtml(params.formattedTotal)}</td>
              </tr>
              ${params.validUntil ? `<tr><td style="padding: 10px 14px; font-weight: 600; color: #D7BD8A;">Valid Until</td><td style="padding: 10px 14px; color: #F5F3EF;">${escapeHtml(params.validUntil)}</td></tr>` : ""}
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
        "Nexora Labs Creation \xB7 A D Hub Studios Initiative",
        `Project Quotation ${params.quoteNumber} (v${params.versionNumber})`,
        "",
        `Hi ${params.clientName},`,
        `Your quotation for ${params.projectTitle} is ready to view and download in your Client Portal.`,
        trimmedNote ? `Note: ${trimmedNote}` : "",
        `Quotation Total: ${params.formattedTotal}`,
        params.validUntil ? `Valid Until: ${params.validUntil}` : "",
        "",
        `View & respond online: ${safeUrl}`
      ].filter(Boolean).join("\n")
    });
    return { sent: Boolean(info.messageId), messageId: info.messageId };
  } catch (err) {
    const details = classifySmtpError(err, config.password);
    return { sent: false, reason: details.userMessage };
  } finally {
    transporter.close();
  }
}
function validateHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
async function sendClientInviteEmail(params) {
  const { config, missingReason } = getSmtpConfig();
  if (!config) {
    return { sent: false, reason: missingReason || "SMTP not configured." };
  }
  const safeUrl = validateHttpUrl(params.inviteUrl);
  if (!safeUrl) {
    return { sent: false, reason: "Invalid portal invite URL." };
  }
  const transporter = createSmtpTransporter(config);
  try {
    await transporter.verify();
    const info = await transporter.sendMail({
      from: `"Nexora Labs Creation" <${config.user}>`,
      to: params.recipientEmail,
      replyTo: config.recipientEmail,
      subject: "Your Client Portal Invitation \u2013 Nexora Labs Creation",
      html: `
        <div style="font-family: Arial, Helvetica, sans-serif; color: #F5F3EF; max-width: 600px; margin: 0 auto; border: 1px solid #333330; border-radius: 12px; overflow: hidden; background-color: #080909;">
          <div style="background-color: #121313; padding: 24px 28px; border-bottom: 1px solid #333330;">
            <p style="margin: 0; font-size: 12px; color: #D7BD8A; font-weight: 600;">Nexora Labs Creation \xB7 A D Hub Studios Initiative</p>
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
        "Nexora Labs Creation \xB7 Client Portal Invitation",
        "",
        `Hi ${params.clientName},`,
        "Activate your Client Portal account to view project progress, milestones, quotations, and direct studio messages:",
        safeUrl,
        `Expires: ${params.expiresAt}`
      ].join("\n")
    });
    return { sent: Boolean(info.messageId) };
  } catch (err) {
    const details = classifySmtpError(err, config.password);
    return { sent: false, reason: details.userMessage };
  } finally {
    transporter.close();
  }
}
async function sendClientPasswordResetEmail(params) {
  const { config, missingReason } = getSmtpConfig();
  if (!config) {
    return { sent: false, reason: missingReason || "SMTP not configured." };
  }
  const safeUrl = validateHttpUrl(params.resetUrl);
  if (!safeUrl) {
    return { sent: false, reason: "Invalid reset URL." };
  }
  const transporter = createSmtpTransporter(config);
  try {
    await transporter.verify();
    const info = await transporter.sendMail({
      from: `"Nexora Labs Creation" <${config.user}>`,
      to: params.recipientEmail,
      replyTo: config.recipientEmail,
      subject: "Client Portal Password Reset \u2013 Nexora Labs Creation",
      html: `
        <div style="font-family: Arial, Helvetica, sans-serif; color: #F5F3EF; max-width: 600px; margin: 0 auto; border: 1px solid #333330; border-radius: 12px; overflow: hidden; background-color: #080909;">
          <div style="background-color: #121313; padding: 24px 28px; border-bottom: 1px solid #333330;">
            <p style="margin: 0; font-size: 12px; color: #D7BD8A; font-weight: 600;">Nexora Labs Creation \xB7 Client Portal</p>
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
        "Nexora Labs Creation \xB7 Client Portal Password Reset",
        "",
        `Hi ${params.clientName},`,
        "Reset your Client Portal password using the link below:",
        safeUrl,
        `Expires: ${params.expiresAt}`
      ].join("\n")
    });
    return { sent: Boolean(info.messageId) };
  } catch (err) {
    const details = classifySmtpError(err, config.password);
    return { sent: false, reason: details.userMessage };
  } finally {
    transporter.close();
  }
}
async function sendProjectNotificationEmail(params) {
  const { config, missingReason } = getSmtpConfig();
  if (!config) {
    return { sent: false, reason: missingReason || "SMTP not configured." };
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
            <p style="margin: 0; font-size: 12px; color: #D7BD8A; font-weight: 600;">Nexora Labs Creation \xB7 Client Portal Update</p>
            <h1 style="margin: 8px 0 0; font-size: 19px; color: #F5F3EF;">${escapeHtml(params.heading)}</h1>
          </div>
          <div style="background-color: #121313; padding: 24px 28px; font-size: 14px; line-height: 1.6;">
            <p style="margin: 0 0 12px;">Hi ${escapeHtml(params.recipientName)},</p>
            <p style="margin: 0 0 18px; color: #AAA9A3;">${escapeHtml(params.bodyText)}</p>
            ${safeUrl ? `<p style="margin: 18px 0 0;"><a href="${escapeHtml(safeUrl)}" style="display: inline-block; background-color: #B8955A; color: #080909; padding: 10px 18px; border-radius: 8px; text-decoration: none; font-weight: 700;">Open Client Portal</a></p>` : ""}
          </div>
        </div>
      `.trim(),
      text: [
        params.heading,
        "",
        `Hi ${params.recipientName},`,
        params.bodyText,
        safeUrl ? `
Open Client Portal: ${safeUrl}` : ""
      ].filter(Boolean).join("\n")
    });
    return { sent: Boolean(info.messageId) };
  } catch (err) {
    const details = classifySmtpError(err, config.password);
    return { sent: false, reason: details.userMessage };
  } finally {
    transporter.close();
  }
}
async function sendAdminPasswordRecoveryEmail(params) {
  const { config, missingReason } = getSmtpConfig();
  if (!config) {
    return { sent: false, reason: missingReason || "SMTP not configured." };
  }
  const safeUrl = validateHttpUrl(params.recoveryUrl);
  if (!safeUrl) {
    return { sent: false, reason: "Invalid recovery URL." };
  }
  const transporter = createSmtpTransporter(config);
  try {
    await transporter.verify();
    const info = await transporter.sendMail({
      from: `"Nexora Labs Creation" <${config.user}>`,
      to: params.recipientEmail,
      replyTo: config.recipientEmail,
      subject: "Studio Control Password Recovery \u2013 Nexora Labs Creation",
      html: `
        <div style="font-family: Arial, Helvetica, sans-serif; color: #F5F3EF; max-width: 600px; margin: 0 auto; border: 1px solid #333330; border-radius: 12px; overflow: hidden; background-color: #080909;">
          <div style="background-color: #121313; padding: 24px 28px; border-bottom: 1px solid #333330;">
            <p style="margin: 0; font-size: 12px; color: #D7BD8A; font-weight: 600;">D Hub Studios \xB7 Studio Control Security</p>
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
        "D Hub Studios \xB7 Studio Control Password Recovery",
        "",
        `Hi ${params.adminName},`,
        "Use this one-time link within 20 minutes to reset your Studio Control administrator password:",
        safeUrl,
        `Expires: ${params.expiresAt}`,
        "",
        "If you did not request this, ignore this message."
      ].join("\n")
    });
    return { sent: Boolean(info.messageId) };
  } catch (err) {
    const details = classifySmtpError(err, config.password);
    return { sent: false, reason: details.userMessage };
  } finally {
    transporter.close();
  }
}

// server/auth.ts
import crypto from "node:crypto";
import {
  Router
} from "express";

// server/db.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
function isServerlessRuntime() {
  return Boolean(
    process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME
  );
}
function resolveWritableDataDir() {
  if (isServerlessRuntime()) {
    return path.join(os.tmpdir(), "nexora-studio");
  }
  return path.resolve(process.cwd(), "data");
}
var DEFAULT_DB_FILE_NAME = "nexora-studio.db";
var dbInstance = null;
var activeDbPath = "";
function addColumnIfMissing(db, table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
var MIGRATIONS = [
  {
    version: 1,
    name: "001_initial_schema",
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
    `
  },
  {
    version: 2,
    name: "002_phase3_enquiry_client_workflow",
    migrate: (db) => {
      addColumnIfMissing(db, "enquiries", "phone", "TEXT");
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
    }
  },
  {
    version: 3,
    name: "003_phase4_quotations",
    migrate: (db) => {
      addColumnIfMissing(db, "quotations", "current_version", "INTEGER NOT NULL DEFAULT 1");
      addColumnIfMissing(db, "quotations", "client_name", "TEXT NOT NULL DEFAULT ''");
      addColumnIfMissing(db, "quotations", "client_company", "TEXT");
      addColumnIfMissing(db, "quotations", "client_email", "TEXT NOT NULL DEFAULT ''");
      addColumnIfMissing(db, "quotations", "client_phone", "TEXT");
      addColumnIfMissing(db, "quotations", "enquiry_reference", "TEXT");
      addColumnIfMissing(db, "quotations", "requested_service", "TEXT");
      addColumnIfMissing(db, "quotations", "project_description", "TEXT");
      addColumnIfMissing(db, "quotations", "expected_timeline", "TEXT");
      addColumnIfMissing(db, "quotations", "estimated_completion_date", "TEXT");
      addColumnIfMissing(db, "quotations", "assumptions", "TEXT");
      addColumnIfMissing(db, "quotations", "exclusions", "TEXT");
      addColumnIfMissing(db, "quotations", "subtotal_minor", "INTEGER NOT NULL DEFAULT 0");
      addColumnIfMissing(db, "quotations", "discount_type", "TEXT NOT NULL DEFAULT 'NONE'");
      addColumnIfMissing(db, "quotations", "discount_value", "REAL NOT NULL DEFAULT 0");
      addColumnIfMissing(db, "quotations", "discount_amount_minor", "INTEGER NOT NULL DEFAULT 0");
      addColumnIfMissing(db, "quotations", "tax_rate", "REAL NOT NULL DEFAULT 0");
      addColumnIfMissing(db, "quotations", "tax_amount_minor", "INTEGER NOT NULL DEFAULT 0");
      addColumnIfMissing(db, "quotations", "total_amount_minor", "INTEGER NOT NULL DEFAULT 0");
      addColumnIfMissing(db, "quotations", "payment_terms_json", "TEXT");
      addColumnIfMissing(db, "quotations", "created_by_admin_id", "TEXT");
      addColumnIfMissing(db, "quotations", "sent_at", "TEXT");
      addColumnIfMissing(db, "quotations", "first_viewed_at", "TEXT");
      addColumnIfMissing(db, "quotations", "responded_at", "TEXT");
      addColumnIfMissing(db, "quotations", "accepted_version", "INTEGER");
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
    }
  },
  {
    version: 4,
    name: "004_phase5_6_projects_client_portal",
    migrate: (db) => {
      addColumnIfMissing(db, "projects", "enquiry_id", "TEXT");
      addColumnIfMissing(db, "projects", "description", "TEXT");
      addColumnIfMissing(db, "projects", "scope", "TEXT");
      addColumnIfMissing(db, "projects", "start_date", "TEXT");
      addColumnIfMissing(
        db,
        "projects",
        "budget_minor",
        "INTEGER NOT NULL DEFAULT 0"
      );
      addColumnIfMissing(
        db,
        "projects",
        "currency",
        "TEXT NOT NULL DEFAULT 'INR'"
      );
      addColumnIfMissing(db, "projects", "internal_notes", "TEXT");
      addColumnIfMissing(db, "projects", "created_by_admin_id", "TEXT");
      addColumnIfMissing(db, "projects", "started_at", "TEXT");
      addColumnIfMissing(db, "projects", "completed_at", "TEXT");
      db.exec(
        `UPDATE projects SET status = 'NOT_STARTED' WHERE LOWER(status) = 'planned'`
      );
      addColumnIfMissing(db, "project_milestones", "description", "TEXT");
      addColumnIfMissing(db, "project_milestones", "start_date", "TEXT");
      addColumnIfMissing(
        db,
        "project_milestones",
        "completion_percent",
        "INTEGER NOT NULL DEFAULT 0"
      );
      addColumnIfMissing(
        db,
        "project_milestones",
        "sort_order",
        "INTEGER NOT NULL DEFAULT 1"
      );
      addColumnIfMissing(db, "project_milestones", "completed_at", "TEXT");
      db.exec(
        `UPDATE project_milestones SET status = 'PENDING' WHERE LOWER(status) = 'pending'`
      );
      addColumnIfMissing(db, "messages", "conversation_id", "TEXT");
      addColumnIfMissing(db, "messages", "sender_account_id", "TEXT");
      addColumnIfMissing(
        db,
        "messages",
        "read_by_admin",
        "INTEGER NOT NULL DEFAULT 0"
      );
      addColumnIfMissing(
        db,
        "messages",
        "read_by_client",
        "INTEGER NOT NULL DEFAULT 0"
      );
      addColumnIfMissing(
        db,
        "notifications",
        "recipient_type",
        "TEXT NOT NULL DEFAULT 'admin'"
      );
      addColumnIfMissing(db, "notifications", "client_id", "TEXT");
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
    }
  },
  {
    version: 5,
    name: "005_admin_account_security",
    migrate: (db) => {
      addColumnIfMissing(db, "admins", "password_changed_at", "TEXT");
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
    }
  },
  {
    version: 6,
    name: "006_enquiry_messaging_workflow",
    migrate: (db) => {
      addColumnIfMissing(db, "messages", "enquiry_id", "TEXT");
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
    }
  },
  {
    version: 7,
    name: "007_phase10_pdf_quotations",
    migrate: (db) => {
      addColumnIfMissing(db, "quotations", "pdf_mode", "TEXT NOT NULL DEFAULT 'GENERATED'");
      addColumnIfMissing(db, "quotations", "pdf_original_name", "TEXT");
      addColumnIfMissing(db, "quotations", "pdf_stored_name", "TEXT");
      addColumnIfMissing(db, "quotations", "pdf_mime_type", "TEXT");
      addColumnIfMissing(db, "quotations", "pdf_size_bytes", "INTEGER");
      addColumnIfMissing(db, "quotations", "pdf_sha256", "TEXT");
      addColumnIfMissing(db, "quotations", "client_message", "TEXT");
      addColumnIfMissing(db, "quotations", "internal_notes", "TEXT");
      addColumnIfMissing(db, "quotations", "submitted_by_admin_id", "TEXT");
      addColumnIfMissing(db, "quotations", "submitted_by_email", "TEXT");
      addColumnIfMissing(db, "quotations", "submitted_at", "TEXT");
      addColumnIfMissing(db, "quotation_versions", "pdf_mode", "TEXT NOT NULL DEFAULT 'GENERATED'");
      addColumnIfMissing(db, "quotation_versions", "pdf_original_name", "TEXT");
      addColumnIfMissing(db, "quotation_versions", "pdf_stored_name", "TEXT");
      addColumnIfMissing(db, "quotation_versions", "pdf_mime_type", "TEXT");
      addColumnIfMissing(db, "quotation_versions", "pdf_size_bytes", "INTEGER");
      addColumnIfMissing(db, "quotation_versions", "pdf_sha256", "TEXT");
      addColumnIfMissing(db, "quotation_versions", "client_message", "TEXT");
      addColumnIfMissing(db, "quotation_versions", "internal_notes", "TEXT");
      addColumnIfMissing(db, "quotation_versions", "submitted_by_admin_id", "TEXT");
      addColumnIfMissing(db, "quotation_versions", "submitted_by_email", "TEXT");
      addColumnIfMissing(db, "quotation_versions", "submitted_at", "TEXT");
      addColumnIfMissing(db, "messages", "quotation_id", "TEXT");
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
    }
  },
  {
    version: 8,
    name: "008_launch_subscribers",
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
    `
  },
  {
    version: 9,
    name: "009_launch_subscriber_unsubscribe",
    migrate: (db) => {
      addColumnIfMissing(db, "launch_subscribers", "unsubscribe_token", "TEXT");
      addColumnIfMissing(db, "launch_subscribers", "unsubscribed_at", "TEXT");
      db.exec(`
        UPDATE launch_subscribers
        SET unsubscribe_token = LOWER(HEX(RANDOMBLOB(24)))
        WHERE unsubscribe_token IS NULL OR TRIM(unsubscribe_token) = '';

        CREATE UNIQUE INDEX IF NOT EXISTS idx_launch_subscribers_unsub_token
          ON launch_subscribers(unsubscribe_token);
      `);
    }
  },
  {
    version: 10,
    name: "010_business_management_suite",
    migrate: (db) => {
      addColumnIfMissing(db, "clients", "status", "TEXT NOT NULL DEFAULT 'LEAD'");
      addColumnIfMissing(db, "clients", "secondary_contact", "TEXT");
      addColumnIfMissing(db, "clients", "project_requirements", "TEXT");
      addColumnIfMissing(db, "clients", "communication_notes", "TEXT");
      addColumnIfMissing(db, "projects", "requirements", "TEXT");
      addColumnIfMissing(db, "projects", "technologies", "TEXT");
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
    }
  }
];
function resolveConfiguredDbPath() {
  const raw = process.env.SQLITE_DB_PATH?.trim();
  const baseDir = resolveWritableDataDir();
  if (raw) {
    if (path.isAbsolute(raw)) {
      return path.normalize(raw);
    }
    return isServerlessRuntime() ? path.resolve(baseDir, raw) : path.resolve(process.cwd(), raw);
  }
  return path.join(baseDir, DEFAULT_DB_FILE_NAME);
}
function runMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);
  const appliedRows = db.prepare("SELECT version FROM schema_migrations ORDER BY version ASC").all();
  const appliedSet = new Set(appliedRows.map((row) => row.version));
  for (const migration of MIGRATIONS) {
    if (appliedSet.has(migration.version)) continue;
    db.exec("BEGIN IMMEDIATE");
    try {
      if (migration.sql) {
        db.exec(migration.sql);
      }
      if (migration.migrate) {
        migration.migrate(db);
      }
      db.prepare(
        "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)"
      ).run(migration.version, migration.name, (/* @__PURE__ */ new Date()).toISOString());
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
}
function initializeDatabase() {
  if (dbInstance) {
    return dbInstance;
  }
  activeDbPath = resolveConfiguredDbPath();
  fs.mkdirSync(path.dirname(activeDbPath), { recursive: true });
  const db = new DatabaseSync(activeDbPath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA busy_timeout = 5000;");
  runMigrations(db);
  dbInstance = db;
  return db;
}
function getDb() {
  if (!dbInstance) {
    return initializeDatabase();
  }
  return dbInstance;
}
function getDatabaseStatus() {
  const db = getDb();
  const rows = db.prepare("SELECT version, name FROM schema_migrations ORDER BY version ASC").all();
  const isProd = process.env.NODE_ENV === "production";
  const hasCustomPath = Boolean(process.env.SQLITE_DB_PATH?.trim());
  const serverless = isServerlessRuntime();
  return {
    engine: "sqlite",
    driver: "node:sqlite",
    dbPath: serverless ? activeDbPath : path.relative(process.cwd(), activeDbPath) || activeDbPath,
    ephemeralWarning: serverless ? "Running on Vercel serverless temporary storage (/tmp). SQLite data resets when serverless instances recycle; use a persistent external database or persistent Node host for durable production data." : isProd && !hasCustomPath ? "Production environment is using default container-local SQLite storage. Configure a persistent volume or migrate to PostgreSQL before production deployment." : null,
    migrationVersion: rows.length > 0 ? rows[rows.length - 1].version : 0,
    appliedMigrations: rows.map((r) => r.name)
  };
}
function createDatabaseBackup() {
  const db = getDb();
  const backupDir = path.join(resolveWritableDataDir(), "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  const timestamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-").replace("T", "_").replace("Z", "");
  const fileName = `nexora-studio-backup-${timestamp}.db`;
  const resolvedTarget = path.resolve(backupDir, fileName);
  if (!resolvedTarget.startsWith(backupDir + path.sep)) {
    throw new Error("Invalid backup target path.");
  }
  const safeSqlPath = resolvedTarget.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${safeSqlPath}'`);
  const stats = fs.statSync(resolvedTarget);
  return {
    fileName,
    sizeBytes: stats.size,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function listDatabaseBackups() {
  const backupDir = path.join(resolveWritableDataDir(), "backups");
  if (!fs.existsSync(backupDir)) {
    return [];
  }
  return fs.readdirSync(backupDir).filter((name) => name.endsWith(".db")).map((name) => {
    const full = path.resolve(backupDir, name);
    const stat = fs.statSync(full);
    return {
      fileName: name,
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString()
    };
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10);
}
function getAdminOverviewCounts() {
  const db = getDb();
  const countTable = (table) => {
    const row = db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get();
    return row?.cnt ?? 0;
  };
  return {
    admins: countTable("admins"),
    clients: countTable("clients"),
    enquiries: countTable("enquiries"),
    quotations: countTable("quotations"),
    projects: countTable("projects"),
    notifications: countTable("notifications")
  };
}

// server/originSecurity.ts
function stripQuotes(val) {
  if (!val) return "";
  const trimmed = val.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') || trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}
function normalizeOrigin(raw) {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}
var PRODUCTION_VERCEL_ORIGIN = "https://nexoracreation.vercel.app";
function getConfiguredAllowedOrigins() {
  const allowed = /* @__PURE__ */ new Set([PRODUCTION_VERCEL_ORIGIN]);
  const rawList = stripQuotes(process.env.ALLOWED_ORIGINS);
  if (rawList) {
    for (const part of rawList.split(",")) {
      const normalized = normalizeOrigin(part);
      if (normalized) allowed.add(normalized);
    }
  }
  const frontendUrl = stripQuotes(process.env.FRONTEND_URL);
  if (frontendUrl) {
    const normalized = normalizeOrigin(frontendUrl);
    if (normalized) allowed.add(normalized);
  }
  const appUrl = stripQuotes(process.env.APP_URL);
  if (appUrl && appUrl !== "MY_APP_URL") {
    const normalized = normalizeOrigin(appUrl);
    if (normalized) allowed.add(normalized);
  }
  return allowed;
}
function getConfiguredAllowedHosts() {
  const hosts = /* @__PURE__ */ new Set();
  for (const origin of getConfiguredAllowedOrigins()) {
    try {
      hosts.add(new URL(origin).host.toLowerCase());
    } catch {
    }
  }
  return hosts;
}
function isTrustedForwardedHost(candidate, directHost) {
  if (!candidate || /[\s/\\@?#]/.test(candidate)) return false;
  if (process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV)) {
    return true;
  }
  const lower = candidate.toLowerCase();
  if (directHost && lower === directHost.toLowerCase()) {
    return true;
  }
  return getConfiguredAllowedHosts().has(lower);
}
function resolveRequestHost(req) {
  const directHost = req.get("host")?.trim() || void 0;
  const xForwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (xForwardedHost && isTrustedForwardedHost(xForwardedHost, directHost)) {
    return xForwardedHost;
  }
  const forwarded = req.get("forwarded");
  if (forwarded) {
    const match = forwarded.match(/(?:^|[;,\s])host=(?:"([^"]+)"|([^;,\s]+))/i);
    const forwardedHost = (match?.[1] || match?.[2] || "").trim();
    if (forwardedHost && isTrustedForwardedHost(forwardedHost, directHost)) {
      return forwardedHost;
    }
  }
  return directHost;
}
function isAllowedRequestOrigin(req, originHeader) {
  const normalizedOrigin = normalizeOrigin(originHeader);
  if (!normalizedOrigin) return false;
  const host = resolveRequestHost(req);
  if (host) {
    try {
      if (new URL(normalizedOrigin).host.toLowerCase() === host.toLowerCase()) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return getConfiguredAllowedOrigins().has(normalizedOrigin);
}
function isTrustedSameOrConfiguredOrigin(req) {
  const origin = req.get("origin");
  const referer = req.get("referer");
  const host = resolveRequestHost(req);
  if (origin) {
    return isAllowedRequestOrigin(req, origin);
  }
  if (referer) {
    const refOrigin = normalizeOrigin(referer);
    if (!refOrigin) return false;
    if (host) {
      try {
        if (new URL(refOrigin).host.toLowerCase() === host.toLowerCase()) {
          return true;
        }
      } catch {
        return false;
      }
    }
    return getConfiguredAllowedOrigins().has(refOrigin);
  }
  return Boolean(host);
}
function resolvePublicBaseUrl(req) {
  const configuredFrontend = stripQuotes(process.env.FRONTEND_URL);
  const normalizedFrontend = normalizeOrigin(configuredFrontend);
  if (normalizedFrontend) return normalizedFrontend;
  const requestOrigin = req.get("origin");
  if (requestOrigin && isAllowedRequestOrigin(req, requestOrigin)) {
    const normalizedOrigin = normalizeOrigin(requestOrigin);
    if (normalizedOrigin) return normalizedOrigin;
  }
  const configuredApp = stripQuotes(process.env.APP_URL);
  if (configuredApp && configuredApp !== "MY_APP_URL") {
    const normalizedApp = normalizeOrigin(configuredApp);
    if (normalizedApp) return normalizedApp;
  }
  const rawProto = (req.get("x-forwarded-proto")?.split(",")[0]?.trim() || req.protocol || "http").toLowerCase();
  const proto = rawProto === "https" ? "https" : "http";
  const host = resolveRequestHost(req) || "localhost:3000";
  return `${proto}://${host}`;
}

// server/auth.ts
function getWritableAdminId(req) {
  if (!req.admin) return null;
  if (req.admin.dbId !== void 0) {
    return req.admin.dbId;
  }
  return req.admin.id || null;
}
var SESSION_COOKIE_NAME = "nexora_admin_session";
var SESSION_TTL_MS = 8 * 60 * 60 * 1e3;
var LOGIN_WINDOW_MS = 15 * 60 * 1e3;
var MAX_LOGIN_ATTEMPTS_PER_IP = 15;
var MAX_FAILED_ATTEMPTS_PER_ACCOUNT = 5;
var ACCOUNT_LOCKOUT_MS = 15 * 60 * 1e3;
var authIpHits = /* @__PURE__ */ new Map();
var revokedServerlessSessionIds = /* @__PURE__ */ new Set();
var ephemeralSigningKey = null;
function getSessionSigningKey() {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return crypto.createHash("sha256").update(configured).digest();
  }
  if (!ephemeralSigningKey) {
    ephemeralSigningKey = crypto.randomBytes(32);
  }
  return ephemeralSigningKey;
}
function isSessionSecretConfigured() {
  const configured = process.env.SESSION_SECRET?.trim();
  return Boolean(configured && configured.length >= 16);
}
function signAdminSessionToken(payload) {
  const encoded = Buffer.from(JSON.stringify(payload), "utf-8").toString(
    "base64url"
  );
  const sig = crypto.createHmac("sha256", getSessionSigningKey()).update(`v1.${encoded}`).digest("base64url");
  return `v1.${encoded}.${sig}`;
}
function verifyAdminSessionToken(rawToken) {
  if (!rawToken || !rawToken.startsWith("v1.")) return null;
  const parts = rawToken.split(".");
  if (parts.length !== 3) return null;
  const [, encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;
  const expectedSig = crypto.createHmac("sha256", getSessionSigningKey()).update(`v1.${encoded}`).digest("base64url");
  const expectedBuf = Buffer.from(expectedSig, "utf-8");
  const providedBuf = Buffer.from(providedSig, "utf-8");
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf-8")
    );
    if (parsed.v !== 1 || typeof parsed.sid !== "string" || !parsed.sid || typeof parsed.aid !== "string" || !parsed.aid || typeof parsed.email !== "string" || !parsed.email || parsed.role !== "admin" || typeof parsed.csrf !== "string" || !parsed.csrf || typeof parsed.iat !== "number" || typeof parsed.exp !== "number" || parsed.exp <= Date.now()) {
      return null;
    }
    return {
      v: 1,
      sid: parsed.sid,
      aid: parsed.aid,
      email: parsed.email,
      name: typeof parsed.name === "string" && parsed.name ? parsed.name : "Studio Administrator",
      role: "admin",
      csrf: parsed.csrf,
      pwdAt: typeof parsed.pwdAt === "string" ? parsed.pwdAt : null,
      iat: parsed.iat,
      exp: parsed.exp
    };
  } catch {
    return null;
  }
}
function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
function normalizeEmail(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\r\n]+/g, "").trim().toLowerCase().slice(0, 160);
}
function sanitizeText(raw, maxLen) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\r\n]+/g, " ").trim().slice(0, maxLen);
}
function validateAdminPasswordStrength(password) {
  if (password.length < 10 || password.length > 128) {
    return "Password must be between 10 and 128 characters long.";
  }
  if (!/[A-Z]/.test(password)) {
    return "Password must include at least one uppercase letter.";
  }
  if (!/[a-z]/.test(password)) {
    return "Password must include at least one lowercase letter.";
  }
  if (!/\d/.test(password)) {
    return "Password must include at least one number.";
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return "Password must include at least one special character (e.g. !@#$%^&*).";
  }
  return null;
}
function maskEmail(email) {
  const parts = email.split("@");
  if (parts.length !== 2) return "***";
  const [local, domain] = parts;
  const head = local.slice(0, 2);
  return `${head}${"*".repeat(Math.max(2, local.length - 2))}@${domain}`;
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64, {
    N: 16384,
    r: 8,
    p: 1
  });
  return `scrypt$${salt}$${derived.toString("hex")}`;
}
function verifyPassword(password, storedHash) {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  try {
    const expected = Buffer.from(hexDigest, "hex");
    const actual = crypto.scryptSync(password, salt, 64, {
      N: 16384,
      r: 8,
      p: 1
    });
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}
function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}
function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}
function isSecureTransport(req) {
  const forwardedProto = req.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0].trim().toLowerCase() === "https";
  }
  return req.secure || process.env.NODE_ENV === "production";
}
function setSessionCookie(req, res, rawToken) {
  const secure = isSecureTransport(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    "Path=/",
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1e3)}`,
    "HttpOnly",
    `SameSite=${secure ? "None" : "Lax"}`
  ];
  if (secure) {
    parts.push("Secure", "Partitioned");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}
function clearSessionCookie(req, res) {
  const secure = isSecureTransport(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "Max-Age=0",
    "HttpOnly",
    `SameSite=${secure ? "None" : "Lax"}`
  ];
  if (secure) {
    parts.push("Secure", "Partitioned");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}
function verifySameOrigin(req) {
  return isTrustedSameOrConfiguredOrigin(req);
}
function pruneIpLimiter(now) {
  for (const [ip, hits] of authIpHits.entries()) {
    const active = hits.filter((ts) => now - ts < LOGIN_WINDOW_MS);
    if (active.length === 0) {
      authIpHits.delete(ip);
    } else {
      authIpHits.set(ip, active);
    }
  }
}
function recordAuthAttemptAndCheckLimit(req) {
  const now = Date.now();
  pruneIpLimiter(now);
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";
  const hits = authIpHits.get(clientIp) ?? [];
  if (hits.length >= MAX_LOGIN_ATTEMPTS_PER_IP) {
    return false;
  }
  authIpHits.set(clientIp, [...hits, now]);
  return true;
}
function hasAnyAdmin() {
  const db = getDb();
  const row = db.prepare("SELECT COUNT(*) AS cnt FROM admins").get();
  return (row?.cnt ?? 0) > 0;
}
function seedAdminFromEnvIfConfigured() {
  if (hasAnyAdmin()) {
    return false;
  }
  const rawEmail = normalizeEmail(process.env.ADMIN_EMAIL);
  const rawPassword = typeof process.env.ADMIN_PASSWORD === "string" ? process.env.ADMIN_PASSWORD.trim() : "";
  const rawName = sanitizeText(process.env.ADMIN_FULL_NAME, 120) || "Studio Administrator";
  if (!rawEmail || !isValidEmail(rawEmail) || rawPassword.length < 10) {
    return false;
  }
  const db = getDb();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const adminId = `adm_env_${crypto.createHash("sha256").update(rawEmail).digest("hex").slice(0, 24)}`;
  const passwordHash = hashPassword(rawPassword);
  db.exec("BEGIN IMMEDIATE");
  try {
    const check = db.prepare("SELECT COUNT(*) AS cnt FROM admins").get();
    if ((check?.cnt ?? 0) > 0) {
      db.exec("ROLLBACK");
      return false;
    }
    db.prepare(
      `INSERT INTO admins (id, email, full_name, password_hash, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'admin', 1, ?, ?)`
    ).run(adminId, rawEmail, rawName, passwordHash, now, now);
    db.prepare(
      `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
       VALUES (?, ?, 'admin.provisioned_env', 'system', NULL, ?)`
    ).run(`aud_${crypto.randomUUID()}`, adminId, now);
    db.exec("COMMIT");
    console.log("[studio-auth] Initial administrator provisioned from server environment.");
    return true;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
function createSessionForAdmin(req, res, admin) {
  const db = getDb();
  const csrfToken = crypto.randomBytes(32).toString("base64url");
  const nowDate = /* @__PURE__ */ new Date();
  const nowIso = nowDate.toISOString();
  const expiresMs = nowDate.getTime() + SESSION_TTL_MS;
  const expiresAt = new Date(expiresMs).toISOString();
  const sessionId = `ses_${crypto.randomUUID()}`;
  const rawToken = signAdminSessionToken({
    v: 1,
    sid: sessionId,
    aid: admin.id,
    email: admin.email,
    name: admin.fullName || "Studio Administrator",
    role: "admin",
    csrf: csrfToken,
    pwdAt: admin.passwordChangedAt ?? null,
    iat: nowDate.getTime(),
    exp: expiresMs
  });
  const tokenHash = hashToken(rawToken);
  const clientIp = sanitizeText(req.ip || req.socket.remoteAddress || "", 80);
  const userAgent = sanitizeText(req.get("user-agent") || "", 240);
  db.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").run(nowIso);
  db.prepare(
    `INSERT INTO admin_sessions (id, admin_id, token_hash, csrf_token, ip_address, user_agent, expires_at, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    sessionId,
    admin.id,
    tokenHash,
    csrfToken,
    clientIp,
    userAgent,
    expiresAt,
    nowIso,
    nowIso
  );
  setSessionCookie(req, res, rawToken);
  return { csrfToken, expiresAt };
}
function requireAuth(req, res, next) {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    res.status(401).json({ error: "Administrator authentication required." });
    return;
  }
  const db = getDb();
  const tokenHash = hashToken(rawToken);
  const row = db.prepare(
    `SELECT
         s.id AS session_id,
         s.csrf_token,
         s.expires_at,
         a.id AS admin_id,
         a.email,
         a.full_name,
         a.role,
         a.is_active,
         a.password_changed_at
       FROM admin_sessions s
       INNER JOIN admins a ON a.id = s.admin_id
       WHERE s.token_hash = ?`
  ).get(tokenHash);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  if (row) {
    if (revokedServerlessSessionIds.has(row.session_id) || row.expires_at <= nowIso || row.is_active !== 1 || row.role !== "admin") {
      db.prepare("DELETE FROM admin_sessions WHERE id = ?").run(row.session_id);
      clearSessionCookie(req, res);
      res.status(401).json({ error: "Administrator session has expired." });
      return;
    }
    db.prepare("UPDATE admin_sessions SET last_seen_at = ? WHERE id = ?").run(
      nowIso,
      row.session_id
    );
    req.admin = {
      id: row.admin_id,
      dbId: row.admin_id,
      email: row.email,
      fullName: row.full_name,
      role: row.role,
      passwordChangedAt: row.password_changed_at ?? null
    };
    req.adminSession = {
      id: row.session_id,
      csrfToken: row.csrf_token,
      expiresAt: row.expires_at
    };
    next();
    return;
  }
  if (isServerlessRuntime()) {
    const signed = verifyAdminSessionToken(rawToken);
    if (signed && !revokedServerlessSessionIds.has(signed.sid)) {
      const adminRow = db.prepare(
        `SELECT id, email, full_name, role, is_active, password_changed_at
           FROM admins
           WHERE id = ? OR LOWER(email) = LOWER(?)
           LIMIT 1`
      ).get(signed.aid, signed.email);
      if (adminRow) {
        const tokenCutoffIso = signed.pwdAt || new Date(signed.iat).toISOString();
        const passwordInvalidated = Boolean(adminRow.password_changed_at) && adminRow.password_changed_at > tokenCutoffIso;
        if (adminRow.is_active !== 1 || adminRow.role !== "admin" || passwordInvalidated) {
          clearSessionCookie(req, res);
          res.status(401).json({ error: "Administrator session has expired." });
          return;
        }
        req.admin = {
          id: adminRow.id,
          dbId: adminRow.id,
          email: adminRow.email,
          fullName: adminRow.full_name,
          role: adminRow.role,
          passwordChangedAt: adminRow.password_changed_at ?? null
        };
      } else {
        req.admin = {
          id: signed.aid,
          dbId: null,
          email: signed.email,
          fullName: signed.name,
          role: signed.role,
          passwordChangedAt: signed.pwdAt
        };
      }
      req.adminSession = {
        id: signed.sid,
        csrfToken: signed.csrf,
        expiresAt: new Date(signed.exp).toISOString()
      };
      next();
      return;
    }
  }
  clearSessionCookie(req, res);
  res.status(401).json({ error: "Invalid or expired administrator session." });
}
function requireAdmin(req, res, next) {
  if (!req.admin) {
    res.status(401).json({ error: "Administrator authentication required." });
    return;
  }
  if (req.admin.role !== "admin") {
    res.status(403).json({ error: "Forbidden: administrator privileges required." });
    return;
  }
  next();
}
function requireCsrf(req, res, next) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    next();
    return;
  }
  if (!verifySameOrigin(req)) {
    res.status(403).json({ error: "Cross-origin request rejected." });
    return;
  }
  const sessionToken = req.adminSession?.csrfToken;
  const headerToken = req.get("x-csrf-token")?.trim() || "";
  if (!sessionToken || !headerToken) {
    res.status(403).json({ error: "Missing or invalid CSRF token." });
    return;
  }
  const expectedBuf = Buffer.from(sessionToken, "utf-8");
  const providedBuf = Buffer.from(headerToken, "utf-8");
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    res.status(403).json({ error: "Missing or invalid CSRF token." });
    return;
  }
  next();
}
function createAdminAuthRouter() {
  const router = Router();
  router.get("/status", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      setupRequired: !hasAnyAdmin()
    });
  });
  router.post("/setup", (req, res) => {
    if (!verifySameOrigin(req)) {
      res.status(403).json({ error: "Cross-origin setup request rejected." });
      return;
    }
    if (!recordAuthAttemptAndCheckLimit(req)) {
      res.status(429).json({
        error: "Too many authentication attempts. Please try again later."
      });
      return;
    }
    if (hasAnyAdmin()) {
      res.status(403).json({
        error: "Initial administrator provisioning is permanently disabled because an administrator already exists."
      });
      return;
    }
    const body = req.body ?? {};
    const email = normalizeEmail(body.email);
    const fullName = sanitizeText(body.fullName, 120) || "Studio Administrator";
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !isValidEmail(email)) {
      res.status(400).json({ error: "Please enter a valid administrator email." });
      return;
    }
    const passwordError = validateAdminPasswordStrength(password);
    if (passwordError) {
      res.status(400).json({ error: passwordError });
      return;
    }
    const db = getDb();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const adminId = `adm_${crypto.randomUUID()}`;
    const passwordHash = hashPassword(password);
    db.exec("BEGIN IMMEDIATE");
    try {
      const check = db.prepare("SELECT COUNT(*) AS cnt FROM admins").get();
      if ((check?.cnt ?? 0) > 0) {
        db.exec("ROLLBACK");
        res.status(403).json({
          error: "Initial administrator provisioning is permanently disabled because an administrator already exists."
        });
        return;
      }
      db.prepare(
        `INSERT INTO admins (id, email, full_name, password_hash, role, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'admin', 1, ?, ?)`
      ).run(adminId, email, fullName, passwordHash, now, now);
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'admin.setup_completed', ?, NULL, ?)`
      ).run(
        `aud_${crypto.randomUUID()}`,
        adminId,
        sanitizeText(req.ip || req.socket.remoteAddress || "", 80),
        now
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    const session = createSessionForAdmin(req, res, {
      id: adminId,
      email,
      fullName,
      role: "admin",
      passwordChangedAt: null
    });
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json({
      admin: {
        id: adminId,
        email,
        fullName,
        role: "admin"
      },
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt
    });
  });
  router.post("/login", (req, res) => {
    if (!verifySameOrigin(req)) {
      res.status(403).json({ error: "Cross-origin login request rejected." });
      return;
    }
    if (!recordAuthAttemptAndCheckLimit(req)) {
      res.status(429).json({
        error: "Too many login attempts. Please wait 15 minutes and try again."
      });
      return;
    }
    const body = req.body ?? {};
    const email = normalizeEmail(body.email);
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !isValidEmail(email) || !password) {
      res.status(400).json({ error: "Valid administrator email and password are required." });
      return;
    }
    const db = getDb();
    const admin = db.prepare(
      `SELECT id, email, full_name, password_hash, role, is_active, failed_login_count, locked_until, password_changed_at
         FROM admins
         WHERE email = ?`
    ).get(email);
    const nowDate = /* @__PURE__ */ new Date();
    const nowIso = nowDate.toISOString();
    if (!admin) {
      verifyPassword(password, hashPassword("dummy-timing-guard-password"));
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }
    if (admin.locked_until && admin.locked_until > nowIso) {
      res.status(429).json({
        error: "Account temporarily locked due to repeated failed login attempts. Please wait 15 minutes."
      });
      return;
    }
    const passwordMatches = verifyPassword(password, admin.password_hash);
    if (!passwordMatches || admin.is_active !== 1) {
      const nextCount = (admin.failed_login_count ?? 0) + 1;
      const shouldLock = nextCount >= MAX_FAILED_ATTEMPTS_PER_ACCOUNT;
      const lockedUntil = shouldLock ? new Date(nowDate.getTime() + ACCOUNT_LOCKOUT_MS).toISOString() : null;
      db.prepare(
        `UPDATE admins
         SET failed_login_count = ?, locked_until = ?, updated_at = ?
         WHERE id = ?`
      ).run(nextCount, lockedUntil, nowIso, admin.id);
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'admin.login_failed', ?, NULL, ?)`
      ).run(
        `aud_${crypto.randomUUID()}`,
        admin.id,
        sanitizeText(req.ip || req.socket.remoteAddress || "", 80),
        nowIso
      );
      res.status(shouldLock ? 429 : 401).json({
        error: shouldLock ? "Too many failed login attempts. Account temporarily locked for 15 minutes." : "Invalid email or password."
      });
      return;
    }
    if (admin.role !== "admin") {
      res.status(403).json({ error: "Forbidden: administrator privileges required." });
      return;
    }
    db.prepare(
      `UPDATE admins
       SET failed_login_count = 0, locked_until = NULL, last_login_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(nowIso, nowIso, admin.id);
    db.prepare(
      `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
       VALUES (?, ?, 'admin.login_success', ?, NULL, ?)`
    ).run(
      `aud_${crypto.randomUUID()}`,
      admin.id,
      sanitizeText(req.ip || req.socket.remoteAddress || "", 80),
      nowIso
    );
    const session = createSessionForAdmin(req, res, {
      id: admin.id,
      email: admin.email,
      fullName: admin.full_name,
      role: admin.role,
      passwordChangedAt: admin.password_changed_at ?? null
    });
    res.setHeader("Cache-Control", "no-store");
    res.json({
      admin: {
        id: admin.id,
        email: admin.email,
        fullName: admin.full_name,
        role: admin.role,
        passwordChangedAt: admin.password_changed_at ?? null
      },
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt
    });
  });
  router.get(
    "/me",
    requireAuth,
    requireAdmin,
    (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json({
        authenticated: true,
        admin: req.admin,
        csrfToken: req.adminSession?.csrfToken,
        expiresAt: req.adminSession?.expiresAt
      });
    }
  );
  router.post(
    "/logout",
    requireAuth,
    requireCsrf,
    (req, res) => {
      const db = getDb();
      if (req.adminSession?.id) {
        revokedServerlessSessionIds.add(req.adminSession.id);
        db.prepare("DELETE FROM admin_sessions WHERE id = ?").run(
          req.adminSession.id
        );
      }
      const writableAdminId = getWritableAdminId(req);
      if (req.admin?.id) {
        db.prepare(
          `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
           VALUES (?, ?, 'admin.logout', ?, NULL, ?)`
        ).run(
          `aud_${crypto.randomUUID()}`,
          writableAdminId,
          sanitizeText(req.ip || req.socket.remoteAddress || "", 80),
          (/* @__PURE__ */ new Date()).toISOString()
        );
      }
      clearSessionCookie(req, res);
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true });
    }
  );
  router.patch(
    "/change-email",
    requireAuth,
    requireAdmin,
    requireCsrf,
    (req, res) => {
      const adminCtx = req.admin;
      const body = req.body ?? {};
      const newEmail = normalizeEmail(body.newEmail);
      const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
      if (!newEmail || !isValidEmail(newEmail)) {
        res.status(400).json({ error: "Please enter a valid new email address." });
        return;
      }
      if (!currentPassword) {
        res.status(400).json({
          error: "Current administrator password is required to change login email."
        });
        return;
      }
      const db = getDb();
      const admin = db.prepare(
        `SELECT id, email, full_name, password_hash, role, is_active, failed_login_count, locked_until
           FROM admins
           WHERE id = ?`
      ).get(adminCtx.id);
      if (!admin || admin.is_active !== 1 || admin.role !== "admin") {
        res.status(403).json({ error: "Administrator account is unavailable." });
        return;
      }
      if (newEmail === admin.email.toLowerCase()) {
        res.status(400).json({
          error: "New email address must differ from the current registered email."
        });
        return;
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const clientIp = sanitizeText(req.ip || req.socket.remoteAddress || "", 80);
      if (!verifyPassword(currentPassword, admin.password_hash)) {
        db.prepare(
          `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
           VALUES (?, ?, 'admin.email_change_failed', ?, ?, ?)`
        ).run(
          `aud_${crypto.randomUUID()}`,
          admin.id,
          clientIp,
          JSON.stringify({ reason: "invalid_current_password" }),
          nowIso
        );
        res.status(401).json({ error: "Current password is incorrect." });
        return;
      }
      const conflict = db.prepare("SELECT id FROM admins WHERE email = ? AND id != ?").get(newEmail, admin.id);
      if (conflict) {
        res.status(409).json({
          error: "That email address is already registered to another account."
        });
        return;
      }
      const oldEmail = admin.email;
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          "UPDATE admins SET email = ?, updated_at = ? WHERE id = ?"
        ).run(newEmail, nowIso, admin.id);
        db.prepare(
          `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
           VALUES (?, ?, 'admin.email_changed', ?, ?, ?)`
        ).run(
          `aud_${crypto.randomUUID()}`,
          admin.id,
          clientIp,
          JSON.stringify({ oldEmail, newEmail }),
          nowIso
        );
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ok: true,
        admin: {
          id: admin.id,
          email: newEmail,
          fullName: admin.full_name,
          role: admin.role
        },
        message: `Administrator login email updated to ${newEmail}.`
      });
    }
  );
  router.patch(
    "/change-password",
    requireAuth,
    requireAdmin,
    requireCsrf,
    (req, res) => {
      const adminCtx = req.admin;
      const sessionCtx = req.adminSession;
      const body = req.body ?? {};
      const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
      const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
      const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : "";
      if (!currentPassword || !newPassword || !confirmPassword) {
        res.status(400).json({
          error: "Current password, new password, and confirmation are all required."
        });
        return;
      }
      if (newPassword !== confirmPassword) {
        res.status(400).json({
          error: "New password and confirmation do not match."
        });
        return;
      }
      const strengthError = validateAdminPasswordStrength(newPassword);
      if (strengthError) {
        res.status(400).json({ error: strengthError });
        return;
      }
      if (newPassword === currentPassword) {
        res.status(400).json({
          error: "New password must be different from your current password."
        });
        return;
      }
      const db = getDb();
      const admin = db.prepare(
        `SELECT id, email, full_name, password_hash, role, is_active
           FROM admins
           WHERE id = ?`
      ).get(adminCtx.id);
      if (!admin || admin.is_active !== 1 || admin.role !== "admin") {
        res.status(403).json({ error: "Administrator account is unavailable." });
        return;
      }
      const nowDate = /* @__PURE__ */ new Date();
      const nowIso = nowDate.toISOString();
      const clientIp = sanitizeText(req.ip || req.socket.remoteAddress || "", 80);
      if (!verifyPassword(currentPassword, admin.password_hash)) {
        db.prepare(
          `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
           VALUES (?, ?, 'admin.password_change_failed', ?, ?, ?)`
        ).run(
          `aud_${crypto.randomUUID()}`,
          admin.id,
          clientIp,
          JSON.stringify({ reason: "invalid_current_password" }),
          nowIso
        );
        res.status(401).json({ error: "Current password is incorrect." });
        return;
      }
      const newHash = hashPassword(newPassword);
      const nextCsrfToken = crypto.randomBytes(32).toString("base64url");
      const nextExpiresMs = nowDate.getTime() + SESSION_TTL_MS;
      const nextExpiresAt = new Date(nextExpiresMs).toISOString();
      const nextRawToken = signAdminSessionToken({
        v: 1,
        sid: sessionCtx.id,
        aid: admin.id,
        email: admin.email,
        name: admin.full_name,
        role: "admin",
        csrf: nextCsrfToken,
        pwdAt: nowIso,
        iat: nowDate.getTime(),
        exp: nextExpiresMs
      });
      const nextTokenHash = hashToken(nextRawToken);
      let revokedOtherSessions = 0;
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          `UPDATE admins
           SET password_hash = ?, password_changed_at = ?, failed_login_count = 0, locked_until = NULL, updated_at = ?
           WHERE id = ?`
        ).run(newHash, nowIso, nowIso, admin.id);
        const revokeInfo = db.prepare("DELETE FROM admin_sessions WHERE admin_id = ? AND id != ?").run(admin.id, sessionCtx.id);
        revokedOtherSessions = Number(revokeInfo.changes ?? 0);
        db.prepare(
          `UPDATE admin_sessions
           SET token_hash = ?, csrf_token = ?, expires_at = ?, last_seen_at = ?
           WHERE id = ? AND admin_id = ?`
        ).run(
          nextTokenHash,
          nextCsrfToken,
          nextExpiresAt,
          nowIso,
          sessionCtx.id,
          admin.id
        );
        db.prepare(
          "UPDATE admin_recovery_tokens SET used_at = ? WHERE admin_id = ? AND used_at IS NULL"
        ).run(nowIso, admin.id);
        db.prepare(
          `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
           VALUES (?, ?, 'admin.password_changed', ?, ?, ?)`
        ).run(
          `aud_${crypto.randomUUID()}`,
          admin.id,
          clientIp,
          JSON.stringify({ revokedOtherSessions }),
          nowIso
        );
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      setSessionCookie(req, res, nextRawToken);
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ok: true,
        csrfToken: nextCsrfToken,
        expiresAt: nextExpiresAt,
        passwordChangedAt: nowIso,
        revokedOtherSessions,
        message: revokedOtherSessions > 0 ? `Password updated and ${revokedOtherSessions} other active session(s) signed out.` : "Administrator password updated securely."
      });
    }
  );
  router.post("/forgot-password", async (req, res) => {
    if (!verifySameOrigin(req)) {
      res.status(403).json({ error: "Cross-origin recovery request rejected." });
      return;
    }
    if (!recordAuthAttemptAndCheckLimit(req)) {
      res.status(429).json({
        error: "Too many recovery requests. Please wait 15 minutes and try again."
      });
      return;
    }
    const body = req.body ?? {};
    const email = normalizeEmail(body.email);
    if (!email || !isValidEmail(email)) {
      res.status(400).json({ error: "Please enter a valid administrator email." });
      return;
    }
    const db = getDb();
    const admin = db.prepare(
      `SELECT id, email, full_name, is_active, role
         FROM admins
         WHERE email = ?`
    ).get(email);
    const genericMessage = "If that email matches the registered Studio Control administrator and SMTP email delivery is configured, a one-time recovery link has been sent.";
    if (!admin || admin.is_active !== 1 || admin.role !== "admin") {
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, message: genericMessage });
      return;
    }
    const rawToken = crypto.randomBytes(32).toString("base64url");
    const tokenHash = hashToken(rawToken);
    const nowDate = /* @__PURE__ */ new Date();
    const nowIso = nowDate.toISOString();
    const expiresAtIso = new Date(
      nowDate.getTime() + 20 * 60 * 1e3
    ).toISOString();
    const clientIp = sanitizeText(req.ip || req.socket.remoteAddress || "", 80);
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("DELETE FROM admin_recovery_tokens WHERE expires_at <= ?").run(
        nowIso
      );
      db.prepare(
        "UPDATE admin_recovery_tokens SET used_at = ? WHERE admin_id = ? AND used_at IS NULL"
      ).run(nowIso, admin.id);
      db.prepare(
        `INSERT INTO admin_recovery_tokens
           (id, admin_id, token_hash, expires_at, used_at, requested_ip, created_at)
         VALUES (?, ?, ?, ?, NULL, ?, ?)`
      ).run(
        `art_${crypto.randomUUID()}`,
        admin.id,
        tokenHash,
        expiresAtIso,
        clientIp,
        nowIso
      );
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'admin.recovery_requested', ?, NULL, ?)`
      ).run(`aud_${crypto.randomUUID()}`, admin.id, clientIp, nowIso);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    const recoveryUrl = `${resolvePublicBaseUrl(req)}/studio-control/recover/${encodeURIComponent(rawToken)}`;
    await sendAdminPasswordRecoveryEmail({
      recipientEmail: admin.email,
      adminName: admin.full_name,
      recoveryUrl,
      expiresAt: expiresAtIso
    });
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, message: genericMessage });
  });
  router.get("/recovery/:token", (req, res) => {
    if (!recordAuthAttemptAndCheckLimit(req)) {
      res.status(429).json({
        error: "Too many verification attempts. Please wait 15 minutes."
      });
      return;
    }
    const rawToken = sanitizeText(req.params.token, 256);
    if (!rawToken) {
      res.status(400).json({ error: "Invalid or expired recovery link." });
      return;
    }
    const db = getDb();
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const row = db.prepare(
      `SELECT t.id, t.expires_at, t.used_at, a.email, a.is_active, a.role
         FROM admin_recovery_tokens t
         INNER JOIN admins a ON a.id = t.admin_id
         WHERE t.token_hash = ?`
    ).get(hashToken(rawToken));
    if (!row || row.used_at !== null || row.expires_at <= nowIso || row.is_active !== 1 || row.role !== "admin") {
      res.status(400).json({
        error: "This recovery link is invalid, expired, or has already been used."
      });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({
      valid: true,
      maskedEmail: maskEmail(row.email),
      expiresAt: row.expires_at
    });
  });
  router.post("/recovery/reset", (req, res) => {
    if (!verifySameOrigin(req)) {
      res.status(403).json({ error: "Cross-origin reset request rejected." });
      return;
    }
    if (!recordAuthAttemptAndCheckLimit(req)) {
      res.status(429).json({
        error: "Too many reset attempts. Please wait 15 minutes and try again."
      });
      return;
    }
    const body = req.body ?? {};
    const rawToken = sanitizeText(body.token, 256);
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : "";
    if (!rawToken) {
      res.status(400).json({ error: "Missing or invalid recovery token." });
      return;
    }
    if (newPassword !== confirmPassword) {
      res.status(400).json({
        error: "New password and confirmation do not match."
      });
      return;
    }
    const strengthError = validateAdminPasswordStrength(newPassword);
    if (strengthError) {
      res.status(400).json({ error: strengthError });
      return;
    }
    const db = getDb();
    const tokenHash = hashToken(rawToken);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const clientIp = sanitizeText(req.ip || req.socket.remoteAddress || "", 80);
    const newHash = hashPassword(newPassword);
    db.exec("BEGIN IMMEDIATE");
    try {
      const row = db.prepare(
        `SELECT t.id AS token_id, t.admin_id, t.expires_at, t.used_at, a.is_active, a.role
           FROM admin_recovery_tokens t
           INNER JOIN admins a ON a.id = t.admin_id
           WHERE t.token_hash = ?`
      ).get(tokenHash);
      if (!row || row.used_at !== null || row.expires_at <= nowIso || row.is_active !== 1 || row.role !== "admin") {
        db.exec("ROLLBACK");
        res.status(400).json({
          error: "This recovery link is invalid, expired, or has already been used."
        });
        return;
      }
      const consumeInfo = db.prepare(
        `UPDATE admin_recovery_tokens
           SET used_at = ?
           WHERE id = ? AND used_at IS NULL AND expires_at > ?`
      ).run(nowIso, row.token_id, nowIso);
      if (consumeInfo.changes === 0) {
        db.exec("ROLLBACK");
        res.status(400).json({
          error: "This recovery link is invalid, expired, or has already been used."
        });
        return;
      }
      db.prepare(
        `UPDATE admins
         SET password_hash = ?, password_changed_at = ?, failed_login_count = 0, locked_until = NULL, updated_at = ?
         WHERE id = ?`
      ).run(newHash, nowIso, nowIso, row.admin_id);
      db.prepare("DELETE FROM admin_sessions WHERE admin_id = ?").run(
        row.admin_id
      );
      db.prepare(
        "UPDATE admin_recovery_tokens SET used_at = ? WHERE admin_id = ? AND used_at IS NULL"
      ).run(nowIso, row.admin_id);
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'admin.password_recovered', ?, NULL, ?)`
      ).run(`aud_${crypto.randomUUID()}`, row.admin_id, clientIp, nowIso);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    clearSessionCookie(req, res);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      message: "Administrator password reset successfully. Please sign in with your new password."
    });
  });
  return router;
}

// server/adminSystem.ts
import crypto2 from "node:crypto";
import { Router as Router2 } from "express";
function createAdminSystemRouter() {
  const router = Router2();
  router.get("/status", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      database: getDatabaseStatus(),
      counts: getAdminOverviewCounts(),
      backups: listDatabaseBackups(),
      smtpConfigured: isSmtpConfigured(),
      sessionSecretConfigured: isSessionSecretConfigured()
    });
  });
  router.get(
    "/smtp/diagnostics",
    async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      const result = await verifySmtpConnection();
      const checkedAt = (/* @__PURE__ */ new Date()).toISOString();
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
        userSource: result.userSource || "default",
        passwordSource: result.passwordSource || "unset",
        passwordLength: result.passwordLength ?? 0,
        has16CharAppPassword: Boolean(result.has16CharAppPassword),
        looksLikeGoogleAppPassword: Boolean(result.looksLikeGoogleAppPassword),
        checkedAt,
        ...result.errorCode ? { errorCode: result.errorCode } : {},
        ...result.responseCode ? { responseCode: result.responseCode } : {},
        ...result.command ? { command: result.command } : {},
        message: result.ok ? "Gmail SMTP connection and authentication verified." : result.safeMessage || "Gmail SMTP verification failed."
      });
    }
  );
  router.post(
    "/smtp/test-email",
    async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      const body = req.body ?? {};
      const rawRecipient = typeof body.recipientEmail === "string" ? body.recipientEmail.trim() : void 0;
      const result = await sendSmtpTestEmail({
        recipientEmail: rawRecipient || req.admin?.email,
        requestedByAdmin: req.admin?.email
      });
      const db = getDb();
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        `aud_${crypto2.randomUUID()}`,
        getWritableAdminId(req),
        result.ok ? "system.smtp_test_sent" : "system.smtp_test_failed",
        (req.ip || req.socket.remoteAddress || "").slice(0, 80),
        JSON.stringify({
          host: result.host,
          port: result.port,
          recipientEmail: result.recipientEmail,
          ok: result.ok,
          errorCode: result.errorCode ?? null,
          responseCode: result.responseCode ?? null
        }),
        result.sentAt
      );
      if (!result.ok) {
        res.status(result.errorCode === "INVALID_RECIPIENT_EMAIL" ? 400 : 502).json(result);
        return;
      }
      res.status(200).json(result);
    }
  );
  router.post("/backup", (req, res) => {
    const backup = createDatabaseBackup();
    const db = getDb();
    db.prepare(
      `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
       VALUES (?, ?, 'system.backup_created', ?, ?, ?)`
    ).run(
      `aud_${crypto2.randomUUID()}`,
      getWritableAdminId(req),
      (req.ip || req.socket.remoteAddress || "").slice(0, 80),
      JSON.stringify({ fileName: backup.fileName, sizeBytes: backup.sizeBytes }),
      backup.createdAt
    );
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json({
      backup,
      backups: listDatabaseBackups()
    });
  });
  return router;
}

// server/adminWorkspace.ts
import crypto8 from "node:crypto";
import { Router as Router7 } from "express";

// server/messages.ts
import crypto4 from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";
import { Router as Router3 } from "express";

// server/notificationsHelper.ts
import crypto3 from "node:crypto";
function createNotification(params) {
  const db = getDb();
  const id = `ntf_${crypto3.randomUUID()}`;
  const nowIso = params.createdAt || (/* @__PURE__ */ new Date()).toISOString();
  db.prepare(
    `INSERT INTO notifications
       (id, recipient_type, client_id, type, title, message, entity_type, entity_id, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    id,
    params.recipientType,
    params.recipientType === "client" ? params.clientId ?? null : null,
    params.type,
    params.title,
    params.message,
    params.entityType ?? null,
    params.entityId ?? null,
    nowIso
  );
  return id;
}
function syncApproachingTaskDeadlineNotifications() {
  const db = getDb();
  const now = /* @__PURE__ */ new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const soonDate = new Date(now.getTime() + 48 * 60 * 60 * 1e3).toISOString().slice(0, 10);
  const tasks = db.prepare(
    `SELECT t.id, t.title, t.due_date, t.is_client_visible, t.project_id,
              p.project_ref, p.title AS project_title, p.client_id
       FROM project_tasks t
       INNER JOIN projects p ON p.id = t.project_id
       WHERE t.status != 'COMPLETED'
         AND p.status NOT IN ('COMPLETED', 'CANCELLED')
         AND t.due_date IS NOT NULL
         AND t.due_date != ''
         AND t.due_date <= ?`
  ).all(soonDate);
  if (tasks.length === 0) return;
  const existingStmt = db.prepare(
    `SELECT id FROM notifications
     WHERE recipient_type = ? AND entity_type = 'task_deadline' AND entity_id = ?
     LIMIT 1`
  );
  for (const task of tasks) {
    const isOverdue = task.due_date < todayIso;
    const label = isOverdue ? "Task Overdue" : "Task Deadline Approaching";
    const existingAdmin = existingStmt.get("admin", task.id);
    if (!existingAdmin) {
      createNotification({
        recipientType: "admin",
        type: "task_deadline",
        title: `${label} (${task.project_ref})`,
        message: `"${task.title}" in ${task.project_title} is due ${task.due_date}.`,
        entityType: "task_deadline",
        entityId: task.id
      });
    }
    if (task.client_id && task.is_client_visible === 1) {
      const existingClient = existingStmt.get("client", task.id);
      if (!existingClient) {
        createNotification({
          recipientType: "client",
          clientId: task.client_id,
          type: "task_deadline",
          title: `${label} (${task.project_ref})`,
          message: `Milestone deliverable "${task.title}" has target date ${task.due_date}.`,
          entityType: "task_deadline",
          entityId: task.id
        });
      }
    }
  }
}

// server/messages.ts
var UPLOAD_ROOT_DIR = path2.resolve(resolveWritableDataDir(), "uploads");
var MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;
var ALLOWED_ATTACHMENT_TYPES = /* @__PURE__ */ new Map([
  ["application/pdf", ["pdf"]],
  ["image/png", ["png"]],
  ["image/jpeg", ["jpg", "jpeg"]],
  ["image/webp", ["webp"]],
  ["text/plain", ["txt", "md"]],
  ["text/csv", ["csv"]],
  ["application/zip", ["zip"]],
  ["application/x-zip-compressed", ["zip"]]
]);
function sanitizeLine(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n]+/g, " ").trim().slice(0, maxLen);
}
function sanitizeMultiline(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}
function validateAndPersistAttachment(params) {
  if (!params.raw) return {};
  const originalName = sanitizeLine(params.raw.fileName, 160).replace(
    /[/\\<>:"|?*]/g,
    "_"
  );
  const mimeType = sanitizeLine(params.raw.mimeType, 100).toLowerCase();
  const rawBase64 = typeof params.raw.dataBase64 === "string" ? params.raw.dataBase64.trim() : "";
  if (!originalName || !mimeType || !rawBase64) {
    return { error: "Attachment requires file name, MIME type, and file data." };
  }
  const allowedExts = ALLOWED_ATTACHMENT_TYPES.get(mimeType);
  if (!allowedExts) {
    return {
      error: "Unsupported attachment format. Allowed: PDF, PNG, JPG, WEBP, TXT, CSV, ZIP."
    };
  }
  const ext = path2.extname(originalName).replace(/^\./, "").toLowerCase();
  if (!allowedExts.includes(ext)) {
    return {
      error: `File extension (.${ext || "unknown"}) does not match MIME type ${mimeType}.`
    };
  }
  const stripped = rawBase64.replace(/^data:[^;]+;base64,/i, "");
  const buffer = Buffer.from(stripped, "base64");
  if (!buffer.length) {
    return { error: "Uploaded attachment is empty." };
  }
  if (buffer.length > MAX_ATTACHMENT_BYTES) {
    return { error: "Attachment exceeds the 4 MB maximum file size limit." };
  }
  if ((mimeType === "application/pdf" || ext === "pdf") && buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    return {
      error: "Invalid PDF attachment. File header failed %PDF- signature verification."
    };
  }
  fs2.mkdirSync(UPLOAD_ROOT_DIR, { recursive: true });
  const storedName = `${crypto4.randomUUID()}.${ext}`;
  const targetPath = path2.resolve(UPLOAD_ROOT_DIR, storedName);
  if (!targetPath.startsWith(UPLOAD_ROOT_DIR + path2.sep)) {
    return { error: "Invalid attachment destination path." };
  }
  fs2.writeFileSync(targetPath, buffer);
  return {
    attachment: {
      id: `att_${crypto4.randomUUID()}`,
      originalName,
      storedName,
      mimeType,
      sizeBytes: buffer.length
    }
  };
}
function attachFilesToMessages(messages, downloadPrefix) {
  if (messages.length === 0) return [];
  const db = getDb();
  const messageIds = messages.map((m) => String(m.id));
  const placeholders = messageIds.map(() => "?").join(",");
  const attRows = db.prepare(
    `SELECT id, message_id, original_name, mime_type, size_bytes, created_at
       FROM message_attachments
       WHERE message_id IN (${placeholders})
       ORDER BY created_at ASC`
  ).all(...messageIds);
  const byMsg = /* @__PURE__ */ new Map();
  for (const row of attRows) {
    const list = byMsg.get(row.message_id) ?? [];
    list.push({
      id: row.id,
      originalName: row.original_name,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
      downloadUrl: `${downloadPrefix}/${encodeURIComponent(row.id)}`,
      createdAt: row.created_at
    });
    byMsg.set(row.message_id, list);
  }
  return messages.map((m) => ({
    ...m,
    attachments: byMsg.get(String(m.id)) ?? []
  }));
}
function ensureConversationForProject(projectId) {
  const db = getDb();
  const existing = db.prepare(
    "SELECT id, project_id, client_id, subject FROM conversations WHERE project_id = ?"
  ).get(projectId);
  if (existing) return existing;
  const project = db.prepare("SELECT id, project_ref, title, client_id FROM projects WHERE id = ?").get(projectId);
  if (!project || !project.client_id) return null;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const id = `cnv_${crypto4.randomUUID()}`;
  const subject = `${project.project_ref} \u2014 ${project.title}`;
  db.prepare(
    `INSERT INTO conversations (id, conversation_type, project_id, enquiry_id, client_id, subject, last_message_at, created_at, updated_at)
     VALUES (?, 'project', ?, NULL, ?, ?, NULL, ?, ?)`
  ).run(id, project.id, project.client_id, subject, nowIso, nowIso);
  return { id, project_id: project.id, client_id: project.client_id, subject };
}
function ensureConversationForEnquiry(enquiryId) {
  const db = getDb();
  const existing = db.prepare(
    "SELECT id, enquiry_id, client_id, subject FROM conversations WHERE enquiry_id = ?"
  ).get(enquiryId);
  if (existing) return existing;
  const enquiry = db.prepare(
    `SELECT id, reference_id, client_id, full_name, email, phone, company_or_organization, project_name, service_interest
       FROM enquiries WHERE id = ?`
  ).get(enquiryId);
  if (!enquiry) return null;
  let clientId = enquiry.client_id;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  if (!clientId) {
    const normalizedEmail = enquiry.email.trim().toLowerCase();
    const matchedClient = db.prepare("SELECT id FROM clients WHERE email = ?").get(normalizedEmail);
    if (matchedClient) {
      clientId = matchedClient.id;
    } else {
      clientId = `cli_${crypto4.randomUUID()}`;
      db.prepare(
        `INSERT INTO clients (id, full_name, email, phone, company, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
      ).run(
        clientId,
        enquiry.full_name,
        normalizedEmail,
        enquiry.phone || null,
        enquiry.company_or_organization || null,
        nowIso,
        nowIso
      );
    }
    db.prepare(
      "UPDATE enquiries SET client_id = ?, updated_at = ? WHERE id = ?"
    ).run(clientId, nowIso, enquiry.id);
  }
  const id = `cnv_${crypto4.randomUUID()}`;
  const label = enquiry.project_name || enquiry.service_interest;
  const subject = `${enquiry.reference_id} \u2014 ${label}`;
  db.prepare(
    `INSERT INTO conversations (id, conversation_type, project_id, enquiry_id, client_id, subject, last_message_at, created_at, updated_at)
     VALUES (?, 'enquiry', NULL, ?, ?, ?, NULL, ?, ?)`
  ).run(id, enquiry.id, clientId, subject, nowIso, nowIso);
  return { id, enquiry_id: enquiry.id, client_id: clientId, subject };
}
function getEnquiryThreadMessages(params) {
  const db = getDb();
  if (params.markAsRead !== false) {
    if (params.viewer === "admin") {
      db.prepare(
        `UPDATE messages
         SET read_by_admin = 1, is_read = 1
         WHERE enquiry_id = ? AND sender_type = 'client' AND read_by_admin = 0`
      ).run(params.enquiryId);
    } else {
      db.prepare(
        `UPDATE messages
         SET read_by_client = 1
         WHERE enquiry_id = ? AND sender_type = 'admin' AND read_by_client = 0`
      ).run(params.enquiryId);
    }
  }
  const selectCols = params.viewer === "admin" ? `id, conversation_id, client_id, enquiry_id, sender_type, sender_label,
         body, read_by_admin, read_by_client, created_at` : `id, sender_type, sender_label, body, read_by_admin, read_by_client, created_at`;
  const rows = db.prepare(
    `SELECT ${selectCols}
       FROM messages
       WHERE enquiry_id = ?
       ORDER BY created_at ASC`
  ).all(params.enquiryId);
  return attachFilesToMessages(rows, params.downloadPrefix);
}
function createEnquiryReplyMessage(params) {
  const db = getDb();
  const enquiry = db.prepare(
    `SELECT id, reference_id, client_id, full_name, email, project_name, service_interest
       FROM enquiries WHERE id = ?`
  ).get(params.enquiryId);
  if (!enquiry) {
    return { error: "Enquiry not found.", statusCode: 404 };
  }
  const messageBody = sanitizeMultiline(params.bodyText, 4e3);
  if (!messageBody && !params.attachment) {
    return {
      error: "Message text or attachment is required.",
      statusCode: 400
    };
  }
  const conversation = ensureConversationForEnquiry(enquiry.id);
  if (!conversation) {
    return {
      error: "Unable to initialize enquiry conversation.",
      statusCode: 500
    };
  }
  const clientId = conversation.client_id;
  const messageId = `msg_${crypto4.randomUUID()}`;
  const attResult = validateAndPersistAttachment({
    raw: params.attachment,
    messageId,
    projectId: null,
    enquiryId: enquiry.id,
    clientId
  });
  if (attResult.error) {
    return { error: attResult.error, statusCode: 400 };
  }
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const finalText = messageBody || `Shared attachment: ${attResult.attachment?.originalName}`;
  const readByAdmin = params.senderType === "admin" ? 1 : 0;
  const readByClient = params.senderType === "client" ? 1 : 0;
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      `INSERT INTO messages
         (id, conversation_id, client_id, project_id, enquiry_id, sender_type, sender_account_id, sender_label, body, is_read, read_by_admin, read_by_client, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    ).run(
      messageId,
      conversation.id,
      clientId,
      enquiry.id,
      params.senderType,
      params.senderAccountId,
      params.senderLabel,
      finalText,
      readByAdmin,
      readByClient,
      nowIso
    );
    if (attResult.attachment) {
      db.prepare(
        `INSERT INTO message_attachments
           (id, message_id, project_id, enquiry_id, client_id, original_name, stored_name, mime_type, size_bytes, created_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        attResult.attachment.id,
        messageId,
        enquiry.id,
        clientId,
        attResult.attachment.originalName,
        attResult.attachment.storedName,
        attResult.attachment.mimeType,
        attResult.attachment.sizeBytes,
        nowIso
      );
    }
    db.prepare(
      "UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?"
    ).run(nowIso, nowIso, conversation.id);
    db.prepare("UPDATE enquiries SET updated_at = ? WHERE id = ?").run(
      nowIso,
      enquiry.id
    );
    if (params.senderType === "admin") {
      createNotification({
        recipientType: "client",
        clientId,
        type: "admin_enquiry_reply",
        title: `Studio Reply on Enquiry (${enquiry.reference_id})`,
        message: `${params.senderLabel}: "${finalText.slice(0, 110)}"`,
        entityType: "enquiry_message",
        entityId: enquiry.reference_id,
        createdAt: nowIso
      });
    } else {
      createNotification({
        recipientType: "admin",
        type: "client_enquiry_reply",
        title: `Client Reply (${enquiry.reference_id})`,
        message: `${params.senderLabel}: "${finalText.slice(0, 110)}"`,
        entityType: "enquiry",
        entityId: enquiry.id,
        createdAt: nowIso
      });
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  if (params.senderType === "admin") {
    const portalUrl = params.portalOrigin ? `${params.portalOrigin.replace(/\/+$/, "")}/track-enquiry/${encodeURIComponent(enquiry.reference_id)}` : void 0;
    void sendProjectNotificationEmail({
      recipientEmail: enquiry.email,
      recipientName: enquiry.full_name,
      subject: `Studio Reply on Enquiry ${enquiry.reference_id} \u2013 Nexora Labs Creation`,
      heading: `New Reply on ${enquiry.project_name || enquiry.service_interest}`,
      bodyText: `${params.senderLabel} replied to your enquiry (${enquiry.reference_id}):

"${finalText.slice(0, 320)}"`,
      portalUrl
    });
  }
  const selectCols = params.senderType === "admin" ? `id, conversation_id, client_id, enquiry_id, sender_type, sender_label,
         body, read_by_admin, read_by_client, created_at` : `id, sender_type, sender_label, body, read_by_admin, read_by_client, created_at`;
  const createdMsg = db.prepare(`SELECT ${selectCols} FROM messages WHERE id = ?`).get(messageId);
  return {
    message: attachFilesToMessages([createdMsg], params.downloadPrefix)[0]
  };
}
function sendAttachmentFile(res, row) {
  const safePath = path2.resolve(UPLOAD_ROOT_DIR, row.stored_name);
  if (!safePath.startsWith(UPLOAD_ROOT_DIR + path2.sep) || !fs2.existsSync(safePath)) {
    res.status(404).json({ error: "Attachment file is no longer available." });
    return;
  }
  const safeDownloadName = row.original_name.replace(/["\r\n]/g, "_");
  res.setHeader("Content-Type", row.mime_type);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${safeDownloadName}"`
  );
  res.sendFile(safePath);
}
function ensureConversationForQuotation(quotationId) {
  const db = getDb();
  const existing = db.prepare(
    "SELECT id, quotation_id, enquiry_id, client_id, subject FROM conversations WHERE quotation_id = ?"
  ).get(quotationId);
  if (existing) return existing;
  const quotation = db.prepare(
    `SELECT id, quote_number, title, client_id, client_name, client_email, client_phone, client_company, enquiry_id
       FROM quotations WHERE id = ?`
  ).get(quotationId);
  if (!quotation) return null;
  let clientId = quotation.client_id;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  if (!clientId) {
    const normalizedEmail = quotation.client_email.trim().toLowerCase();
    const matched = db.prepare("SELECT id FROM clients WHERE email = ?").get(normalizedEmail);
    if (matched) {
      clientId = matched.id;
    } else {
      clientId = `cli_${crypto4.randomUUID()}`;
      db.prepare(
        `INSERT INTO clients (id, full_name, email, phone, company, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
      ).run(
        clientId,
        quotation.client_name,
        normalizedEmail,
        quotation.client_phone || null,
        quotation.client_company || null,
        nowIso,
        nowIso
      );
    }
    db.prepare("UPDATE quotations SET client_id = ?, updated_at = ? WHERE id = ?").run(
      clientId,
      nowIso,
      quotation.id
    );
  }
  const id = `cnv_${crypto4.randomUUID()}`;
  const subject = `${quotation.quote_number} \u2014 ${quotation.title}`;
  db.prepare(
    `INSERT INTO conversations (id, conversation_type, project_id, enquiry_id, quotation_id, client_id, subject, last_message_at, created_at, updated_at)
     VALUES (?, 'quotation', NULL, NULL, ?, ?, ?, NULL, ?, ?)`
  ).run(id, quotation.id, clientId, subject, nowIso, nowIso);
  return {
    id,
    quotation_id: quotation.id,
    enquiry_id: quotation.enquiry_id,
    client_id: clientId,
    subject
  };
}
function getQuotationDiscussionMessages(params) {
  const db = getDb();
  if (params.markAsRead !== false) {
    if (params.viewer === "admin") {
      db.prepare(
        `UPDATE messages
         SET read_by_admin = 1, is_read = 1
         WHERE quotation_id = ? AND sender_type = 'client' AND read_by_admin = 0`
      ).run(params.quotationId);
    } else {
      db.prepare(
        `UPDATE messages
         SET read_by_client = 1
         WHERE quotation_id = ? AND sender_type = 'admin' AND read_by_client = 0`
      ).run(params.quotationId);
    }
  }
  const selectCols = params.viewer === "admin" ? `id, conversation_id, client_id, enquiry_id, quotation_id, sender_type, sender_label,
         body, read_by_admin, read_by_client, created_at` : `id, sender_type, sender_label, body, read_by_admin, read_by_client, created_at`;
  const rows = db.prepare(
    `SELECT ${selectCols}
       FROM messages
       WHERE quotation_id = ?
       ORDER BY created_at ASC`
  ).all(params.quotationId);
  return attachFilesToMessages(rows, params.downloadPrefix);
}
function createQuotationDiscussionMessage(params) {
  const db = getDb();
  const quotation = db.prepare(
    `SELECT id, quote_number, title, client_id, enquiry_id, client_name, client_email, UPPER(status) AS status
       FROM quotations WHERE id = ?`
  ).get(params.quotationId);
  if (!quotation) {
    return { error: "Quotation not found.", statusCode: 404 };
  }
  if (params.senderType === "client" && quotation.status === "DRAFT") {
    return { error: "Quotation is not available for discussion yet.", statusCode: 403 };
  }
  const messageBody = sanitizeMultiline(params.bodyText, 4e3);
  if (!messageBody && !params.attachment) {
    return {
      error: "Message text or attachment is required.",
      statusCode: 400
    };
  }
  const conversation = ensureConversationForQuotation(quotation.id);
  if (!conversation) {
    return {
      error: "Unable to initialize quotation discussion.",
      statusCode: 500
    };
  }
  const clientId = conversation.client_id;
  const messageId = `msg_${crypto4.randomUUID()}`;
  const attResult = validateAndPersistAttachment({
    raw: params.attachment,
    messageId,
    projectId: null,
    enquiryId: quotation.enquiry_id,
    clientId
  });
  if (attResult.error) {
    return { error: attResult.error, statusCode: 400 };
  }
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const finalText = messageBody || `Shared attachment: ${attResult.attachment?.originalName}`;
  const readByAdmin = params.senderType === "admin" ? 1 : 0;
  const readByClient = params.senderType === "client" ? 1 : 0;
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      `INSERT INTO messages
         (id, conversation_id, client_id, project_id, enquiry_id, quotation_id, sender_type, sender_account_id, sender_label, body, is_read, read_by_admin, read_by_client, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    ).run(
      messageId,
      conversation.id,
      clientId,
      quotation.enquiry_id,
      quotation.id,
      params.senderType,
      params.senderAccountId,
      params.senderLabel,
      finalText,
      readByAdmin,
      readByClient,
      nowIso
    );
    if (attResult.attachment) {
      db.prepare(
        `INSERT INTO message_attachments
           (id, message_id, project_id, enquiry_id, quotation_id, client_id, original_name, stored_name, mime_type, size_bytes, created_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        attResult.attachment.id,
        messageId,
        quotation.enquiry_id,
        quotation.id,
        clientId,
        attResult.attachment.originalName,
        attResult.attachment.storedName,
        attResult.attachment.mimeType,
        attResult.attachment.sizeBytes,
        nowIso
      );
    }
    db.prepare(
      "UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?"
    ).run(nowIso, nowIso, conversation.id);
    db.prepare("UPDATE quotations SET updated_at = ? WHERE id = ?").run(
      nowIso,
      quotation.id
    );
    if (params.senderType === "admin") {
      createNotification({
        recipientType: "client",
        clientId,
        type: "admin_quotation_reply",
        title: `Studio Reply on Quotation ${quotation.quote_number}`,
        message: `${params.senderLabel}: "${finalText.slice(0, 110)}"`,
        entityType: "quotation",
        entityId: quotation.id,
        createdAt: nowIso
      });
    } else {
      createNotification({
        recipientType: "admin",
        type: "client_quotation_message",
        title: `Client Question on ${quotation.quote_number}`,
        message: `${params.senderLabel}: "${finalText.slice(0, 110)}"`,
        entityType: "quotation",
        entityId: quotation.id,
        createdAt: nowIso
      });
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  if (params.senderType === "admin") {
    const portalUrl = params.portalOrigin ? `${params.portalOrigin.replace(/\/+$/, "")}/client-portal?section=quotations` : void 0;
    void sendProjectNotificationEmail({
      recipientEmail: quotation.client_email,
      recipientName: quotation.client_name,
      subject: `Studio Reply on Quotation ${quotation.quote_number} \u2013 Nexora Labs Creation`,
      heading: `New Message on Quotation ${quotation.quote_number}`,
      bodyText: `${params.senderLabel} replied regarding "${quotation.title}":

"${finalText.slice(0, 320)}"`,
      portalUrl
    });
  }
  const selectCols = params.senderType === "admin" ? `id, conversation_id, client_id, enquiry_id, quotation_id, sender_type, sender_label,
         body, read_by_admin, read_by_client, created_at` : `id, sender_type, sender_label, body, read_by_admin, read_by_client, created_at`;
  const createdMsg = db.prepare(`SELECT ${selectCols} FROM messages WHERE id = ?`).get(messageId);
  return {
    message: attachFilesToMessages([createdMsg], params.downloadPrefix)[0]
  };
}
function serveQuotationAttachmentById(params) {
  const db = getDb();
  const id = sanitizeLine(params.attachmentId, 80);
  const row = params.clientId ? db.prepare(
    `SELECT * FROM message_attachments
           WHERE id = ? AND client_id = ? AND quotation_id IS NOT NULL`
  ).get(id, params.clientId) : db.prepare("SELECT * FROM message_attachments WHERE id = ?").get(id);
  if (!row) {
    params.res.status(404).json({ error: "Attachment not found." });
    return;
  }
  sendAttachmentFile(params.res, row);
}
function createAdminMessagesRouter() {
  const router = Router3();
  router.get("/conversations", (_req, res) => {
    const db = getDb();
    const projectThreads = db.prepare(
      `SELECT
           'project' AS thread_type,
           p.id AS thread_id,
           p.id AS project_id,
           NULL AS enquiry_id,
           p.project_ref,
           p.title AS project_title,
           UPPER(p.status) AS project_status,
           p.project_ref AS reference_code,
           p.title AS thread_title,
           UPPER(p.status) AS thread_status,
           p.client_id,
           c.full_name AS client_name,
           c.email AS client_email,
           c.company AS client_company,
           cnv.id AS conversation_id,
           cnv.last_message_at,
           COALESCE(cnv.last_message_at, p.updated_at) AS sort_at,
           (SELECT COUNT(*) FROM messages m WHERE m.project_id = p.id) AS total_messages,
           (SELECT COUNT(*) FROM messages m WHERE m.project_id = p.id AND m.sender_type = 'client' AND m.read_by_admin = 0) AS unread_count,
           (SELECT body FROM messages m WHERE m.project_id = p.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview
         FROM projects p
         INNER JOIN clients c ON c.id = p.client_id
         LEFT JOIN conversations cnv ON cnv.project_id = p.id
         LIMIT 150`
    ).all();
    const enquiryThreads = db.prepare(
      `SELECT
           'enquiry' AS thread_type,
           e.id AS thread_id,
           NULL AS project_id,
           e.id AS enquiry_id,
           e.reference_id AS project_ref,
           COALESCE(NULLIF(e.project_name, ''), e.service_interest) AS project_title,
           UPPER(e.status) AS project_status,
           e.reference_id AS reference_code,
           COALESCE(NULLIF(e.project_name, ''), e.service_interest) AS thread_title,
           UPPER(e.status) AS thread_status,
           e.client_id,
           COALESCE(c.full_name, e.full_name) AS client_name,
           COALESCE(c.email, e.email) AS client_email,
           COALESCE(c.company, e.company_or_organization) AS client_company,
           cnv.id AS conversation_id,
           cnv.last_message_at,
           COALESCE(cnv.last_message_at, e.updated_at, e.submitted_at) AS sort_at,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id) AS total_messages,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id AND m.sender_type = 'client' AND m.read_by_admin = 0) AS unread_count,
           (SELECT body FROM messages m WHERE m.enquiry_id = e.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview
         FROM enquiries e
         LEFT JOIN clients c ON c.id = e.client_id
         LEFT JOIN conversations cnv ON cnv.enquiry_id = e.id
         LIMIT 150`
    ).all();
    const conversations = [...projectThreads, ...enquiryThreads].sort(
      (a, b) => String(b.sort_at || "").localeCompare(String(a.sort_at || ""))
    );
    res.setHeader("Cache-Control", "no-store");
    res.json({ conversations });
  });
  router.get(
    "/enquiries/:enquiryId",
    (req, res) => {
      const db = getDb();
      const enquiryId = sanitizeLine(req.params.enquiryId, 80);
      const enquiry = db.prepare(
        `SELECT e.id, e.reference_id,
                  COALESCE(NULLIF(e.project_name, ''), e.service_interest) AS title,
                  UPPER(e.status) AS status,
                  e.service_interest, e.project_summary, e.submitted_at,
                  e.client_id,
                  COALESCE(c.full_name, e.full_name) AS client_name,
                  COALESCE(c.email, e.email) AS client_email,
                  COALESCE(c.company, e.company_or_organization) AS client_company
           FROM enquiries e
           LEFT JOIN clients c ON c.id = e.client_id
           WHERE e.id = ? OR UPPER(e.reference_id) = UPPER(?)`
      ).get(enquiryId, enquiryId);
      if (!enquiry) {
        res.status(404).json({ error: "Enquiry conversation not found." });
        return;
      }
      const conversation = ensureConversationForEnquiry(enquiry.id);
      const messages = getEnquiryThreadMessages({
        enquiryId: enquiry.id,
        viewer: "admin",
        downloadPrefix: "/api/admin/messages/attachments",
        markAsRead: true
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({
        enquiry,
        conversation,
        messages
      });
    }
  );
  router.post(
    "/enquiries/:enquiryId",
    (req, res) => {
      const db = getDb();
      const enquiryId = sanitizeLine(req.params.enquiryId, 80);
      const row = db.prepare(
        "SELECT id FROM enquiries WHERE id = ? OR UPPER(reference_id) = UPPER(?)"
      ).get(enquiryId, enquiryId);
      if (!row) {
        res.status(404).json({ error: "Enquiry not found." });
        return;
      }
      const body = req.body ?? {};
      const portalOrigin = resolvePublicBaseUrl(req);
      const result = createEnquiryReplyMessage({
        enquiryId: row.id,
        senderType: "admin",
        senderAccountId: req.admin?.id ?? null,
        senderLabel: req.admin?.fullName || "Nexora Labs Studio",
        bodyText: body.body,
        attachment: body.attachment,
        downloadPrefix: "/api/admin/messages/attachments",
        portalOrigin
      });
      if (result.error) {
        res.status(result.statusCode || 400).json({ error: result.error });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({ message: result.message });
    }
  );
  router.get(
    "/projects/:projectId",
    (req, res) => {
      const db = getDb();
      const projectId = sanitizeLine(req.params.projectId, 80);
      const project = db.prepare(
        `SELECT p.id, p.project_ref, p.title, UPPER(p.status) AS status,
                  p.client_id, c.full_name AS client_name, c.email AS client_email
           FROM projects p
           LEFT JOIN clients c ON c.id = p.client_id
           WHERE p.id = ?`
      ).get(projectId);
      if (!project) {
        res.status(404).json({ error: "Project not found." });
        return;
      }
      const conversation = ensureConversationForProject(project.id);
      db.prepare(
        `UPDATE messages
         SET read_by_admin = 1, is_read = 1
         WHERE project_id = ? AND sender_type = 'client' AND read_by_admin = 0`
      ).run(project.id);
      const rows = db.prepare(
        `SELECT id, conversation_id, client_id, project_id, sender_type, sender_label,
                  body, read_by_admin, read_by_client, created_at
           FROM messages
           WHERE project_id = ?
           ORDER BY created_at ASC`
      ).all(project.id);
      res.setHeader("Cache-Control", "no-store");
      res.json({
        project,
        conversation,
        messages: attachFilesToMessages(rows, "/api/admin/messages/attachments")
      });
    }
  );
  router.post(
    "/projects/:projectId",
    (req, res) => {
      const db = getDb();
      const projectId = sanitizeLine(req.params.projectId, 80);
      const project = db.prepare(
        `SELECT p.id, p.project_ref, p.title, p.client_id,
                  c.full_name AS client_name, c.email AS client_email
           FROM projects p
           INNER JOIN clients c ON c.id = p.client_id
           WHERE p.id = ?`
      ).get(projectId);
      if (!project) {
        res.status(404).json({ error: "Project not found." });
        return;
      }
      const body = req.body ?? {};
      const messageBody = sanitizeMultiline(body.body, 4e3);
      if (!messageBody && !body.attachment) {
        res.status(400).json({ error: "Message text or attachment is required." });
        return;
      }
      const messageId = `msg_${crypto4.randomUUID()}`;
      const attResult = validateAndPersistAttachment({
        raw: body.attachment,
        messageId,
        projectId: project.id,
        clientId: project.client_id
      });
      if (attResult.error) {
        res.status(400).json({ error: attResult.error });
        return;
      }
      const conversation = ensureConversationForProject(project.id);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const senderLabel = req.admin?.fullName || "Nexora Labs Studio";
      const finalText = messageBody || `Shared attachment: ${attResult.attachment?.originalName}`;
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          `INSERT INTO messages
             (id, conversation_id, client_id, project_id, sender_type, sender_account_id, sender_label, body, is_read, read_by_admin, read_by_client, created_at)
           VALUES (?, ?, ?, ?, 'admin', ?, ?, ?, 0, 1, 0, ?)`
        ).run(
          messageId,
          conversation?.id ?? null,
          project.client_id,
          project.id,
          req.admin?.id ?? null,
          senderLabel,
          finalText,
          nowIso
        );
        if (attResult.attachment) {
          db.prepare(
            `INSERT INTO message_attachments
               (id, message_id, project_id, enquiry_id, client_id, original_name, stored_name, mime_type, size_bytes, created_at)
             VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`
          ).run(
            attResult.attachment.id,
            messageId,
            project.id,
            project.client_id,
            attResult.attachment.originalName,
            attResult.attachment.storedName,
            attResult.attachment.mimeType,
            attResult.attachment.sizeBytes,
            nowIso
          );
        }
        if (conversation) {
          db.prepare(
            "UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?"
          ).run(nowIso, nowIso, conversation.id);
        }
        createNotification({
          recipientType: "client",
          clientId: project.client_id,
          type: "admin_reply_received",
          title: `New Studio Reply (${project.project_ref})`,
          message: `${senderLabel}: "${finalText.slice(0, 110)}"`,
          entityType: "message",
          entityId: project.id,
          createdAt: nowIso
        });
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      void sendProjectNotificationEmail({
        recipientEmail: project.client_email,
        recipientName: project.client_name,
        subject: `New Message on ${project.project_ref} \u2013 Nexora Labs Creation`,
        heading: `Studio Update on ${project.title}`,
        bodyText: `${senderLabel} sent a message regarding ${project.project_ref}:

"${finalText.slice(0, 300)}"`
      });
      const createdMsg = db.prepare("SELECT * FROM messages WHERE id = ?").get(messageId);
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({
        message: attachFilesToMessages(
          [createdMsg],
          "/api/admin/messages/attachments"
        )[0]
      });
    }
  );
  router.get(
    "/attachments/:attachmentId",
    (req, res) => {
      const db = getDb();
      const attachmentId = sanitizeLine(req.params.attachmentId, 80);
      const row = db.prepare("SELECT * FROM message_attachments WHERE id = ?").get(attachmentId);
      if (!row) {
        res.status(404).json({ error: "Attachment not found." });
        return;
      }
      sendAttachmentFile(res, row);
    }
  );
  return router;
}
function createClientMessagesRouter() {
  const router = Router3();
  router.get(
    "/conversations",
    (req, res) => {
      const client = req.client;
      const db = getDb();
      const projectConversations = db.prepare(
        `SELECT
             'project' AS thread_type,
             p.id AS thread_id,
             p.id AS project_id,
             NULL AS enquiry_reference,
             p.project_ref,
             p.title AS project_title,
             UPPER(p.status) AS project_status,
             p.project_ref AS reference_code,
             p.title AS thread_title,
             UPPER(p.status) AS thread_status,
             cnv.last_message_at,
             COALESCE(cnv.last_message_at, p.updated_at) AS sort_at,
             (SELECT COUNT(*) FROM messages m WHERE m.project_id = p.id) AS total_messages,
             (SELECT COUNT(*) FROM messages m WHERE m.project_id = p.id AND m.sender_type = 'admin' AND m.read_by_client = 0) AS unread_count,
             (SELECT body FROM messages m WHERE m.project_id = p.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview
           FROM projects p
           LEFT JOIN conversations cnv ON cnv.project_id = p.id
           WHERE p.client_id = ?`
      ).all(client.clientId);
      const enquiryConversations = db.prepare(
        `SELECT
             'enquiry' AS thread_type,
             e.reference_id AS thread_id,
             NULL AS project_id,
             e.reference_id AS enquiry_reference,
             e.reference_id AS project_ref,
             COALESCE(NULLIF(e.project_name, ''), e.service_interest) AS project_title,
             UPPER(e.status) AS project_status,
             e.reference_id AS reference_code,
             COALESCE(NULLIF(e.project_name, ''), e.service_interest) AS thread_title,
             UPPER(e.status) AS thread_status,
             cnv.last_message_at,
             COALESCE(cnv.last_message_at, e.updated_at, e.submitted_at) AS sort_at,
             (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id) AS total_messages,
             (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id AND m.sender_type = 'admin' AND m.read_by_client = 0) AS unread_count,
             (SELECT body FROM messages m WHERE m.enquiry_id = e.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview
           FROM enquiries e
           LEFT JOIN conversations cnv ON cnv.enquiry_id = e.id
           WHERE e.client_id = ? AND LOWER(e.email) = LOWER(?)`
      ).all(client.clientId, client.email);
      const conversations = [
        ...projectConversations,
        ...enquiryConversations
      ].sort(
        (a, b) => String(b.sort_at || "").localeCompare(String(a.sort_at || ""))
      );
      res.setHeader("Cache-Control", "no-store");
      res.json({ conversations });
    }
  );
  router.get(
    "/enquiries/:referenceId",
    (req, res) => {
      const client = req.client;
      const referenceId = sanitizeLine(req.params.referenceId, 64);
      const db = getDb();
      const enquiry = db.prepare(
        `SELECT id, reference_id,
                  COALESCE(NULLIF(project_name, ''), service_interest) AS title,
                  UPPER(status) AS status,
                  service_interest, project_summary, submitted_at
           FROM enquiries
           WHERE UPPER(reference_id) = UPPER(?)
             AND client_id = ?
             AND LOWER(email) = LOWER(?)`
      ).get(referenceId, client.clientId, client.email);
      if (!enquiry) {
        res.status(404).json({ error: "Enquiry conversation not found." });
        return;
      }
      const messages = getEnquiryThreadMessages({
        enquiryId: enquiry.id,
        viewer: "client",
        downloadPrefix: "/api/portal/messages/attachments",
        markAsRead: true
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({
        enquiry: {
          reference_id: enquiry.reference_id,
          title: enquiry.title,
          status: enquiry.status,
          service_interest: enquiry.service_interest,
          project_summary: enquiry.project_summary,
          submitted_at: enquiry.submitted_at
        },
        messages
      });
    }
  );
  router.post(
    "/enquiries/:referenceId",
    (req, res) => {
      const client = req.client;
      const referenceId = sanitizeLine(req.params.referenceId, 64);
      const db = getDb();
      const enquiry = db.prepare(
        `SELECT id FROM enquiries
           WHERE UPPER(reference_id) = UPPER(?)
             AND client_id = ?
             AND LOWER(email) = LOWER(?)`
      ).get(referenceId, client.clientId, client.email);
      if (!enquiry) {
        res.status(404).json({ error: "Enquiry not found." });
        return;
      }
      const body = req.body ?? {};
      const result = createEnquiryReplyMessage({
        enquiryId: enquiry.id,
        senderType: "client",
        senderAccountId: client.accountId,
        senderLabel: client.fullName,
        bodyText: body.body,
        attachment: body.attachment,
        downloadPrefix: "/api/portal/messages/attachments"
      });
      if (result.error) {
        res.status(result.statusCode || 400).json({ error: result.error });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({ message: result.message });
    }
  );
  router.get(
    "/projects/:projectId",
    (req, res) => {
      const clientId = req.client.clientId;
      const projectId = sanitizeLine(req.params.projectId, 80);
      const db = getDb();
      const project = db.prepare(
        `SELECT id, project_ref, title, UPPER(status) AS status, client_id
           FROM projects
           WHERE id = ? AND client_id = ?`
      ).get(projectId, clientId);
      if (!project) {
        res.status(404).json({ error: "Project conversation not found." });
        return;
      }
      const conversation = ensureConversationForProject(project.id);
      db.prepare(
        `UPDATE messages
         SET read_by_client = 1
         WHERE project_id = ? AND client_id = ? AND sender_type = 'admin' AND read_by_client = 0`
      ).run(project.id, clientId);
      const rows = db.prepare(
        `SELECT id, conversation_id, project_id, sender_type, sender_label,
                  body, read_by_admin, read_by_client, created_at
           FROM messages
           WHERE project_id = ? AND client_id = ?
           ORDER BY created_at ASC`
      ).all(project.id, clientId);
      res.setHeader("Cache-Control", "no-store");
      res.json({
        project,
        conversation,
        messages: attachFilesToMessages(
          rows,
          "/api/portal/messages/attachments"
        )
      });
    }
  );
  router.post(
    "/projects/:projectId",
    (req, res) => {
      const client = req.client;
      const projectId = sanitizeLine(req.params.projectId, 80);
      const db = getDb();
      const project = db.prepare(
        `SELECT id, project_ref, title, client_id
           FROM projects
           WHERE id = ? AND client_id = ?`
      ).get(projectId, client.clientId);
      if (!project) {
        res.status(404).json({ error: "Project not found." });
        return;
      }
      const body = req.body ?? {};
      const messageBody = sanitizeMultiline(body.body, 4e3);
      if (!messageBody && !body.attachment) {
        res.status(400).json({ error: "Message text or attachment is required." });
        return;
      }
      const messageId = `msg_${crypto4.randomUUID()}`;
      const attResult = validateAndPersistAttachment({
        raw: body.attachment,
        messageId,
        projectId: project.id,
        clientId: client.clientId
      });
      if (attResult.error) {
        res.status(400).json({ error: attResult.error });
        return;
      }
      const conversation = ensureConversationForProject(project.id);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const finalText = messageBody || `Shared attachment: ${attResult.attachment?.originalName}`;
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          `INSERT INTO messages
             (id, conversation_id, client_id, project_id, sender_type, sender_account_id, sender_label, body, is_read, read_by_admin, read_by_client, created_at)
           VALUES (?, ?, ?, ?, 'client', ?, ?, ?, 0, 0, 1, ?)`
        ).run(
          messageId,
          conversation?.id ?? null,
          client.clientId,
          project.id,
          client.accountId,
          client.fullName,
          finalText,
          nowIso
        );
        if (attResult.attachment) {
          db.prepare(
            `INSERT INTO message_attachments
               (id, message_id, project_id, enquiry_id, client_id, original_name, stored_name, mime_type, size_bytes, created_at)
             VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`
          ).run(
            attResult.attachment.id,
            messageId,
            project.id,
            client.clientId,
            attResult.attachment.originalName,
            attResult.attachment.storedName,
            attResult.attachment.mimeType,
            attResult.attachment.sizeBytes,
            nowIso
          );
        }
        if (conversation) {
          db.prepare(
            "UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?"
          ).run(nowIso, nowIso, conversation.id);
        }
        createNotification({
          recipientType: "admin",
          type: "new_client_message",
          title: `New Client Message (${project.project_ref})`,
          message: `${client.fullName}: "${finalText.slice(0, 110)}"`,
          entityType: "message",
          entityId: project.id,
          createdAt: nowIso
        });
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      const createdMsg = db.prepare("SELECT * FROM messages WHERE id = ?").get(messageId);
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({
        message: attachFilesToMessages(
          [createdMsg],
          "/api/portal/messages/attachments"
        )[0]
      });
    }
  );
  router.get(
    "/attachments/:attachmentId",
    (req, res) => {
      const clientId = req.client.clientId;
      const attachmentId = sanitizeLine(req.params.attachmentId, 80);
      const db = getDb();
      const row = db.prepare(
        "SELECT * FROM message_attachments WHERE id = ? AND client_id = ?"
      ).get(attachmentId, clientId);
      if (!row) {
        res.status(404).json({ error: "Attachment not found." });
        return;
      }
      sendAttachmentFile(res, row);
    }
  );
  return router;
}

// server/projects.ts
import crypto6 from "node:crypto";
import { Router as Router5 } from "express";

// server/clientAuth.ts
import crypto5 from "node:crypto";
import {
  Router as Router4
} from "express";
var CLIENT_SESSION_COOKIE_NAME = "nexora_client_session";
var CLIENT_SESSION_TTL_MS = 24 * 60 * 60 * 1e3;
var LOGIN_WINDOW_MS2 = 15 * 60 * 1e3;
var MAX_LOGIN_ATTEMPTS_PER_IP2 = 20;
var MAX_FAILED_ATTEMPTS_PER_ACCOUNT2 = 5;
var ACCOUNT_LOCKOUT_MS2 = 15 * 60 * 1e3;
var clientAuthIpHits = /* @__PURE__ */ new Map();
function isValidEmail2(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
function normalizeEmail2(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\r\n]+/g, "").trim().toLowerCase().slice(0, 160);
}
function sanitizeLine2(raw, maxLen) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\r\n]+/g, " ").trim().slice(0, maxLen);
}
var GENERIC_ENQUIRY_LINK_ERROR = "Unable to link this enquiry reference. Please confirm the reference code and ensure your signed-in email matches the email used when submitting the enquiry.";
function linkEnquiryReferenceForClient(params) {
  const normalizedRef = sanitizeLine2(params.referenceId, 64).toUpperCase();
  if (!normalizedRef) {
    return { linked: false };
  }
  const normalizedClientEmail = normalizeEmail2(params.clientEmail);
  if (!normalizedClientEmail) {
    return { linked: false, error: GENERIC_ENQUIRY_LINK_ERROR };
  }
  const db = getDb();
  const enquiry = db.prepare(
    `SELECT id, reference_id, email, client_id
       FROM enquiries
       WHERE UPPER(reference_id) = ?`
  ).get(normalizedRef);
  if (!enquiry) {
    return { linked: false, error: GENERIC_ENQUIRY_LINK_ERROR };
  }
  if (normalizeEmail2(enquiry.email) !== normalizedClientEmail) {
    return { linked: false, error: GENERIC_ENQUIRY_LINK_ERROR };
  }
  if (enquiry.client_id && enquiry.client_id !== params.clientId) {
    return { linked: false, error: GENERIC_ENQUIRY_LINK_ERROR };
  }
  if (!enquiry.client_id) {
    db.prepare(
      "UPDATE enquiries SET client_id = ?, updated_at = ? WHERE id = ?"
    ).run(params.clientId, (/* @__PURE__ */ new Date()).toISOString(), enquiry.id);
  }
  return {
    linked: true,
    referenceId: enquiry.reference_id
  };
}
function hashToken2(token) {
  return crypto5.createHash("sha256").update(token).digest("hex");
}
function parseCookies2(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}
function isSecureTransport2(req) {
  const forwardedProto = req.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0].trim().toLowerCase() === "https";
  }
  return req.secure || process.env.NODE_ENV === "production";
}
function setClientSessionCookie(req, res, rawToken) {
  const secure = isSecureTransport2(req);
  const parts = [
    `${CLIENT_SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    "Path=/",
    `Max-Age=${Math.floor(CLIENT_SESSION_TTL_MS / 1e3)}`,
    "HttpOnly",
    `SameSite=${secure ? "None" : "Lax"}`
  ];
  if (secure) {
    parts.push("Secure", "Partitioned");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}
function clearClientSessionCookie(req, res) {
  const secure = isSecureTransport2(req);
  const parts = [
    `${CLIENT_SESSION_COOKIE_NAME}=`,
    "Path=/",
    "Max-Age=0",
    "HttpOnly",
    `SameSite=${secure ? "None" : "Lax"}`
  ];
  if (secure) {
    parts.push("Secure", "Partitioned");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}
function verifyClientSameOrigin(req) {
  return isTrustedSameOrConfiguredOrigin(req);
}
function checkClientRateLimit(ip) {
  const now = Date.now();
  const existing = (clientAuthIpHits.get(ip) ?? []).filter(
    (ts) => now - ts < LOGIN_WINDOW_MS2
  );
  if (existing.length >= MAX_LOGIN_ATTEMPTS_PER_IP2) {
    const oldest = existing[0];
    const retrySeconds = Math.max(
      1,
      Math.ceil((LOGIN_WINDOW_MS2 - (now - oldest)) / 1e3)
    );
    clientAuthIpHits.set(ip, existing);
    return { allowed: false, retrySeconds };
  }
  clientAuthIpHits.set(ip, [...existing, now]);
  return { allowed: true, retrySeconds: 0 };
}
function getClientIp(req) {
  return (req.ip || req.socket.remoteAddress || "unknown").slice(0, 80);
}
function resolveClientOrigin(req) {
  return resolvePublicBaseUrl(req);
}
function createClientSession(req, res, accountId, clientId) {
  const db = getDb();
  const rawToken = crypto5.randomBytes(32).toString("hex");
  const tokenHash = hashToken2(rawToken);
  const csrfToken = crypto5.randomBytes(24).toString("hex");
  const now = /* @__PURE__ */ new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + CLIENT_SESSION_TTL_MS).toISOString();
  db.prepare("DELETE FROM client_sessions WHERE expires_at <= ?").run(nowIso);
  db.prepare(
    `INSERT INTO client_sessions
       (id, client_account_id, client_id, token_hash, csrf_token, ip_address, user_agent, expires_at, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `csess_${crypto5.randomUUID()}`,
    accountId,
    clientId,
    tokenHash,
    csrfToken,
    getClientIp(req),
    (req.get("user-agent") || "").slice(0, 240),
    expiresAt,
    nowIso,
    nowIso
  );
  setClientSessionCookie(req, res, rawToken);
  return { csrfToken, expiresAt };
}
function resolveActiveClientSession(req) {
  const cookies = parseCookies2(req.headers.cookie);
  const rawToken = cookies[CLIENT_SESSION_COOKIE_NAME];
  if (!rawToken) return null;
  const db = getDb();
  const tokenHash = hashToken2(rawToken);
  const row = db.prepare(
    `SELECT
         s.id AS session_id, s.csrf_token, s.expires_at,
         a.id AS account_id, a.client_id, a.email, a.is_active,
         c.full_name, c.phone, c.company
       FROM client_sessions s
       INNER JOIN client_accounts a ON a.id = s.client_account_id
       INNER JOIN clients c ON c.id = a.client_id
       WHERE s.token_hash = ?`
  ).get(tokenHash);
  if (!row) return null;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  if (row.expires_at <= nowIso || row.is_active !== 1) {
    db.prepare("DELETE FROM client_sessions WHERE id = ?").run(row.session_id);
    return null;
  }
  db.prepare("UPDATE client_sessions SET last_seen_at = ? WHERE id = ?").run(
    nowIso,
    row.session_id
  );
  return {
    client: {
      accountId: row.account_id,
      clientId: row.client_id,
      email: row.email,
      fullName: row.full_name,
      phone: row.phone,
      company: row.company
    },
    session: {
      id: row.session_id,
      csrfToken: row.csrf_token,
      expiresAt: row.expires_at
    }
  };
}
function requireClientAuth(req, res, next) {
  const resolved = resolveActiveClientSession(req);
  if (!resolved) {
    clearClientSessionCookie(req, res);
    res.status(401).json({
      error: "Client Portal authentication required. Please sign in."
    });
    return;
  }
  req.client = resolved.client;
  req.clientSession = resolved.session;
  next();
}
function requireClientCsrf(req, res, next) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    next();
    return;
  }
  if (!verifyClientSameOrigin(req)) {
    res.status(403).json({ error: "Cross-origin request rejected." });
    return;
  }
  const headerToken = req.get("x-csrf-token") || "";
  const sessionToken = req.clientSession?.csrfToken || "";
  if (!headerToken || !sessionToken || headerToken.length !== sessionToken.length || !crypto5.timingSafeEqual(
    Buffer.from(headerToken),
    Buffer.from(sessionToken)
  )) {
    res.status(403).json({ error: "Invalid or missing CSRF token." });
    return;
  }
  next();
}
async function issueClientPortalInvite(params) {
  const db = getDb();
  const client = db.prepare("SELECT id, full_name, email FROM clients WHERE id = ?").get(params.clientId);
  if (!client) {
    throw new Error("Client record not found.");
  }
  const rawToken = crypto5.randomBytes(32).toString("hex");
  const tokenHash = hashToken2(rawToken);
  const now = /* @__PURE__ */ new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1e3).toISOString();
  const existingAccount = db.prepare("SELECT id, password_hash FROM client_accounts WHERE client_id = ?").get(client.id);
  if (existingAccount) {
    db.prepare(
      `UPDATE client_accounts
       SET email = ?, invite_token_hash = ?, invite_expires_at = ?, is_active = 1, updated_at = ?
       WHERE id = ?`
    ).run(client.email, tokenHash, expiresAt, nowIso, existingAccount.id);
  } else {
    db.prepare(
      `INSERT INTO client_accounts
         (id, client_id, email, password_hash, is_active, invite_token_hash, invite_expires_at, created_at, updated_at)
       VALUES (?, ?, ?, NULL, 1, ?, ?, ?, ?)`
    ).run(
      `ca_${crypto5.randomUUID()}`,
      client.id,
      client.email,
      tokenHash,
      expiresAt,
      nowIso,
      nowIso
    );
  }
  const invitePath = `/client-portal/invite/${encodeURIComponent(rawToken)}`;
  const inviteUrl = `${resolveClientOrigin(params.req)}${invitePath}`;
  let emailSent = false;
  let emailNote = null;
  if (params.sendEmail !== false) {
    const mail = await sendClientInviteEmail({
      recipientEmail: client.email,
      clientName: client.full_name,
      inviteUrl,
      expiresAt: expiresAt.slice(0, 10)
    });
    emailSent = mail.sent;
    emailNote = mail.sent ? `Portal invitation emailed to ${client.email}.` : mail.reason || "SMTP delivery skipped; share the invite link directly.";
  }
  return {
    inviteUrl,
    invitePath,
    expiresAt,
    emailSent,
    emailNote,
    clientEmail: client.email
  };
}
function createClientAuthRouter() {
  const router = Router4();
  router.get("/session", (req, res) => {
    const resolved = resolveActiveClientSession(req);
    res.setHeader("Cache-Control", "no-store");
    if (!resolved) {
      res.json({ authenticated: false });
      return;
    }
    res.json({
      authenticated: true,
      client: resolved.client,
      csrfToken: resolved.session.csrfToken,
      expiresAt: resolved.session.expiresAt
    });
  });
  router.post("/register", (req, res) => {
    if (!verifyClientSameOrigin(req)) {
      res.status(403).json({ error: "Cross-origin registration rejected." });
      return;
    }
    const rate = checkClientRateLimit(getClientIp(req));
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many authentication attempts. Try again in ${rate.retrySeconds} seconds.`
      });
      return;
    }
    const body = req.body ?? {};
    const fullName = sanitizeLine2(body.fullName, 120);
    const email = normalizeEmail2(body.email);
    const password = typeof body.password === "string" ? body.password : "";
    const phone = sanitizeLine2(body.phone, 40) || null;
    const company = sanitizeLine2(body.company, 160) || null;
    const enquiryReference = sanitizeLine2(body.enquiryReference, 64);
    if (fullName.length < 2) {
      res.status(400).json({ error: "Full name must be at least 2 characters." });
      return;
    }
    if (!isValidEmail2(email)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        error: "Password must be between 8 and 128 characters."
      });
      return;
    }
    const db = getDb();
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const passwordHash = hashPassword(password);
    let accountId = "";
    let clientId = "";
    db.exec("BEGIN IMMEDIATE");
    try {
      const existingAccount = db.prepare(
        "SELECT id, client_id, password_hash FROM client_accounts WHERE email = ?"
      ).get(email);
      if (existingAccount && existingAccount.password_hash) {
        db.exec("ROLLBACK");
        res.status(409).json({
          error: "A Client Portal account already exists for this email. Please sign in or use Forgot Password."
        });
        return;
      }
      const existingClient = db.prepare("SELECT id, full_name, phone, company FROM clients WHERE email = ?").get(email);
      if (existingClient) {
        clientId = existingClient.id;
        db.prepare(
          `UPDATE clients
           SET full_name = COALESCE(NULLIF(full_name, ''), ?),
               phone = COALESCE(NULLIF(phone, ''), ?),
               company = COALESCE(NULLIF(company, ''), ?),
               updated_at = ?
           WHERE id = ?`
        ).run(fullName, phone, company, nowIso, clientId);
      } else {
        clientId = `cli_${crypto5.randomUUID()}`;
        db.prepare(
          `INSERT INTO clients (id, full_name, email, phone, company, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
        ).run(clientId, fullName, email, phone, company, nowIso, nowIso);
      }
      if (existingAccount) {
        accountId = existingAccount.id;
        db.prepare(
          `UPDATE client_accounts
           SET password_hash = ?, is_active = 1, invite_token_hash = NULL, invite_expires_at = NULL, updated_at = ?
           WHERE id = ?`
        ).run(passwordHash, nowIso, accountId);
      } else {
        accountId = `ca_${crypto5.randomUUID()}`;
        db.prepare(
          `INSERT INTO client_accounts
             (id, client_id, email, password_hash, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, ?, ?)`
        ).run(accountId, clientId, email, passwordHash, nowIso, nowIso);
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    const clientRecord = db.prepare("SELECT id, full_name, email, phone, company FROM clients WHERE id = ?").get(clientId);
    const session = createClientSession(req, res, accountId, clientId);
    const linkResult = enquiryReference ? linkEnquiryReferenceForClient({
      clientId: clientRecord.id,
      clientEmail: clientRecord.email,
      referenceId: enquiryReference
    }) : { linked: false };
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json({
      authenticated: true,
      client: {
        accountId,
        clientId: clientRecord.id,
        email: clientRecord.email,
        fullName: clientRecord.full_name,
        phone: clientRecord.phone,
        company: clientRecord.company
      },
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      ...linkResult.linked ? { linkedEnquiryReference: linkResult.referenceId } : {},
      ...linkResult.error ? { enquiryLinkError: linkResult.error } : {}
    });
  });
  router.get("/invite/:token", (req, res) => {
    const rawToken = sanitizeLine2(req.params.token, 256);
    if (!rawToken) {
      res.status(400).json({ error: "Invitation token is required." });
      return;
    }
    const db = getDb();
    const tokenHash = hashToken2(rawToken);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const row = db.prepare(
      `SELECT a.id, a.email, a.invite_expires_at, a.password_hash, c.full_name, c.company, c.phone
         FROM client_accounts a
         INNER JOIN clients c ON c.id = a.client_id
         WHERE a.invite_token_hash = ?`
    ).get(tokenHash);
    if (!row || row.invite_expires_at && row.invite_expires_at <= nowIso) {
      res.status(404).json({
        error: "This Client Portal invitation link is invalid or has expired."
      });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({
      valid: true,
      email: row.email,
      fullName: row.full_name,
      company: row.company,
      phone: row.phone,
      expiresAt: row.invite_expires_at
    });
  });
  router.post("/invite/accept", (req, res) => {
    if (!verifyClientSameOrigin(req)) {
      res.status(403).json({ error: "Cross-origin request rejected." });
      return;
    }
    const body = req.body ?? {};
    const rawToken = sanitizeLine2(body.token, 256);
    const password = typeof body.password === "string" ? body.password : "";
    const fullName = sanitizeLine2(body.fullName, 120);
    const phone = sanitizeLine2(body.phone, 40);
    const company = sanitizeLine2(body.company, 160);
    const enquiryReference = sanitizeLine2(body.enquiryReference, 64);
    if (!rawToken) {
      res.status(400).json({ error: "Invitation token is required." });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        error: "Password must be between 8 and 128 characters."
      });
      return;
    }
    const db = getDb();
    const tokenHash = hashToken2(rawToken);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const row = db.prepare(
      `SELECT a.id, a.client_id, a.email, a.invite_expires_at, c.full_name, c.phone, c.company
         FROM client_accounts a
         INNER JOIN clients c ON c.id = a.client_id
         WHERE a.invite_token_hash = ?`
    ).get(tokenHash);
    if (!row || row.invite_expires_at && row.invite_expires_at <= nowIso) {
      res.status(404).json({
        error: "This invitation link is invalid or has expired."
      });
      return;
    }
    const passwordHash = hashPassword(password);
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        `UPDATE client_accounts
         SET password_hash = ?,
             is_active = 1,
             invite_token_hash = NULL,
             invite_expires_at = NULL,
             failed_login_count = 0,
             locked_until = NULL,
             last_login_at = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(passwordHash, nowIso, nowIso, row.id);
      if (fullName || phone || company) {
        db.prepare(
          `UPDATE clients
           SET full_name = COALESCE(NULLIF(?, ''), full_name),
               phone = COALESCE(NULLIF(?, ''), phone),
               company = COALESCE(NULLIF(?, ''), company),
               updated_at = ?
           WHERE id = ?`
        ).run(fullName, phone, company, nowIso, row.client_id);
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    const updatedClient = db.prepare("SELECT id, full_name, email, phone, company FROM clients WHERE id = ?").get(row.client_id);
    const session = createClientSession(req, res, row.id, row.client_id);
    const linkResult = enquiryReference ? linkEnquiryReferenceForClient({
      clientId: updatedClient.id,
      clientEmail: updatedClient.email,
      referenceId: enquiryReference
    }) : { linked: false };
    res.setHeader("Cache-Control", "no-store");
    res.json({
      authenticated: true,
      client: {
        accountId: row.id,
        clientId: updatedClient.id,
        email: updatedClient.email,
        fullName: updatedClient.full_name,
        phone: updatedClient.phone,
        company: updatedClient.company
      },
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      ...linkResult.linked ? { linkedEnquiryReference: linkResult.referenceId } : {},
      ...linkResult.error ? { enquiryLinkError: linkResult.error } : {}
    });
  });
  router.post("/login", (req, res) => {
    if (!verifyClientSameOrigin(req)) {
      res.status(403).json({ error: "Cross-origin sign-in rejected." });
      return;
    }
    const ip = getClientIp(req);
    const rate = checkClientRateLimit(ip);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many sign-in attempts. Wait ${rate.retrySeconds} seconds before retrying.`
      });
      return;
    }
    const body = req.body ?? {};
    const email = normalizeEmail2(body.email);
    const password = typeof body.password === "string" ? body.password : "";
    const enquiryReference = sanitizeLine2(body.enquiryReference, 64);
    if (!isValidEmail2(email) || !password) {
      res.status(400).json({ error: "Valid email and password are required." });
      return;
    }
    const db = getDb();
    const account = db.prepare(
      `SELECT a.id, a.client_id, a.email, a.password_hash, a.is_active,
                a.failed_login_count, a.locked_until,
                c.full_name, c.phone, c.company
         FROM client_accounts a
         INNER JOIN clients c ON c.id = a.client_id
         WHERE a.email = ?`
    ).get(email);
    if (!account || !account.password_hash || account.is_active !== 1) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    if (account.locked_until && account.locked_until > nowIso) {
      const waitSec = Math.max(
        1,
        Math.ceil((new Date(account.locked_until).getTime() - nowMs) / 1e3)
      );
      res.status(429).json({
        error: `Account temporarily locked due to repeated failed logins. Try again in ${Math.ceil(waitSec / 60)} minute(s).`
      });
      return;
    }
    if (!verifyPassword(password, account.password_hash)) {
      const nextCount = account.failed_login_count + 1;
      const shouldLock = nextCount >= MAX_FAILED_ATTEMPTS_PER_ACCOUNT2;
      const lockedUntil = shouldLock ? new Date(nowMs + ACCOUNT_LOCKOUT_MS2).toISOString() : null;
      db.prepare(
        `UPDATE client_accounts
         SET failed_login_count = ?, locked_until = ?, updated_at = ?
         WHERE id = ?`
      ).run(shouldLock ? 0 : nextCount, lockedUntil, nowIso, account.id);
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }
    db.prepare(
      `UPDATE client_accounts
       SET failed_login_count = 0, locked_until = NULL, last_login_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(nowIso, nowIso, account.id);
    const session = createClientSession(
      req,
      res,
      account.id,
      account.client_id
    );
    const linkResult = enquiryReference ? linkEnquiryReferenceForClient({
      clientId: account.client_id,
      clientEmail: account.email,
      referenceId: enquiryReference
    }) : { linked: false };
    res.setHeader("Cache-Control", "no-store");
    res.json({
      authenticated: true,
      client: {
        accountId: account.id,
        clientId: account.client_id,
        email: account.email,
        fullName: account.full_name,
        phone: account.phone,
        company: account.company
      },
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      ...linkResult.linked ? { linkedEnquiryReference: linkResult.referenceId } : {},
      ...linkResult.error ? { enquiryLinkError: linkResult.error } : {}
    });
  });
  router.post("/logout", (req, res) => {
    if (!verifyClientSameOrigin(req)) {
      res.status(403).json({ error: "Cross-origin logout rejected." });
      return;
    }
    const cookies = parseCookies2(req.headers.cookie);
    const rawToken = cookies[CLIENT_SESSION_COOKIE_NAME];
    if (rawToken) {
      const db = getDb();
      db.prepare("DELETE FROM client_sessions WHERE token_hash = ?").run(
        hashToken2(rawToken)
      );
    }
    clearClientSessionCookie(req, res);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true });
  });
  router.post("/forgot-password", async (req, res) => {
    if (!verifyClientSameOrigin(req)) {
      res.status(403).json({ error: "Cross-origin request rejected." });
      return;
    }
    const rate = checkClientRateLimit(getClientIp(req));
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many requests. Wait ${rate.retrySeconds} seconds.`
      });
      return;
    }
    const email = normalizeEmail2((req.body ?? {}).email);
    if (!isValidEmail2(email)) {
      res.status(400).json({ error: "Please provide a valid email address." });
      return;
    }
    const db = getDb();
    const account = db.prepare(
      `SELECT a.id, a.email, a.is_active, c.full_name
         FROM client_accounts a
         INNER JOIN clients c ON c.id = a.client_id
         WHERE a.email = ?`
    ).get(email);
    if (account && account.is_active === 1) {
      const rawToken = crypto5.randomBytes(32).toString("hex");
      const tokenHash = hashToken2(rawToken);
      const now = /* @__PURE__ */ new Date();
      const nowIso = now.toISOString();
      const expiresAt = new Date(now.getTime() + 60 * 60 * 1e3).toISOString();
      db.prepare(
        `UPDATE client_accounts
         SET reset_token_hash = ?, reset_expires_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(tokenHash, expiresAt, nowIso, account.id);
      const resetUrl = `${resolveClientOrigin(req)}/client-portal/reset/${encodeURIComponent(rawToken)}`;
      void sendClientPasswordResetEmail({
        recipientEmail: account.email,
        clientName: account.full_name,
        resetUrl,
        expiresAt: expiresAt.slice(0, 16).replace("T", " ") + " UTC"
      });
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      message: "If an active Client Portal account matches this email, password reset instructions have been sent."
    });
  });
  router.post("/reset-password", (req, res) => {
    if (!verifyClientSameOrigin(req)) {
      res.status(403).json({ error: "Cross-origin request rejected." });
      return;
    }
    const body = req.body ?? {};
    const rawToken = sanitizeLine2(body.token, 256);
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    if (!rawToken) {
      res.status(400).json({ error: "Password reset token is required." });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({
        error: "New password must be between 8 and 128 characters."
      });
      return;
    }
    const db = getDb();
    const tokenHash = hashToken2(rawToken);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const account = db.prepare(
      `SELECT id, reset_expires_at
         FROM client_accounts
         WHERE reset_token_hash = ? AND is_active = 1`
    ).get(tokenHash);
    if (!account || !account.reset_expires_at || account.reset_expires_at <= nowIso) {
      res.status(400).json({
        error: "This password reset token is invalid or has expired."
      });
      return;
    }
    const passwordHash = hashPassword(newPassword);
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        `UPDATE client_accounts
         SET password_hash = ?,
             reset_token_hash = NULL,
             reset_expires_at = NULL,
             failed_login_count = 0,
             locked_until = NULL,
             updated_at = ?
         WHERE id = ?`
      ).run(passwordHash, nowIso, account.id);
      db.prepare("DELETE FROM client_sessions WHERE client_account_id = ?").run(
        account.id
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      message: "Your password has been updated. Please sign in."
    });
  });
  return router;
}

// server/projects.ts
var PROJECT_STATUSES = [
  "NEW_ENQUIRY",
  "REQUIREMENT_DISCUSSION",
  "PROPOSAL_SENT",
  "APPROVED",
  "IN_PROGRESS",
  "REVIEW",
  "COMPLETED",
  "CANCELLED"
];
var LEGACY_PROJECT_STATUSES = [
  "NOT_STARTED",
  "ON_HOLD",
  "UNDER_REVIEW"
];
var MILESTONE_STATUSES = [
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
  "SKIPPED"
];
var TASK_STATUSES = [
  "TODO",
  "IN_PROGRESS",
  "REVIEW",
  "COMPLETED"
];
var TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];
var VALID_PROJECT_STATUS_SET = /* @__PURE__ */ new Set([
  ...PROJECT_STATUSES,
  ...LEGACY_PROJECT_STATUSES
]);
var VALID_MILESTONE_STATUS_SET = new Set(MILESTONE_STATUSES);
var VALID_TASK_STATUS_SET = new Set(TASK_STATUSES);
var VALID_TASK_PRIORITY_SET = new Set(TASK_PRIORITIES);
var ALLOWED_CURRENCIES = /* @__PURE__ */ new Set(["INR", "USD", "EUR", "GBP"]);
function sanitizeLine3(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n]+/g, " ").trim().slice(0, maxLen);
}
function sanitizeMultiline2(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}
function sanitizeDateInput(value) {
  const raw = sanitizeLine3(value, 30);
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  return null;
}
function toMinorUnits(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}
function generateNextProjectRef() {
  const db = getDb();
  const year = (/* @__PURE__ */ new Date()).getUTCFullYear();
  db.prepare(
    `INSERT INTO project_sequences (year, last_seq)
     VALUES (?, 0)
     ON CONFLICT(year) DO NOTHING`
  ).run(year);
  db.prepare(
    "UPDATE project_sequences SET last_seq = last_seq + 1 WHERE year = ?"
  ).run(year);
  const row = db.prepare("SELECT last_seq FROM project_sequences WHERE year = ?").get(year);
  const seq = String(row.last_seq).padStart(4, "0");
  return `NLC-PRJ-${year}-${seq}`;
}
function logProjectActivity(params) {
  const db = getDb();
  db.prepare(
    `INSERT INTO project_activity_logs
       (id, project_id, entity_type, entity_id, action, summary, details_json, is_client_visible, actor_type, actor_label, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `pal_${crypto6.randomUUID()}`,
    params.projectId,
    params.entityType,
    params.entityId ?? null,
    params.action,
    params.summary,
    params.details ? JSON.stringify(params.details) : null,
    params.isClientVisible === false ? 0 : 1,
    params.actorType,
    params.actorLabel ?? null,
    params.createdAt || (/* @__PURE__ */ new Date()).toISOString()
  );
}
function recalculateProjectProgress(projectId) {
  const db = getDb();
  const project = db.prepare("SELECT status, progress_percent FROM projects WHERE id = ?").get(projectId);
  if (!project) return 0;
  if (project.status.toUpperCase() === "COMPLETED") {
    db.prepare("UPDATE projects SET progress_percent = 100 WHERE id = ?").run(
      projectId
    );
    return 100;
  }
  const milestones = db.prepare(
    `SELECT UPPER(status) AS status, completion_percent
       FROM project_milestones
       WHERE project_id = ? AND UPPER(status) != 'SKIPPED'`
  ).all(projectId);
  let nextPercent = project.progress_percent;
  if (milestones.length > 0) {
    const sum = milestones.reduce((acc, m) => {
      if (m.status === "COMPLETED") return acc + 100;
      const pct = Math.max(0, Math.min(100, Number(m.completion_percent) || 0));
      return acc + pct;
    }, 0);
    nextPercent = Math.round(sum / milestones.length);
  } else {
    const taskCounts = db.prepare(
      `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN UPPER(status) = 'COMPLETED' THEN 1 ELSE 0 END) AS done
         FROM project_tasks
         WHERE project_id = ?`
    ).get(projectId);
    if ((taskCounts.total || 0) > 0) {
      nextPercent = Math.round(
        (taskCounts.done || 0) / taskCounts.total * 100
      );
    }
  }
  const clamped = Math.max(0, Math.min(100, nextPercent));
  db.prepare(
    "UPDATE projects SET progress_percent = ?, updated_at = ? WHERE id = ?"
  ).run(clamped, (/* @__PURE__ */ new Date()).toISOString(), projectId);
  return clamped;
}
function createAdminProjectsRouter() {
  const router = Router5();
  router.get("/", (req, res) => {
    syncApproachingTaskDeadlineNotifications();
    const db = getDb();
    const q = sanitizeLine3(req.query.q, 120).toLowerCase();
    const status = sanitizeLine3(req.query.status, 40).toUpperCase();
    const clientId = sanitizeLine3(req.query.clientId, 80);
    const overdueOnly = req.query.overdueOnly === "true";
    const todayIso = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const conditions = [];
    const params = [];
    if (q) {
      conditions.push(
        `(LOWER(p.project_ref) LIKE ? OR LOWER(p.title) LIKE ? OR LOWER(COALESCE(c.full_name, '')) LIKE ? OR LOWER(COALESCE(c.company, '')) LIKE ? OR LOWER(COALESCE(q.quote_number, '')) LIKE ?)`
      );
      const pattern = `%${q}%`;
      params.push(pattern, pattern, pattern, pattern, pattern);
    }
    if (status && status !== "ALL" && VALID_PROJECT_STATUS_SET.has(status)) {
      conditions.push("UPPER(p.status) = ?");
      params.push(status);
    }
    if (clientId) {
      conditions.push("p.client_id = ?");
      params.push(clientId);
    }
    if (overdueOnly) {
      conditions.push(
        `p.deadline IS NOT NULL AND p.deadline != '' AND p.deadline < ? AND UPPER(p.status) NOT IN ('COMPLETED', 'CANCELLED')`
      );
      params.push(todayIso);
    }
    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const projects = db.prepare(
      `SELECT
           p.id, p.project_ref, p.client_id, p.quotation_id, p.enquiry_id,
           p.title, p.description, p.scope, p.requirements, p.technologies,
           UPPER(p.status) AS status,
           p.progress_percent, p.start_date, p.deadline, p.budget_minor, p.currency,
           p.started_at, p.completed_at, p.created_at, p.updated_at,
           c.full_name AS client_name, c.email AS client_email, c.company AS client_company,
           q.quote_number,
           (SELECT COUNT(*) FROM project_milestones m WHERE m.project_id = p.id AND UPPER(m.status) != 'SKIPPED') AS milestone_count,
           (SELECT COUNT(*) FROM project_milestones m WHERE m.project_id = p.id AND UPPER(m.status) = 'COMPLETED') AS completed_milestones,
           (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id) AS task_count,
           (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND UPPER(t.status) = 'COMPLETED') AS completed_tasks,
           (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND UPPER(t.status) != 'COMPLETED' AND t.due_date IS NOT NULL AND t.due_date != '' AND t.due_date < ?) AS overdue_tasks,
           (SELECT COUNT(*) FROM messages msg WHERE msg.project_id = p.id AND msg.sender_type = 'client' AND msg.read_by_admin = 0) AS unread_messages
         FROM projects p
         LEFT JOIN clients c ON c.id = p.client_id
         LEFT JOIN quotations q ON q.id = p.quotation_id
         ${whereSql}
         ORDER BY p.updated_at DESC
         LIMIT 200`
    ).all(todayIso, ...params);
    const aggStats = db.prepare(
      `SELECT
           COUNT(*) AS totalProjects,
           SUM(CASE WHEN UPPER(status) IN ('NEW_ENQUIRY', 'REQUIREMENT_DISCUSSION', 'PROPOSAL_SENT', 'APPROVED', 'IN_PROGRESS', 'REVIEW', 'UNDER_REVIEW') THEN 1 ELSE 0 END) AS activeProjects,
           SUM(CASE WHEN UPPER(status) IN ('NOT_STARTED', 'NEW_ENQUIRY') THEN 1 ELSE 0 END) AS notStartedProjects,
           SUM(CASE WHEN UPPER(status) = 'ON_HOLD' THEN 1 ELSE 0 END) AS onHoldProjects,
           SUM(CASE WHEN UPPER(status) = 'COMPLETED' THEN 1 ELSE 0 END) AS completedProjects,
           SUM(CASE WHEN UPPER(status) = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelledProjects,
           SUM(CASE WHEN deadline IS NOT NULL AND deadline != '' AND deadline < ? AND UPPER(status) NOT IN ('COMPLETED', 'CANCELLED') THEN 1 ELSE 0 END) AS overdueProjects,
           AVG(CASE WHEN UPPER(status) != 'CANCELLED' THEN progress_percent ELSE NULL END) AS avgCompletion
         FROM projects`
    ).get(todayIso);
    const upcomingMilestones = db.prepare(
      `SELECT
           m.id, m.project_id, m.title, m.due_date, UPPER(m.status) AS status,
           m.completion_percent, p.project_ref, p.title AS project_title, c.full_name AS client_name
         FROM project_milestones m
         INNER JOIN projects p ON p.id = m.project_id
         LEFT JOIN clients c ON c.id = p.client_id
         WHERE UPPER(m.status) IN ('PENDING', 'IN_PROGRESS')
           AND UPPER(p.status) NOT IN ('COMPLETED', 'CANCELLED')
           AND m.due_date IS NOT NULL AND m.due_date != ''
         ORDER BY m.due_date ASC
         LIMIT 10`
    ).all();
    const overdueTasksCountRow = db.prepare(
      `SELECT COUNT(*) AS cnt
         FROM project_tasks t
         INNER JOIN projects p ON p.id = t.project_id
         WHERE UPPER(t.status) != 'COMPLETED'
           AND UPPER(p.status) NOT IN ('COMPLETED', 'CANCELLED')
           AND t.due_date IS NOT NULL AND t.due_date != '' AND t.due_date < ?`
    ).get(todayIso);
    const approvedQuotationsAvailable = db.prepare(
      `SELECT
           q.id, q.quote_number, q.client_id, q.enquiry_id, q.title,
           q.client_name, q.client_company, q.scope_summary,
           q.total_amount_minor, q.currency, q.estimated_completion_date
         FROM quotations q
         LEFT JOIN projects p ON p.quotation_id = q.id
         WHERE UPPER(q.status) = 'APPROVED' AND p.id IS NULL
         ORDER BY q.responded_at DESC, q.created_at DESC`
    ).all();
    res.setHeader("Cache-Control", "no-store");
    res.json({
      stats: {
        totalProjects: aggStats.totalProjects || 0,
        activeProjects: aggStats.activeProjects || 0,
        notStartedProjects: aggStats.notStartedProjects || 0,
        onHoldProjects: aggStats.onHoldProjects || 0,
        completedProjects: aggStats.completedProjects || 0,
        cancelledProjects: aggStats.cancelledProjects || 0,
        overdueProjects: aggStats.overdueProjects || 0,
        overallCompletionPercent: Math.round(aggStats.avgCompletion || 0),
        upcomingMilestonesCount: upcomingMilestones.length,
        overdueTasksCount: overdueTasksCountRow?.cnt || 0
      },
      upcomingMilestones,
      approvedQuotationsAvailable,
      projects
    });
  });
  router.post("/", (req, res) => {
    const body = req.body ?? {};
    const db = getDb();
    const quotationId = sanitizeLine3(body.quotationId, 80) || null;
    let clientId = sanitizeLine3(body.clientId, 80) || null;
    let enquiryId = null;
    let defaultTitle = sanitizeLine3(body.title, 180);
    let defaultScope = sanitizeMultiline2(body.scope, 5e3);
    let defaultDescription = sanitizeMultiline2(body.description, 3e3);
    let defaultDeadline = sanitizeDateInput(body.deadline);
    let budgetMinor = body.budget !== void 0 && body.budget !== "" && body.budget !== null ? toMinorUnits(body.budget) : 0;
    let currency = sanitizeLine3(body.currency, 10).toUpperCase() || "INR";
    if (!ALLOWED_CURRENCIES.has(currency)) currency = "INR";
    if (quotationId) {
      const quotation = db.prepare(
        `SELECT id, quote_number, client_id, enquiry_id, title, project_description,
                  scope_summary, total_amount_minor, currency, estimated_completion_date,
                  UPPER(status) AS status
           FROM quotations WHERE id = ?`
      ).get(quotationId);
      if (!quotation) {
        res.status(404).json({ error: "Selected quotation not found." });
        return;
      }
      if (quotation.status !== "APPROVED") {
        res.status(409).json({
          error: "Projects can only be created from quotations with APPROVED status."
        });
        return;
      }
      const existingForQuote = db.prepare("SELECT id, project_ref FROM projects WHERE quotation_id = ?").get(quotation.id);
      if (existingForQuote) {
        res.status(409).json({
          error: `A project (${existingForQuote.project_ref}) already exists for quotation ${quotation.quote_number}.`
        });
        return;
      }
      if (!clientId) clientId = quotation.client_id;
      enquiryId = quotation.enquiry_id;
      if (!defaultTitle) defaultTitle = quotation.title;
      if (!defaultScope) defaultScope = quotation.scope_summary;
      if (!defaultDescription && quotation.project_description) {
        defaultDescription = quotation.project_description;
      }
      if (!defaultDeadline && quotation.estimated_completion_date) {
        defaultDeadline = sanitizeDateInput(quotation.estimated_completion_date);
      }
      if (body.budget === void 0 || body.budget === "" || body.budget === null) {
        budgetMinor = quotation.total_amount_minor;
      }
      if (!body.currency && ALLOWED_CURRENCIES.has(quotation.currency)) {
        currency = quotation.currency;
      }
    }
    if (!clientId) {
      res.status(400).json({ error: "A client must be associated with the project." });
      return;
    }
    const client = db.prepare("SELECT id, full_name, email FROM clients WHERE id = ?").get(clientId);
    if (!client) {
      res.status(404).json({ error: "Associated client record not found." });
      return;
    }
    if (defaultTitle.length < 3) {
      res.status(400).json({ error: "Project title must be at least 3 characters." });
      return;
    }
    const rawStatus = sanitizeLine3(body.status, 30).toUpperCase() || "NEW_ENQUIRY";
    const status = VALID_PROJECT_STATUS_SET.has(rawStatus) ? rawStatus : "NEW_ENQUIRY";
    const startDate = sanitizeDateInput(body.startDate) || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const requirements = sanitizeMultiline2(body.requirements, 5e3) || defaultScope || null;
    const technologies = sanitizeLine3(body.technologies, 600) || null;
    const deliveryNotes = sanitizeMultiline2(body.deliveryNotes, 2e3) || null;
    const internalNotes = sanitizeMultiline2(body.internalNotes, 3e3) || null;
    const rawMilestones = Array.isArray(body.initialMilestones) ? body.initialMilestones.slice(0, 20) : [];
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const explicitCompletedAt = sanitizeDateInput(body.completedAt);
    const completedAt = status === "COMPLETED" ? explicitCompletedAt || nowIso : null;
    const projectId = `prj_${crypto6.randomUUID()}`;
    let projectRef = "";
    db.exec("BEGIN IMMEDIATE");
    try {
      projectRef = generateNextProjectRef();
      db.prepare(
        `INSERT INTO projects (
           id, project_ref, client_id, quotation_id, enquiry_id, title, description, scope,
           requirements, technologies,
           status, progress_percent, delivery_notes, internal_notes, start_date, deadline,
           budget_minor, currency, created_by_admin_id, started_at, completed_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        projectId,
        projectRef,
        client.id,
        quotationId,
        enquiryId,
        defaultTitle,
        defaultDescription || null,
        defaultScope || requirements || null,
        requirements,
        technologies,
        status,
        status === "COMPLETED" ? 100 : 0,
        deliveryNotes,
        internalNotes,
        startDate,
        defaultDeadline,
        budgetMinor,
        currency,
        getWritableAdminId(req),
        ["IN_PROGRESS", "APPROVED", "REVIEW", "UNDER_REVIEW"].includes(status) ? nowIso : null,
        completedAt,
        nowIso,
        nowIso
      );
      let sortIdx = 1;
      for (const mRaw of rawMilestones) {
        const m = mRaw ?? {};
        const mTitle = sanitizeLine3(m.title, 160);
        if (!mTitle) continue;
        db.prepare(
          `INSERT INTO project_milestones
             (id, project_id, title, description, start_date, due_date, status, completion_percent, sort_order, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'PENDING', 0, ?, NULL, ?, ?)`
        ).run(
          `mls_${crypto6.randomUUID()}`,
          projectId,
          mTitle,
          sanitizeMultiline2(m.description, 1e3) || null,
          sanitizeDateInput(m.startDate) || startDate,
          sanitizeDateInput(m.dueDate) || defaultDeadline,
          sortIdx++,
          nowIso,
          nowIso
        );
      }
      db.prepare(
        `INSERT INTO conversations (id, project_id, client_id, subject, last_message_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, NULL, ?, ?)`
      ).run(
        `cnv_${crypto6.randomUUID()}`,
        projectId,
        client.id,
        `${projectRef} \u2014 ${defaultTitle}`,
        nowIso,
        nowIso
      );
      logProjectActivity({
        projectId,
        entityType: "project",
        entityId: projectId,
        action: "project.created",
        summary: `Project ${projectRef} created (${status.replace(/_/g, " ")}).`,
        details: { quotationId, clientId: client.id },
        isClientVisible: true,
        actorType: "admin",
        actorLabel: req.admin?.email ?? "admin",
        createdAt: nowIso
      });
      createNotification({
        recipientType: "admin",
        type: "project_created",
        title: `Project Created (${projectRef})`,
        message: `${defaultTitle} initialized for ${client.full_name}.`,
        entityType: "project",
        entityId: projectId,
        createdAt: nowIso
      });
      createNotification({
        recipientType: "client",
        clientId: client.id,
        type: "project_created",
        title: `New Project Started (${projectRef})`,
        message: `Your project "${defaultTitle}" has been created in the Client Portal.`,
        entityType: "project",
        entityId: projectId,
        createdAt: nowIso
      });
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'project.created', ?, ?, ?)`
      ).run(
        `aud_${crypto6.randomUUID()}`,
        getWritableAdminId(req),
        sanitizeLine3(req.ip || "", 80),
        JSON.stringify({ projectId, projectRef, clientId: client.id, quotationId }),
        nowIso
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    void sendProjectNotificationEmail({
      recipientEmail: client.email,
      recipientName: client.full_name,
      subject: `New Project Created (${projectRef}) \u2013 Nexora Labs Creation`,
      heading: `Project ${projectRef} Initialized`,
      bodyText: `Your project "${defaultTitle}" is now active in the Nexora Labs Creation Client Portal. You can track milestones, deadlines, and communicate directly with our studio.`
    });
    const created = db.prepare("SELECT * FROM projects WHERE id = ?").get(projectId);
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json({ project: created });
  });
  router.get("/:id", (req, res) => {
    const db = getDb();
    const id = sanitizeLine3(req.params.id, 80);
    const todayIso = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const project = db.prepare(
      `SELECT
           p.id, p.project_ref, p.client_id, p.quotation_id, p.enquiry_id,
           p.title, p.description, p.scope, p.requirements, p.technologies,
           UPPER(p.status) AS status,
           p.progress_percent, p.delivery_notes, p.internal_notes,
           p.start_date, p.deadline, p.budget_minor, p.currency,
           p.started_at, p.completed_at, p.created_at, p.updated_at
         FROM projects p
         WHERE p.id = ? OR p.project_ref = ?`
    ).get(id, id);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    const client = project.client_id ? db.prepare(
      `SELECT c.id, c.full_name, c.email, c.phone, c.company,
                    CASE WHEN ca.password_hash IS NOT NULL THEN 1 ELSE 0 END AS portal_active
             FROM clients c
             LEFT JOIN client_accounts ca ON ca.client_id = c.id
             WHERE c.id = ?`
    ).get(project.client_id) : null;
    const quotation = project.quotation_id ? db.prepare(
      `SELECT id, quote_number, title, UPPER(status) AS status, total_amount_minor, currency, current_version
             FROM quotations WHERE id = ?`
    ).get(project.quotation_id) : null;
    const milestones = db.prepare(
      `SELECT id, project_id, title, description, start_date, due_date,
                UPPER(status) AS status, completion_percent, sort_order, notes,
                completed_at, created_at, updated_at
         FROM project_milestones
         WHERE project_id = ?
         ORDER BY sort_order ASC, created_at ASC`
    ).all(project.id);
    const tasks = db.prepare(
      `SELECT id, project_id, title, description, UPPER(priority) AS priority,
                  assigned_to, due_date, UPPER(status) AS status, is_client_visible,
                  completed_at, created_at, updated_at
           FROM project_tasks
           WHERE project_id = ?
           ORDER BY
             CASE WHEN UPPER(status) = 'COMPLETED' THEN 1 ELSE 0 END ASC,
             COALESCE(due_date, '9999-12-31') ASC,
             created_at DESC`
    ).all(project.id).map((t) => ({
      ...t,
      is_overdue: Boolean(t.due_date) && t.due_date < todayIso && t.status !== "COMPLETED"
    }));
    const activityLogs = db.prepare(
      `SELECT id, entity_type, entity_id, action, summary, is_client_visible,
                actor_type, actor_label, created_at
         FROM project_activity_logs
         WHERE project_id = ?
         ORDER BY created_at DESC
         LIMIT 60`
    ).all(project.id);
    const conversation = db.prepare(
      `SELECT c.id, c.subject, c.last_message_at,
                (SELECT COUNT(*) FROM messages m WHERE m.project_id = c.project_id) AS message_count,
                (SELECT COUNT(*) FROM messages m WHERE m.project_id = c.project_id AND m.sender_type = 'client' AND m.read_by_admin = 0) AS unread_count
         FROM conversations c
         WHERE c.project_id = ?`
    ).get(project.id);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      project,
      client,
      quotation,
      milestones,
      tasks,
      activityLogs,
      conversation
    });
  });
  router.patch("/:id", (req, res) => {
    const db = getDb();
    const id = sanitizeLine3(req.params.id, 80);
    const existing = db.prepare(
      `SELECT id, project_ref, client_id, title, UPPER(status) AS status, started_at, completed_at
         FROM projects WHERE id = ?`
    ).get(id);
    if (!existing) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    const body = req.body ?? {};
    const title = sanitizeLine3(body.title, 180) || existing.title;
    if (title.length < 3) {
      res.status(400).json({ error: "Project title must be at least 3 characters." });
      return;
    }
    const requestedStatus = sanitizeLine3(body.status, 30).toUpperCase();
    const nextStatus = VALID_PROJECT_STATUS_SET.has(requestedStatus) ? requestedStatus : existing.status;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const startedAt = existing.started_at || (["IN_PROGRESS", "APPROVED", "REVIEW", "UNDER_REVIEW"].includes(nextStatus) ? nowIso : null);
    const explicitCompletedAt = body.completedAt !== void 0 ? sanitizeDateInput(body.completedAt) : void 0;
    const completedAt = explicitCompletedAt !== void 0 ? explicitCompletedAt : nextStatus === "COMPLETED" ? existing.completed_at || nowIso : null;
    const currencyRaw = sanitizeLine3(body.currency, 10).toUpperCase();
    const currency = ALLOWED_CURRENCIES.has(currencyRaw) ? currencyRaw : void 0;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        `UPDATE projects
         SET title = ?,
             description = COALESCE(?, description),
             scope = COALESCE(?, scope),
             requirements = ?,
             technologies = ?,
             status = ?,
             start_date = COALESCE(?, start_date),
             deadline = ?,
             budget_minor = COALESCE(?, budget_minor),
             currency = COALESCE(?, currency),
             delivery_notes = ?,
             internal_notes = ?,
             started_at = ?,
             completed_at = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        title,
        body.description !== void 0 ? sanitizeMultiline2(body.description, 3e3) || null : null,
        body.scope !== void 0 ? sanitizeMultiline2(body.scope, 5e3) || null : null,
        body.requirements !== void 0 ? sanitizeMultiline2(body.requirements, 5e3) || null : db.prepare("SELECT requirements FROM projects WHERE id = ?").get(existing.id)?.requirements ?? null,
        body.technologies !== void 0 ? sanitizeLine3(body.technologies, 600) || null : db.prepare("SELECT technologies FROM projects WHERE id = ?").get(existing.id)?.technologies ?? null,
        nextStatus,
        body.startDate !== void 0 ? sanitizeDateInput(body.startDate) : null,
        body.deadline !== void 0 ? sanitizeDateInput(body.deadline) : null,
        body.budget !== void 0 ? toMinorUnits(body.budget) : null,
        currency ?? null,
        body.deliveryNotes !== void 0 ? sanitizeMultiline2(body.deliveryNotes, 2e3) || null : null,
        body.internalNotes !== void 0 ? sanitizeMultiline2(body.internalNotes, 3e3) || null : null,
        startedAt,
        completedAt,
        nowIso,
        existing.id
      );
      if (body.progressPercent !== void 0 && Number.isFinite(Number(body.progressPercent))) {
        const manualPct = Math.max(
          0,
          Math.min(100, Math.round(Number(body.progressPercent)))
        );
        db.prepare("UPDATE projects SET progress_percent = ? WHERE id = ?").run(
          nextStatus === "COMPLETED" ? 100 : manualPct,
          existing.id
        );
      } else {
        recalculateProjectProgress(existing.id);
      }
      if (nextStatus !== existing.status) {
        const statusReadable = nextStatus.replace(/_/g, " ");
        logProjectActivity({
          projectId: existing.id,
          entityType: "project",
          entityId: existing.id,
          action: "project.status_changed",
          summary: `Project status updated from ${existing.status.replace(/_/g, " ")} to ${statusReadable}.`,
          isClientVisible: true,
          actorType: "admin",
          actorLabel: req.admin?.email ?? "admin",
          createdAt: nowIso
        });
        createNotification({
          recipientType: "admin",
          type: nextStatus === "COMPLETED" ? "project_completed" : "project_status_changed",
          title: nextStatus === "COMPLETED" ? `Project Completed (${existing.project_ref})` : `Project ${existing.project_ref} \u2192 ${statusReadable}`,
          message: `"${title}" status changed to ${statusReadable}.`,
          entityType: "project",
          entityId: existing.id,
          createdAt: nowIso
        });
        if (existing.client_id) {
          createNotification({
            recipientType: "client",
            clientId: existing.client_id,
            type: nextStatus === "COMPLETED" ? "project_completed" : "project_status_changed",
            title: nextStatus === "COMPLETED" ? `Project Completed (${existing.project_ref})` : `Project Status Updated (${existing.project_ref})`,
            message: `Your project "${title}" is now ${statusReadable}.`,
            entityType: "project",
            entityId: existing.id,
            createdAt: nowIso
          });
        }
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    const updated = db.prepare("SELECT * FROM projects WHERE id = ?").get(existing.id);
    res.setHeader("Cache-Control", "no-store");
    res.json({ project: updated });
  });
  router.post(
    "/:id/milestones",
    (req, res) => {
      const db = getDb();
      const projectId = sanitizeLine3(req.params.id, 80);
      const project = db.prepare("SELECT id, project_ref, client_id, title FROM projects WHERE id = ?").get(projectId);
      if (!project) {
        res.status(404).json({ error: "Project not found." });
        return;
      }
      const body = req.body ?? {};
      const title = sanitizeLine3(body.title, 160);
      if (title.length < 2) {
        res.status(400).json({ error: "Milestone title is required." });
        return;
      }
      const rawStatus = sanitizeLine3(body.status, 30).toUpperCase() || "PENDING";
      const status = VALID_MILESTONE_STATUS_SET.has(rawStatus) ? rawStatus : "PENDING";
      let completionPercent = Math.max(
        0,
        Math.min(100, Math.round(Number(body.completionPercent ?? 0) || 0))
      );
      if (status === "COMPLETED") completionPercent = 100;
      const maxOrderRow = db.prepare(
        "SELECT COALESCE(MAX(sort_order), 0) AS maxOrder FROM project_milestones WHERE project_id = ?"
      ).get(project.id);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const milestoneId = `mls_${crypto6.randomUUID()}`;
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          `INSERT INTO project_milestones
             (id, project_id, title, description, start_date, due_date, status, completion_percent, sort_order, notes, completed_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          milestoneId,
          project.id,
          title,
          sanitizeMultiline2(body.description, 1500) || null,
          sanitizeDateInput(body.startDate),
          sanitizeDateInput(body.dueDate),
          status,
          completionPercent,
          (maxOrderRow?.maxOrder || 0) + 1,
          sanitizeMultiline2(body.notes, 1e3) || null,
          status === "COMPLETED" ? nowIso : null,
          nowIso,
          nowIso
        );
        const nextProgress = recalculateProjectProgress(project.id);
        logProjectActivity({
          projectId: project.id,
          entityType: "milestone",
          entityId: milestoneId,
          action: "milestone.created",
          summary: `Milestone "${title}" added (${completionPercent}%).`,
          isClientVisible: true,
          actorType: "admin",
          actorLabel: req.admin?.email ?? "admin",
          createdAt: nowIso
        });
        db.exec("COMMIT");
        const milestone = db.prepare("SELECT * FROM project_milestones WHERE id = ?").get(milestoneId);
        res.setHeader("Cache-Control", "no-store");
        res.status(201).json({ milestone, projectProgress: nextProgress });
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    }
  );
  router.patch(
    "/:id/milestones/:milestoneId",
    (req, res) => {
      const db = getDb();
      const projectId = sanitizeLine3(req.params.id, 80);
      const milestoneId = sanitizeLine3(req.params.milestoneId, 80);
      const project = db.prepare("SELECT id, project_ref, client_id, title FROM projects WHERE id = ?").get(projectId);
      if (!project) {
        res.status(404).json({ error: "Project not found." });
        return;
      }
      const existing = db.prepare(
        `SELECT id, title, UPPER(status) AS status, completion_percent, completed_at
           FROM project_milestones WHERE id = ? AND project_id = ?`
      ).get(milestoneId, project.id);
      if (!existing) {
        res.status(404).json({ error: "Milestone not found." });
        return;
      }
      const body = req.body ?? {};
      const title = sanitizeLine3(body.title, 160) || existing.title;
      const requestedStatus = sanitizeLine3(body.status, 30).toUpperCase();
      const nextStatus = VALID_MILESTONE_STATUS_SET.has(requestedStatus) ? requestedStatus : existing.status;
      let completionPercent = body.completionPercent !== void 0 ? Math.max(
        0,
        Math.min(100, Math.round(Number(body.completionPercent) || 0))
      ) : existing.completion_percent;
      if (nextStatus === "COMPLETED") {
        completionPercent = 100;
      } else if (nextStatus === "PENDING" && body.completionPercent === void 0 && existing.status === "COMPLETED") {
        completionPercent = 0;
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const completedAt = nextStatus === "COMPLETED" ? existing.completed_at || nowIso : null;
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          `UPDATE project_milestones
           SET title = ?,
               description = COALESCE(?, description),
               start_date = COALESCE(?, start_date),
               due_date = COALESCE(?, due_date),
               status = ?,
               completion_percent = ?,
               notes = COALESCE(?, notes),
               completed_at = ?,
               updated_at = ?
           WHERE id = ? AND project_id = ?`
        ).run(
          title,
          body.description !== void 0 ? sanitizeMultiline2(body.description, 1500) || null : null,
          body.startDate !== void 0 ? sanitizeDateInput(body.startDate) : null,
          body.dueDate !== void 0 ? sanitizeDateInput(body.dueDate) : null,
          nextStatus,
          completionPercent,
          body.notes !== void 0 ? sanitizeMultiline2(body.notes, 1e3) || null : null,
          completedAt,
          nowIso,
          existing.id,
          project.id
        );
        const nextProgress = recalculateProjectProgress(project.id);
        logProjectActivity({
          projectId: project.id,
          entityType: "milestone",
          entityId: existing.id,
          action: nextStatus === "COMPLETED" && existing.status !== "COMPLETED" ? "milestone.completed" : "milestone.updated",
          summary: `Milestone "${title}" updated to ${nextStatus.replace(/_/g, " ")} (${completionPercent}%).`,
          isClientVisible: true,
          actorType: "admin",
          actorLabel: req.admin?.email ?? "admin",
          createdAt: nowIso
        });
        if (nextStatus === "COMPLETED" && existing.status !== "COMPLETED") {
          createNotification({
            recipientType: "admin",
            type: "milestone_completed",
            title: `Milestone Completed (${project.project_ref})`,
            message: `Milestone "${title}" completed in ${project.title}.`,
            entityType: "project",
            entityId: project.id,
            createdAt: nowIso
          });
          if (project.client_id) {
            createNotification({
              recipientType: "client",
              clientId: project.client_id,
              type: "milestone_completed",
              title: `Milestone Completed (${project.project_ref})`,
              message: `Milestone "${title}" for "${project.title}" has been marked complete (${nextProgress}% project progress).`,
              entityType: "project",
              entityId: project.id,
              createdAt: nowIso
            });
          }
        }
        db.exec("COMMIT");
        const updated = db.prepare("SELECT * FROM project_milestones WHERE id = ?").get(existing.id);
        res.setHeader("Cache-Control", "no-store");
        res.json({ milestone: updated, projectProgress: nextProgress });
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    }
  );
  router.delete(
    "/:id/milestones/:milestoneId",
    (req, res) => {
      const db = getDb();
      const projectId = sanitizeLine3(req.params.id, 80);
      const milestoneId = sanitizeLine3(req.params.milestoneId, 80);
      const existing = db.prepare(
        "SELECT id, title FROM project_milestones WHERE id = ? AND project_id = ?"
      ).get(milestoneId, projectId);
      if (!existing) {
        res.status(404).json({ error: "Milestone not found." });
        return;
      }
      db.prepare("DELETE FROM project_milestones WHERE id = ?").run(existing.id);
      const nextProgress = recalculateProjectProgress(projectId);
      logProjectActivity({
        projectId,
        entityType: "milestone",
        entityId: existing.id,
        action: "milestone.deleted",
        summary: `Milestone "${existing.title}" removed.`,
        isClientVisible: false,
        actorType: "admin",
        actorLabel: req.admin?.email ?? "admin"
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, projectProgress: nextProgress });
    }
  );
  router.post("/:id/tasks", (req, res) => {
    const db = getDb();
    const projectId = sanitizeLine3(req.params.id, 80);
    const project = db.prepare("SELECT id, project_ref, client_id, title FROM projects WHERE id = ?").get(projectId);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    const body = req.body ?? {};
    const title = sanitizeLine3(body.title, 180);
    if (title.length < 2) {
      res.status(400).json({ error: "Task title is required." });
      return;
    }
    const rawPriority = sanitizeLine3(body.priority, 20).toUpperCase() || "MEDIUM";
    const priority = VALID_TASK_PRIORITY_SET.has(rawPriority) ? rawPriority : "MEDIUM";
    const rawStatus = sanitizeLine3(body.status, 20).toUpperCase() || "TODO";
    const status = VALID_TASK_STATUS_SET.has(rawStatus) ? rawStatus : "TODO";
    const isClientVisible = body.isClientVisible === false ? 0 : 1;
    const assignedTo = sanitizeLine3(body.assignedTo, 120) || null;
    const dueDate = sanitizeDateInput(body.dueDate);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const taskId = `tsk_${crypto6.randomUUID()}`;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        `INSERT INTO project_tasks
           (id, project_id, title, description, priority, assigned_to, due_date, status, is_client_visible, completed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        taskId,
        project.id,
        title,
        sanitizeMultiline2(body.description, 2e3) || null,
        priority,
        assignedTo,
        dueDate,
        status,
        isClientVisible,
        status === "COMPLETED" ? nowIso : null,
        nowIso,
        nowIso
      );
      const nextProgress = recalculateProjectProgress(project.id);
      logProjectActivity({
        projectId: project.id,
        entityType: "task",
        entityId: taskId,
        action: "task.created",
        summary: `Task "${title}" created${assignedTo ? ` (${assignedTo})` : ""}${dueDate ? ` \xB7 due ${dueDate}` : ""}.`,
        isClientVisible: isClientVisible === 1,
        actorType: "admin",
        actorLabel: req.admin?.email ?? "admin",
        createdAt: nowIso
      });
      if (assignedTo) {
        createNotification({
          recipientType: "admin",
          type: "task_assigned",
          title: `Task Assigned (${project.project_ref})`,
          message: `"${title}" assigned to ${assignedTo}.`,
          entityType: "project",
          entityId: project.id,
          createdAt: nowIso
        });
      }
      if (project.client_id && isClientVisible === 1) {
        createNotification({
          recipientType: "client",
          clientId: project.client_id,
          type: "task_assigned",
          title: `New Deliverable Scheduled (${project.project_ref})`,
          message: `"${title}" added to "${project.title}"${dueDate ? ` (target ${dueDate})` : ""}.`,
          entityType: "project",
          entityId: project.id,
          createdAt: nowIso
        });
      }
      db.exec("COMMIT");
      syncApproachingTaskDeadlineNotifications();
      const task = db.prepare("SELECT * FROM project_tasks WHERE id = ?").get(taskId);
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({ task, projectProgress: nextProgress });
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  });
  router.patch(
    "/:id/tasks/:taskId",
    (req, res) => {
      const db = getDb();
      const projectId = sanitizeLine3(req.params.id, 80);
      const taskId = sanitizeLine3(req.params.taskId, 80);
      const existing = db.prepare(
        `SELECT id, title, UPPER(status) AS status, UPPER(priority) AS priority,
                  assigned_to, due_date, is_client_visible, completed_at
           FROM project_tasks WHERE id = ? AND project_id = ?`
      ).get(taskId, projectId);
      if (!existing) {
        res.status(404).json({ error: "Task not found." });
        return;
      }
      const body = req.body ?? {};
      const title = sanitizeLine3(body.title, 180) || existing.title;
      const requestedPriority = sanitizeLine3(body.priority, 20).toUpperCase();
      const priority = VALID_TASK_PRIORITY_SET.has(requestedPriority) ? requestedPriority : existing.priority;
      const requestedStatus = sanitizeLine3(body.status, 20).toUpperCase();
      const status = VALID_TASK_STATUS_SET.has(requestedStatus) ? requestedStatus : existing.status;
      const isClientVisible = typeof body.isClientVisible === "boolean" ? body.isClientVisible ? 1 : 0 : existing.is_client_visible;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const completedAt = status === "COMPLETED" ? existing.completed_at || nowIso : null;
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          `UPDATE project_tasks
           SET title = ?,
               description = COALESCE(?, description),
               priority = ?,
               assigned_to = ?,
               due_date = ?,
               status = ?,
               is_client_visible = ?,
               completed_at = ?,
               updated_at = ?
           WHERE id = ? AND project_id = ?`
        ).run(
          title,
          body.description !== void 0 ? sanitizeMultiline2(body.description, 2e3) || null : null,
          priority,
          body.assignedTo !== void 0 ? sanitizeLine3(body.assignedTo, 120) || null : existing.assigned_to,
          body.dueDate !== void 0 ? sanitizeDateInput(body.dueDate) : existing.due_date,
          status,
          isClientVisible,
          completedAt,
          nowIso,
          existing.id,
          projectId
        );
        const nextProgress = recalculateProjectProgress(projectId);
        logProjectActivity({
          projectId,
          entityType: "task",
          entityId: existing.id,
          action: status !== existing.status ? "task.status_changed" : "task.updated",
          summary: `Task "${title}" updated (${status.replace(/_/g, " ")}).`,
          isClientVisible: isClientVisible === 1,
          actorType: "admin",
          actorLabel: req.admin?.email ?? "admin",
          createdAt: nowIso
        });
        db.exec("COMMIT");
        syncApproachingTaskDeadlineNotifications();
        const updated = db.prepare("SELECT * FROM project_tasks WHERE id = ?").get(existing.id);
        res.setHeader("Cache-Control", "no-store");
        res.json({ task: updated, projectProgress: nextProgress });
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    }
  );
  router.delete(
    "/:id/tasks/:taskId",
    (req, res) => {
      const db = getDb();
      const projectId = sanitizeLine3(req.params.id, 80);
      const taskId = sanitizeLine3(req.params.taskId, 80);
      const existing = db.prepare(
        "SELECT id, title FROM project_tasks WHERE id = ? AND project_id = ?"
      ).get(taskId, projectId);
      if (!existing) {
        res.status(404).json({ error: "Task not found." });
        return;
      }
      db.prepare("DELETE FROM project_tasks WHERE id = ?").run(existing.id);
      const nextProgress = recalculateProjectProgress(projectId);
      logProjectActivity({
        projectId,
        entityType: "task",
        entityId: existing.id,
        action: "task.deleted",
        summary: `Task "${existing.title}" removed.`,
        isClientVisible: false,
        actorType: "admin",
        actorLabel: req.admin?.email ?? "admin"
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, projectProgress: nextProgress });
    }
  );
  return router;
}
function createAdminClientInviteHandler() {
  return async (req, res) => {
    const clientId = sanitizeLine3(req.params.id, 80);
    if (!clientId) {
      res.status(400).json({ error: "Client ID is required." });
      return;
    }
    const sendEmail = req.body?.sendEmail !== false;
    try {
      const invite = await issueClientPortalInvite({
        clientId,
        req,
        sendEmail
      });
      const db = getDb();
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'client.portal_invited', ?, ?, ?)`
      ).run(
        `aud_${crypto6.randomUUID()}`,
        getWritableAdminId(req),
        sanitizeLine3(req.ip || "", 80),
        JSON.stringify({ clientId, emailSent: invite.emailSent }),
        (/* @__PURE__ */ new Date()).toISOString()
      );
      res.setHeader("Cache-Control", "no-store");
      res.json(invite);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : "Unable to create client portal invite."
      });
    }
  };
}

// server/revenue.ts
import crypto7 from "node:crypto";
import { Router as Router6 } from "express";
var INVOICE_STATUSES = [
  "DRAFT",
  "ISSUED",
  "PARTIALLY_PAID",
  "PAID",
  "OVERDUE",
  "CANCELLED"
];
var PAYMENT_TYPES = ["ADVANCE", "MILESTONE", "PARTIAL", "FINAL"];
var VALID_INVOICE_STATUS_SET = new Set(INVOICE_STATUSES);
var VALID_PAYMENT_TYPE_SET = new Set(PAYMENT_TYPES);
var ALLOWED_CURRENCIES2 = /* @__PURE__ */ new Set(["INR", "USD", "EUR", "GBP"]);
function sanitizeLine4(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n]+/g, " ").trim().slice(0, maxLen);
}
function sanitizeMultiline3(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}
function sanitizeDateInput2(value) {
  const raw = sanitizeLine4(value, 30);
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  return null;
}
function toMinorUnits2(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}
function generateNextInvoiceNumber() {
  const db = getDb();
  const year = (/* @__PURE__ */ new Date()).getUTCFullYear();
  db.prepare(
    `INSERT INTO invoice_sequences (year, last_seq)
     VALUES (?, 0)
     ON CONFLICT(year) DO NOTHING`
  ).run(year);
  db.prepare(
    "UPDATE invoice_sequences SET last_seq = last_seq + 1 WHERE year = ?"
  ).run(year);
  const row = db.prepare("SELECT last_seq FROM invoice_sequences WHERE year = ?").get(year);
  const seq = String(row.last_seq).padStart(4, "0");
  return `NLC-INV-${year}-${seq}`;
}
function syncInvoicePaymentTotals(invoiceId) {
  const db = getDb();
  const inv = db.prepare(
    `SELECT id, agreed_amount_minor, UPPER(invoice_status) AS invoice_status, paid_at
       FROM project_invoices WHERE id = ?`
  ).get(invoiceId);
  if (!inv) {
    return { advanceAmountMinor: 0, receivedAmountMinor: 0, nextStatus: "DRAFT" };
  }
  const sums = db.prepare(
    `SELECT
         COALESCE(SUM(amount_minor), 0) AS totalReceived,
         COALESCE(SUM(CASE WHEN UPPER(payment_type) = 'ADVANCE' THEN amount_minor ELSE 0 END), 0) AS totalAdvance
       FROM payment_transactions
       WHERE invoice_id = ?`
  ).get(invoiceId);
  const received = Math.max(0, Number(sums?.totalReceived || 0));
  const advance = Math.max(0, Number(sums?.totalAdvance || 0));
  let nextStatus = inv.invoice_status;
  let paidAt = inv.paid_at;
  if (nextStatus !== "CANCELLED") {
    if (inv.agreed_amount_minor > 0 && received >= inv.agreed_amount_minor) {
      nextStatus = "PAID";
      paidAt = paidAt || (/* @__PURE__ */ new Date()).toISOString();
    } else if (received > 0) {
      nextStatus = "PARTIALLY_PAID";
      paidAt = null;
    } else if (nextStatus === "PAID" || nextStatus === "PARTIALLY_PAID") {
      nextStatus = "ISSUED";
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
    (/* @__PURE__ */ new Date()).toISOString(),
    invoiceId
  );
  return {
    advanceAmountMinor: advance,
    receivedAmountMinor: received,
    nextStatus
  };
}
function computeRevenueSummaryByCurrency() {
  const db = getDb();
  const rows = db.prepare(
    `SELECT
         UPPER(currency) AS currency,
         UPPER(invoice_status) AS invoice_status,
         quoted_amount_minor,
         agreed_amount_minor,
         advance_amount_minor,
         received_amount_minor
       FROM project_invoices`
  ).all();
  const byCurrency = {};
  for (const row of rows) {
    const cur = ALLOWED_CURRENCIES2.has(row.currency) ? row.currency : "INR";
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
        overdueInvoiceCount: 0
      };
    }
    const bucket = byCurrency[cur];
    bucket.invoiceCount += 1;
    if (row.invoice_status === "CANCELLED") {
      continue;
    }
    bucket.quotedTotalMinor += Math.max(0, row.quoted_amount_minor || 0);
    bucket.agreedTotalMinor += Math.max(0, row.agreed_amount_minor || 0);
    bucket.advanceTotalMinor += Math.max(0, row.advance_amount_minor || 0);
    const received = Math.max(0, row.received_amount_minor || 0);
    bucket.receivedRevenueMinor += received;
    const remaining = Math.max(
      0,
      Math.max(0, row.agreed_amount_minor || 0) - received
    );
    if (row.invoice_status !== "PAID") {
      bucket.pendingPaymentsMinor += remaining;
    }
    if (row.invoice_status === "PAID") {
      bucket.paidInvoiceCount += 1;
    }
    if (row.invoice_status === "OVERDUE") {
      bucket.overdueInvoiceCount += 1;
    }
  }
  return byCurrency;
}
function createAdminRevenueRouter() {
  const router = Router6();
  router.get("/", (req, res) => {
    const db = getDb();
    const statusFilter = sanitizeLine4(req.query.status, 30).toUpperCase();
    const whereSql = statusFilter && statusFilter !== "ALL" && VALID_INVOICE_STATUS_SET.has(statusFilter) ? "WHERE UPPER(inv.invoice_status) = ?" : "";
    const params = whereSql ? [statusFilter] : [];
    const rawInvoices = db.prepare(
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
    ).all(...params);
    const invoices = rawInvoices.map((inv) => {
      const agreed = Math.max(0, Number(inv.agreed_amount_minor) || 0);
      const received = Math.max(0, Number(inv.received_amount_minor) || 0);
      const remainingBalanceMinor = inv.invoice_status === "CANCELLED" ? 0 : Math.max(0, agreed - received);
      const pendingPaymentMinor = inv.invoice_status === "PAID" || inv.invoice_status === "CANCELLED" ? 0 : remainingBalanceMinor;
      return {
        ...inv,
        remaining_balance_minor: remainingBalanceMinor,
        pending_payment_minor: pendingPaymentMinor
      };
    });
    const recentPayments = db.prepare(
      `SELECT
           pt.*,
           inv.invoice_number,
           inv.project_name_snapshot,
           inv.client_name_snapshot
         FROM payment_transactions pt
         INNER JOIN project_invoices inv ON inv.id = pt.invoice_id
         ORDER BY pt.payment_date DESC, pt.created_at DESC
         LIMIT 60`
    ).all();
    const projectsWithoutInvoice = db.prepare(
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
    ).all();
    const byCurrency = computeRevenueSummaryByCurrency();
    res.setHeader("Cache-Control", "no-store");
    res.json({
      byCurrency,
      invoices,
      recentPayments,
      projectsWithoutInvoice
    });
  });
  router.post("/invoices", (req, res) => {
    const db = getDb();
    const body = req.body ?? {};
    const projectId = sanitizeLine4(body.projectId, 80) || null;
    let clientId = sanitizeLine4(body.clientId, 80) || null;
    let quotationId = sanitizeLine4(body.quotationId, 80) || null;
    let projectName = sanitizeLine4(body.projectName, 180);
    let clientName = sanitizeLine4(body.clientName, 140);
    let currency = sanitizeLine4(body.currency, 10).toUpperCase() || "INR";
    if (!ALLOWED_CURRENCIES2.has(currency)) currency = "INR";
    let quotedMinor = toMinorUnits2(body.quotedAmount ?? 0);
    let agreedMinor = toMinorUnits2(body.agreedAmount ?? 0);
    if (projectId) {
      const existingForProj = db.prepare("SELECT id, invoice_number FROM project_invoices WHERE project_id = ?").get(projectId);
      if (existingForProj) {
        res.status(409).json({
          error: `An invoice (${existingForProj.invoice_number}) already exists for this project.`
        });
        return;
      }
      const project = db.prepare(
        `SELECT p.id, p.title, p.client_id, p.quotation_id, p.budget_minor, p.currency,
                  c.full_name AS client_name,
                  q.total_amount_minor AS quote_total_minor
           FROM projects p
           LEFT JOIN clients c ON c.id = p.client_id
           LEFT JOIN quotations q ON q.id = p.quotation_id
           WHERE p.id = ?`
      ).get(projectId);
      if (!project) {
        res.status(404).json({ error: "Selected project not found." });
        return;
      }
      if (!clientId) clientId = project.client_id;
      if (!quotationId) quotationId = project.quotation_id;
      if (!projectName) projectName = project.title;
      if (!clientName) clientName = project.client_name || "Client";
      if (!body.currency && ALLOWED_CURRENCIES2.has(project.currency)) {
        currency = project.currency;
      }
      if (body.quotedAmount === void 0 || body.quotedAmount === "") {
        quotedMinor = project.quote_total_minor ?? project.budget_minor ?? 0;
      }
      if (body.agreedAmount === void 0 || body.agreedAmount === "") {
        agreedMinor = project.budget_minor ?? 0;
      }
    }
    if (clientId && !clientName) {
      const client = db.prepare("SELECT full_name FROM clients WHERE id = ?").get(clientId);
      if (client) clientName = client.full_name;
    }
    if (!projectName || projectName.length < 2) {
      res.status(400).json({ error: "Project name is required." });
      return;
    }
    if (!clientName || clientName.length < 2) {
      res.status(400).json({ error: "Client name is required." });
      return;
    }
    const advanceMinor = toMinorUnits2(body.advanceAmount ?? 0);
    if (agreedMinor > 0 && advanceMinor > agreedMinor) {
      res.status(400).json({
        error: "Advance payment cannot exceed the agreed project amount."
      });
      return;
    }
    const rawStatus = sanitizeLine4(body.invoiceStatus, 30).toUpperCase() || "ISSUED";
    let invoiceStatus = VALID_INVOICE_STATUS_SET.has(rawStatus) ? rawStatus : "ISSUED";
    if (invoiceStatus === "PAID" && advanceMinor === 0 && agreedMinor > 0) {
      res.status(400).json({
        error: "Cannot mark invoice PAID without recording the received payment amount."
      });
      return;
    }
    const dueDate = sanitizeDateInput2(body.dueDate);
    const notes = sanitizeMultiline3(body.notes, 1500) || null;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const invoiceId = `inv_${crypto7.randomUUID()}`;
    let invoiceNumber = "";
    db.exec("BEGIN IMMEDIATE");
    try {
      invoiceNumber = generateNextInvoiceNumber();
      if (invoiceStatus !== "CANCELLED") {
        if (agreedMinor > 0 && advanceMinor >= agreedMinor) {
          invoiceStatus = "PAID";
        } else if (advanceMinor > 0) {
          invoiceStatus = "PARTIALLY_PAID";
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
        invoiceStatus === "DRAFT" ? null : nowIso,
        dueDate,
        invoiceStatus === "PAID" ? nowIso : null,
        notes,
        getWritableAdminId(req),
        nowIso,
        nowIso
      );
      if (advanceMinor > 0) {
        const payDate = sanitizeDateInput2(body.paymentDate) || nowIso.slice(0, 10);
        db.prepare(
          `INSERT INTO payment_transactions (
             id, invoice_id, project_id, client_id, payment_type,
             amount_minor, currency, payment_method, reference_code,
             payment_date, notes, recorded_by_admin_id, created_at
           ) VALUES (?, ?, ?, ?, 'ADVANCE', ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `pay_${crypto7.randomUUID()}`,
          invoiceId,
          projectId,
          clientId,
          advanceMinor,
          currency,
          sanitizeLine4(body.paymentMethod, 60) || "Bank Transfer",
          sanitizeLine4(body.referenceCode, 80) || null,
          payDate,
          "Initial advance payment recorded on invoice creation.",
          getWritableAdminId(req),
          nowIso
        );
      }
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'revenue.invoice_created', ?, ?, ?)`
      ).run(
        `aud_${crypto7.randomUUID()}`,
        getWritableAdminId(req),
        sanitizeLine4(req.ip || "", 80),
        JSON.stringify({
          invoiceId,
          invoiceNumber,
          agreedMinor,
          advanceMinor,
          currency
        }),
        nowIso
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    const created = db.prepare("SELECT * FROM project_invoices WHERE id = ?").get(invoiceId);
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json({ invoice: created });
  });
  router.patch(
    "/invoices/:id",
    (req, res) => {
      const db = getDb();
      const id = sanitizeLine4(req.params.id, 80);
      const existing = db.prepare(
        `SELECT id, agreed_amount_minor, received_amount_minor, UPPER(invoice_status) AS invoice_status
           FROM project_invoices WHERE id = ?`
      ).get(id);
      if (!existing) {
        res.status(404).json({ error: "Invoice record not found." });
        return;
      }
      const body = req.body ?? {};
      const nextAgreedMinor = body.agreedAmount !== void 0 ? toMinorUnits2(body.agreedAmount) : existing.agreed_amount_minor;
      const requestedStatus = sanitizeLine4(body.invoiceStatus, 30).toUpperCase();
      let nextStatus = VALID_INVOICE_STATUS_SET.has(requestedStatus) ? requestedStatus : existing.invoice_status;
      if (nextStatus === "PAID" && nextAgreedMinor > 0 && existing.received_amount_minor < nextAgreedMinor) {
        res.status(400).json({
          error: "Cannot mark invoice PAID while remaining balance is unpaid. Record received payments first."
        });
        return;
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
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
        body.quotedAmount !== void 0 ? toMinorUnits2(body.quotedAmount) : null,
        nextAgreedMinor,
        nextStatus,
        body.dueDate !== void 0 ? sanitizeDateInput2(body.dueDate) : null,
        body.notes !== void 0 ? sanitizeMultiline3(body.notes, 1500) || null : null,
        nextStatus,
        nowIso,
        nowIso,
        existing.id
      );
      syncInvoicePaymentTotals(existing.id);
      const updated = db.prepare("SELECT * FROM project_invoices WHERE id = ?").get(existing.id);
      res.setHeader("Cache-Control", "no-store");
      res.json({ invoice: updated });
    }
  );
  router.get(
    "/invoices/:id/payments",
    (req, res) => {
      const db = getDb();
      const id = sanitizeLine4(req.params.id, 80);
      const payments = db.prepare(
        `SELECT * FROM payment_transactions
           WHERE invoice_id = ?
           ORDER BY payment_date DESC, created_at DESC`
      ).all(id);
      res.setHeader("Cache-Control", "no-store");
      res.json({ payments });
    }
  );
  router.post(
    "/invoices/:id/payments",
    (req, res) => {
      const db = getDb();
      const invoiceId = sanitizeLine4(req.params.id, 80);
      const inv = db.prepare(
        `SELECT id, invoice_number, project_id, client_id, project_name_snapshot,
                  currency, agreed_amount_minor, received_amount_minor,
                  UPPER(invoice_status) AS invoice_status
           FROM project_invoices WHERE id = ?`
      ).get(invoiceId);
      if (!inv) {
        res.status(404).json({ error: "Invoice not found." });
        return;
      }
      if (inv.invoice_status === "CANCELLED") {
        res.status(409).json({ error: "Cannot record payments on a cancelled invoice." });
        return;
      }
      const body = req.body ?? {};
      const amountMinor = toMinorUnits2(body.amount);
      if (amountMinor <= 0) {
        res.status(400).json({ error: "Payment amount must be greater than zero." });
        return;
      }
      const remainingBefore = Math.max(
        0,
        inv.agreed_amount_minor - inv.received_amount_minor
      );
      if (inv.agreed_amount_minor > 0 && amountMinor > remainingBefore) {
        res.status(400).json({
          error: "Payment amount exceeds the remaining balance on this invoice."
        });
        return;
      }
      const rawType = sanitizeLine4(body.paymentType, 20).toUpperCase() || "PARTIAL";
      const paymentType = VALID_PAYMENT_TYPE_SET.has(rawType) ? rawType : "PARTIAL";
      const paymentMethod = sanitizeLine4(body.paymentMethod, 60) || "Bank Transfer";
      const referenceCode = sanitizeLine4(body.referenceCode, 80) || null;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const paymentDate = sanitizeDateInput2(body.paymentDate) || nowIso.slice(0, 10);
      const notes = sanitizeMultiline3(body.notes, 500) || null;
      const paymentId = `pay_${crypto7.randomUUID()}`;
      db.exec("BEGIN IMMEDIATE");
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
          recipientType: "admin",
          type: "payment_received",
          title: `Payment Received (${inv.invoice_number})`,
          message: `Recorded ${inv.currency} ${(amountMinor / 100).toFixed(2)} for "${inv.project_name_snapshot}".`,
          entityType: "revenue",
          entityId: inv.id,
          createdAt: nowIso
        });
        db.prepare(
          `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
           VALUES (?, ?, 'revenue.payment_recorded', ?, ?, ?)`
        ).run(
          `aud_${crypto7.randomUUID()}`,
          getWritableAdminId(req),
          sanitizeLine4(req.ip || "", 80),
          JSON.stringify({
            invoiceId: inv.id,
            paymentId,
            amountMinor,
            paymentType,
            nextStatus: totals.nextStatus
          }),
          nowIso
        );
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      const payment = db.prepare("SELECT * FROM payment_transactions WHERE id = ?").get(paymentId);
      const updatedInvoice = db.prepare("SELECT * FROM project_invoices WHERE id = ?").get(inv.id);
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({ payment, invoice: updatedInvoice });
    }
  );
  router.delete(
    "/invoices/:id/payments/:paymentId",
    (req, res) => {
      const db = getDb();
      const invoiceId = sanitizeLine4(req.params.id, 80);
      const paymentId = sanitizeLine4(req.params.paymentId, 80);
      const existing = db.prepare(
        "SELECT id FROM payment_transactions WHERE id = ? AND invoice_id = ?"
      ).get(paymentId, invoiceId);
      if (!existing) {
        res.status(404).json({ error: "Payment entry not found." });
        return;
      }
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare("DELETE FROM payment_transactions WHERE id = ?").run(
          existing.id
        );
        syncInvoicePaymentTotals(invoiceId);
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      const updatedInvoice = db.prepare("SELECT * FROM project_invoices WHERE id = ?").get(invoiceId);
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, invoice: updatedInvoice });
    }
  );
  return router;
}

// server/adminWorkspace.ts
var CLIENT_STATUSES = [
  "LEAD",
  "ACTIVE",
  "COMPLETED",
  "INACTIVE"
];
var VALID_CLIENT_STATUS_SET = new Set(CLIENT_STATUSES);
var ENQUIRY_STATUSES = [
  "NEW",
  "REVIEWED",
  "IN_DISCUSSION",
  "QUOTATION_PENDING",
  "QUOTATION_SENT",
  "APPROVED",
  "REJECTED",
  "CLOSED"
];
var VALID_ENQUIRY_STATUS_SET = new Set(ENQUIRY_STATUSES);
function sanitizeSingleLine(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n]+/g, " ").trim().slice(0, maxLen);
}
function sanitizeMultiline4(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}
function getDefaultStudioSettings() {
  return {
    businessName: "Nexora Labs Creation",
    parentBrand: "D Hub Studios",
    contactEmail: "devanathdevanath36@gmail.com",
    contactPhone: "6380866798",
    defaultCurrency: "INR",
    notifyNewEnquiry: true,
    notifyEnquiryStatusChange: true,
    notifyQuotationActivity: true
  };
}
function createAdminWorkspaceRouter() {
  const router = Router7();
  router.get("/overview", (_req, res) => {
    syncApproachingTaskDeadlineNotifications();
    const db = getDb();
    const enquiryStats = db.prepare(
      `SELECT
           COUNT(*) AS totalEnquiries,
           SUM(CASE WHEN UPPER(status) = 'NEW' THEN 1 ELSE 0 END) AS newEnquiries,
           SUM(CASE WHEN UPPER(status) = 'REVIEWED' THEN 1 ELSE 0 END) AS reviewedEnquiries,
           SUM(CASE WHEN UPPER(status) IN ('NEW', 'REVIEWED', 'IN_DISCUSSION', 'QUOTATION_PENDING') THEN 1 ELSE 0 END) AS pendingEnquiries
         FROM enquiries`
    ).get();
    const clientStats = db.prepare(
      `SELECT
           COUNT(*) AS totalClients,
           SUM(CASE WHEN UPPER(COALESCE(status, 'LEAD')) = 'ACTIVE' THEN 1 ELSE 0 END) AS activeClients
         FROM clients`
    ).get();
    const quotationStats = db.prepare(
      `SELECT
           COUNT(*) AS totalQuotations,
           SUM(CASE WHEN UPPER(status) = 'DRAFT' THEN 1 ELSE 0 END) AS draftQuotations,
           SUM(CASE WHEN UPPER(status) IN ('SENT', 'VIEWED') THEN 1 ELSE 0 END) AS sentQuotations,
           SUM(CASE WHEN UPPER(status) IN ('SENT', 'VIEWED') THEN 1 ELSE 0 END) AS pendingClientResponses,
           SUM(CASE WHEN UPPER(status) = 'APPROVED' THEN 1 ELSE 0 END) AS approvedQuotations,
           SUM(CASE WHEN UPPER(status) = 'REJECTED' THEN 1 ELSE 0 END) AS rejectedQuotations,
           SUM(CASE WHEN UPPER(status) = 'REVISION_REQUESTED' THEN 1 ELSE 0 END) AS revisionRequestedQuotations
         FROM quotations`
    ).get();
    const projectStats = db.prepare(
      `SELECT
           COUNT(*) AS totalProjects,
           SUM(CASE WHEN UPPER(status) IN ('NEW_ENQUIRY', 'REQUIREMENT_DISCUSSION', 'PROPOSAL_SENT', 'APPROVED', 'IN_PROGRESS', 'REVIEW', 'UNDER_REVIEW', 'NOT_STARTED', 'ON_HOLD') THEN 1 ELSE 0 END) AS activeProjects,
           SUM(CASE WHEN UPPER(status) = 'COMPLETED' THEN 1 ELSE 0 END) AS completedProjects
         FROM projects`
    ).get();
    const visitorStats = db.prepare(
      `SELECT
           COUNT(DISTINCT session_id) AS totalWebsiteVisitors,
           COUNT(DISTINCT visitor_hash) AS uniqueWebsiteVisitors
         FROM site_analytics_events
         WHERE event_type = 'pageview'`
    ).get();
    const revenueByCurrency = computeRevenueSummaryByCurrency();
    const defaultCurrencyRow = db.prepare("SELECT value_json FROM studio_settings WHERE key = 'workspace'").get();
    let defaultCurrency = "INR";
    if (defaultCurrencyRow?.value_json) {
      try {
        const parsed = JSON.parse(defaultCurrencyRow.value_json);
        if (parsed.defaultCurrency) defaultCurrency = parsed.defaultCurrency;
      } catch {
      }
    }
    const unreadMessagesRow = db.prepare(
      `SELECT COUNT(*) AS unreadMessages
         FROM messages
         WHERE sender_type = 'client' AND read_by_admin = 0`
    ).get();
    const notificationStats = db.prepare(
      `SELECT COUNT(*) AS unreadNotifications
         FROM notifications
         WHERE recipient_type = 'admin'
           AND is_read = 0
           AND LOWER(COALESCE(type, '')) NOT LIKE 'launch%'`
    ).get();
    const latestSubmissions = db.prepare(
      `SELECT
           id, reference_id, client_id, full_name, email, company_or_organization,
           project_name, service_interest, budget_range, target_timeline, status, submitted_at
         FROM enquiries
         ORDER BY submitted_at DESC
         LIMIT 6`
    ).all();
    const recentActivity = db.prepare(
      `SELECT id, type, title, message, entity_type, entity_id, is_read, created_at
         FROM notifications
         WHERE recipient_type = 'admin'
           AND LOWER(COALESCE(type, '')) NOT LIKE 'launch%'
         ORDER BY created_at DESC
         LIMIT 10`
    ).all();
    const recentFeedback = db.prepare(
      `SELECT id, client_name, project_name, rating, feedback_text, review_date,
                permission_to_publish, UPPER(publication_status) AS publication_status
         FROM client_reviews
         ORDER BY review_date DESC, created_at DESC
         LIMIT 5`
    ).all();
    res.setHeader("Cache-Control", "no-store");
    res.json({
      stats: {
        totalEnquiries: enquiryStats.totalEnquiries || 0,
        newEnquiries: enquiryStats.newEnquiries || 0,
        reviewedEnquiries: enquiryStats.reviewedEnquiries || 0,
        pendingEnquiries: enquiryStats.pendingEnquiries || 0,
        totalClients: clientStats.totalClients || 0,
        activeClients: clientStats.activeClients || 0,
        totalQuotations: quotationStats.totalQuotations || 0,
        draftQuotations: quotationStats.draftQuotations || 0,
        sentQuotations: quotationStats.sentQuotations || 0,
        pendingClientResponses: quotationStats.pendingClientResponses || 0,
        approvedQuotations: quotationStats.approvedQuotations || 0,
        rejectedQuotations: quotationStats.rejectedQuotations || 0,
        revisionRequestedQuotations: quotationStats.revisionRequestedQuotations || 0,
        totalProjects: projectStats.totalProjects || 0,
        activeProjects: projectStats.activeProjects || 0,
        completedProjects: projectStats.completedProjects || 0,
        totalWebsiteVisitors: visitorStats?.totalWebsiteVisitors || 0,
        uniqueWebsiteVisitors: visitorStats?.uniqueWebsiteVisitors || 0,
        unreadMessages: unreadMessagesRow?.unreadMessages || 0,
        unreadNotifications: notificationStats.unreadNotifications || 0,
        defaultCurrency,
        revenueByCurrency
      },
      latestSubmissions,
      recentActivity,
      recentFeedback
    });
  });
  router.get("/enquiries", (req, res) => {
    const db = getDb();
    const q = sanitizeSingleLine(req.query.q, 120).toLowerCase();
    const status = sanitizeSingleLine(req.query.status, 40).toUpperCase();
    const dateFrom = sanitizeSingleLine(req.query.dateFrom, 40);
    const dateTo = sanitizeSingleLine(req.query.dateTo, 40);
    const conditions = [];
    const params = [];
    if (q) {
      conditions.push(
        `(LOWER(e.reference_id) LIKE ? OR LOWER(e.full_name) LIKE ? OR LOWER(e.email) LIKE ? OR LOWER(COALESCE(e.company_or_organization, '')) LIKE ? OR LOWER(COALESCE(e.project_name, '')) LIKE ? OR LOWER(e.service_interest) LIKE ?)`
      );
      const pattern = `%${q}%`;
      params.push(pattern, pattern, pattern, pattern, pattern, pattern);
    }
    if (status && status !== "ALL" && VALID_ENQUIRY_STATUS_SET.has(status)) {
      conditions.push("UPPER(e.status) = ?");
      params.push(status);
    }
    if (dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      conditions.push("e.submitted_at >= ?");
      params.push(`${dateFrom}T00:00:00.000Z`);
    }
    if (dateTo && /^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      conditions.push("e.submitted_at <= ?");
      params.push(`${dateTo}T23:59:59.999Z`);
    }
    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = db.prepare(
      `SELECT
           e.id, e.reference_id, e.client_id, e.full_name, e.email,
           e.phone, e.company_or_organization, e.project_name,
           e.service_interest, e.budget_range, e.target_timeline,
           e.project_summary, UPPER(e.status) AS status,
           e.smtp_message_id, e.client_ack_sent, e.submitted_at, e.updated_at,
           c.full_name AS client_record_name,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id) AS total_messages,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id AND m.sender_type = 'client' AND m.read_by_admin = 0) AS unread_messages,
           (SELECT body FROM messages m WHERE m.enquiry_id = e.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview,
           (SELECT MAX(created_at) FROM messages m WHERE m.enquiry_id = e.id) AS last_message_at
         FROM enquiries e
         LEFT JOIN clients c ON c.id = e.client_id
         ${whereSql}
         ORDER BY COALESCE((SELECT MAX(created_at) FROM messages m WHERE m.enquiry_id = e.id), e.submitted_at) DESC
         LIMIT 200`
    ).all(...params);
    res.setHeader("Cache-Control", "no-store");
    res.json({ enquiries: rows });
  });
  router.get(
    "/enquiries/:id",
    (req, res) => {
      const db = getDb();
      const id = sanitizeSingleLine(req.params.id, 80);
      const enquiry = db.prepare(
        `SELECT
             e.id, e.reference_id, e.client_id, e.full_name, e.email,
             e.phone, e.company_or_organization, e.project_name,
             e.service_interest, e.budget_range, e.target_timeline,
             e.project_summary, UPPER(e.status) AS status,
             e.smtp_message_id, e.client_ack_sent, e.submitted_at, e.updated_at
           FROM enquiries e
           WHERE e.id = ? OR e.reference_id = ?`
      ).get(id, id);
      if (!enquiry) {
        res.status(404).json({ error: "Enquiry not found." });
        return;
      }
      const client = enquiry.client_id ? db.prepare(
        `SELECT id, full_name, email, phone, company, notes, created_at
               FROM clients WHERE id = ?`
      ).get(enquiry.client_id) : null;
      const statusHistory = db.prepare(
        `SELECT id, from_status, to_status, note, changed_by_email, created_at
           FROM enquiry_status_history
           WHERE enquiry_id = ?
           ORDER BY created_at DESC`
      ).all(enquiry.id);
      const quotations = db.prepare(
        `SELECT id, quote_number, title, status, total_amount_minor, currency, current_version, valid_until, created_at
           FROM quotations
           WHERE enquiry_id = ?
           ORDER BY created_at DESC`
      ).all(enquiry.id);
      const messages = getEnquiryThreadMessages({
        enquiryId: enquiry.id,
        viewer: "admin",
        downloadPrefix: "/api/admin/messages/attachments",
        markAsRead: true
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({
        enquiry,
        client,
        statusHistory,
        quotations,
        messages
      });
    }
  );
  router.post(
    "/enquiries/:id/messages",
    (req, res) => {
      const db = getDb();
      const id = sanitizeSingleLine(req.params.id, 80);
      const enquiry = db.prepare(
        "SELECT id FROM enquiries WHERE id = ? OR UPPER(reference_id) = UPPER(?)"
      ).get(id, id);
      if (!enquiry) {
        res.status(404).json({ error: "Enquiry not found." });
        return;
      }
      const body = req.body ?? {};
      const portalOrigin = resolvePublicBaseUrl(req);
      const result = createEnquiryReplyMessage({
        enquiryId: enquiry.id,
        senderType: "admin",
        senderAccountId: req.admin?.id ?? null,
        senderLabel: req.admin?.fullName || "Nexora Labs Studio",
        bodyText: body.body,
        attachment: body.attachment,
        downloadPrefix: "/api/admin/messages/attachments",
        portalOrigin
      });
      if (result.error) {
        res.status(result.statusCode || 400).json({ error: result.error });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({ message: result.message });
    }
  );
  router.patch(
    "/enquiries/:id/status",
    (req, res) => {
      const db = getDb();
      const id = sanitizeSingleLine(req.params.id, 80);
      const body = req.body ?? {};
      const nextStatus = sanitizeSingleLine(body.status, 40).toUpperCase();
      const note = sanitizeMultiline4(body.note, 500);
      if (!VALID_ENQUIRY_STATUS_SET.has(nextStatus)) {
        res.status(400).json({ error: "Invalid enquiry status value." });
        return;
      }
      const existing = db.prepare(
        "SELECT id, reference_id, client_id, full_name, UPPER(status) AS status FROM enquiries WHERE id = ?"
      ).get(id);
      if (!existing) {
        res.status(404).json({ error: "Enquiry not found." });
        return;
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          "UPDATE enquiries SET status = ?, updated_at = ? WHERE id = ?"
        ).run(nextStatus, nowIso, existing.id);
        db.prepare(
          `INSERT INTO enquiry_status_history
             (id, enquiry_id, from_status, to_status, note, changed_by_admin_id, changed_by_email, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `ehs_${crypto8.randomUUID()}`,
          existing.id,
          existing.status,
          nextStatus,
          note || null,
          getWritableAdminId(req),
          req.admin?.email ?? null,
          nowIso
        );
        db.prepare(
          `INSERT INTO notifications
             (id, type, title, message, entity_type, entity_id, is_read, created_at)
           VALUES (?, 'enquiry_status', ?, ?, 'enquiry', ?, 0, ?)`
        ).run(
          `ntf_${crypto8.randomUUID()}`,
          `Enquiry ${existing.reference_id} \u2192 ${nextStatus}`,
          `${existing.full_name} enquiry updated from ${existing.status} to ${nextStatus}.`,
          existing.id,
          nowIso
        );
        if (existing.client_id) {
          createNotification({
            recipientType: "client",
            clientId: existing.client_id,
            type: "enquiry_status",
            title: `Enquiry ${existing.reference_id} Status Updated`,
            message: `Your enquiry status is now ${nextStatus.replace(/_/g, " ")}.`,
            entityType: "enquiry",
            entityId: existing.reference_id,
            createdAt: nowIso
          });
        }
        db.prepare(
          `INSERT INTO admin_audit_logs
             (id, admin_id, action, ip_address, metadata_json, created_at)
           VALUES (?, ?, 'enquiry.status_updated', ?, ?, ?)`
        ).run(
          `aud_${crypto8.randomUUID()}`,
          getWritableAdminId(req),
          sanitizeSingleLine(req.ip || "", 80),
          JSON.stringify({
            enquiryId: existing.id,
            fromStatus: existing.status,
            toStatus: nextStatus
          }),
          nowIso
        );
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, status: nextStatus, updatedAt: nowIso });
    }
  );
  router.patch(
    "/enquiries/:id/assign-client",
    (req, res) => {
      const db = getDb();
      const id = sanitizeSingleLine(req.params.id, 80);
      const clientId = sanitizeSingleLine((req.body ?? {}).clientId, 80);
      if (!clientId) {
        res.status(400).json({ error: "Client ID is required." });
        return;
      }
      const enquiry = db.prepare("SELECT id FROM enquiries WHERE id = ?").get(id);
      if (!enquiry) {
        res.status(404).json({ error: "Enquiry not found." });
        return;
      }
      const client = db.prepare("SELECT id, full_name, email FROM clients WHERE id = ?").get(clientId);
      if (!client) {
        res.status(404).json({ error: "Selected client does not exist." });
        return;
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      db.prepare(
        "UPDATE enquiries SET client_id = ?, updated_at = ? WHERE id = ?"
      ).run(client.id, nowIso, enquiry.id);
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, client });
    }
  );
  router.get("/clients", (req, res) => {
    const db = getDb();
    const q = sanitizeSingleLine(req.query.q, 120).toLowerCase();
    const statusFilter = sanitizeSingleLine(req.query.status, 30).toUpperCase();
    const conditions = [];
    const params = [];
    if (q) {
      conditions.push(
        `(LOWER(c.full_name) LIKE ? OR LOWER(c.email) LIKE ? OR LOWER(COALESCE(c.company, '')) LIKE ? OR LOWER(COALESCE(c.phone, '')) LIKE ?)`
      );
      const pattern = `%${q}%`;
      params.push(pattern, pattern, pattern, pattern);
    }
    if (statusFilter && statusFilter !== "ALL" && VALID_CLIENT_STATUS_SET.has(statusFilter)) {
      conditions.push("UPPER(COALESCE(c.status, 'LEAD')) = ?");
      params.push(statusFilter);
    }
    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const clients = db.prepare(
      `SELECT
           c.id, c.full_name, c.email, c.phone, c.secondary_contact, c.company,
           UPPER(COALESCE(c.status, 'LEAD')) AS status,
           c.project_requirements, c.communication_notes, c.notes,
           c.created_at, c.updated_at,
           COUNT(DISTINCT e.id) AS total_enquiries,
           MIN(e.submitted_at) AS first_enquiry_date,
           MAX(e.submitted_at) AS last_enquiry_date,
           COUNT(DISTINCT q.id) AS total_quotations,
           COUNT(DISTINCT p.id) AS total_projects,
           CASE
             WHEN MAX(ca.password_hash) IS NOT NULL THEN 'ACTIVE'
             WHEN MAX(ca.invite_token_hash) IS NOT NULL THEN 'INVITED'
             ELSE 'NOT_INVITED'
           END AS portal_status
         FROM clients c
         LEFT JOIN enquiries e ON e.client_id = c.id
         LEFT JOIN quotations q ON q.client_id = c.id
         LEFT JOIN projects p ON p.client_id = c.id
         LEFT JOIN client_accounts ca ON ca.client_id = c.id
         ${whereSql}
         GROUP BY c.id
         ORDER BY COALESCE(MAX(e.submitted_at), c.created_at) DESC
         LIMIT 200`
    ).all(...params);
    res.setHeader("Cache-Control", "no-store");
    res.json({ clients });
  });
  router.post("/clients", (req, res) => {
    const db = getDb();
    const body = req.body ?? {};
    const fullName = sanitizeSingleLine(body.fullName, 120);
    if (fullName.length < 2) {
      res.status(400).json({ error: "Client name must be at least 2 characters." });
      return;
    }
    const email = sanitizeSingleLine(body.email, 160).toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      res.status(400).json({ error: "Please provide a valid email address." });
      return;
    }
    const existing = db.prepare("SELECT id FROM clients WHERE LOWER(email) = LOWER(?)").get(email);
    if (existing) {
      res.status(409).json({
        error: "A client profile with this email address already exists."
      });
      return;
    }
    const phone = sanitizeSingleLine(body.phone, 40) || null;
    const secondaryContact = sanitizeSingleLine(body.secondaryContact, 120) || null;
    const company = sanitizeSingleLine(body.company, 160) || null;
    const rawStatus = sanitizeSingleLine(body.status, 30).toUpperCase() || "LEAD";
    const status = VALID_CLIENT_STATUS_SET.has(rawStatus) ? rawStatus : "LEAD";
    const projectRequirements = sanitizeMultiline4(body.projectRequirements, 3e3) || null;
    const communicationNotes = sanitizeMultiline4(body.communicationNotes, 3e3) || null;
    const notes = sanitizeMultiline4(body.notes, 2e3) || null;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const clientId = `cli_${crypto8.randomUUID()}`;
    db.prepare(
      `INSERT INTO clients (
         id, full_name, email, phone, secondary_contact, company,
         status, project_requirements, communication_notes, notes,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      clientId,
      fullName,
      email,
      phone,
      secondaryContact,
      company,
      status,
      projectRequirements,
      communicationNotes,
      notes,
      nowIso,
      nowIso
    );
    db.prepare(
      `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
       VALUES (?, ?, 'client.created', ?, ?, ?)`
    ).run(
      `aud_${crypto8.randomUUID()}`,
      getWritableAdminId(req),
      sanitizeSingleLine(req.ip || "", 80),
      JSON.stringify({ clientId, email, status }),
      nowIso
    );
    const created = db.prepare(
      `SELECT id, full_name, email, phone, secondary_contact, company,
                UPPER(COALESCE(status, 'LEAD')) AS status,
                project_requirements, communication_notes, notes,
                created_at, updated_at
         FROM clients WHERE id = ?`
    ).get(clientId);
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json({ client: created });
  });
  router.get("/clients/:id", (req, res) => {
    const db = getDb();
    const id = sanitizeSingleLine(req.params.id, 80);
    const client = db.prepare(
      `SELECT
           c.id, c.full_name, c.email, c.phone, c.secondary_contact, c.company,
           UPPER(COALESCE(c.status, 'LEAD')) AS status,
           c.project_requirements, c.communication_notes, c.notes,
           c.created_at, c.updated_at,
           MIN(e.submitted_at) AS first_enquiry_date,
           COUNT(DISTINCT e.id) AS total_enquiries,
           CASE
             WHEN MAX(ca.password_hash) IS NOT NULL THEN 'ACTIVE'
             WHEN MAX(ca.invite_token_hash) IS NOT NULL THEN 'INVITED'
             ELSE 'NOT_INVITED'
           END AS portal_status,
           MAX(ca.last_login_at) AS last_portal_login_at
         FROM clients c
         LEFT JOIN enquiries e ON e.client_id = c.id
         LEFT JOIN client_accounts ca ON ca.client_id = c.id
         WHERE c.id = ?
         GROUP BY c.id`
    ).get(id);
    if (!client) {
      res.status(404).json({ error: "Client not found." });
      return;
    }
    const enquiries = db.prepare(
      `SELECT
           id, reference_id, project_name, service_interest, budget_range,
           target_timeline, UPPER(status) AS status, submitted_at
         FROM enquiries
         WHERE client_id = ?
         ORDER BY submitted_at DESC`
    ).all(client.id);
    const quotations = db.prepare(
      `SELECT
           id, quote_number, title, status, total_amount_minor, currency,
           current_version, valid_until, created_at
         FROM quotations
         WHERE client_id = ?
         ORDER BY created_at DESC`
    ).all(client.id);
    const projects = db.prepare(
      `SELECT
           id, project_ref, title, UPPER(status) AS status, progress_percent,
           deadline, completed_at, budget_minor, currency, created_at
         FROM projects
         WHERE client_id = ?
         ORDER BY updated_at DESC`
    ).all(client.id);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      client,
      enquiries,
      quotations,
      projects
    });
  });
  router.post("/clients/:id/invite", createAdminClientInviteHandler());
  router.patch(
    "/clients/:id",
    (req, res) => {
      const db = getDb();
      const id = sanitizeSingleLine(req.params.id, 80);
      const body = req.body ?? {};
      const existing = db.prepare(
        "SELECT id, UPPER(COALESCE(status, 'LEAD')) AS status FROM clients WHERE id = ?"
      ).get(id);
      if (!existing) {
        res.status(404).json({ error: "Client not found." });
        return;
      }
      const fullName = sanitizeSingleLine(body.fullName, 120);
      if (fullName.length < 2) {
        res.status(400).json({ error: "Client name must be at least 2 characters." });
        return;
      }
      const phone = sanitizeSingleLine(body.phone, 40) || null;
      const secondaryContact = body.secondaryContact !== void 0 ? sanitizeSingleLine(body.secondaryContact, 120) || null : void 0;
      const company = sanitizeSingleLine(body.company, 160) || null;
      const requestedStatus = sanitizeSingleLine(body.status, 30).toUpperCase();
      const nextStatus = VALID_CLIENT_STATUS_SET.has(requestedStatus) ? requestedStatus : existing.status;
      const projectRequirements = body.projectRequirements !== void 0 ? sanitizeMultiline4(body.projectRequirements, 3e3) || null : void 0;
      const communicationNotes = body.communicationNotes !== void 0 ? sanitizeMultiline4(body.communicationNotes, 3e3) || null : void 0;
      const notes = sanitizeMultiline4(body.notes, 2e3) || null;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      db.prepare(
        `UPDATE clients
         SET full_name = ?,
             phone = ?,
             secondary_contact = COALESCE(?, secondary_contact),
             company = ?,
             status = ?,
             project_requirements = COALESCE(?, project_requirements),
             communication_notes = COALESCE(?, communication_notes),
             notes = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        fullName,
        phone,
        secondaryContact === void 0 ? null : secondaryContact,
        company,
        nextStatus,
        projectRequirements === void 0 ? null : projectRequirements,
        communicationNotes === void 0 ? null : communicationNotes,
        notes,
        nowIso,
        existing.id
      );
      const updated = db.prepare(
        `SELECT id, full_name, email, phone, secondary_contact, company,
                  UPPER(COALESCE(status, 'LEAD')) AS status,
                  project_requirements, communication_notes, notes,
                  created_at, updated_at
           FROM clients WHERE id = ?`
      ).get(existing.id);
      res.setHeader("Cache-Control", "no-store");
      res.json({ client: updated });
    }
  );
  router.get(
    "/notifications",
    (_req, res) => {
      syncApproachingTaskDeadlineNotifications();
      const db = getDb();
      const notifications = db.prepare(
        `SELECT id, type, title, message, entity_type, entity_id, is_read, created_at
           FROM notifications
           WHERE recipient_type = 'admin'
             AND LOWER(COALESCE(type, '')) NOT LIKE 'launch%'
           ORDER BY created_at DESC
           LIMIT 100`
      ).all();
      const unreadRow = db.prepare(
        `SELECT COUNT(*) AS unreadCount
           FROM notifications
           WHERE recipient_type = 'admin'
             AND is_read = 0
             AND LOWER(COALESCE(type, '')) NOT LIKE 'launch%'`
      ).get();
      res.setHeader("Cache-Control", "no-store");
      res.json({
        notifications,
        unreadCount: unreadRow?.unreadCount ?? 0
      });
    }
  );
  router.patch(
    "/notifications/:id/read",
    (req, res) => {
      const db = getDb();
      const id = sanitizeSingleLine(req.params.id, 80);
      const info = db.prepare(
        "UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_type = 'admin'"
      ).run(id);
      if (info.changes === 0) {
        res.status(404).json({ error: "Notification not found." });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true });
    }
  );
  router.post(
    "/notifications/read-all",
    (_req, res) => {
      const db = getDb();
      db.prepare(
        "UPDATE notifications SET is_read = 1 WHERE recipient_type = 'admin' AND is_read = 0"
      ).run();
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true });
    }
  );
  router.get(
    "/settings",
    (req, res) => {
      const db = getDb();
      const row = db.prepare("SELECT value_json FROM studio_settings WHERE key = 'workspace'").get();
      const defaults = getDefaultStudioSettings();
      let workspaceSettings = defaults;
      if (row?.value_json) {
        try {
          workspaceSettings = { ...defaults, ...JSON.parse(row.value_json) };
        } catch {
          workspaceSettings = defaults;
        }
      }
      const sessions = db.prepare(
        `SELECT id, ip_address, user_agent, expires_at, created_at, last_seen_at
           FROM admin_sessions
           WHERE admin_id = ? AND expires_at > ?
           ORDER BY last_seen_at DESC`
      ).all(req.admin?.id ?? "", (/* @__PURE__ */ new Date()).toISOString());
      const securityEvents = db.prepare(
        `SELECT id, action, ip_address, created_at
           FROM admin_audit_logs
           WHERE admin_id = ?
             AND action IN (
               'admin.login_success',
               'admin.login_failed',
               'admin.email_changed',
               'admin.email_change_failed',
               'admin.password_changed',
               'admin.password_change_failed',
               'admin.password_recovered',
               'admin.recovery_requested',
               'admin.other_sessions_revoked',
               'admin.session_revoked'
             )
           ORDER BY created_at DESC
           LIMIT 10`
      ).all(req.admin?.id ?? "");
      res.setHeader("Cache-Control", "no-store");
      res.json({
        profile: req.admin,
        workspaceSettings,
        sessions: sessions.map((s) => ({
          ...s,
          isCurrent: s.id === req.adminSession?.id
        })),
        securityEvents,
        database: getDatabaseStatus(),
        smtpConfigured: isSmtpConfigured()
      });
    }
  );
  router.patch(
    "/settings",
    (req, res) => {
      const db = getDb();
      const body = req.body ?? {};
      const fullName = sanitizeSingleLine(body.fullName, 120);
      if (fullName && fullName.length < 2) {
        res.status(400).json({ error: "Full name must be at least 2 characters." });
        return;
      }
      const defaults = getDefaultStudioSettings();
      const nextSettings = {
        businessName: sanitizeSingleLine(body.businessName, 120) || defaults.businessName,
        parentBrand: sanitizeSingleLine(body.parentBrand, 120) || defaults.parentBrand,
        contactEmail: sanitizeSingleLine(body.contactEmail, 160) || defaults.contactEmail,
        contactPhone: sanitizeSingleLine(body.contactPhone, 40) || defaults.contactPhone,
        defaultCurrency: ["INR", "USD", "EUR", "GBP"].includes(
          sanitizeSingleLine(body.defaultCurrency, 10).toUpperCase()
        ) ? sanitizeSingleLine(body.defaultCurrency, 10).toUpperCase() : defaults.defaultCurrency,
        notifyNewEnquiry: typeof body.notifyNewEnquiry === "boolean" ? body.notifyNewEnquiry : defaults.notifyNewEnquiry,
        notifyEnquiryStatusChange: typeof body.notifyEnquiryStatusChange === "boolean" ? body.notifyEnquiryStatusChange : defaults.notifyEnquiryStatusChange,
        notifyQuotationActivity: typeof body.notifyQuotationActivity === "boolean" ? body.notifyQuotationActivity : defaults.notifyQuotationActivity
      };
      const writableAdminId = getWritableAdminId(req);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      db.exec("BEGIN IMMEDIATE");
      try {
        if (fullName && writableAdminId) {
          db.prepare(
            "UPDATE admins SET full_name = ?, updated_at = ? WHERE id = ?"
          ).run(fullName, nowIso, writableAdminId);
        }
        db.prepare(
          `INSERT INTO studio_settings (key, value_json, updated_by_admin_id, updated_at)
           VALUES ('workspace', ?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET
             value_json = excluded.value_json,
             updated_by_admin_id = excluded.updated_by_admin_id,
             updated_at = excluded.updated_at`
        ).run(JSON.stringify(nextSettings), writableAdminId, nowIso);
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ok: true,
        profile: {
          ...req.admin,
          ...fullName ? { fullName } : {}
        },
        workspaceSettings: nextSettings
      });
    }
  );
  router.post(
    "/settings/sessions/revoke-others",
    (req, res) => {
      const db = getDb();
      const adminId = getWritableAdminId(req);
      const currentSessionId = req.adminSession?.id ?? "";
      const info = adminId ? db.prepare("DELETE FROM admin_sessions WHERE admin_id = ? AND id != ?").run(adminId, currentSessionId) : { changes: 0 };
      const revokedCount = Number(info.changes ?? 0);
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'admin.other_sessions_revoked', ?, ?, ?)`
      ).run(
        `aud_${crypto8.randomUUID()}`,
        adminId,
        sanitizeSingleLine(req.ip || req.socket.remoteAddress || "", 80),
        JSON.stringify({ revokedCount }),
        (/* @__PURE__ */ new Date()).toISOString()
      );
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, revokedCount });
    }
  );
  router.delete(
    "/settings/sessions/:sessionId",
    (req, res) => {
      const db = getDb();
      const sessionId = sanitizeSingleLine(req.params.sessionId, 80);
      if (sessionId === req.adminSession?.id) {
        res.status(400).json({
          error: "Use Sign Out to end your active current session."
        });
        return;
      }
      const info = db.prepare(
        "DELETE FROM admin_sessions WHERE id = ? AND admin_id = ?"
      ).run(sessionId, req.admin?.id ?? "");
      if (info.changes === 0) {
        res.status(404).json({ error: "Session not found." });
        return;
      }
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'admin.session_revoked', ?, ?, ?)`
      ).run(
        `aud_${crypto8.randomUUID()}`,
        getWritableAdminId(req),
        sanitizeSingleLine(req.ip || req.socket.remoteAddress || "", 80),
        JSON.stringify({ sessionId }),
        (/* @__PURE__ */ new Date()).toISOString()
      );
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true });
    }
  );
  return router;
}

// server/clientPortal.ts
import { Router as Router9 } from "express";

// server/quotations.ts
import crypto10 from "node:crypto";
import { Router as Router8 } from "express";

// server/quotationPdf.ts
import PDFDocument from "pdfkit";
function formatCurrencyMinor(minor, currency) {
  const code = (currency || "INR").toUpperCase();
  const value = minor / 100;
  try {
    return new Intl.NumberFormat(code === "INR" ? "en-IN" : "en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(value);
  } catch {
    return `${code} ${value.toFixed(2)}`;
  }
}
function formatDateDisplay(iso) {
  if (!iso) return "Not specified";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}
function drawBrandEmblem(doc, cx, cy, size, goldHex) {
  const half = size / 2;
  doc.save();
  doc.moveTo(cx, cy - half).lineTo(cx + half, cy).lineTo(cx, cy + half).lineTo(cx - half, cy).closePath().lineWidth(1.5).strokeColor(goldHex).stroke();
  const inner = half * 0.52;
  doc.moveTo(cx, cy - inner).lineTo(cx + inner, cy).lineTo(cx, cy + inner).lineTo(cx - inner, cy).closePath().fill(goldHex);
  doc.restore();
}
function generateQuotationPdfBuffer(q) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 48,
      info: {
        Title: `Quotation ${q.quote_number} v${q.current_version} - ${q.studio?.businessName || "Nexora Labs Creation"}`,
        Author: `${q.studio?.businessName || "Nexora Labs Creation"} \xB7 ${q.studio?.parentBrand || "D Hub Studios"}`
      }
    });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    const pageWidth = doc.page.width - 96;
    const obsidian = "#121313";
    const gold = "#9A783F";
    const brightGold = "#D7BD8A";
    const charcoal = "#2A2B29";
    const muted = "#55544E";
    const hairline = "#D6D3C9";
    const businessName = (q.studio?.businessName || "NEXORA LABS CREATION").toUpperCase();
    const parentBrand = (q.studio?.parentBrand || "D HUB STUDIOS").toUpperCase();
    const contactEmail = q.studio?.contactEmail || "devanathdevanath36@gmail.com";
    const contactPhone = q.studio?.contactPhone || "";
    const contactLine = [
      "Design. Develop. Deliver.",
      contactEmail,
      contactPhone
    ].filter(Boolean).join("  \xB7  ");
    doc.rect(48, 44, pageWidth, 80).fill(obsidian);
    doc.rect(48, 122, pageWidth, 2).fill(gold);
    drawBrandEmblem(doc, 76, 84, 24, brightGold);
    doc.fillColor(brightGold).font("Helvetica-Bold").fontSize(8.5).text(`${parentBrand}  |  ${businessName}`, 98, 56);
    doc.fillColor("#F5F3EF").font("Helvetica-Bold").fontSize(18).text("PROJECT QUOTATION", 98, 71);
    doc.fillColor("#AAA9A3").font("Helvetica").fontSize(8.5).text(contactLine, 98, 97, { width: 245 });
    doc.fillColor(brightGold).font("Helvetica-Bold").fontSize(11).text(`${q.quote_number} (v${q.current_version})`, 320, 58, {
      width: pageWidth - 286,
      align: "right"
    });
    doc.fillColor("#F5F3EF").font("Helvetica").fontSize(9).text(`Status: ${q.status}`, 320, 76, {
      width: pageWidth - 286,
      align: "right"
    });
    doc.fillColor("#AAA9A3").font("Helvetica").fontSize(8.5).text(
      `Issued: ${formatDateDisplay(q.submitted_at || q.created_at)}  \xB7  Valid Until: ${formatDateDisplay(q.valid_until)}`,
      290,
      94,
      { width: pageWidth - 256, align: "right" }
    );
    let y = 142;
    const colW = (pageWidth - 20) / 2;
    doc.fillColor(gold).font("Helvetica-Bold").fontSize(9).text("PREPARED FOR", 48, y);
    doc.fillColor(gold).font("Helvetica-Bold").fontSize(9).text("PROJECT OVERVIEW", 48 + colW + 20, y);
    y += 14;
    const leftStart = y;
    doc.fillColor(obsidian).font("Helvetica-Bold").fontSize(11).text(q.client_name || "Client", 48, y, { width: colW });
    y = doc.y + 2;
    if (q.client_company) {
      doc.fillColor(charcoal).font("Helvetica").fontSize(9.5).text(q.client_company, 48, y, { width: colW });
      y = doc.y + 2;
    }
    doc.fillColor(muted).font("Helvetica").fontSize(9).text(q.client_email, 48, y, { width: colW });
    y = doc.y + 2;
    if (q.client_phone) {
      doc.text(`Phone: ${q.client_phone}`, 48, y, { width: colW });
      y = doc.y + 2;
    }
    if (q.enquiry_reference) {
      doc.text(`Enquiry Ref: ${q.enquiry_reference}`, 48, y, { width: colW });
      y = doc.y + 2;
    }
    const leftEnd = y;
    let ry = leftStart;
    doc.fillColor(obsidian).font("Helvetica-Bold").fontSize(11).text(q.title, 48 + colW + 20, ry, { width: colW });
    ry = doc.y + 2;
    if (q.requested_service) {
      doc.fillColor(charcoal).font("Helvetica").fontSize(9.5).text(`Service: ${q.requested_service}`, 48 + colW + 20, ry, {
        width: colW
      });
      ry = doc.y + 2;
    }
    if (q.expected_timeline) {
      doc.fillColor(muted).font("Helvetica").fontSize(9).text(`Timeline: ${q.expected_timeline}`, 48 + colW + 20, ry, {
        width: colW
      });
      ry = doc.y + 2;
    }
    if (q.estimated_completion_date) {
      doc.fillColor(muted).font("Helvetica").fontSize(9).text(
        `Est. Completion: ${formatDateDisplay(q.estimated_completion_date)}`,
        48 + colW + 20,
        ry,
        { width: colW }
      );
      ry = doc.y + 2;
    }
    y = Math.max(leftEnd, ry) + 14;
    doc.moveTo(48, y).lineTo(48 + pageWidth, y).strokeColor(hairline).stroke();
    y += 14;
    if (q.project_description) {
      doc.fillColor(gold).font("Helvetica-Bold").fontSize(9).text("PROJECT DESCRIPTION", 48, y);
      y = doc.y + 4;
      doc.fillColor(charcoal).font("Helvetica").fontSize(9.5).text(q.project_description, 48, y, { width: pageWidth, lineGap: 2 });
      y = doc.y + 12;
    }
    doc.fillColor(gold).font("Helvetica-Bold").fontSize(9).text("SCOPE OF WORK", 48, y);
    y = doc.y + 4;
    doc.fillColor(charcoal).font("Helvetica").fontSize(9.5).text(q.scope_summary, 48, y, { width: pageWidth, lineGap: 2 });
    y = doc.y + 16;
    const ensureSpace = (needed) => {
      if (y + needed > doc.page.height - 64) {
        doc.addPage();
        y = 52;
      }
    };
    ensureSpace(80);
    doc.fillColor(gold).font("Helvetica-Bold").fontSize(9).text("DELIVERABLES & PRICING", 48, y);
    y = doc.y + 6;
    doc.rect(48, y, pageWidth, 22).fill("#F4F2EC");
    doc.fillColor(obsidian).font("Helvetica-Bold").fontSize(8.5).text("Deliverable", 56, y + 7, { width: 245 }).text("Qty", 305, y + 7, { width: 45, align: "right" }).text("Unit Price", 356, y + 7, { width: 90, align: "right" }).text("Line Total", 452, y + 7, { width: pageWidth - 412, align: "right" });
    y += 26;
    if (q.items.length === 0) {
      ensureSpace(34);
      doc.fillColor(charcoal).font("Helvetica").fontSize(9).text("Project Quotation Summary", 56, y, { width: 245 }).text("1", 305, y, { width: 45, align: "right" }).text(formatCurrencyMinor(q.total_amount_minor, q.currency), 356, y, {
        width: 90,
        align: "right"
      }).text(formatCurrencyMinor(q.total_amount_minor, q.currency), 452, y, {
        width: pageWidth - 412,
        align: "right"
      });
      y += 26;
    } else {
      for (const item of q.items) {
        ensureSpace(46);
        const startRowY = y;
        doc.fillColor(obsidian).font("Helvetica-Bold").fontSize(9.5).text(item.name, 56, startRowY, { width: 245 });
        let textBottom = doc.y;
        if (item.description) {
          doc.fillColor(muted).font("Helvetica").fontSize(8.5).text(item.description, 56, textBottom + 2, { width: 245 });
          textBottom = doc.y;
        }
        doc.fillColor(charcoal).font("Helvetica").fontSize(9).text(String(item.quantity), 305, startRowY, {
          width: 45,
          align: "right"
        }).text(
          formatCurrencyMinor(item.unit_price_minor, q.currency),
          356,
          startRowY,
          { width: 90, align: "right" }
        );
        doc.fillColor(obsidian).font("Helvetica-Bold").fontSize(9).text(
          formatCurrencyMinor(item.line_total_minor, q.currency),
          452,
          startRowY,
          { width: pageWidth - 412, align: "right" }
        );
        y = Math.max(textBottom, startRowY + 18) + 8;
        doc.moveTo(48, y).lineTo(48 + pageWidth, y).strokeColor("#ECEAE2").stroke();
        y += 6;
      }
    }
    ensureSpace(120);
    y += 6;
    const summaryLeft = 320;
    const summaryValLeft = 440;
    const summaryValWidth = pageWidth - (summaryValLeft - 48) - 8;
    const addTotalRow = (label, val, bold = false) => {
      doc.fillColor(bold ? obsidian : muted).font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(bold ? 10.5 : 9).text(label, summaryLeft, y, { width: 115, align: "right" }).text(val, summaryValLeft, y, { width: summaryValWidth, align: "right" });
      y += bold ? 20 : 16;
    };
    addTotalRow("Subtotal", formatCurrencyMinor(q.subtotal_minor, q.currency));
    if (q.discount_amount_minor > 0) {
      const discLabel = q.discount_type === "PERCENT" ? `Discount (${q.discount_value}%)` : "Discount";
      addTotalRow(
        discLabel,
        `- ${formatCurrencyMinor(q.discount_amount_minor, q.currency)}`
      );
    }
    if (q.tax_rate > 0 || q.tax_amount_minor > 0) {
      addTotalRow(
        `Tax / GST (${q.tax_rate}%)`,
        formatCurrencyMinor(q.tax_amount_minor, q.currency)
      );
    }
    doc.moveTo(summaryLeft, y).lineTo(48 + pageWidth, y).strokeColor(gold).stroke();
    y += 8;
    addTotalRow(
      `Total (${q.currency})`,
      formatCurrencyMinor(q.total_amount_minor, q.currency),
      true
    );
    const addSection = (heading, body) => {
      if (!body || !body.trim()) return;
      ensureSpace(56);
      y += 6;
      doc.fillColor(gold).font("Helvetica-Bold").fontSize(9).text(heading, 48, y);
      y = doc.y + 4;
      doc.fillColor(charcoal).font("Helvetica").fontSize(9).text(body.trim(), 48, y, { width: pageWidth, lineGap: 2 });
      y = doc.y + 8;
    };
    addSection("ASSUMPTIONS", q.assumptions);
    addSection("EXCLUSIONS", q.exclusions);
    const pt = q.payment_terms || {};
    const ptLines = [
      pt.advancePercent !== void 0 ? `Advance Payment: ${pt.advancePercent}%${pt.advanceAmountNote ? ` (${pt.advanceAmountNote})` : ""}` : pt.advanceAmountNote ? `Advance Payment: ${pt.advanceAmountNote}` : "",
      pt.remainingTerms ? `Remaining Terms: ${pt.remainingTerms}` : "",
      pt.milestones ? `Payment Milestones: ${pt.milestones}` : "",
      pt.paymentInstructions ? `Payment Instructions: ${pt.paymentInstructions}` : "",
      pt.conditions ? `Terms & Conditions: ${pt.conditions}` : ""
    ].filter(Boolean).join("\n");
    addSection("PAYMENT TERMS & CONDITIONS", ptLines);
    addSection("NOTES FOR CLIENT", q.client_message);
    addSection(
      "ACCEPTANCE & PORTAL INSTRUCTIONS",
      `Review, discuss, and respond to this quotation directly inside your Client Portal (My Quotations). Please quote ${q.quote_number} (v${q.current_version}) on all correspondence.`
    );
    ensureSpace(105);
    y += 10;
    doc.moveTo(48, y).lineTo(48 + pageWidth, y).strokeColor(hairline).stroke();
    y += 12;
    doc.fillColor(gold).font("Helvetica-Bold").fontSize(9).text("AUTHORIZATION & APPROVAL", 48, y);
    y += 16;
    const sigBoxW = (pageWidth - 28) / 2;
    const rightSigX = 48 + sigBoxW + 28;
    doc.fillColor(muted).font("Helvetica-Bold").fontSize(8).text(`ISSUED BY ${businessName}`, 48, y).text("CLIENT ACCEPTANCE", rightSigX, y);
    y += 28;
    doc.moveTo(48, y).lineTo(48 + sigBoxW, y).strokeColor(charcoal).stroke();
    doc.moveTo(rightSigX, y).lineTo(rightSigX + sigBoxW, y).strokeColor(charcoal).stroke();
    y += 5;
    doc.fillColor(charcoal).font("Helvetica").fontSize(8.5).text(`Authorized Signatory \xB7 ${q.studio?.parentBrand || "D Hub Studios"}`, 48, y, {
      width: sigBoxW
    }).text(`Signature / Name & Date \xB7 ${q.client_name}`, rightSigX, y, {
      width: sigBoxW
    });
    doc.end();
  });
}

// server/quotationStorage.ts
import crypto9 from "node:crypto";
import fs3 from "node:fs";
import path3 from "node:path";
var QUOTATION_PDF_ROOT_DIR = path3.resolve(
  resolveWritableDataDir(),
  "quotation-pdfs"
);
function getMaxQuotationPdfMb() {
  const raw = Number(process.env.QUOTATION_PDF_MAX_MB ?? 10);
  if (!Number.isFinite(raw) || raw < 1) return 10;
  return Math.min(50, Math.floor(raw));
}
function getMaxQuotationPdfBytes() {
  return getMaxQuotationPdfMb() * 1024 * 1024;
}
function sanitizePdfFilename(raw, fallback = "quotation.pdf") {
  if (typeof raw !== "string") return fallback;
  const cleaned = path3.basename(raw).replace(/[\r\n"/\\<>:|?*]/g, "_").trim().slice(0, 160);
  if (!cleaned) return fallback;
  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
}
function hasValidPdfSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) {
    return false;
  }
  return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
}
function resolveStoredQuotationPdfPath(storedName) {
  if (!storedName || typeof storedName !== "string") return null;
  const baseName = path3.basename(storedName);
  if (baseName !== storedName || !/^[a-zA-Z0-9._-]+\.pdf$/i.test(baseName)) {
    return null;
  }
  const resolved = path3.resolve(QUOTATION_PDF_ROOT_DIR, baseName);
  if (!resolved.startsWith(QUOTATION_PDF_ROOT_DIR + path3.sep)) {
    return null;
  }
  return resolved;
}
function validateAndSaveQuotationPdfUpload(params) {
  const rawName = typeof params.fileName === "string" ? path3.basename(params.fileName).replace(/[\r\n/\\<>:"|?*]/g, "_").trim() : "";
  const mimeType = typeof params.mimeType === "string" ? params.mimeType.replace(/[\r\n]+/g, " ").trim().toLowerCase() : "";
  const rawBase64 = typeof params.dataBase64 === "string" ? params.dataBase64.trim() : "";
  if (!rawName || !rawBase64) {
    return { error: "PDF file name and binary content are required." };
  }
  if (!rawName.toLowerCase().endsWith(".pdf")) {
    return { error: "Only .pdf files are accepted for quotation uploads." };
  }
  if (mimeType && mimeType !== "application/pdf") {
    return {
      error: `Invalid file MIME type (${mimeType}). Only application/pdf is allowed.`
    };
  }
  const stripped = rawBase64.replace(/^data:[^;]+;base64,/i, "");
  if (!/^[A-Za-z0-9+/=\s]+$/.test(stripped)) {
    return { error: "Uploaded PDF encoding is invalid." };
  }
  const buffer = Buffer.from(stripped, "base64");
  if (!buffer.length) {
    return { error: "Uploaded PDF file is empty." };
  }
  const maxBytes = getMaxQuotationPdfBytes();
  if (buffer.length > maxBytes) {
    return {
      error: `Quotation PDF exceeds the ${getMaxQuotationPdfMb()} MB limit.`
    };
  }
  if (!hasValidPdfSignature(buffer)) {
    return {
      error: "Invalid PDF file content. File header failed %PDF- signature verification."
    };
  }
  fs3.mkdirSync(QUOTATION_PDF_ROOT_DIR, { recursive: true });
  const storedName = `${crypto9.randomUUID()}.pdf`;
  const targetPath = resolveStoredQuotationPdfPath(storedName);
  if (!targetPath) {
    return { error: "Unable to resolve safe quotation storage path." };
  }
  fs3.writeFileSync(targetPath, buffer);
  const sha256 = crypto9.createHash("sha256").update(buffer).digest("hex");
  return {
    pdf: {
      originalName: sanitizePdfFilename(rawName),
      storedName,
      mimeType: "application/pdf",
      sizeBytes: buffer.length,
      sha256
    }
  };
}
function saveGeneratedQuotationPdfBuffer(params) {
  if (!hasValidPdfSignature(params.buffer)) {
    throw new Error("Generated PDF buffer failed signature verification.");
  }
  fs3.mkdirSync(QUOTATION_PDF_ROOT_DIR, { recursive: true });
  const storedName = `${crypto9.randomUUID()}.pdf`;
  const targetPath = resolveStoredQuotationPdfPath(storedName);
  if (!targetPath) {
    throw new Error("Unable to resolve safe quotation storage path.");
  }
  fs3.writeFileSync(targetPath, params.buffer);
  const sha256 = crypto9.createHash("sha256").update(params.buffer).digest("hex");
  return {
    originalName: sanitizePdfFilename(
      `${params.quoteNumber}-v${params.versionNumber}.pdf`
    ),
    storedName,
    mimeType: "application/pdf",
    sizeBytes: params.buffer.length,
    sha256
  };
}
function deleteStoredQuotationPdfIfUnreferenced(db, storedName) {
  if (!storedName) return;
  const resolved = resolveStoredQuotationPdfPath(storedName);
  if (!resolved) return;
  const qRef = db.prepare("SELECT COUNT(*) AS cnt FROM quotations WHERE pdf_stored_name = ?").get(storedName);
  const vRef = db.prepare(
    "SELECT COUNT(*) AS cnt FROM quotation_versions WHERE pdf_stored_name = ?"
  ).get(storedName);
  if ((qRef?.cnt || 0) === 0 && (vRef?.cnt || 0) === 0) {
    try {
      if (fs3.existsSync(resolved)) {
        fs3.unlinkSync(resolved);
      }
    } catch {
    }
  }
}
function readStoredQuotationPdfBuffer(storedName) {
  if (!storedName) return null;
  const resolved = resolveStoredQuotationPdfPath(storedName);
  if (!resolved || !fs3.existsSync(resolved)) return null;
  return fs3.readFileSync(resolved);
}
function sendQuotationPdfResponse(res, params) {
  const safeName = sanitizePdfFilename(params.downloadFileName);
  const mode = params.disposition === "inline" ? "inline" : "attachment";
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Length", String(params.buffer.length));
  res.setHeader(
    "Content-Disposition",
    `${mode}; filename="${safeName}"`
  );
  res.send(params.buffer);
}

// server/quotations.ts
var QUOTATION_STATUSES = [
  "DRAFT",
  "SENT",
  "VIEWED",
  "REVISION_REQUESTED",
  "APPROVED",
  "REJECTED",
  "EXPIRED",
  "CANCELLED"
];
var VALID_QUOTATION_STATUS_SET = new Set(QUOTATION_STATUSES);
var ALLOWED_CURRENCIES3 = /* @__PURE__ */ new Set(["INR", "USD", "EUR", "GBP"]);
function sanitizeLine5(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n]+/g, " ").trim().slice(0, maxLen);
}
function sanitizeMultiline5(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}
function toMinorUnits3(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}
function toSafeNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}
function getStudioContactInfo() {
  const db = getDb();
  const row = db.prepare(
    "SELECT value_json FROM studio_settings WHERE key IN ('workspace', 'studio') ORDER BY CASE key WHEN 'workspace' THEN 0 ELSE 1 END LIMIT 1"
  ).get();
  if (row?.value_json) {
    try {
      const parsed = JSON.parse(row.value_json);
      return {
        businessName: typeof parsed.businessName === "string" && parsed.businessName.trim() ? parsed.businessName.trim() : "Nexora Labs Creation",
        parentBrand: typeof parsed.parentBrand === "string" && parsed.parentBrand.trim() ? parsed.parentBrand.trim() : "D Hub Studios",
        contactEmail: typeof parsed.contactEmail === "string" && parsed.contactEmail.trim() ? parsed.contactEmail.trim() : "devanathdevanath36@gmail.com",
        contactPhone: typeof parsed.contactPhone === "string" && parsed.contactPhone.trim() ? parsed.contactPhone.trim() : "6380866798"
      };
    } catch {
    }
  }
  return {
    businessName: "Nexora Labs Creation",
    parentBrand: "D Hub Studios",
    contactEmail: "devanathdevanath36@gmail.com",
    contactPhone: "6380866798"
  };
}
function computeQuotationPricing(params) {
  const itemsArray = Array.isArray(params.items) ? params.items : [];
  if (itemsArray.length === 0) {
    if (!params.allowEmptyItems) {
      return { error: "At least one deliverable line item is required." };
    }
    const quotedTotalMinor = toMinorUnits3(params.quotedTotal);
    return {
      items: [],
      subtotalMinor: quotedTotalMinor,
      discountType: "NONE",
      discountValue: 0,
      discountAmountMinor: 0,
      taxRate: 0,
      taxAmountMinor: 0,
      totalAmountMinor: quotedTotalMinor
    };
  }
  if (itemsArray.length > 50) {
    return { error: "Maximum 50 deliverable items allowed per quotation." };
  }
  const computedItems = [];
  let subtotalMinor = 0;
  for (let i = 0; i < itemsArray.length; i++) {
    const raw = itemsArray[i] ?? {};
    const name = sanitizeLine5(raw.name, 160);
    const description = sanitizeMultiline5(raw.description, 600) || null;
    const quantity = Math.round(toSafeNumber(raw.quantity, 1) * 100) / 100;
    const unitPriceMinor = toMinorUnits3(raw.unitPrice);
    if (!name) {
      return { error: `Deliverable item #${i + 1} requires a name.` };
    }
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1e5) {
      return {
        error: `Deliverable item #${i + 1} requires a valid positive quantity.`
      };
    }
    if (unitPriceMinor < 0 || unitPriceMinor > 1e10) {
      return {
        error: `Deliverable item #${i + 1} requires a valid unit price.`
      };
    }
    const lineTotalMinor = Math.round(quantity * unitPriceMinor);
    subtotalMinor += lineTotalMinor;
    computedItems.push({
      sortOrder: i + 1,
      name,
      description,
      quantity,
      unitPriceMinor,
      lineTotalMinor
    });
  }
  const rawDiscountType = sanitizeLine5(params.discountType, 20).toUpperCase();
  const discountType = rawDiscountType === "FIXED" || rawDiscountType === "PERCENT" ? rawDiscountType : "NONE";
  let discountValue = Math.max(0, toSafeNumber(params.discountValue, 0));
  let discountAmountMinor = 0;
  if (discountType === "PERCENT") {
    discountValue = Math.min(100, Math.round(discountValue * 100) / 100);
    discountAmountMinor = Math.round(subtotalMinor * discountValue / 100);
  } else if (discountType === "FIXED") {
    const requestedMinor = toMinorUnits3(discountValue);
    discountAmountMinor = Math.min(subtotalMinor, requestedMinor);
    discountValue = discountAmountMinor / 100;
  } else {
    discountValue = 0;
  }
  const taxableMinor = Math.max(0, subtotalMinor - discountAmountMinor);
  const taxRate = Math.min(
    100,
    Math.max(0, Math.round(toSafeNumber(params.taxRate, 0) * 100) / 100)
  );
  const taxAmountMinor = Math.round(taxableMinor * taxRate / 100);
  const totalAmountMinor = taxableMinor + taxAmountMinor;
  return {
    items: computedItems,
    subtotalMinor,
    discountType,
    discountValue,
    discountAmountMinor,
    taxRate,
    taxAmountMinor,
    totalAmountMinor
  };
}
function parsePaymentTerms(raw) {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw;
  const advPct = toSafeNumber(obj.advancePercent, -1);
  return {
    ...advPct >= 0 && advPct <= 100 ? { advancePercent: Math.round(advPct * 100) / 100 } : {},
    ...sanitizeLine5(obj.advanceAmountNote, 160) ? { advanceAmountNote: sanitizeLine5(obj.advanceAmountNote, 160) } : {},
    ...sanitizeLine5(obj.remainingTerms, 240) ? { remainingTerms: sanitizeLine5(obj.remainingTerms, 240) } : {},
    ...sanitizeMultiline5(obj.milestones, 800) ? { milestones: sanitizeMultiline5(obj.milestones, 800) } : {},
    ...sanitizeMultiline5(obj.paymentInstructions, 800) ? { paymentInstructions: sanitizeMultiline5(obj.paymentInstructions, 800) } : {},
    ...sanitizeMultiline5(obj.conditions, 1200) ? { conditions: sanitizeMultiline5(obj.conditions, 1200) } : {}
  };
}
function generateNextQuoteNumber() {
  const db = getDb();
  const year = (/* @__PURE__ */ new Date()).getUTCFullYear();
  db.prepare(
    `INSERT INTO quotation_sequences (year, last_seq)
     VALUES (?, 0)
     ON CONFLICT(year) DO NOTHING`
  ).run(year);
  db.prepare(
    "UPDATE quotation_sequences SET last_seq = last_seq + 1 WHERE year = ?"
  ).run(year);
  const row = db.prepare("SELECT last_seq FROM quotation_sequences WHERE year = ?").get(year);
  const seq = String(row.last_seq).padStart(4, "0");
  return `NLC-QUO-${year}-${seq}`;
}
function expireOutdatedQuotations() {
  const db = getDb();
  const todayIsoDate = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const outdated = db.prepare(
    `SELECT id, quote_number, client_name, client_id, UPPER(status) AS status
       FROM quotations
       WHERE UPPER(status) IN ('SENT', 'VIEWED')
         AND valid_until IS NOT NULL
         AND valid_until != ''
         AND valid_until < ?`
  ).all(todayIsoDate);
  if (outdated.length === 0) return;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const q of outdated) {
      db.prepare(
        "UPDATE quotations SET status = 'EXPIRED', updated_at = ? WHERE id = ?"
      ).run(nowIso, q.id);
      db.prepare(
        `INSERT INTO quotation_status_history
           (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
         VALUES (?, ?, ?, 'EXPIRED', 'Validity date elapsed automatically.', 'system', 'system', ?)`
      ).run(`qsh_${crypto10.randomUUID()}`, q.id, q.status, nowIso);
      createNotification({
        recipientType: "admin",
        type: "quotation_expired",
        title: `Quotation Expired (${q.quote_number})`,
        message: `Quotation for ${q.client_name} passed its validity date.`,
        entityType: "quotation",
        entityId: q.id,
        createdAt: nowIso
      });
      if (q.client_id) {
        createNotification({
          recipientType: "client",
          clientId: q.client_id,
          type: "quotation_expired",
          title: `Quotation Expired (${q.quote_number})`,
          message: `Quotation ${q.quote_number} passed its validity date.`,
          entityType: "quotation",
          entityId: q.id,
          createdAt: nowIso
        });
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    console.log(
      "[quotation-expiry] error:",
      err instanceof Error ? err.message : "unknown"
    );
  }
}
async function resolveQuotationPdfBufferForVersion(params) {
  const db = getDb();
  const q = db.prepare("SELECT * FROM quotations WHERE id = ?").get(params.quotationId);
  if (!q) return null;
  const targetVersion = params.versionNumber && params.versionNumber > 0 ? params.versionNumber : q.current_version;
  const versionRow = db.prepare(
    `SELECT * FROM quotation_versions
       WHERE quotation_id = ? AND version_number = ?`
  ).get(q.id, targetVersion);
  if (!versionRow && targetVersion !== q.current_version) {
    return null;
  }
  const storedName = versionRow?.pdf_stored_name || (targetVersion === q.current_version ? q.pdf_stored_name : null);
  if (storedName) {
    const storedBuf = readStoredQuotationPdfBuffer(storedName);
    if (storedBuf) {
      const origName = versionRow?.pdf_original_name || (targetVersion === q.current_version ? q.pdf_original_name : null) || `${q.quote_number}-v${targetVersion}.pdf`;
      return {
        buffer: storedBuf,
        downloadFileName: sanitizePdfFilename(
          origName,
          `${q.quote_number}-v${targetVersion}.pdf`
        ),
        quoteNumber: q.quote_number,
        versionNumber: targetVersion
      };
    }
  }
  const studio = getStudioContactInfo();
  let snapshot = null;
  if (versionRow?.snapshot_json) {
    try {
      snapshot = JSON.parse(versionRow.snapshot_json);
    } catch {
      snapshot = null;
    }
  }
  const items = db.prepare(
    `SELECT name, description, quantity, unit_price_minor, line_total_minor
       FROM quotation_items
       WHERE quotation_id = ? AND version_number = ?
       ORDER BY sort_order ASC`
  ).all(q.id, targetVersion);
  let paymentTerms = {};
  if (snapshot?.paymentTerms && typeof snapshot.paymentTerms === "object") {
    paymentTerms = snapshot.paymentTerms;
  } else if (q.payment_terms_json) {
    try {
      paymentTerms = JSON.parse(q.payment_terms_json);
    } catch {
      paymentTerms = {};
    }
  }
  const snapItems = Array.isArray(snapshot?.items) ? snapshot.items.map((it) => ({
    name: it.name,
    description: it.description ?? null,
    quantity: it.quantity,
    unit_price_minor: it.unitPriceMinor,
    line_total_minor: it.lineTotalMinor
  })) : items;
  const pdfBuffer = await generateQuotationPdfBuffer({
    quote_number: q.quote_number,
    current_version: targetVersion,
    status: targetVersion === q.current_version ? q.status.toUpperCase() : versionRow?.submitted_at ? "ARCHIVED" : q.status.toUpperCase(),
    created_at: versionRow?.created_at || q.created_at,
    submitted_at: versionRow?.submitted_at || q.submitted_at || q.sent_at,
    valid_until: snapshot?.validUntil ?? q.valid_until,
    client_name: snapshot?.clientName || q.client_name,
    client_company: snapshot?.clientCompany ?? q.client_company,
    client_email: snapshot?.clientEmail || q.client_email,
    client_phone: snapshot?.clientPhone ?? q.client_phone,
    enquiry_reference: q.enquiry_reference,
    title: snapshot?.title || q.title,
    requested_service: snapshot?.requestedService ?? q.requested_service,
    project_description: snapshot?.projectDescription ?? q.project_description,
    scope_summary: snapshot?.scopeSummary || q.scope_summary,
    expected_timeline: snapshot?.expectedTimeline ?? q.expected_timeline,
    estimated_completion_date: snapshot?.estimatedCompletionDate ?? q.estimated_completion_date,
    assumptions: snapshot?.assumptions ?? q.assumptions,
    exclusions: snapshot?.exclusions ?? q.exclusions,
    client_message: versionRow?.client_message || q.client_message,
    currency: snapshot?.currency || q.currency,
    subtotal_minor: typeof snapshot?.subtotalMinor === "number" ? snapshot.subtotalMinor : q.subtotal_minor,
    discount_type: snapshot?.discountType || q.discount_type,
    discount_value: typeof snapshot?.discountValue === "number" ? snapshot.discountValue : q.discount_value,
    discount_amount_minor: typeof snapshot?.discountAmountMinor === "number" ? snapshot.discountAmountMinor : q.discount_amount_minor,
    tax_rate: typeof snapshot?.taxRate === "number" ? snapshot.taxRate : q.tax_rate,
    tax_amount_minor: typeof snapshot?.taxAmountMinor === "number" ? snapshot.taxAmountMinor : q.tax_amount_minor,
    total_amount_minor: typeof snapshot?.totalAmountMinor === "number" ? snapshot.totalAmountMinor : q.total_amount_minor,
    payment_terms: paymentTerms,
    items: snapItems,
    studio
  });
  return {
    buffer: pdfBuffer,
    downloadFileName: `${q.quote_number}-v${targetVersion}.pdf`,
    quoteNumber: q.quote_number,
    versionNumber: targetVersion
  };
}
function buildVersionSnapshot(params) {
  return JSON.stringify({
    ...params.q,
    items: params.items,
    paymentTerms: params.paymentTerms
  });
}
function recordFirstClientViewIfNeeded(params) {
  const db = getDb();
  const q = db.prepare(
    "SELECT id, quote_number, client_name, current_version, UPPER(status) AS status FROM quotations WHERE id = ?"
  ).get(params.quotationId);
  if (!q || q.status !== "SENT") return;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const info = db.prepare(
      `UPDATE quotations
         SET status = 'VIEWED',
             first_viewed_at = COALESCE(first_viewed_at, ?),
             updated_at = ?
         WHERE id = ? AND UPPER(status) = 'SENT'`
    ).run(nowIso, nowIso, q.id);
    if (info.changes > 0) {
      db.prepare(
        `INSERT INTO quotation_responses
           (id, quotation_id, version_number, action, message, actor_identity, ip_address, created_at)
         VALUES (?, ?, ?, 'VIEWED', 'Client opened quotation for review.', ?, ?, ?)`
      ).run(
        `qrs_${crypto10.randomUUID()}`,
        q.id,
        q.current_version,
        params.actorIdentity,
        sanitizeLine5(params.ipAddress, 80),
        nowIso
      );
      db.prepare(
        `INSERT INTO quotation_status_history
           (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
         VALUES (?, ?, 'SENT', 'VIEWED', 'Client viewed quotation.', 'client', ?, ?)`
      ).run(`qsh_${crypto10.randomUUID()}`, q.id, params.actorIdentity, nowIso);
      createNotification({
        recipientType: "admin",
        type: "quotation_viewed",
        title: `Quotation Viewed (${q.quote_number})`,
        message: `${q.client_name} opened quotation v${q.current_version}.`,
        entityType: "quotation",
        entityId: q.id,
        createdAt: nowIso
      });
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
function processClientQuotationAccept(params) {
  const q = params.quotation;
  const upperStatus = q.status.toUpperCase();
  if (upperStatus === "APPROVED") {
    return { errorStatus: 409, error: "This quotation has already been accepted." };
  }
  if (upperStatus !== "SENT" && upperStatus !== "VIEWED") {
    return {
      errorStatus: 409,
      error: `Quotation in status ${upperStatus} cannot be accepted.`
    };
  }
  if (!params.confirmed) {
    return {
      errorStatus: 400,
      error: "Explicit acceptance confirmation is required."
    };
  }
  const note = sanitizeMultiline5(params.noteRaw, 500) || `Accepted quotation v${q.current_version}.`;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const updated = db.prepare(
      `UPDATE quotations
         SET status = 'APPROVED',
             accepted_version = current_version,
             responded_at = ?,
             updated_at = ?
         WHERE id = ? AND UPPER(status) IN ('SENT', 'VIEWED')`
    ).run(nowIso, nowIso, q.id);
    if (updated.changes === 0) {
      db.exec("ROLLBACK");
      return { errorStatus: 409, error: "Quotation was already updated." };
    }
    db.prepare(
      `INSERT INTO quotation_responses
         (id, quotation_id, version_number, action, message, actor_identity, ip_address, created_at)
       VALUES (?, ?, ?, 'APPROVED', ?, ?, ?, ?)`
    ).run(
      `qrs_${crypto10.randomUUID()}`,
      q.id,
      q.current_version,
      note,
      params.actorIdentity,
      sanitizeLine5(params.ipAddress, 80),
      nowIso
    );
    db.prepare(
      `INSERT INTO quotation_status_history
         (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
       VALUES (?, ?, ?, 'APPROVED', ?, 'client', ?, ?)`
    ).run(
      `qsh_${crypto10.randomUUID()}`,
      q.id,
      upperStatus,
      note,
      params.actorIdentity,
      nowIso
    );
    createNotification({
      recipientType: "admin",
      type: "quotation_approved",
      title: `Quotation Accepted (${q.quote_number})`,
      message: `${q.client_name} accepted quotation v${q.current_version}.`,
      entityType: "quotation",
      entityId: q.id,
      createdAt: nowIso
    });
    if (q.enquiry_id) {
      db.prepare(
        "UPDATE enquiries SET status = 'APPROVED', updated_at = ? WHERE id = ?"
      ).run(nowIso, q.enquiry_id);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return {
    status: "APPROVED",
    acceptedVersion: q.current_version,
    respondedAt: nowIso
  };
}
function processClientQuotationRevision(params) {
  const q = params.quotation;
  const upperStatus = q.status.toUpperCase();
  if (upperStatus !== "SENT" && upperStatus !== "VIEWED") {
    return {
      errorStatus: 409,
      error: `Quotation in status ${upperStatus} cannot accept a revision request right now.`
    };
  }
  const message = sanitizeMultiline5(params.messageRaw, 1500);
  if (message.length < 5) {
    return {
      errorStatus: 400,
      error: "Please enter revision details (at least 5 characters)."
    };
  }
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      `UPDATE quotations
       SET status = 'REVISION_REQUESTED',
           responded_at = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(nowIso, nowIso, q.id);
    db.prepare(
      `INSERT INTO quotation_responses
         (id, quotation_id, version_number, action, message, actor_identity, ip_address, created_at)
       VALUES (?, ?, ?, 'REVISION_REQUESTED', ?, ?, ?, ?)`
    ).run(
      `qrs_${crypto10.randomUUID()}`,
      q.id,
      q.current_version,
      message,
      params.actorIdentity,
      sanitizeLine5(params.ipAddress, 80),
      nowIso
    );
    db.prepare(
      `INSERT INTO quotation_status_history
         (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
       VALUES (?, ?, ?, 'REVISION_REQUESTED', ?, 'client', ?, ?)`
    ).run(
      `qsh_${crypto10.randomUUID()}`,
      q.id,
      upperStatus,
      message,
      params.actorIdentity,
      nowIso
    );
    createNotification({
      recipientType: "admin",
      type: "quotation_revision",
      title: `Revision Requested (${q.quote_number})`,
      message: `${q.client_name} requested changes on v${q.current_version}: "${message.slice(0, 110)}"`,
      entityType: "quotation",
      entityId: q.id,
      createdAt: nowIso
    });
    if (q.enquiry_id) {
      db.prepare(
        "UPDATE enquiries SET status = 'IN_DISCUSSION', updated_at = ? WHERE id = ?"
      ).run(nowIso, q.enquiry_id);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return {
    status: "REVISION_REQUESTED",
    respondedAt: nowIso
  };
}
function processClientQuotationReject(params) {
  const q = params.quotation;
  const upperStatus = q.status.toUpperCase();
  if (upperStatus !== "SENT" && upperStatus !== "VIEWED" && upperStatus !== "REVISION_REQUESTED") {
    return {
      errorStatus: 409,
      error: `Quotation in status ${upperStatus} cannot be rejected.`
    };
  }
  const reason = sanitizeMultiline5(params.reasonRaw, 1500);
  if (reason.length < 3) {
    return {
      errorStatus: 400,
      error: "Please provide a brief rejection reason."
    };
  }
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      `UPDATE quotations
       SET status = 'REJECTED',
           responded_at = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(nowIso, nowIso, q.id);
    db.prepare(
      `INSERT INTO quotation_responses
         (id, quotation_id, version_number, action, message, actor_identity, ip_address, created_at)
       VALUES (?, ?, ?, 'REJECTED', ?, ?, ?, ?)`
    ).run(
      `qrs_${crypto10.randomUUID()}`,
      q.id,
      q.current_version,
      reason,
      params.actorIdentity,
      sanitizeLine5(params.ipAddress, 80),
      nowIso
    );
    db.prepare(
      `INSERT INTO quotation_status_history
         (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
       VALUES (?, ?, ?, 'REJECTED', ?, 'client', ?, ?)`
    ).run(
      `qsh_${crypto10.randomUUID()}`,
      q.id,
      upperStatus,
      reason,
      params.actorIdentity,
      nowIso
    );
    createNotification({
      recipientType: "admin",
      type: "quotation_rejected",
      title: `Quotation Rejected (${q.quote_number})`,
      message: `${q.client_name} declined v${q.current_version}: "${reason.slice(0, 110)}"`,
      entityType: "quotation",
      entityId: q.id,
      createdAt: nowIso
    });
    if (q.enquiry_id) {
      db.prepare(
        "UPDATE enquiries SET status = 'REJECTED', updated_at = ? WHERE id = ?"
      ).run(nowIso, q.enquiry_id);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return {
    status: "REJECTED",
    respondedAt: nowIso
  };
}
function createAdminQuotationRouter() {
  const router = Router8();
  router.get("/", (req, res) => {
    expireOutdatedQuotations();
    const db = getDb();
    const q = sanitizeLine5(req.query.q, 120).toLowerCase();
    const status = sanitizeLine5(req.query.status, 40).toUpperCase();
    const enquiryIdFilter = sanitizeLine5(req.query.enquiryId, 80);
    const createdFrom = sanitizeLine5(req.query.createdFrom, 30);
    const createdTo = sanitizeLine5(req.query.createdTo, 30);
    const expiresBefore = sanitizeLine5(req.query.expiresBefore, 30);
    const conditions = [];
    const params = [];
    if (q) {
      conditions.push(
        `(LOWER(quote_number) LIKE ? OR LOWER(client_name) LIKE ? OR LOWER(client_email) LIKE ? OR LOWER(title) LIKE ? OR LOWER(COALESCE(enquiry_reference, '')) LIKE ?)`
      );
      const pat = `%${q}%`;
      params.push(pat, pat, pat, pat, pat);
    }
    if (status && status !== "ALL" && VALID_QUOTATION_STATUS_SET.has(status)) {
      conditions.push("UPPER(status) = ?");
      params.push(status);
    }
    if (enquiryIdFilter) {
      conditions.push("(enquiry_id = ? OR UPPER(enquiry_reference) = UPPER(?))");
      params.push(enquiryIdFilter, enquiryIdFilter);
    }
    if (createdFrom && /^\d{4}-\d{2}-\d{2}$/.test(createdFrom)) {
      conditions.push("created_at >= ?");
      params.push(`${createdFrom}T00:00:00.000Z`);
    }
    if (createdTo && /^\d{4}-\d{2}-\d{2}$/.test(createdTo)) {
      conditions.push("created_at <= ?");
      params.push(`${createdTo}T23:59:59.999Z`);
    }
    if (expiresBefore && /^\d{4}-\d{2}-\d{2}$/.test(expiresBefore)) {
      conditions.push(
        "valid_until IS NOT NULL AND valid_until != '' AND valid_until <= ?"
      );
      params.push(expiresBefore);
    }
    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const quotations = db.prepare(
      `SELECT
           id, quote_number, client_id, enquiry_id, enquiry_reference,
           current_version, client_name, client_company, client_email,
           title, requested_service, currency,
           subtotal_minor, discount_amount_minor, tax_amount_minor, total_amount_minor,
           valid_until, UPPER(status) AS status,
           pdf_mode, pdf_original_name, pdf_size_bytes,
           client_message, submitted_by_email, submitted_at,
           sent_at, first_viewed_at, responded_at, accepted_version,
           created_at, updated_at,
           (SELECT COUNT(*) FROM messages m WHERE m.quotation_id = quotations.id) AS total_messages,
           (SELECT COUNT(*) FROM messages m WHERE m.quotation_id = quotations.id AND m.sender_type = 'client' AND m.read_by_admin = 0) AS unread_client_messages
         FROM quotations
         ${whereSql}
         ORDER BY created_at DESC
         LIMIT 200`
    ).all(...params);
    const stats = db.prepare(
      `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN UPPER(status) = 'DRAFT' THEN 1 ELSE 0 END) AS draft,
           SUM(CASE WHEN UPPER(status) IN ('SENT', 'VIEWED') THEN 1 ELSE 0 END) AS sent,
           SUM(CASE WHEN UPPER(status) IN ('SENT', 'VIEWED') THEN 1 ELSE 0 END) AS pendingClientResponse,
           SUM(CASE WHEN UPPER(status) = 'APPROVED' THEN 1 ELSE 0 END) AS approved,
           SUM(CASE WHEN UPPER(status) = 'REJECTED' THEN 1 ELSE 0 END) AS rejected,
           SUM(CASE WHEN UPPER(status) = 'REVISION_REQUESTED' THEN 1 ELSE 0 END) AS revisionRequested
         FROM quotations`
    ).get();
    res.setHeader("Cache-Control", "no-store");
    res.json({
      maxPdfMb: getMaxQuotationPdfMb(),
      stats: {
        total: stats.total || 0,
        draft: stats.draft || 0,
        sent: stats.sent || 0,
        pendingClientResponse: stats.pendingClientResponse || 0,
        approved: stats.approved || 0,
        rejected: stats.rejected || 0,
        revisionRequested: stats.revisionRequested || 0
      },
      quotations
    });
  });
  router.get(
    "/attachments/:attachmentId",
    (req, res) => {
      serveQuotationAttachmentById({
        res,
        attachmentId: req.params.attachmentId
      });
    }
  );
  router.post("/", (req, res) => {
    const db = getDb();
    const body = req.body ?? {};
    let enquiryId = sanitizeLine5(body.enquiryId, 80) || null;
    let clientId = sanitizeLine5(body.clientId, 80) || null;
    let enquiryRef = sanitizeLine5(body.enquiryReference, 80) || null;
    if (enquiryId) {
      const enq = db.prepare(
        "SELECT id, reference_id, client_id FROM enquiries WHERE id = ? OR reference_id = ?"
      ).get(enquiryId, enquiryId);
      if (!enq) {
        res.status(404).json({ error: "Linked enquiry not found." });
        return;
      }
      enquiryId = enq.id;
      enquiryRef = enq.reference_id;
      if (!clientId && enq.client_id) {
        clientId = enq.client_id;
      }
    }
    const pdfMode = sanitizeLine5(body.pdfMode, 20).toUpperCase() === "UPLOADED" ? "UPLOADED" : "GENERATED";
    const clientName = sanitizeLine5(body.clientName, 120);
    const clientCompany = sanitizeLine5(body.clientCompany, 160) || null;
    const clientEmail = sanitizeLine5(body.clientEmail, 160).toLowerCase();
    const clientPhone = sanitizeLine5(body.clientPhone, 40) || null;
    const title = sanitizeLine5(body.title, 180);
    const requestedService = sanitizeLine5(body.requestedService, 140) || null;
    const projectDescription = sanitizeMultiline5(body.projectDescription, 3e3) || null;
    const rawScopeSummary = sanitizeMultiline5(body.scopeSummary, 4e3);
    const expectedTimeline = sanitizeLine5(body.expectedTimeline, 120) || null;
    const estimatedCompletionDate = sanitizeLine5(body.estimatedCompletionDate, 30) || null;
    const assumptions = sanitizeMultiline5(body.assumptions, 2e3) || null;
    const exclusions = sanitizeMultiline5(body.exclusions, 2e3) || null;
    const validUntil = sanitizeLine5(body.validUntil, 30) || null;
    const clientMessage = sanitizeMultiline5(body.clientMessage, 2e3) || null;
    const internalNotes = sanitizeMultiline5(body.internalNotes, 2e3) || null;
    const rawCurrency = sanitizeLine5(body.currency, 10).toUpperCase() || "INR";
    const currency = ALLOWED_CURRENCIES3.has(rawCurrency) ? rawCurrency : "INR";
    if (clientName.length < 2) {
      res.status(400).json({ error: "Client name is required." });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) {
      res.status(400).json({ error: "Valid client email is required." });
      return;
    }
    if (title.length < 3) {
      res.status(400).json({ error: "Project / quotation title is required." });
      return;
    }
    if (pdfMode === "GENERATED" && rawScopeSummary.length < 10) {
      res.status(400).json({ error: "Project scope summary is required." });
      return;
    }
    if (validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) {
      res.status(400).json({ error: "Valid Until date must use YYYY-MM-DD format." });
      return;
    }
    let uploadedPdfInfo = null;
    if (body.uploadedPdf && typeof body.uploadedPdf === "object") {
      const pdfRes = validateAndSaveQuotationPdfUpload(
        body.uploadedPdf
      );
      if (pdfRes.error || !pdfRes.pdf) {
        res.status(400).json({ error: pdfRes.error || "Invalid PDF upload." });
        return;
      }
      uploadedPdfInfo = pdfRes.pdf;
    } else if (pdfMode === "UPLOADED") {
      res.status(400).json({
        error: "Please upload a valid .pdf quotation file."
      });
      return;
    }
    const pricing = computeQuotationPricing({
      items: body.items,
      discountType: body.discountType,
      discountValue: body.discountValue,
      taxRate: body.taxRate,
      allowEmptyItems: pdfMode === "UPLOADED",
      quotedTotal: body.quotedTotal
    });
    if (pricing.error || !pricing.items) {
      if (uploadedPdfInfo) {
        deleteStoredQuotationPdfIfUnreferenced(db, uploadedPdfInfo.storedName);
      }
      res.status(400).json({ error: pricing.error || "Invalid line items." });
      return;
    }
    const scopeSummary = rawScopeSummary || (uploadedPdfInfo ? `Prepared quotation PDF attached (${uploadedPdfInfo.originalName}).` : "");
    const paymentTerms = parsePaymentTerms(body.paymentTerms);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const quotationId = `quo_${crypto10.randomUUID()}`;
    let quoteNumber = "";
    db.exec("BEGIN IMMEDIATE");
    try {
      if (!clientId) {
        const matchedClient = db.prepare("SELECT id FROM clients WHERE email = ?").get(clientEmail);
        if (matchedClient) {
          clientId = matchedClient.id;
        } else {
          clientId = `cli_${crypto10.randomUUID()}`;
          db.prepare(
            `INSERT INTO clients (id, full_name, email, phone, company, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
          ).run(
            clientId,
            clientName,
            clientEmail,
            clientPhone,
            clientCompany,
            nowIso,
            nowIso
          );
        }
      }
      quoteNumber = generateNextQuoteNumber();
      db.prepare(
        `INSERT INTO quotations (
           id, quote_number, client_id, enquiry_id, enquiry_reference, current_version,
           client_name, client_company, client_email, client_phone,
           title, requested_service, project_description, scope_summary, deliverables_json,
           expected_timeline, estimated_completion_date, assumptions, exclusions,
           amount, currency, timeline,
           subtotal_minor, discount_type, discount_value, discount_amount_minor,
           tax_rate, tax_amount_minor, total_amount_minor,
           payment_terms_json, valid_until, status,
           pdf_mode, pdf_original_name, pdf_stored_name, pdf_mime_type, pdf_size_bytes, pdf_sha256,
           client_message, internal_notes,
           created_by_admin_id, created_at, updated_at
         ) VALUES (
           ?, ?, ?, ?, ?, 1,
           ?, ?, ?, ?,
           ?, ?, ?, ?, ?,
           ?, ?, ?, ?,
           ?, ?, ?,
           ?, ?, ?, ?,
           ?, ?, ?,
           ?, ?, 'DRAFT',
           ?, ?, ?, ?, ?, ?,
           ?, ?,
           ?, ?, ?
         )`
      ).run(
        quotationId,
        quoteNumber,
        clientId,
        enquiryId,
        enquiryRef,
        clientName,
        clientCompany,
        clientEmail,
        clientPhone,
        title,
        requestedService,
        projectDescription,
        scopeSummary,
        JSON.stringify(pricing.items),
        expectedTimeline,
        estimatedCompletionDate,
        assumptions,
        exclusions,
        pricing.totalAmountMinor / 100,
        currency,
        expectedTimeline || "Custom Schedule",
        pricing.subtotalMinor,
        pricing.discountType,
        pricing.discountValue,
        pricing.discountAmountMinor,
        pricing.taxRate,
        pricing.taxAmountMinor,
        pricing.totalAmountMinor,
        JSON.stringify(paymentTerms),
        validUntil,
        pdfMode,
        uploadedPdfInfo?.originalName ?? null,
        uploadedPdfInfo?.storedName ?? null,
        uploadedPdfInfo?.mimeType ?? null,
        uploadedPdfInfo?.sizeBytes ?? null,
        uploadedPdfInfo?.sha256 ?? null,
        clientMessage,
        internalNotes,
        req.admin?.id ? getWritableAdminId(req) : null,
        nowIso,
        nowIso
      );
      for (const item of pricing.items) {
        db.prepare(
          `INSERT INTO quotation_items
             (id, quotation_id, version_number, sort_order, name, description, quantity, unit_price_minor, line_total_minor, created_at)
           VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `qit_${crypto10.randomUUID()}`,
          quotationId,
          item.sortOrder,
          item.name,
          item.description,
          item.quantity,
          item.unitPriceMinor,
          item.lineTotalMinor,
          nowIso
        );
      }
      const snapshotJson = buildVersionSnapshot({
        q: {
          quoteNumber,
          versionNumber: 1,
          pdfMode,
          clientName,
          clientCompany,
          clientEmail,
          clientPhone,
          title,
          requestedService,
          projectDescription,
          scopeSummary,
          expectedTimeline,
          estimatedCompletionDate,
          assumptions,
          exclusions,
          currency,
          subtotalMinor: pricing.subtotalMinor,
          discountType: pricing.discountType,
          discountValue: pricing.discountValue,
          discountAmountMinor: pricing.discountAmountMinor,
          taxRate: pricing.taxRate,
          taxAmountMinor: pricing.taxAmountMinor,
          totalAmountMinor: pricing.totalAmountMinor,
          validUntil
        },
        items: pricing.items,
        paymentTerms
      });
      db.prepare(
        `INSERT INTO quotation_versions
           (id, quotation_id, version_number, snapshot_json, change_summary,
            pdf_mode, pdf_original_name, pdf_stored_name, pdf_mime_type, pdf_size_bytes, pdf_sha256,
            client_message, internal_notes,
            created_by_admin_id, created_by_email, created_at)
         VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `qvr_${crypto10.randomUUID()}`,
        quotationId,
        snapshotJson,
        pdfMode === "UPLOADED" ? `Initial uploaded quotation PDF (${uploadedPdfInfo?.originalName || "quotation.pdf"})` : "Initial draft created",
        pdfMode,
        uploadedPdfInfo?.originalName ?? null,
        uploadedPdfInfo?.storedName ?? null,
        uploadedPdfInfo?.mimeType ?? null,
        uploadedPdfInfo?.sizeBytes ?? null,
        uploadedPdfInfo?.sha256 ?? null,
        clientMessage,
        internalNotes,
        getWritableAdminId(req),
        req.admin?.email ?? null,
        nowIso
      );
      db.prepare(
        `INSERT INTO quotation_status_history
           (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
         VALUES (?, ?, NULL, 'DRAFT', ?, 'admin', ?, ?)`
      ).run(
        `qsh_${crypto10.randomUUID()}`,
        quotationId,
        pdfMode === "UPLOADED" ? `Uploaded quotation PDF draft created (${uploadedPdfInfo?.originalName || "quotation.pdf"}).` : "Initial quotation draft created.",
        req.admin?.email ?? "admin",
        nowIso
      );
      if (enquiryId) {
        db.prepare(
          `UPDATE enquiries
           SET status = CASE WHEN UPPER(status) = 'NEW' OR UPPER(status) = 'REVIEWED' THEN 'QUOTATION_PENDING' ELSE status END,
               updated_at = ?
           WHERE id = ?`
        ).run(nowIso, enquiryId);
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      if (uploadedPdfInfo) {
        deleteStoredQuotationPdfIfUnreferenced(db, uploadedPdfInfo.storedName);
      }
      throw err;
    }
    const created = db.prepare("SELECT * FROM quotations WHERE id = ?").get(quotationId);
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json({ quotation: created });
  });
  router.get("/:id", (req, res) => {
    expireOutdatedQuotations();
    const db = getDb();
    const id = sanitizeLine5(req.params.id, 80);
    const quotation = db.prepare("SELECT * FROM quotations WHERE id = ? OR quote_number = ?").get(id, id);
    if (!quotation) {
      res.status(404).json({ error: "Quotation not found." });
      return;
    }
    const items = db.prepare(
      `SELECT id, version_number, sort_order, name, description, quantity, unit_price_minor, line_total_minor
         FROM quotation_items
         WHERE quotation_id = ? AND version_number = ?
         ORDER BY sort_order ASC`
    ).all(quotation.id, quotation.current_version);
    const versions = db.prepare(
      `SELECT id, version_number, snapshot_json, change_summary,
                pdf_mode, pdf_original_name, pdf_size_bytes, client_message,
                internal_notes, submitted_by_email, submitted_at, created_by_email, created_at
         FROM quotation_versions
         WHERE quotation_id = ?
         ORDER BY version_number DESC`
    ).all(quotation.id);
    const responses = db.prepare(
      `SELECT id, version_number, action, message, actor_identity, created_at
         FROM quotation_responses
         WHERE quotation_id = ?
         ORDER BY created_at DESC`
    ).all(quotation.id);
    const statusHistory = db.prepare(
      `SELECT id, from_status, to_status, note, actor_type, actor_label, created_at
         FROM quotation_status_history
         WHERE quotation_id = ?
         ORDER BY created_at DESC`
    ).all(quotation.id);
    const activeTokenCount = db.prepare(
      `SELECT COUNT(*) AS cnt
           FROM quotation_access_tokens
           WHERE quotation_id = ? AND revoked_at IS NULL AND expires_at > ?`
    ).get(quotation.id, (/* @__PURE__ */ new Date()).toISOString()).cnt;
    const messages = getQuotationDiscussionMessages({
      quotationId: quotation.id,
      viewer: "admin",
      downloadPrefix: "/api/admin/quotations/attachments",
      markAsRead: false
    });
    res.setHeader("Cache-Control", "no-store");
    res.json({
      maxPdfMb: getMaxQuotationPdfMb(),
      quotation,
      items,
      versions,
      responses,
      statusHistory,
      messages,
      hasActiveClientLink: activeTokenCount > 0
    });
  });
  router.post(
    "/:id/upload-pdf",
    (req, res) => {
      const db = getDb();
      const id = sanitizeLine5(req.params.id, 80);
      const existing = db.prepare("SELECT * FROM quotations WHERE id = ?").get(id);
      if (!existing) {
        res.status(404).json({ error: "Quotation not found." });
        return;
      }
      if (existing.status.toUpperCase() !== "DRAFT") {
        res.status(409).json({
          error: "Only DRAFT quotations can replace their PDF directly. Create a new revision to attach an updated PDF."
        });
        return;
      }
      const body = req.body ?? {};
      const pdfRes = validateAndSaveQuotationPdfUpload(body);
      if (pdfRes.error || !pdfRes.pdf) {
        res.status(400).json({ error: pdfRes.error || "Invalid PDF upload." });
        return;
      }
      const previousStored = existing.pdf_stored_name;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          `UPDATE quotations
           SET pdf_mode = 'UPLOADED',
               pdf_original_name = ?,
               pdf_stored_name = ?,
               pdf_mime_type = ?,
               pdf_size_bytes = ?,
               pdf_sha256 = ?,
               updated_at = ?
           WHERE id = ?`
        ).run(
          pdfRes.pdf.originalName,
          pdfRes.pdf.storedName,
          pdfRes.pdf.mimeType,
          pdfRes.pdf.sizeBytes,
          pdfRes.pdf.sha256,
          nowIso,
          existing.id
        );
        db.prepare(
          `UPDATE quotation_versions
           SET pdf_mode = 'UPLOADED',
               pdf_original_name = ?,
               pdf_stored_name = ?,
               pdf_mime_type = ?,
               pdf_size_bytes = ?,
               pdf_sha256 = ?
           WHERE quotation_id = ? AND version_number = ?`
        ).run(
          pdfRes.pdf.originalName,
          pdfRes.pdf.storedName,
          pdfRes.pdf.mimeType,
          pdfRes.pdf.sizeBytes,
          pdfRes.pdf.sha256,
          existing.id,
          existing.current_version
        );
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        deleteStoredQuotationPdfIfUnreferenced(db, pdfRes.pdf.storedName);
        throw err;
      }
      if (previousStored && previousStored !== pdfRes.pdf.storedName) {
        deleteStoredQuotationPdfIfUnreferenced(db, previousStored);
      }
      const updated = db.prepare("SELECT * FROM quotations WHERE id = ?").get(existing.id);
      res.setHeader("Cache-Control", "no-store");
      res.json({ quotation: updated });
    }
  );
  router.delete(
    "/:id/upload-pdf",
    (req, res) => {
      const db = getDb();
      const id = sanitizeLine5(req.params.id, 80);
      const existing = db.prepare("SELECT * FROM quotations WHERE id = ?").get(id);
      if (!existing) {
        res.status(404).json({ error: "Quotation not found." });
        return;
      }
      if (existing.status.toUpperCase() !== "DRAFT") {
        res.status(409).json({
          error: "Only DRAFT quotations can remove their attached PDF."
        });
        return;
      }
      const previousStored = existing.pdf_stored_name;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          `UPDATE quotations
           SET pdf_mode = 'GENERATED',
               pdf_original_name = NULL,
               pdf_stored_name = NULL,
               pdf_mime_type = NULL,
               pdf_size_bytes = NULL,
               pdf_sha256 = NULL,
               updated_at = ?
           WHERE id = ?`
        ).run(nowIso, existing.id);
        db.prepare(
          `UPDATE quotation_versions
           SET pdf_mode = 'GENERATED',
               pdf_original_name = NULL,
               pdf_stored_name = NULL,
               pdf_mime_type = NULL,
               pdf_size_bytes = NULL,
               pdf_sha256 = NULL
           WHERE quotation_id = ? AND version_number = ?`
        ).run(existing.id, existing.current_version);
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      if (previousStored) {
        deleteStoredQuotationPdfIfUnreferenced(db, previousStored);
      }
      const updated = db.prepare("SELECT * FROM quotations WHERE id = ?").get(existing.id);
      res.setHeader("Cache-Control", "no-store");
      res.json({ quotation: updated });
    }
  );
  router.put("/:id", (req, res) => {
    const db = getDb();
    const id = sanitizeLine5(req.params.id, 80);
    const existing = db.prepare("SELECT * FROM quotations WHERE id = ?").get(id);
    if (!existing) {
      res.status(404).json({ error: "Quotation not found." });
      return;
    }
    if (existing.status.toUpperCase() !== "DRAFT") {
      res.status(409).json({
        error: "Sent or finalized quotations cannot be edited directly. Create a new quotation revision to preserve version history."
      });
      return;
    }
    const body = req.body ?? {};
    const pdfMode = body.pdfMode !== void 0 ? sanitizeLine5(body.pdfMode, 20).toUpperCase() === "UPLOADED" ? "UPLOADED" : "GENERATED" : existing.pdf_mode === "UPLOADED" ? "UPLOADED" : "GENERATED";
    const clientName = sanitizeLine5(body.clientName, 120);
    const clientCompany = sanitizeLine5(body.clientCompany, 160) || null;
    const clientEmail = sanitizeLine5(body.clientEmail, 160).toLowerCase();
    const clientPhone = sanitizeLine5(body.clientPhone, 40) || null;
    const title = sanitizeLine5(body.title, 180);
    const requestedService = sanitizeLine5(body.requestedService, 140) || null;
    const projectDescription = sanitizeMultiline5(body.projectDescription, 3e3) || null;
    const rawScopeSummary = sanitizeMultiline5(body.scopeSummary, 4e3);
    const expectedTimeline = sanitizeLine5(body.expectedTimeline, 120) || null;
    const estimatedCompletionDate = sanitizeLine5(body.estimatedCompletionDate, 30) || null;
    const assumptions = sanitizeMultiline5(body.assumptions, 2e3) || null;
    const exclusions = sanitizeMultiline5(body.exclusions, 2e3) || null;
    const validUntil = sanitizeLine5(body.validUntil, 30) || null;
    const clientMessage = body.clientMessage !== void 0 ? sanitizeMultiline5(body.clientMessage, 2e3) || null : existing.client_message;
    const internalNotes = body.internalNotes !== void 0 ? sanitizeMultiline5(body.internalNotes, 2e3) || null : existing.internal_notes;
    const rawCurrency = sanitizeLine5(body.currency, 10).toUpperCase() || "INR";
    const currency = ALLOWED_CURRENCIES3.has(rawCurrency) ? rawCurrency : "INR";
    if (clientName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) {
      res.status(400).json({ error: "Valid client name and email are required." });
      return;
    }
    if (title.length < 3) {
      res.status(400).json({ error: "Project / quotation title is required." });
      return;
    }
    if (pdfMode === "GENERATED" && rawScopeSummary.length < 10) {
      res.status(400).json({ error: "Project scope summary is required." });
      return;
    }
    if (validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) {
      res.status(400).json({ error: "Valid Until date must use YYYY-MM-DD format." });
      return;
    }
    let uploadedPdfInfo = null;
    let shouldClearStoredPdf = pdfMode === "GENERATED";
    if (body.uploadedPdf && typeof body.uploadedPdf === "object") {
      const pdfRes = validateAndSaveQuotationPdfUpload(
        body.uploadedPdf
      );
      if (pdfRes.error || !pdfRes.pdf) {
        res.status(400).json({ error: pdfRes.error || "Invalid PDF upload." });
        return;
      }
      uploadedPdfInfo = pdfRes.pdf;
      shouldClearStoredPdf = false;
    } else if (pdfMode === "UPLOADED" && !existing.pdf_stored_name) {
      res.status(400).json({
        error: "Please upload a valid .pdf quotation file."
      });
      return;
    }
    const pricing = computeQuotationPricing({
      items: body.items,
      discountType: body.discountType,
      discountValue: body.discountValue,
      taxRate: body.taxRate,
      allowEmptyItems: pdfMode === "UPLOADED",
      quotedTotal: body.quotedTotal
    });
    if (pricing.error || !pricing.items) {
      if (uploadedPdfInfo) {
        deleteStoredQuotationPdfIfUnreferenced(db, uploadedPdfInfo.storedName);
      }
      res.status(400).json({ error: pricing.error || "Invalid line items." });
      return;
    }
    const nextPdfOriginalName = uploadedPdfInfo ? uploadedPdfInfo.originalName : shouldClearStoredPdf ? null : existing.pdf_original_name;
    const nextPdfStoredName = uploadedPdfInfo ? uploadedPdfInfo.storedName : shouldClearStoredPdf ? null : existing.pdf_stored_name;
    const nextPdfMimeType = uploadedPdfInfo ? uploadedPdfInfo.mimeType : shouldClearStoredPdf ? null : existing.pdf_mime_type;
    const nextPdfSizeBytes = uploadedPdfInfo ? uploadedPdfInfo.sizeBytes : shouldClearStoredPdf ? null : existing.pdf_size_bytes;
    const nextPdfSha256 = uploadedPdfInfo ? uploadedPdfInfo.sha256 : shouldClearStoredPdf ? null : existing.pdf_sha256;
    const scopeSummary = rawScopeSummary || (nextPdfOriginalName ? `Prepared quotation PDF attached (${nextPdfOriginalName}).` : existing.scope_summary);
    const paymentTerms = parsePaymentTerms(body.paymentTerms);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const previousStored = existing.pdf_stored_name;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        `UPDATE quotations
         SET client_name = ?, client_company = ?, client_email = ?, client_phone = ?,
             title = ?, requested_service = ?, project_description = ?, scope_summary = ?,
             deliverables_json = ?, expected_timeline = ?, estimated_completion_date = ?,
             assumptions = ?, exclusions = ?, amount = ?, currency = ?, timeline = ?,
             subtotal_minor = ?, discount_type = ?, discount_value = ?, discount_amount_minor = ?,
             tax_rate = ?, tax_amount_minor = ?, total_amount_minor = ?,
             payment_terms_json = ?, valid_until = ?,
             pdf_mode = ?, pdf_original_name = ?, pdf_stored_name = ?, pdf_mime_type = ?, pdf_size_bytes = ?, pdf_sha256 = ?,
             client_message = ?, internal_notes = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        clientName,
        clientCompany,
        clientEmail,
        clientPhone,
        title,
        requestedService,
        projectDescription,
        scopeSummary,
        JSON.stringify(pricing.items),
        expectedTimeline,
        estimatedCompletionDate,
        assumptions,
        exclusions,
        pricing.totalAmountMinor / 100,
        currency,
        expectedTimeline || "Custom Schedule",
        pricing.subtotalMinor,
        pricing.discountType,
        pricing.discountValue,
        pricing.discountAmountMinor,
        pricing.taxRate,
        pricing.taxAmountMinor,
        pricing.totalAmountMinor,
        JSON.stringify(paymentTerms),
        validUntil,
        pdfMode,
        nextPdfOriginalName,
        nextPdfStoredName,
        nextPdfMimeType,
        nextPdfSizeBytes,
        nextPdfSha256,
        clientMessage,
        internalNotes,
        nowIso,
        existing.id
      );
      db.prepare(
        "DELETE FROM quotation_items WHERE quotation_id = ? AND version_number = ?"
      ).run(existing.id, existing.current_version);
      for (const item of pricing.items) {
        db.prepare(
          `INSERT INTO quotation_items
             (id, quotation_id, version_number, sort_order, name, description, quantity, unit_price_minor, line_total_minor, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `qit_${crypto10.randomUUID()}`,
          existing.id,
          existing.current_version,
          item.sortOrder,
          item.name,
          item.description,
          item.quantity,
          item.unitPriceMinor,
          item.lineTotalMinor,
          nowIso
        );
      }
      const snapshotJson = buildVersionSnapshot({
        q: {
          quoteNumber: existing.quote_number,
          versionNumber: existing.current_version,
          pdfMode,
          clientName,
          clientCompany,
          clientEmail,
          clientPhone,
          title,
          requestedService,
          projectDescription,
          scopeSummary,
          expectedTimeline,
          estimatedCompletionDate,
          assumptions,
          exclusions,
          currency,
          subtotalMinor: pricing.subtotalMinor,
          discountType: pricing.discountType,
          discountValue: pricing.discountValue,
          discountAmountMinor: pricing.discountAmountMinor,
          taxRate: pricing.taxRate,
          taxAmountMinor: pricing.taxAmountMinor,
          totalAmountMinor: pricing.totalAmountMinor,
          validUntil
        },
        items: pricing.items,
        paymentTerms
      });
      db.prepare(
        `UPDATE quotation_versions
         SET snapshot_json = ?,
             pdf_mode = ?,
             pdf_original_name = ?,
             pdf_stored_name = ?,
             pdf_mime_type = ?,
             pdf_size_bytes = ?,
             pdf_sha256 = ?,
             client_message = ?,
             internal_notes = ?,
             created_by_admin_id = ?,
             created_by_email = ?
         WHERE quotation_id = ? AND version_number = ?`
      ).run(
        snapshotJson,
        pdfMode,
        nextPdfOriginalName,
        nextPdfStoredName,
        nextPdfMimeType,
        nextPdfSizeBytes,
        nextPdfSha256,
        clientMessage,
        internalNotes,
        getWritableAdminId(req),
        req.admin?.email ?? null,
        existing.id,
        existing.current_version
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      if (uploadedPdfInfo) {
        deleteStoredQuotationPdfIfUnreferenced(db, uploadedPdfInfo.storedName);
      }
      throw err;
    }
    if (previousStored && previousStored !== nextPdfStoredName) {
      deleteStoredQuotationPdfIfUnreferenced(db, previousStored);
    }
    const updated = db.prepare("SELECT * FROM quotations WHERE id = ?").get(existing.id);
    res.setHeader("Cache-Control", "no-store");
    res.json({ quotation: updated });
  });
  router.post(
    "/:id/revisions",
    (req, res) => {
      const db = getDb();
      const id = sanitizeLine5(req.params.id, 80);
      const existing = db.prepare("SELECT * FROM quotations WHERE id = ?").get(id);
      if (!existing) {
        res.status(404).json({ error: "Quotation not found." });
        return;
      }
      const currentStatus = existing.status.toUpperCase();
      if (currentStatus === "APPROVED" || currentStatus === "CANCELLED") {
        res.status(409).json({
          error: `Cannot create a revision from an ${currentStatus} quotation.`
        });
        return;
      }
      if (currentStatus === "DRAFT") {
        res.status(409).json({
          error: "Current version is still a DRAFT and can be edited directly."
        });
        return;
      }
      const body = req.body ?? {};
      const pdfMode = body.pdfMode !== void 0 ? sanitizeLine5(body.pdfMode, 20).toUpperCase() === "UPLOADED" ? "UPLOADED" : "GENERATED" : existing.pdf_mode === "UPLOADED" ? "UPLOADED" : "GENERATED";
      const changeSummary = sanitizeLine5(body.changeSummary, 240) || `Revision v${existing.current_version + 1} prepared by studio`;
      const existingItems = db.prepare(
        `SELECT name, description, quantity, unit_price_minor
           FROM quotation_items
           WHERE quotation_id = ? AND version_number = ?
           ORDER BY sort_order ASC`
      ).all(existing.id, existing.current_version);
      const itemsSource = Array.isArray(body.items) ? body.items : existingItems.map((it) => ({
        name: it.name,
        description: it.description,
        quantity: it.quantity,
        unitPrice: it.unit_price_minor / 100
      }));
      let uploadedPdfInfo = null;
      if (body.uploadedPdf && typeof body.uploadedPdf === "object") {
        const pdfRes = validateAndSaveQuotationPdfUpload(
          body.uploadedPdf
        );
        if (pdfRes.error || !pdfRes.pdf) {
          res.status(400).json({ error: pdfRes.error || "Invalid PDF upload." });
          return;
        }
        uploadedPdfInfo = pdfRes.pdf;
      }
      const pricing = computeQuotationPricing({
        items: itemsSource,
        discountType: body.discountType ?? existing.discount_type,
        discountValue: body.discountValue ?? existing.discount_value,
        taxRate: body.taxRate ?? existing.tax_rate,
        allowEmptyItems: pdfMode === "UPLOADED",
        quotedTotal: body.quotedTotal !== void 0 ? body.quotedTotal : existing.total_amount_minor / 100
      });
      if (pricing.error || !pricing.items) {
        if (uploadedPdfInfo) {
          deleteStoredQuotationPdfIfUnreferenced(db, uploadedPdfInfo.storedName);
        }
        res.status(400).json({ error: pricing.error || "Invalid line items." });
        return;
      }
      const clientName = sanitizeLine5(body.clientName, 120) || existing.client_name;
      const clientCompany = body.clientCompany !== void 0 ? sanitizeLine5(body.clientCompany, 160) || null : existing.client_company;
      const clientEmail = sanitizeLine5(body.clientEmail, 160).toLowerCase() || existing.client_email;
      const clientPhone = body.clientPhone !== void 0 ? sanitizeLine5(body.clientPhone, 40) || null : existing.client_phone;
      const title = sanitizeLine5(body.title, 180) || existing.title;
      const requestedService = body.requestedService !== void 0 ? sanitizeLine5(body.requestedService, 140) || null : existing.requested_service;
      const projectDescription = body.projectDescription !== void 0 ? sanitizeMultiline5(body.projectDescription, 3e3) || null : existing.project_description;
      const scopeSummary = sanitizeMultiline5(body.scopeSummary, 4e3) || (uploadedPdfInfo ? `Revised quotation PDF attached (${uploadedPdfInfo.originalName}).` : existing.scope_summary);
      const expectedTimeline = body.expectedTimeline !== void 0 ? sanitizeLine5(body.expectedTimeline, 120) || null : existing.expected_timeline;
      const estimatedCompletionDate = body.estimatedCompletionDate !== void 0 ? sanitizeLine5(body.estimatedCompletionDate, 30) || null : existing.estimated_completion_date;
      const assumptions = body.assumptions !== void 0 ? sanitizeMultiline5(body.assumptions, 2e3) || null : existing.assumptions;
      const exclusions = body.exclusions !== void 0 ? sanitizeMultiline5(body.exclusions, 2e3) || null : existing.exclusions;
      const validUntil = body.validUntil !== void 0 ? sanitizeLine5(body.validUntil, 30) || null : existing.valid_until;
      const clientMessage = body.clientMessage !== void 0 ? sanitizeMultiline5(body.clientMessage, 2e3) || null : null;
      const internalNotes = body.internalNotes !== void 0 ? sanitizeMultiline5(body.internalNotes, 2e3) || null : existing.internal_notes;
      const rawCurrency = sanitizeLine5(body.currency, 10).toUpperCase() || existing.currency;
      const currency = ALLOWED_CURRENCIES3.has(rawCurrency) ? rawCurrency : existing.currency;
      let existingPaymentTerms = {};
      if (existing.payment_terms_json) {
        try {
          existingPaymentTerms = JSON.parse(
            existing.payment_terms_json
          );
        } catch {
          existingPaymentTerms = {};
        }
      }
      const paymentTerms = body.paymentTerms !== void 0 ? parsePaymentTerms(body.paymentTerms) : existingPaymentTerms;
      const nextVersion = existing.current_version + 1;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const nextPdfOriginalName = uploadedPdfInfo ? uploadedPdfInfo.originalName : null;
      const nextPdfStoredName = uploadedPdfInfo ? uploadedPdfInfo.storedName : null;
      const nextPdfMimeType = uploadedPdfInfo ? uploadedPdfInfo.mimeType : null;
      const nextPdfSizeBytes = uploadedPdfInfo ? uploadedPdfInfo.sizeBytes : null;
      const nextPdfSha256 = uploadedPdfInfo ? uploadedPdfInfo.sha256 : null;
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          `UPDATE quotation_access_tokens
           SET revoked_at = ?
           WHERE quotation_id = ? AND revoked_at IS NULL`
        ).run(nowIso, existing.id);
        db.prepare(
          `UPDATE quotations
           SET current_version = ?,
               client_name = ?, client_company = ?, client_email = ?, client_phone = ?,
               title = ?, requested_service = ?, project_description = ?, scope_summary = ?,
               deliverables_json = ?, expected_timeline = ?, estimated_completion_date = ?,
               assumptions = ?, exclusions = ?, amount = ?, currency = ?, timeline = ?,
               subtotal_minor = ?, discount_type = ?, discount_value = ?, discount_amount_minor = ?,
               tax_rate = ?, tax_amount_minor = ?, total_amount_minor = ?,
               payment_terms_json = ?, valid_until = ?, status = 'DRAFT',
               pdf_mode = ?, pdf_original_name = ?, pdf_stored_name = ?, pdf_mime_type = ?, pdf_size_bytes = ?, pdf_sha256 = ?,
               client_message = ?, internal_notes = ?,
               submitted_by_admin_id = NULL, submitted_by_email = NULL, submitted_at = NULL,
               updated_at = ?
           WHERE id = ?`
        ).run(
          nextVersion,
          clientName,
          clientCompany,
          clientEmail,
          clientPhone,
          title,
          requestedService,
          projectDescription,
          scopeSummary,
          JSON.stringify(pricing.items),
          expectedTimeline,
          estimatedCompletionDate,
          assumptions,
          exclusions,
          pricing.totalAmountMinor / 100,
          currency,
          expectedTimeline || "Custom Schedule",
          pricing.subtotalMinor,
          pricing.discountType,
          pricing.discountValue,
          pricing.discountAmountMinor,
          pricing.taxRate,
          pricing.taxAmountMinor,
          pricing.totalAmountMinor,
          JSON.stringify(paymentTerms),
          validUntil,
          pdfMode,
          nextPdfOriginalName,
          nextPdfStoredName,
          nextPdfMimeType,
          nextPdfSizeBytes,
          nextPdfSha256,
          clientMessage,
          internalNotes,
          nowIso,
          existing.id
        );
        for (const item of pricing.items) {
          db.prepare(
            `INSERT INTO quotation_items
               (id, quotation_id, version_number, sort_order, name, description, quantity, unit_price_minor, line_total_minor, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            `qit_${crypto10.randomUUID()}`,
            existing.id,
            nextVersion,
            item.sortOrder,
            item.name,
            item.description,
            item.quantity,
            item.unitPriceMinor,
            item.lineTotalMinor,
            nowIso
          );
        }
        const snapshotJson = buildVersionSnapshot({
          q: {
            quoteNumber: existing.quote_number,
            versionNumber: nextVersion,
            pdfMode,
            clientName,
            clientCompany,
            clientEmail,
            clientPhone,
            title,
            requestedService,
            projectDescription,
            scopeSummary,
            expectedTimeline,
            estimatedCompletionDate,
            assumptions,
            exclusions,
            currency,
            subtotalMinor: pricing.subtotalMinor,
            discountType: pricing.discountType,
            discountValue: pricing.discountValue,
            discountAmountMinor: pricing.discountAmountMinor,
            taxRate: pricing.taxRate,
            taxAmountMinor: pricing.taxAmountMinor,
            totalAmountMinor: pricing.totalAmountMinor,
            validUntil
          },
          items: pricing.items,
          paymentTerms
        });
        db.prepare(
          `INSERT INTO quotation_versions
             (id, quotation_id, version_number, snapshot_json, change_summary,
              pdf_mode, pdf_original_name, pdf_stored_name, pdf_mime_type, pdf_size_bytes, pdf_sha256,
              client_message, internal_notes,
              created_by_admin_id, created_by_email, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `qvr_${crypto10.randomUUID()}`,
          existing.id,
          nextVersion,
          snapshotJson,
          changeSummary,
          pdfMode,
          nextPdfOriginalName,
          nextPdfStoredName,
          nextPdfMimeType,
          nextPdfSizeBytes,
          nextPdfSha256,
          clientMessage,
          internalNotes,
          getWritableAdminId(req),
          req.admin?.email ?? null,
          nowIso
        );
        db.prepare(
          `INSERT INTO quotation_status_history
             (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
           VALUES (?, ?, ?, 'DRAFT', ?, 'admin', ?, ?)`
        ).run(
          `qsh_${crypto10.randomUUID()}`,
          existing.id,
          currentStatus,
          `Created revision v${nextVersion}: ${changeSummary}`,
          req.admin?.email ?? "admin",
          nowIso
        );
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        if (uploadedPdfInfo) {
          deleteStoredQuotationPdfIfUnreferenced(db, uploadedPdfInfo.storedName);
        }
        throw err;
      }
      const updated = db.prepare("SELECT * FROM quotations WHERE id = ?").get(existing.id);
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({ quotation: updated });
    }
  );
  const handleSubmitQuotation = async (req, res) => {
    const db = getDb();
    const id = sanitizeLine5(req.params.id, 80);
    const body = req.body ?? {};
    const existing = db.prepare("SELECT * FROM quotations WHERE id = ?").get(id);
    if (!existing) {
      res.status(404).json({ error: "Quotation not found." });
      return;
    }
    const currentStatus = existing.status.toUpperCase();
    if (currentStatus === "APPROVED" || currentStatus === "CANCELLED" || currentStatus === "REJECTED") {
      res.status(409).json({
        error: `Cannot submit a quotation with status ${currentStatus}. Create a new revision first.`
      });
      return;
    }
    const clientMessage = body.clientMessage !== void 0 ? sanitizeMultiline5(body.clientMessage, 2e3) || null : existing.client_message;
    const internalNotes = body.internalNotes !== void 0 ? sanitizeMultiline5(body.internalNotes, 2e3) || null : existing.internal_notes;
    const pdfMode = existing.pdf_mode === "UPLOADED" ? "UPLOADED" : "GENERATED";
    if (pdfMode === "UPLOADED") {
      const existingFile = readStoredQuotationPdfBuffer(
        existing.pdf_stored_name
      );
      if (!existingFile) {
        res.status(400).json({
          error: "Uploaded quotation PDF file is missing for this draft. Please upload a valid .pdf before submitting."
        });
        return;
      }
    }
    const nowDate = /* @__PURE__ */ new Date();
    const nowIso = nowDate.toISOString();
    const defaultExpiry = new Date(
      nowDate.getTime() + 14 * 24 * 60 * 60 * 1e3
    );
    let expiresAtIso = defaultExpiry.toISOString();
    if (existing.valid_until && /^\d{4}-\d{2}-\d{2}$/.test(existing.valid_until)) {
      const endOfValidDay = /* @__PURE__ */ new Date(`${existing.valid_until}T23:59:59.999Z`);
      if (endOfValidDay.getTime() <= nowDate.getTime()) {
        res.status(400).json({
          error: "Valid Until date is in the past. Please update the validity date before submitting."
        });
        return;
      }
      expiresAtIso = endOfValidDay.toISOString();
    }
    let pinnedPdfInfo = null;
    if (pdfMode === "GENERATED" && !existing.pdf_stored_name) {
      const studio = getStudioContactInfo();
      const items = db.prepare(
        `SELECT name, description, quantity, unit_price_minor, line_total_minor
           FROM quotation_items
           WHERE quotation_id = ? AND version_number = ?
           ORDER BY sort_order ASC`
      ).all(existing.id, existing.current_version);
      let paymentTerms = {};
      if (existing.payment_terms_json) {
        try {
          paymentTerms = JSON.parse(
            existing.payment_terms_json
          );
        } catch {
          paymentTerms = {};
        }
      }
      const generatedBuf = await generateQuotationPdfBuffer({
        quote_number: existing.quote_number,
        current_version: existing.current_version,
        status: "SENT",
        created_at: existing.created_at,
        submitted_at: nowIso,
        valid_until: existing.valid_until,
        client_name: existing.client_name,
        client_company: existing.client_company,
        client_email: existing.client_email,
        client_phone: existing.client_phone,
        enquiry_reference: existing.enquiry_reference,
        title: existing.title,
        requested_service: existing.requested_service,
        project_description: existing.project_description,
        scope_summary: existing.scope_summary,
        expected_timeline: existing.expected_timeline,
        estimated_completion_date: existing.estimated_completion_date,
        assumptions: existing.assumptions,
        exclusions: existing.exclusions,
        client_message: clientMessage,
        currency: existing.currency,
        subtotal_minor: existing.subtotal_minor,
        discount_type: existing.discount_type,
        discount_value: existing.discount_value,
        discount_amount_minor: existing.discount_amount_minor,
        tax_rate: existing.tax_rate,
        tax_amount_minor: existing.tax_amount_minor,
        total_amount_minor: existing.total_amount_minor,
        payment_terms: paymentTerms,
        items,
        studio
      });
      pinnedPdfInfo = saveGeneratedQuotationPdfBuffer({
        buffer: generatedBuf,
        quoteNumber: existing.quote_number,
        versionNumber: existing.current_version
      });
    }
    const rawToken = crypto10.randomBytes(32).toString("base64url");
    const tokenHash = crypto10.createHash("sha256").update(rawToken).digest("hex");
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        `UPDATE quotation_access_tokens
         SET revoked_at = ?
         WHERE quotation_id = ? AND revoked_at IS NULL`
      ).run(nowIso, existing.id);
      db.prepare(
        `INSERT INTO quotation_access_tokens
           (id, quotation_id, client_id, token_hash, expires_at, revoked_at, last_used_at, created_by_admin_id, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?)`
      ).run(
        `qtk_${crypto10.randomUUID()}`,
        existing.id,
        existing.client_id,
        tokenHash,
        expiresAtIso,
        getWritableAdminId(req),
        nowIso
      );
      db.prepare(
        `UPDATE quotations
         SET status = 'SENT',
             sent_at = COALESCE(sent_at, ?),
             submitted_at = ?,
             submitted_by_admin_id = ?,
             submitted_by_email = ?,
             client_message = ?,
             internal_notes = ?,
             pdf_original_name = COALESCE(?, pdf_original_name),
             pdf_stored_name = COALESCE(?, pdf_stored_name),
             pdf_mime_type = COALESCE(?, pdf_mime_type),
             pdf_size_bytes = COALESCE(?, pdf_size_bytes),
             pdf_sha256 = COALESCE(?, pdf_sha256),
             updated_at = ?
         WHERE id = ?`
      ).run(
        nowIso,
        nowIso,
        getWritableAdminId(req),
        req.admin?.email ?? null,
        clientMessage,
        internalNotes,
        pinnedPdfInfo?.originalName ?? null,
        pinnedPdfInfo?.storedName ?? null,
        pinnedPdfInfo?.mimeType ?? null,
        pinnedPdfInfo?.sizeBytes ?? null,
        pinnedPdfInfo?.sha256 ?? null,
        nowIso,
        existing.id
      );
      db.prepare(
        `UPDATE quotation_versions
         SET submitted_at = ?,
             submitted_by_admin_id = ?,
             submitted_by_email = ?,
             client_message = ?,
             internal_notes = ?,
             pdf_original_name = COALESCE(?, pdf_original_name),
             pdf_stored_name = COALESCE(?, pdf_stored_name),
             pdf_mime_type = COALESCE(?, pdf_mime_type),
             pdf_size_bytes = COALESCE(?, pdf_size_bytes),
             pdf_sha256 = COALESCE(?, pdf_sha256)
         WHERE quotation_id = ? AND version_number = ?`
      ).run(
        nowIso,
        getWritableAdminId(req),
        req.admin?.email ?? null,
        clientMessage,
        internalNotes,
        pinnedPdfInfo?.originalName ?? null,
        pinnedPdfInfo?.storedName ?? null,
        pinnedPdfInfo?.mimeType ?? null,
        pinnedPdfInfo?.sizeBytes ?? null,
        pinnedPdfInfo?.sha256 ?? null,
        existing.id,
        existing.current_version
      );
      db.prepare(
        `INSERT INTO quotation_status_history
           (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
         VALUES (?, ?, ?, 'SENT', ?, 'admin', ?, ?)`
      ).run(
        `qsh_${crypto10.randomUUID()}`,
        existing.id,
        currentStatus,
        `Quotation v${existing.current_version} (${pdfMode}) submitted to Client Portal for ${existing.client_email}.`,
        req.admin?.email ?? "admin",
        nowIso
      );
      createNotification({
        recipientType: "admin",
        type: "quotation_sent",
        title: `Quotation Submitted (${existing.quote_number})`,
        message: `Quotation v${existing.current_version} for ${existing.client_name} is now live in the Client Portal.`,
        entityType: "quotation",
        entityId: existing.id,
        createdAt: nowIso
      });
      if (existing.client_id) {
        const isRevision = existing.current_version > 1;
        createNotification({
          recipientType: "client",
          clientId: existing.client_id,
          type: isRevision ? "quotation_revised" : "new_quotation_submitted",
          title: isRevision ? `Updated Quotation Ready (${existing.quote_number} v${existing.current_version})` : `New Quotation Received (${existing.quote_number})`,
          message: clientMessage ? clientMessage.slice(0, 140) : `${existing.title} is ready to view and download in My Quotations.`,
          entityType: "quotation",
          entityId: existing.id,
          createdAt: nowIso
        });
      }
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        `aud_${crypto10.randomUUID()}`,
        getWritableAdminId(req),
        existing.current_version > 1 ? "quotation.revision_submitted" : "quotation.submitted",
        sanitizeLine5(req.ip || "", 80),
        JSON.stringify({
          quotationId: existing.id,
          quoteNumber: existing.quote_number,
          version: existing.current_version,
          pdfMode
        }),
        nowIso
      );
      if (existing.enquiry_id) {
        db.prepare(
          "UPDATE enquiries SET status = 'QUOTATION_SENT', updated_at = ? WHERE id = ?"
        ).run(nowIso, existing.enquiry_id);
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      if (pinnedPdfInfo) {
        deleteStoredQuotationPdfIfUnreferenced(db, pinnedPdfInfo.storedName);
      }
      throw err;
    }
    const portalUrl = `${resolvePublicBaseUrl(req)}/client-portal?section=quotations`;
    const accessPath = `/quotation/${rawToken}`;
    let emailResult = {
      sent: false,
      reason: "Email delivery skipped by administrator option."
    };
    if (body.sendEmail !== false) {
      emailResult = await sendQuotationEmail({
        recipientEmail: existing.client_email,
        clientName: existing.client_name,
        quoteNumber: existing.quote_number,
        versionNumber: existing.current_version,
        projectTitle: existing.title,
        formattedTotal: existing.total_amount_minor > 0 ? formatCurrencyMinor(existing.total_amount_minor, existing.currency) : "See attached Quotation PDF",
        validUntil: existing.valid_until,
        accessUrl: portalUrl,
        clientMessage
      });
    }
    const updated = db.prepare("SELECT * FROM quotations WHERE id = ?").get(existing.id);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      quotation: updated,
      accessPath,
      accessUrl: `${resolvePublicBaseUrl(req)}${accessPath}`,
      portalUrl,
      expiresAt: expiresAtIso,
      emailSent: emailResult.sent,
      emailNote: emailResult.reason || null
    });
  };
  router.post("/:id/submit", handleSubmitQuotation);
  router.post("/:id/send", handleSubmitQuotation);
  router.post("/:id/cancel", (req, res) => {
    const db = getDb();
    const id = sanitizeLine5(req.params.id, 80);
    const reason = sanitizeLine5((req.body ?? {}).reason, 240) || "Cancelled by studio";
    const existing = db.prepare(
      "SELECT id, quote_number, UPPER(status) AS status FROM quotations WHERE id = ?"
    ).get(id);
    if (!existing) {
      res.status(404).json({ error: "Quotation not found." });
      return;
    }
    if (existing.status === "APPROVED") {
      res.status(409).json({ error: "Approved quotations cannot be cancelled." });
      return;
    }
    if (existing.status === "CANCELLED") {
      res.status(409).json({ error: "Quotation is already cancelled." });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        "UPDATE quotations SET status = 'CANCELLED', updated_at = ? WHERE id = ?"
      ).run(nowIso, existing.id);
      db.prepare(
        `UPDATE quotation_access_tokens
         SET revoked_at = ?
         WHERE quotation_id = ? AND revoked_at IS NULL`
      ).run(nowIso, existing.id);
      db.prepare(
        `INSERT INTO quotation_status_history
           (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
         VALUES (?, ?, ?, 'CANCELLED', ?, 'admin', ?, ?)`
      ).run(
        `qsh_${crypto10.randomUUID()}`,
        existing.id,
        existing.status,
        reason,
        req.admin?.email ?? "admin",
        nowIso
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, status: "CANCELLED" });
  });
  router.delete("/:id", (req, res) => {
    const db = getDb();
    const id = sanitizeLine5(req.params.id, 80);
    const existing = db.prepare(
      "SELECT id, quote_number, UPPER(status) AS status, pdf_stored_name FROM quotations WHERE id = ?"
    ).get(id);
    if (!existing) {
      res.status(404).json({ error: "Quotation not found." });
      return;
    }
    if (existing.status !== "DRAFT" && existing.status !== "CANCELLED") {
      res.status(409).json({
        error: "Only DRAFT or CANCELLED quotations can be deleted. Cancel an active quotation first before removing it."
      });
      return;
    }
    const linkedProject = db.prepare("SELECT id FROM projects WHERE quotation_id = ? LIMIT 1").get(existing.id);
    if (linkedProject) {
      res.status(409).json({
        error: "This quotation is linked to a project and cannot be deleted."
      });
      return;
    }
    const linkedInvoice = db.prepare("SELECT id FROM project_invoices WHERE quotation_id = ? LIMIT 1").get(existing.id);
    if (linkedInvoice) {
      res.status(409).json({
        error: "This quotation is linked to an invoice and cannot be deleted."
      });
      return;
    }
    const versionFiles = db.prepare(
      "SELECT DISTINCT pdf_stored_name FROM quotation_versions WHERE quotation_id = ? AND pdf_stored_name IS NOT NULL"
    ).all(existing.id);
    const storedToClean = /* @__PURE__ */ new Set();
    if (existing.pdf_stored_name) storedToClean.add(existing.pdf_stored_name);
    for (const vf of versionFiles) {
      if (vf.pdf_stored_name) storedToClean.add(vf.pdf_stored_name);
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("DELETE FROM quotations WHERE id = ?").run(existing.id);
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'quotation.deleted', ?, ?, ?)`
      ).run(
        `aud_${crypto10.randomUUID()}`,
        getWritableAdminId(req),
        sanitizeLine5(req.ip || "", 80),
        JSON.stringify({
          quotationId: existing.id,
          quoteNumber: existing.quote_number
        }),
        nowIso
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    for (const storedName of storedToClean) {
      deleteStoredQuotationPdfIfUnreferenced(db, storedName);
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, deletedId: existing.id });
  });
  router.get(
    "/:id/pdf",
    async (req, res) => {
      const id = sanitizeLine5(req.params.id, 80);
      const rawVersion = Number(req.query.version);
      const versionNumber = Number.isInteger(rawVersion) && rawVersion > 0 ? rawVersion : void 0;
      const disposition = sanitizeLine5(req.query.disposition, 20).toLowerCase() === "inline" ? "inline" : "attachment";
      const resolved = await resolveQuotationPdfBufferForVersion({
        quotationId: id,
        versionNumber
      });
      if (!resolved) {
        res.status(404).json({ error: "Quotation PDF not found." });
        return;
      }
      sendQuotationPdfResponse(res, {
        buffer: resolved.buffer,
        downloadFileName: resolved.downloadFileName,
        disposition
      });
    }
  );
  router.get(
    "/:id/messages",
    (req, res) => {
      const db = getDb();
      const id = sanitizeLine5(req.params.id, 80);
      const quotation = db.prepare("SELECT id, quote_number, title FROM quotations WHERE id = ?").get(id);
      if (!quotation) {
        res.status(404).json({ error: "Quotation not found." });
        return;
      }
      const messages = getQuotationDiscussionMessages({
        quotationId: quotation.id,
        viewer: "admin",
        downloadPrefix: "/api/admin/quotations/attachments",
        markAsRead: true
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({ quotation, messages });
    }
  );
  router.post(
    "/:id/messages",
    (req, res) => {
      const id = sanitizeLine5(req.params.id, 80);
      const body = req.body ?? {};
      const result = createQuotationDiscussionMessage({
        quotationId: id,
        senderType: "admin",
        senderAccountId: req.admin?.id ?? null,
        senderLabel: req.admin?.fullName || "Nexora Labs Studio",
        bodyText: body.body,
        attachment: body.attachment,
        downloadPrefix: "/api/admin/quotations/attachments",
        portalOrigin: resolvePublicBaseUrl(req)
      });
      if (result.error) {
        res.status(result.statusCode || 400).json({ error: result.error });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({ message: result.message });
    }
  );
  return router;
}
function resolveAuthorizedClientToken(rawToken) {
  if (!rawToken || rawToken.length < 16 || rawToken.length > 256) {
    return { errorStatus: 404, error: "Quotation link is invalid." };
  }
  const db = getDb();
  const tokenHash = crypto10.createHash("sha256").update(rawToken).digest("hex");
  const tokenRow = db.prepare(
    `SELECT id, quotation_id, expires_at, revoked_at
       FROM quotation_access_tokens
       WHERE token_hash = ?`
  ).get(tokenHash);
  if (!tokenRow) {
    return { errorStatus: 404, error: "Quotation link was not found." };
  }
  if (tokenRow.revoked_at) {
    return {
      errorStatus: 410,
      error: "This quotation link is no longer active."
    };
  }
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  if (tokenRow.expires_at <= nowIso) {
    return { errorStatus: 410, error: "This quotation link has expired." };
  }
  expireOutdatedQuotations();
  const quotation = db.prepare("SELECT * FROM quotations WHERE id = ?").get(tokenRow.quotation_id);
  if (!quotation) {
    return { errorStatus: 404, error: "Quotation was not found." };
  }
  const upperStatus = quotation.status.toUpperCase();
  if (upperStatus === "CANCELLED") {
    return {
      errorStatus: 410,
      error: "This quotation has been cancelled by the studio."
    };
  }
  if (upperStatus === "EXPIRED") {
    return {
      errorStatus: 410,
      error: "This quotation has expired."
    };
  }
  return { tokenRow, quotation };
}
function createClientQuotationRouter() {
  const router = Router8();
  router.get("/:token", (req, res) => {
    const rawToken = sanitizeLine5(req.params.token, 256);
    const resolved = resolveAuthorizedClientToken(rawToken);
    if (!resolved.quotation || !resolved.tokenRow) {
      res.status(resolved.errorStatus || 404).json({ error: resolved.error || "Quotation unavailable." });
      return;
    }
    const db = getDb();
    const q = resolved.quotation;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(
      "UPDATE quotation_access_tokens SET last_used_at = ? WHERE id = ?"
    ).run(nowIso, resolved.tokenRow.id);
    recordFirstClientViewIfNeeded({
      quotationId: q.id,
      actorIdentity: q.client_email,
      ipAddress: sanitizeLine5(req.ip || "", 80)
    });
    const fresh = db.prepare("SELECT * FROM quotations WHERE id = ?").get(q.id);
    const items = db.prepare(
      `SELECT sort_order, name, description, quantity, unit_price_minor, line_total_minor
         FROM quotation_items
         WHERE quotation_id = ? AND version_number = ?
         ORDER BY sort_order ASC`
    ).all(fresh.id, fresh.current_version);
    const responses = db.prepare(
      `SELECT version_number, action, message, created_at
         FROM quotation_responses
         WHERE quotation_id = ? AND action != 'VIEWED'
         ORDER BY created_at DESC`
    ).all(fresh.id);
    let paymentTerms = {};
    if (fresh.payment_terms_json) {
      try {
        paymentTerms = JSON.parse(fresh.payment_terms_json);
      } catch {
        paymentTerms = {};
      }
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({
      quotation: {
        quoteNumber: fresh.quote_number,
        version: fresh.current_version,
        status: fresh.status.toUpperCase(),
        pdfMode: fresh.pdf_mode,
        pdfOriginalName: fresh.pdf_original_name,
        pdfSizeBytes: fresh.pdf_size_bytes,
        clientMessage: fresh.client_message,
        issuedAt: fresh.created_at,
        sentAt: fresh.sent_at,
        submittedAt: fresh.submitted_at,
        validUntil: fresh.valid_until,
        respondedAt: fresh.responded_at,
        acceptedVersion: fresh.accepted_version,
        clientName: fresh.client_name,
        clientCompany: fresh.client_company,
        clientEmail: fresh.client_email,
        clientPhone: fresh.client_phone,
        enquiryReference: fresh.enquiry_reference,
        title: fresh.title,
        requestedService: fresh.requested_service,
        projectDescription: fresh.project_description,
        scopeSummary: fresh.scope_summary,
        expectedTimeline: fresh.expected_timeline,
        estimatedCompletionDate: fresh.estimated_completion_date,
        assumptions: fresh.assumptions,
        exclusions: fresh.exclusions,
        currency: fresh.currency,
        subtotalMinor: fresh.subtotal_minor,
        discountType: fresh.discount_type,
        discountValue: fresh.discount_value,
        discountAmountMinor: fresh.discount_amount_minor,
        taxRate: fresh.tax_rate,
        taxAmountMinor: fresh.tax_amount_minor,
        totalAmountMinor: fresh.total_amount_minor,
        paymentTerms,
        items,
        responses
      },
      business: {
        brandName: "Nexora Labs Creation",
        parentBrand: "D Hub Studios",
        tagline: "Design. Develop. Deliver.",
        email: "devanathdevanath36@gmail.com",
        phone: "6380866798"
      }
    });
  });
  router.get("/:token/pdf", async (req, res) => {
    const rawToken = sanitizeLine5(req.params.token, 256);
    const resolved = resolveAuthorizedClientToken(rawToken);
    if (!resolved.quotation) {
      res.status(resolved.errorStatus || 404).json({ error: resolved.error || "Quotation unavailable." });
      return;
    }
    const disposition = sanitizeLine5(req.query.disposition, 20).toLowerCase() === "inline" ? "inline" : "attachment";
    const pdf = await resolveQuotationPdfBufferForVersion({
      quotationId: resolved.quotation.id,
      versionNumber: resolved.quotation.current_version
    });
    if (!pdf) {
      res.status(404).json({ error: "Quotation PDF not found." });
      return;
    }
    sendQuotationPdfResponse(res, {
      buffer: pdf.buffer,
      downloadFileName: pdf.downloadFileName,
      disposition
    });
  });
  router.post("/:token/accept", (req, res) => {
    const rawToken = sanitizeLine5(req.params.token, 256);
    const resolved = resolveAuthorizedClientToken(rawToken);
    if (!resolved.quotation) {
      res.status(resolved.errorStatus || 404).json({ error: resolved.error || "Quotation unavailable." });
      return;
    }
    const body = req.body ?? {};
    const result = processClientQuotationAccept({
      quotation: resolved.quotation,
      confirmed: body.confirmed === true,
      noteRaw: body.note,
      actorIdentity: resolved.quotation.client_email,
      ipAddress: sanitizeLine5(req.ip || "", 80)
    });
    if (result.error) {
      res.status(result.errorStatus || 400).json({ error: result.error });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      status: result.status,
      acceptedVersion: result.acceptedVersion,
      respondedAt: result.respondedAt
    });
  });
  router.post("/:token/revision", (req, res) => {
    const rawToken = sanitizeLine5(req.params.token, 256);
    const resolved = resolveAuthorizedClientToken(rawToken);
    if (!resolved.quotation) {
      res.status(resolved.errorStatus || 404).json({ error: resolved.error || "Quotation unavailable." });
      return;
    }
    const result = processClientQuotationRevision({
      quotation: resolved.quotation,
      messageRaw: (req.body ?? {}).message,
      actorIdentity: resolved.quotation.client_email,
      ipAddress: sanitizeLine5(req.ip || "", 80)
    });
    if (result.error) {
      res.status(result.errorStatus || 400).json({ error: result.error });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      status: result.status,
      respondedAt: result.respondedAt
    });
  });
  router.post("/:token/reject", (req, res) => {
    const rawToken = sanitizeLine5(req.params.token, 256);
    const resolved = resolveAuthorizedClientToken(rawToken);
    if (!resolved.quotation) {
      res.status(resolved.errorStatus || 404).json({ error: resolved.error || "Quotation unavailable." });
      return;
    }
    const result = processClientQuotationReject({
      quotation: resolved.quotation,
      reasonRaw: (req.body ?? {}).reason,
      actorIdentity: resolved.quotation.client_email,
      ipAddress: sanitizeLine5(req.ip || "", 80)
    });
    if (result.error) {
      res.status(result.errorStatus || 400).json({ error: result.error });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      status: result.status,
      respondedAt: result.respondedAt
    });
  });
  return router;
}

// server/clientPortal.ts
function sanitizeLine6(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n]+/g, " ").trim().slice(0, maxLen);
}
function buildClientTimelineStages(params) {
  const s = (params.status || "NEW_ENQUIRY").toUpperCase();
  const isCompleted = s === "COMPLETED";
  const isReview = s === "UNDER_REVIEW" || s === "REVIEW" || isCompleted;
  const isStarted = Boolean(params.startedAt) || [
    "APPROVED",
    "IN_PROGRESS",
    "ON_HOLD",
    "UNDER_REVIEW",
    "REVIEW",
    "COMPLETED"
  ].includes(s);
  const allMilestonesDone = params.milestonesTotal > 0 && params.milestonesCompleted === params.milestonesTotal;
  return [
    {
      key: "created",
      label: "Project Created",
      completed: true,
      active: [
        "NOT_STARTED",
        "NEW_ENQUIRY",
        "REQUIREMENT_DISCUSSION",
        "PROPOSAL_SENT"
      ].includes(s),
      timestamp: params.createdAt
    },
    {
      key: "started",
      label: "Project Started",
      completed: isStarted,
      active: isStarted && (s === "APPROVED" || s === "IN_PROGRESS"),
      timestamp: params.startedAt
    },
    {
      key: "in_progress",
      label: "Work In Progress",
      completed: isReview || isStarted,
      active: s === "IN_PROGRESS" || s === "ON_HOLD",
      timestamp: params.startedAt
    },
    {
      key: "milestones",
      label: params.milestonesTotal > 0 ? `Milestones (${params.milestonesCompleted}/${params.milestonesTotal})` : "Milestones Completed",
      completed: allMilestonesDone || isCompleted,
      active: params.milestonesTotal > 0 && params.milestonesCompleted > 0 && !allMilestonesDone,
      timestamp: null
    },
    {
      key: "review",
      label: "Under Review",
      completed: isCompleted,
      active: s === "UNDER_REVIEW" || s === "REVIEW",
      timestamp: null
    },
    {
      key: "completed",
      label: "Completed",
      completed: isCompleted,
      active: isCompleted,
      timestamp: params.completedAt
    }
  ];
}
function createClientPortalRouter() {
  const router = Router9();
  router.get("/dashboard", (req, res) => {
    syncApproachingTaskDeadlineNotifications();
    const client = req.client;
    const db = getDb();
    const todayIso = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const projectStats = db.prepare(
      `SELECT
           COUNT(*) AS totalProjects,
           SUM(CASE WHEN UPPER(status) NOT IN ('COMPLETED', 'CANCELLED') THEN 1 ELSE 0 END) AS activeProjects,
           SUM(CASE WHEN UPPER(status) = 'COMPLETED' THEN 1 ELSE 0 END) AS completedProjects
         FROM projects
         WHERE client_id = ?`
    ).get(client.clientId);
    const quotationStats = db.prepare(
      `SELECT COUNT(*) AS totalQuotations
         FROM quotations
         WHERE client_id = ? AND UPPER(status) != 'DRAFT'`
    ).get(client.clientId);
    const unreadMessagesRow = db.prepare(
      `SELECT COUNT(*) AS cnt
         FROM messages
         WHERE client_id = ? AND sender_type = 'admin' AND read_by_client = 0`
    ).get(client.clientId);
    const unreadNotificationsRow = db.prepare(
      `SELECT COUNT(*) AS cnt
         FROM notifications
         WHERE recipient_type = 'client' AND client_id = ? AND is_read = 0`
    ).get(client.clientId);
    const projects = db.prepare(
      `SELECT
           p.id, p.project_ref, p.title, p.description, UPPER(p.status) AS status,
           p.progress_percent, p.start_date, p.deadline, p.budget_minor, p.currency,
           p.started_at, p.completed_at, p.created_at, p.updated_at,
           q.quote_number,
           (SELECT COUNT(*) FROM project_milestones m WHERE m.project_id = p.id AND UPPER(m.status) != 'SKIPPED') AS milestone_count,
           (SELECT COUNT(*) FROM project_milestones m WHERE m.project_id = p.id AND UPPER(m.status) = 'COMPLETED') AS completed_milestones,
           (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.is_client_visible = 1 AND UPPER(t.status) != 'COMPLETED' AND t.due_date IS NOT NULL AND t.due_date != '' AND t.due_date < ?) AS overdue_tasks,
           (SELECT COUNT(*) FROM messages msg WHERE msg.project_id = p.id AND msg.sender_type = 'admin' AND msg.read_by_client = 0) AS unread_messages
         FROM projects p
         LEFT JOIN quotations q ON q.id = p.quotation_id
         WHERE p.client_id = ?
         ORDER BY p.updated_at DESC`
    ).all(todayIso, client.clientId);
    const enquiryStats = db.prepare(
      `SELECT COUNT(*) AS totalEnquiries
         FROM enquiries
         WHERE client_id = ? AND LOWER(email) = LOWER(?)`
    ).get(client.clientId, client.email);
    const unreadEnquiryRepliesRow = db.prepare(
      `SELECT COUNT(*) AS cnt
         FROM messages m
         INNER JOIN enquiries e ON e.id = m.enquiry_id
         WHERE m.client_id = ?
           AND LOWER(e.email) = LOWER(?)
           AND m.sender_type = 'admin'
           AND m.read_by_client = 0`
    ).get(client.clientId, client.email);
    const enquiries = db.prepare(
      `SELECT
           e.reference_id,
           e.full_name,
           e.email,
           e.phone,
           e.company_or_organization,
           e.project_name,
           e.service_interest,
           e.budget_range,
           e.target_timeline,
           e.project_summary,
           UPPER(e.status) AS status,
           e.submitted_at,
           e.updated_at,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id) AS total_messages,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id AND m.sender_type = 'admin' AND m.read_by_client = 0) AS unread_messages,
           (SELECT body FROM messages m WHERE m.enquiry_id = e.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview,
           (SELECT MAX(created_at) FROM messages m WHERE m.enquiry_id = e.id) AS last_message_at
         FROM enquiries e
         WHERE e.client_id = ? AND LOWER(e.email) = LOWER(?)
         ORDER BY COALESCE((SELECT MAX(created_at) FROM messages m WHERE m.enquiry_id = e.id), e.submitted_at) DESC`
    ).all(client.clientId, client.email);
    const recentNotifications = db.prepare(
      `SELECT id, type, title, message, entity_type, entity_id, is_read, created_at
         FROM notifications
         WHERE recipient_type = 'client' AND client_id = ?
         ORDER BY created_at DESC
         LIMIT 8`
    ).all(client.clientId);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      client,
      stats: {
        totalEnquiries: enquiryStats?.totalEnquiries || 0,
        totalProjects: projectStats.totalProjects || 0,
        activeProjects: projectStats.activeProjects || 0,
        completedProjects: projectStats.completedProjects || 0,
        totalQuotations: quotationStats.totalQuotations || 0,
        unreadMessages: unreadMessagesRow?.cnt || 0,
        unreadEnquiryReplies: unreadEnquiryRepliesRow?.cnt || 0,
        unreadNotifications: unreadNotificationsRow?.cnt || 0
      },
      enquiries,
      projects,
      recentNotifications
    });
  });
  router.post(
    "/enquiries/link",
    (req, res) => {
      const client = req.client;
      const body = req.body ?? {};
      const rawRef = sanitizeLine6(body.referenceId, 64);
      if (!rawRef) {
        res.status(400).json({ error: "Enquiry reference number is required." });
        return;
      }
      const result = linkEnquiryReferenceForClient({
        clientId: client.clientId,
        clientEmail: client.email,
        referenceId: rawRef
      });
      if (!result.linked || !result.referenceId) {
        res.status(403).json({ error: result.error });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, referenceId: result.referenceId });
    }
  );
  router.get("/enquiries", (req, res) => {
    const client = req.client;
    const db = getDb();
    const enquiries = db.prepare(
      `SELECT
           e.reference_id,
           e.full_name,
           e.email,
           e.phone,
           e.company_or_organization,
           e.project_name,
           e.service_interest,
           e.budget_range,
           e.target_timeline,
           e.project_summary,
           UPPER(e.status) AS status,
           e.submitted_at,
           e.updated_at,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id) AS total_messages,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id AND m.sender_type = 'admin' AND m.read_by_client = 0) AS unread_messages,
           (SELECT body FROM messages m WHERE m.enquiry_id = e.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview,
           (SELECT MAX(created_at) FROM messages m WHERE m.enquiry_id = e.id) AS last_message_at
         FROM enquiries e
         WHERE e.client_id = ? AND LOWER(e.email) = LOWER(?)
         ORDER BY COALESCE((SELECT MAX(created_at) FROM messages m WHERE m.enquiry_id = e.id), e.submitted_at) DESC`
    ).all(client.clientId, client.email);
    res.setHeader("Cache-Control", "no-store");
    res.json({ enquiries });
  });
  router.get(
    "/enquiries/:referenceId",
    (req, res) => {
      const client = req.client;
      const referenceId = sanitizeLine6(req.params.referenceId, 64);
      const db = getDb();
      const enquiry = db.prepare(
        `SELECT
             id,
             reference_id,
             full_name,
             email,
             phone,
             company_or_organization,
             project_name,
             service_interest,
             budget_range,
             target_timeline,
             project_summary,
             UPPER(status) AS status,
             submitted_at,
             updated_at
           FROM enquiries
           WHERE UPPER(reference_id) = UPPER(?)
             AND client_id = ?
             AND LOWER(email) = LOWER(?)`
      ).get(referenceId, client.clientId, client.email);
      if (!enquiry) {
        res.status(404).json({ error: "Unable to find that enquiry under your account." });
        return;
      }
      const statusHistory = db.prepare(
        `SELECT from_status, to_status, note, created_at
           FROM enquiry_status_history
           WHERE enquiry_id = ?
           ORDER BY created_at DESC`
      ).all(enquiry.id);
      const messages = getEnquiryThreadMessages({
        enquiryId: enquiry.id,
        viewer: "client",
        downloadPrefix: "/api/portal/messages/attachments",
        markAsRead: true
      });
      const { id: _internalEnquiryId, ...publicEnquiry } = enquiry;
      res.setHeader("Cache-Control", "no-store");
      res.json({
        enquiry: publicEnquiry,
        statusHistory,
        messages
      });
    }
  );
  router.post(
    "/enquiries/:referenceId/messages",
    (req, res) => {
      const client = req.client;
      const referenceId = sanitizeLine6(req.params.referenceId, 64);
      const db = getDb();
      const enquiry = db.prepare(
        `SELECT id FROM enquiries
           WHERE UPPER(reference_id) = UPPER(?)
             AND client_id = ?
             AND LOWER(email) = LOWER(?)`
      ).get(referenceId, client.clientId, client.email);
      if (!enquiry) {
        res.status(404).json({ error: "Unable to find that enquiry under your account." });
        return;
      }
      const body = req.body ?? {};
      const result = createEnquiryReplyMessage({
        enquiryId: enquiry.id,
        senderType: "client",
        senderAccountId: client.accountId,
        senderLabel: client.fullName,
        bodyText: body.body,
        attachment: body.attachment,
        downloadPrefix: "/api/portal/messages/attachments"
      });
      if (result.error) {
        res.status(result.statusCode || 400).json({ error: result.error });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({ message: result.message });
    }
  );
  router.get("/profile", (req, res) => {
    const db = getDb();
    const row = db.prepare(
      `SELECT c.id, c.full_name, c.email, c.phone, c.company, c.created_at,
                a.last_login_at
         FROM clients c
         INNER JOIN client_accounts a ON a.client_id = c.id
         WHERE c.id = ?`
    ).get(req.client.clientId);
    res.setHeader("Cache-Control", "no-store");
    res.json({ profile: row });
  });
  router.patch("/profile", (req, res) => {
    const client = req.client;
    const body = req.body ?? {};
    const fullName = sanitizeLine6(body.fullName, 120);
    if (fullName.length < 2) {
      res.status(400).json({ error: "Full name must be at least 2 characters." });
      return;
    }
    const phone = sanitizeLine6(body.phone, 40) || null;
    const company = sanitizeLine6(body.company, 160) || null;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const db = getDb();
    db.prepare(
      `UPDATE clients
       SET full_name = ?, phone = ?, company = ?, updated_at = ?
       WHERE id = ?`
    ).run(fullName, phone, company, nowIso, client.clientId);
    const updated = db.prepare(
      `SELECT id, full_name, email, phone, company, created_at
         FROM clients WHERE id = ?`
    ).get(client.clientId);
    res.setHeader("Cache-Control", "no-store");
    res.json({ profile: updated });
  });
  router.post(
    "/profile/change-password",
    (req, res) => {
      const client = req.client;
      const body = req.body ?? {};
      const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
      const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
      if (!currentPassword || newPassword.length < 8 || newPassword.length > 128) {
        res.status(400).json({
          error: "Current password is required and new password must be between 8 and 128 characters."
        });
        return;
      }
      const db = getDb();
      const account = db.prepare("SELECT id, password_hash FROM client_accounts WHERE id = ?").get(client.accountId);
      if (!account || !account.password_hash || !verifyPassword(currentPassword, account.password_hash)) {
        res.status(401).json({ error: "Current password is incorrect." });
        return;
      }
      const nextHash = hashPassword(newPassword);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          "UPDATE client_accounts SET password_hash = ?, updated_at = ? WHERE id = ?"
        ).run(nextHash, nowIso, account.id);
        db.prepare(
          "DELETE FROM client_sessions WHERE client_account_id = ? AND id != ?"
        ).run(account.id, req.clientSession?.id ?? "");
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, message: "Password updated successfully." });
    }
  );
  router.get("/quotations", (req, res) => {
    expireOutdatedQuotations();
    const db = getDb();
    const quotations = db.prepare(
      `SELECT
           q.id, q.quote_number, q.enquiry_reference, q.title, q.requested_service,
           q.current_version, UPPER(q.status) AS status,
           q.pdf_mode, q.pdf_original_name, q.pdf_size_bytes, q.client_message,
           q.currency, q.total_amount_minor,
           q.valid_until, q.sent_at, q.submitted_at, q.responded_at, q.accepted_version,
           q.created_at, q.updated_at,
           (SELECT COUNT(*) FROM messages m WHERE m.quotation_id = q.id) AS total_messages,
           (SELECT COUNT(*) FROM messages m WHERE m.quotation_id = q.id AND m.sender_type = 'admin' AND m.read_by_client = 0) AS unread_messages
         FROM quotations q
         WHERE q.client_id = ? AND UPPER(q.status) != 'DRAFT'
         ORDER BY COALESCE(q.submitted_at, q.sent_at, q.created_at) DESC`
    ).all(req.client.clientId);
    res.setHeader("Cache-Control", "no-store");
    res.json({ quotations });
  });
  router.get(
    "/quotations/attachments/:attachmentId",
    (req, res) => {
      serveQuotationAttachmentById({
        res,
        attachmentId: req.params.attachmentId,
        clientId: req.client.clientId
      });
    }
  );
  router.get(
    "/quotations/:id",
    (req, res) => {
      expireOutdatedQuotations();
      const db = getDb();
      const client = req.client;
      const id = sanitizeLine6(req.params.id, 80);
      const initial = db.prepare(
        `SELECT id, UPPER(status) AS status
           FROM quotations
           WHERE id = ? AND client_id = ? AND UPPER(status) != 'DRAFT'`
      ).get(id, client.clientId);
      if (!initial) {
        res.status(404).json({ error: "Quotation not found." });
        return;
      }
      if (initial.status === "SENT") {
        recordFirstClientViewIfNeeded({
          quotationId: initial.id,
          actorIdentity: client.email,
          ipAddress: sanitizeLine6(req.ip || "", 80)
        });
      }
      const q = db.prepare(
        `SELECT id, quote_number, enquiry_reference, title, requested_service,
                  project_description, scope_summary, expected_timeline,
                  estimated_completion_date, assumptions, exclusions,
                  current_version, UPPER(status) AS status,
                  pdf_mode, pdf_original_name, pdf_size_bytes, client_message,
                  currency, subtotal_minor, discount_type, discount_value,
                  discount_amount_minor, tax_rate, tax_amount_minor, total_amount_minor,
                  payment_terms_json, valid_until, sent_at, submitted_at, first_viewed_at,
                  responded_at, accepted_version, created_at, updated_at
           FROM quotations
           WHERE id = ? AND client_id = ? AND UPPER(status) != 'DRAFT'`
      ).get(initial.id, client.clientId);
      if (!q) {
        res.status(404).json({ error: "Quotation not found." });
        return;
      }
      const items = db.prepare(
        `SELECT sort_order, name, description, quantity, unit_price_minor, line_total_minor
           FROM quotation_items
           WHERE quotation_id = ? AND version_number = ?
           ORDER BY sort_order ASC`
      ).all(q.id, q.current_version);
      const responses = db.prepare(
        `SELECT version_number, action, message, created_at
           FROM quotation_responses
           WHERE quotation_id = ? AND action != 'VIEWED'
           ORDER BY created_at DESC`
      ).all(q.id);
      const rawVersions = db.prepare(
        `SELECT version_number, change_summary, pdf_mode, pdf_original_name,
                  pdf_size_bytes, client_message, submitted_at, created_at, snapshot_json
           FROM quotation_versions
           WHERE quotation_id = ?
             AND (submitted_at IS NOT NULL OR version_number <= ?)
           ORDER BY version_number DESC`
      ).all(q.id, q.current_version);
      const versions = rawVersions.map((v) => {
        let totalAmountMinor = null;
        let currency = null;
        try {
          const parsed = JSON.parse(v.snapshot_json);
          if (typeof parsed.totalAmountMinor === "number") {
            totalAmountMinor = parsed.totalAmountMinor;
          }
          if (typeof parsed.currency === "string") {
            currency = parsed.currency;
          }
        } catch {
        }
        return {
          version_number: v.version_number,
          change_summary: v.change_summary,
          pdf_mode: v.pdf_mode,
          pdf_original_name: v.pdf_original_name,
          pdf_size_bytes: v.pdf_size_bytes,
          client_message: v.client_message,
          submitted_at: v.submitted_at,
          created_at: v.created_at,
          total_amount_minor: totalAmountMinor,
          currency
        };
      });
      const messages = getQuotationDiscussionMessages({
        quotationId: q.id,
        viewer: "client",
        downloadPrefix: "/api/portal/quotations/attachments",
        markAsRead: true
      });
      let paymentTerms = {};
      if (q.payment_terms_json) {
        try {
          paymentTerms = JSON.parse(q.payment_terms_json);
        } catch {
          paymentTerms = {};
        }
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({
        quotation: { ...q, paymentTerms },
        items,
        responses,
        versions,
        messages
      });
    }
  );
  router.get(
    "/quotations/:id/pdf",
    async (req, res) => {
      const db = getDb();
      const client = req.client;
      const id = sanitizeLine6(req.params.id, 80);
      const rawVersion = Number(req.query.version);
      const requestedVersion = Number.isInteger(rawVersion) && rawVersion > 0 ? rawVersion : void 0;
      const disposition = sanitizeLine6(req.query.disposition, 20).toLowerCase() === "inline" ? "inline" : "attachment";
      const row = db.prepare(
        `SELECT id, current_version, UPPER(status) AS status
           FROM quotations
           WHERE id = ? AND client_id = ? AND UPPER(status) != 'DRAFT'`
      ).get(id, client.clientId);
      if (!row) {
        res.status(404).json({ error: "Quotation not found." });
        return;
      }
      if (requestedVersion && requestedVersion > row.current_version) {
        res.status(404).json({ error: "Quotation version not found." });
        return;
      }
      if (row.status === "SENT") {
        recordFirstClientViewIfNeeded({
          quotationId: row.id,
          actorIdentity: client.email,
          ipAddress: sanitizeLine6(req.ip || "", 80)
        });
      }
      const pdf = await resolveQuotationPdfBufferForVersion({
        quotationId: row.id,
        versionNumber: requestedVersion || row.current_version
      });
      if (!pdf) {
        res.status(404).json({ error: "Quotation PDF not found." });
        return;
      }
      sendQuotationPdfResponse(res, {
        buffer: pdf.buffer,
        downloadFileName: pdf.downloadFileName,
        disposition
      });
    }
  );
  router.post(
    "/quotations/:id/messages",
    (req, res) => {
      const client = req.client;
      const id = sanitizeLine6(req.params.id, 80);
      const db = getDb();
      const row = db.prepare(
        `SELECT id FROM quotations
           WHERE id = ? AND client_id = ? AND UPPER(status) != 'DRAFT'`
      ).get(id, client.clientId);
      if (!row) {
        res.status(404).json({ error: "Quotation not found." });
        return;
      }
      const body = req.body ?? {};
      const result = createQuotationDiscussionMessage({
        quotationId: row.id,
        senderType: "client",
        senderAccountId: client.accountId,
        senderLabel: client.fullName,
        bodyText: body.body,
        attachment: body.attachment,
        downloadPrefix: "/api/portal/quotations/attachments"
      });
      if (result.error) {
        res.status(result.statusCode || 400).json({ error: result.error });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({ message: result.message });
    }
  );
  router.post(
    "/quotations/:id/accept",
    (req, res) => {
      expireOutdatedQuotations();
      const client = req.client;
      const id = sanitizeLine6(req.params.id, 80);
      const db = getDb();
      const row = db.prepare(
        `SELECT * FROM quotations
           WHERE id = ? AND client_id = ? AND UPPER(status) != 'DRAFT'`
      ).get(id, client.clientId);
      if (!row) {
        res.status(404).json({ error: "Quotation not found." });
        return;
      }
      const body = req.body ?? {};
      const result = processClientQuotationAccept({
        quotation: row,
        confirmed: body.confirmed === true,
        noteRaw: body.note,
        actorIdentity: client.email,
        ipAddress: sanitizeLine6(req.ip || "", 80)
      });
      if (result.error) {
        res.status(result.errorStatus || 400).json({ error: result.error });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ok: true,
        status: result.status,
        acceptedVersion: result.acceptedVersion,
        respondedAt: result.respondedAt
      });
    }
  );
  router.post(
    "/quotations/:id/revision",
    (req, res) => {
      expireOutdatedQuotations();
      const client = req.client;
      const id = sanitizeLine6(req.params.id, 80);
      const db = getDb();
      const row = db.prepare(
        `SELECT * FROM quotations
           WHERE id = ? AND client_id = ? AND UPPER(status) != 'DRAFT'`
      ).get(id, client.clientId);
      if (!row) {
        res.status(404).json({ error: "Quotation not found." });
        return;
      }
      const result = processClientQuotationRevision({
        quotation: row,
        messageRaw: (req.body ?? {}).message,
        actorIdentity: client.email,
        ipAddress: sanitizeLine6(req.ip || "", 80)
      });
      if (result.error) {
        res.status(result.errorStatus || 400).json({ error: result.error });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ok: true,
        status: result.status,
        respondedAt: result.respondedAt
      });
    }
  );
  router.post(
    "/quotations/:id/reject",
    (req, res) => {
      expireOutdatedQuotations();
      const client = req.client;
      const id = sanitizeLine6(req.params.id, 80);
      const db = getDb();
      const row = db.prepare(
        `SELECT * FROM quotations
           WHERE id = ? AND client_id = ? AND UPPER(status) != 'DRAFT'`
      ).get(id, client.clientId);
      if (!row) {
        res.status(404).json({ error: "Quotation not found." });
        return;
      }
      const result = processClientQuotationReject({
        quotation: row,
        reasonRaw: (req.body ?? {}).reason,
        actorIdentity: client.email,
        ipAddress: sanitizeLine6(req.ip || "", 80)
      });
      if (result.error) {
        res.status(result.errorStatus || 400).json({ error: result.error });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ok: true,
        status: result.status,
        respondedAt: result.respondedAt
      });
    }
  );
  router.get("/projects", (req, res) => {
    const db = getDb();
    const todayIso = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const projects = db.prepare(
      `SELECT
           p.id, p.project_ref, p.quotation_id, p.title, p.description, p.scope,
           UPPER(p.status) AS status, p.progress_percent, p.start_date, p.deadline,
           p.budget_minor, p.currency, p.started_at, p.completed_at, p.created_at, p.updated_at,
           q.quote_number,
           (SELECT COUNT(*) FROM project_milestones m WHERE m.project_id = p.id AND UPPER(m.status) != 'SKIPPED') AS milestone_count,
           (SELECT COUNT(*) FROM project_milestones m WHERE m.project_id = p.id AND UPPER(m.status) = 'COMPLETED') AS completed_milestones,
           (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.is_client_visible = 1) AS task_count,
           (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.is_client_visible = 1 AND UPPER(t.status) = 'COMPLETED') AS completed_tasks,
           (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.is_client_visible = 1 AND UPPER(t.status) != 'COMPLETED' AND t.due_date IS NOT NULL AND t.due_date != '' AND t.due_date < ?) AS overdue_tasks,
           (SELECT COUNT(*) FROM messages msg WHERE msg.project_id = p.id AND msg.sender_type = 'admin' AND msg.read_by_client = 0) AS unread_messages
         FROM projects p
         LEFT JOIN quotations q ON q.id = p.quotation_id
         WHERE p.client_id = ?
         ORDER BY p.updated_at DESC`
    ).all(todayIso, req.client.clientId);
    res.setHeader("Cache-Control", "no-store");
    res.json({ projects });
  });
  router.get("/projects/:id", (req, res) => {
    const db = getDb();
    const id = sanitizeLine6(req.params.id, 80);
    const todayIso = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const project = db.prepare(
      `SELECT
           p.id, p.project_ref, p.quotation_id, p.title, p.description, p.scope,
           UPPER(p.status) AS status, p.progress_percent, p.delivery_notes,
           p.start_date, p.deadline, p.budget_minor, p.currency,
           p.started_at, p.completed_at, p.created_at, p.updated_at,
           q.quote_number
         FROM projects p
         LEFT JOIN quotations q ON q.id = p.quotation_id
         WHERE p.id = ? AND p.client_id = ?`
    ).get(id, req.client.clientId);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    const milestones = db.prepare(
      `SELECT id, title, description, start_date, due_date,
                UPPER(status) AS status, completion_percent, sort_order,
                completed_at, created_at
         FROM project_milestones
         WHERE project_id = ?
         ORDER BY sort_order ASC, created_at ASC`
    ).all(project.id);
    const tasks = db.prepare(
      `SELECT id, title, description, UPPER(priority) AS priority,
                  assigned_to, due_date, UPPER(status) AS status,
                  completed_at, created_at, updated_at
           FROM project_tasks
           WHERE project_id = ? AND is_client_visible = 1
           ORDER BY
             CASE WHEN UPPER(status) = 'COMPLETED' THEN 1 ELSE 0 END ASC,
             COALESCE(due_date, '9999-12-31') ASC,
             created_at DESC`
    ).all(project.id).map((t) => ({
      ...t,
      is_overdue: Boolean(t.due_date) && t.due_date < todayIso && t.status !== "COMPLETED"
    }));
    const activityLogs = db.prepare(
      `SELECT id, entity_type, action, summary, actor_type, created_at
         FROM project_activity_logs
         WHERE project_id = ? AND is_client_visible = 1
         ORDER BY created_at DESC
         LIMIT 40`
    ).all(project.id);
    const activeMilestones = milestones.filter((m) => m.status !== "SKIPPED");
    const completedMilestones = activeMilestones.filter(
      (m) => m.status === "COMPLETED"
    );
    const timelineStages = buildClientTimelineStages({
      status: project.status,
      createdAt: project.created_at,
      startedAt: project.started_at,
      completedAt: project.completed_at,
      milestonesTotal: activeMilestones.length,
      milestonesCompleted: completedMilestones.length
    });
    res.setHeader("Cache-Control", "no-store");
    res.json({
      project,
      milestones,
      tasks,
      activityLogs,
      timelineStages
    });
  });
  router.get(
    "/notifications",
    (req, res) => {
      syncApproachingTaskDeadlineNotifications();
      const db = getDb();
      const notifications = db.prepare(
        `SELECT id, type, title, message, entity_type, entity_id, is_read, created_at
           FROM notifications
           WHERE recipient_type = 'client' AND client_id = ?
           ORDER BY created_at DESC
           LIMIT 80`
      ).all(req.client.clientId);
      const unreadRow = db.prepare(
        `SELECT COUNT(*) AS unreadCount
           FROM notifications
           WHERE recipient_type = 'client' AND client_id = ? AND is_read = 0`
      ).get(req.client.clientId);
      res.setHeader("Cache-Control", "no-store");
      res.json({
        notifications,
        unreadCount: unreadRow?.unreadCount ?? 0
      });
    }
  );
  router.patch(
    "/notifications/:id/read",
    (req, res) => {
      const db = getDb();
      const id = sanitizeLine6(req.params.id, 80);
      const info = db.prepare(
        `UPDATE notifications
           SET is_read = 1
           WHERE id = ? AND recipient_type = 'client' AND client_id = ?`
      ).run(id, req.client.clientId);
      if (info.changes === 0) {
        res.status(404).json({ error: "Notification not found." });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true });
    }
  );
  router.post(
    "/notifications/read-all",
    (req, res) => {
      const db = getDb();
      db.prepare(
        `UPDATE notifications
         SET is_read = 1
         WHERE recipient_type = 'client' AND client_id = ? AND is_read = 0`
      ).run(req.client.clientId);
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true });
    }
  );
  return router;
}

// server/gmailProxy.ts
import { Router as Router10 } from "express";
var GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me";
function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return null;
  }
  const token = header.slice("Bearer ".length).trim();
  return token || null;
}
function getHeaderValue(headers, name) {
  if (!headers) return "";
  const target = name.toLowerCase();
  return headers.find((h) => h.name?.toLowerCase() === target)?.value || "";
}
function decodeBase64Url(encoded) {
  if (!encoded) return "";
  const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf-8");
}
function stripHtmlTags(html) {
  return html.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/\n{3,}/g, "\n\n").trim();
}
function extractReadableBody(payload) {
  if (!payload) return "";
  const findPart = (part, targetMime) => {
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
  const plain = findPart(payload, "text/plain");
  if (plain) return plain.trim();
  const html = findPart(payload, "text/html");
  if (html) return stripHtmlTags(html);
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data).trim();
  }
  return "";
}
function sanitizeHeaderLine(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n]+/g, " ").trim().slice(0, maxLen);
}
async function gmailFetch(path4, accessToken, init) {
  return fetch(`${GMAIL_API_BASE}${path4}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...init?.headers ?? {}
    }
  });
}
function createGmailRouter() {
  const router = Router10();
  router.get("/labels", async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: "Google sign-in required." });
      return;
    }
    try {
      const upstream = await gmailFetch("/labels", token);
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        res.status(upstream.status).json({
          error: data.error?.message || "Unable to load Gmail labels."
        });
        return;
      }
      res.json({ labels: data.labels ?? [] });
    } catch {
      res.status(502).json({ error: "Failed to reach Gmail API for labels." });
    }
  });
  router.get("/messages", async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: "Google sign-in required." });
      return;
    }
    const label = sanitizeHeaderLine(req.query.label, 40);
    const query = sanitizeHeaderLine(req.query.q, 200);
    const parsedMax = Number(req.query.maxResults || 15);
    const maxResults = Number.isFinite(parsedMax) && parsedMax >= 1 && parsedMax <= 30 ? parsedMax : 15;
    const params = new URLSearchParams();
    params.set("maxResults", String(maxResults));
    if (label && label !== "ALL") {
      params.set("labelIds", label);
    }
    if (query) {
      params.set("q", query);
    }
    try {
      const listRes = await gmailFetch(`/messages?${params.toString()}`, token);
      const listJson = await listRes.json().catch(() => ({}));
      if (!listRes.ok) {
        res.status(listRes.status).json({
          error: listJson.error?.message || "Unable to load Gmail messages."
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
          const msg = await itemRes.json();
          const headers = msg.payload?.headers;
          return {
            id: msg.id,
            threadId: msg.threadId || ref.threadId,
            subject: getHeaderValue(headers, "Subject") || "(No subject)",
            from: getHeaderValue(headers, "From") || "Unknown sender",
            to: getHeaderValue(headers, "To"),
            date: getHeaderValue(headers, "Date"),
            snippet: msg.snippet || "",
            labelIds: msg.labelIds ?? [],
            isUnread: (msg.labelIds ?? []).includes("UNREAD")
          };
        })
      );
      res.json({ messages: detailed.filter(Boolean) });
    } catch {
      res.status(502).json({ error: "Failed to reach Gmail API for messages." });
    }
  });
  router.get("/messages/:id", async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: "Google sign-in required." });
      return;
    }
    const messageId = sanitizeHeaderLine(req.params.id, 128);
    if (!messageId) {
      res.status(400).json({ error: "Invalid message ID." });
      return;
    }
    try {
      const upstream = await gmailFetch(
        `/messages/${encodeURIComponent(messageId)}?format=full`,
        token
      );
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok || !("id" in data)) {
        const errMessage = "error" in data ? data.error?.message : void 0;
        res.status(upstream.status).json({
          error: errMessage || "Unable to load message details."
        });
        return;
      }
      const headers = data.payload?.headers;
      res.json({
        id: data.id,
        threadId: data.threadId || "",
        subject: getHeaderValue(headers, "Subject") || "(No subject)",
        from: getHeaderValue(headers, "From") || "Unknown sender",
        to: getHeaderValue(headers, "To"),
        date: getHeaderValue(headers, "Date"),
        snippet: data.snippet || "",
        bodyText: extractReadableBody(data.payload) || data.snippet || "",
        labelIds: data.labelIds ?? []
      });
    } catch {
      res.status(502).json({ error: "Failed to read Gmail message." });
    }
  });
  router.post("/send", async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: "Google sign-in required." });
      return;
    }
    const body = req.body ?? {};
    const to = sanitizeHeaderLine(body.to, 200);
    const subject = sanitizeHeaderLine(body.subject, 240);
    const replyTo = sanitizeHeaderLine(body.replyTo, 200);
    const threadId = sanitizeHeaderLine(body.threadId, 128);
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 1e4) : "";
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const extractedTo = to.match(/<([^>]+)>/)?.[1] || to;
    if (!extractedTo || !emailRegex.test(extractedTo)) {
      res.status(400).json({ error: "Please enter a valid recipient email address." });
      return;
    }
    if (!subject) {
      res.status(400).json({ error: "Please enter an email subject." });
      return;
    }
    if (!message) {
      res.status(400).json({ error: "Please enter an email message." });
      return;
    }
    const mimeLines = [
      `To: ${to}`,
      `Subject: ${subject}`,
      ...replyTo ? [`Reply-To: ${replyTo}`] : [],
      "MIME-Version: 1.0",
      'Content-Type: text/plain; charset="UTF-8"',
      "",
      message
    ];
    const raw = Buffer.from(mimeLines.join("\r\n"), "utf-8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    try {
      const upstream = await gmailFetch("/messages/send", token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          raw,
          ...threadId ? { threadId } : {}
        })
      });
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok || !data.id) {
        res.status(upstream.status).json({
          error: data.error?.message || "Unable to send email via Gmail."
        });
        return;
      }
      res.status(201).json({
        id: data.id,
        threadId: data.threadId || ""
      });
    } catch {
      res.status(502).json({ error: "Failed to send email via Gmail API." });
    }
  });
  router.post("/messages/:id/trash", async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: "Google sign-in required." });
      return;
    }
    const messageId = sanitizeHeaderLine(req.params.id, 128);
    if (!messageId) {
      res.status(400).json({ error: "Invalid message ID." });
      return;
    }
    try {
      const upstream = await gmailFetch(
        `/messages/${encodeURIComponent(messageId)}/trash`,
        token,
        { method: "POST" }
      );
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        res.status(upstream.status).json({
          error: data.error?.message || "Unable to move message to Trash."
        });
        return;
      }
      res.json({ ok: true, id: data.id || messageId });
    } catch {
      res.status(502).json({ error: "Failed to move message to Trash." });
    }
  });
  return router;
}

// server/analytics.ts
import crypto11 from "node:crypto";
import { Router as Router11 } from "express";
var COLLECT_WINDOW_MS = 5 * 6e4;
var MAX_COLLECT_HITS_PER_WINDOW = 120;
var collectIpHits = /* @__PURE__ */ new Map();
function sanitizeLine7(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n]+/g, " ").trim().slice(0, maxLen);
}
function normalizeTrackedPath(raw) {
  const cleaned = sanitizeLine7(raw, 240);
  if (!cleaned) return "/";
  const withoutOrigin = cleaned.replace(/^https?:\/\/[^/]+/i, "");
  const pathOnly = (withoutOrigin.split("?")[0]?.split("#")[0] || "/").trim();
  if (!pathOnly.startsWith("/")) return `/${pathOnly}`;
  if (pathOnly.length > 1 && pathOnly.endsWith("/")) {
    return pathOnly.slice(0, -1);
  }
  return pathOnly || "/";
}
function isIgnoredTrackedPath(pathname) {
  const lower = pathname.toLowerCase();
  return lower === "/studio-control" || lower.startsWith("/studio-control/") || lower === "/gmail" || lower.startsWith("/gmail/") || lower.startsWith("/api/");
}
function parseCookies3(req) {
  const header = req.headers.cookie;
  if (!header) return {};
  const map = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        map[key] = decodeURIComponent(val);
      } catch {
        map[key] = val;
      }
    }
  }
  return map;
}
function extractHost(urlStr) {
  if (!urlStr) return "";
  try {
    const u = new URL(urlStr);
    return u.hostname.toLowerCase().slice(0, 120);
  } catch {
    return "";
  }
}
function classifyTrafficSource(params) {
  const utm = params.utmSource.toLowerCase();
  const medium = params.utmMedium.toLowerCase();
  const ref = params.referrerHost.toLowerCase();
  if (utm) {
    if (utm.includes("whatsapp")) return "WhatsApp";
    if (utm.includes("google") && medium.includes("cpc")) return "Paid Search";
    if (utm.includes("google") || utm.includes("bing")) return "Organic Search";
    if (utm.includes("linkedin")) return "LinkedIn";
    if (utm.includes("instagram") || utm.includes("facebook") || utm.includes("twitter") || utm.includes("x.com") || utm.includes("youtube")) {
      return "Social Media";
    }
    if (medium === "email") return "Email Campaign";
    return `Campaign (${params.utmSource.slice(0, 28)})`;
  }
  if (!ref || params.currentHost && ref === params.currentHost.toLowerCase()) {
    return "Direct";
  }
  if (ref.includes("google.") || ref.includes("bing.com") || ref.includes("duckduckgo.com") || ref.includes("search.yahoo.") || ref.includes("ecosia.org")) {
    return "Organic Search";
  }
  if (ref.includes("whatsapp.com") || ref.includes("wa.me")) {
    return "WhatsApp";
  }
  if (ref.includes("linkedin.com") || ref.includes("lnkd.in")) {
    return "LinkedIn";
  }
  if (ref.includes("instagram.com") || ref.includes("facebook.com") || ref.includes("fb.com") || ref.includes("t.co") || ref.includes("twitter.com") || ref.includes("x.com") || ref.includes("youtube.com")) {
    return "Social Media";
  }
  return `Referral (${ref.slice(0, 40)})`;
}
function detectDeviceType(userAgent) {
  const ua = userAgent.toLowerCase();
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    return "Tablet";
  }
  if (/mobile|iphone|ipod|android.*mobile|blackberry|iemobile|opera mini/i.test(ua)) {
    return "Mobile";
  }
  return "Desktop";
}
function isLikelyBot(userAgent) {
  const ua = userAgent.toLowerCase();
  return /bot|crawler|spider|slurp|headlesschrome|lighthouse|pingdom|uptimerobot/i.test(
    ua
  );
}
function pruneCollectHits(now) {
  for (const [ip, hits] of collectIpHits.entries()) {
    const active = hits.filter((ts) => now - ts < COLLECT_WINDOW_MS);
    if (active.length === 0) {
      collectIpHits.delete(ip);
    } else {
      collectIpHits.set(ip, active);
    }
  }
}
function getGa4Configuration() {
  const raw = process.env.GA4_MEASUREMENT_ID?.trim() || process.env.VITE_GA4_MEASUREMENT_ID?.trim() || "";
  const valid = /^G-[A-Z0-9]{4,20}$/i.test(raw) ? raw.toUpperCase() : null;
  return {
    configured: Boolean(valid),
    measurementId: valid
  };
}
function createPublicAnalyticsRouter() {
  const router = Router11();
  router.post("/collect", (req, res) => {
    const now = Date.now();
    pruneCollectHits(now);
    const clientIp = req.ip || req.socket.remoteAddress || "unknown";
    const hits = collectIpHits.get(clientIp) ?? [];
    if (hits.length >= MAX_COLLECT_HITS_PER_WINDOW) {
      res.status(429).json({ ok: false, error: "Rate limit exceeded." });
      return;
    }
    collectIpHits.set(clientIp, [...hits, now]);
    const ua = sanitizeLine7(req.get("user-agent") || "", 300);
    if (isLikelyBot(ua)) {
      res.status(204).end();
      return;
    }
    const body = req.body ?? {};
    const eventType = sanitizeLine7(body.eventType, 20).toLowerCase() === "engagement" ? "engagement" : "pageview";
    const pathname = normalizeTrackedPath(body.path);
    if (isIgnoredTrackedPath(pathname)) {
      res.status(204).end();
      return;
    }
    const cookies = parseCookies3(req);
    let visitorCookie = sanitizeLine7(cookies.nlc_vid, 80);
    const hadCookie = Boolean(visitorCookie && /^[a-z0-9_-]{12,72}$/i.test(visitorCookie));
    if (!hadCookie) {
      visitorCookie = crypto11.randomUUID();
      res.cookie("nlc_vid", visitorCookie, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 365 * 24 * 60 * 60 * 1e3
      });
    }
    const visitorHash = crypto11.createHash("sha256").update(`nlc_vid:${visitorCookie}`).digest("hex").slice(0, 32);
    const rawSessionId = sanitizeLine7(body.sessionId, 80);
    const sessionId = rawSessionId && /^[a-z0-9_-]{8,72}$/i.test(rawSessionId) ? rawSessionId : `ses_${crypto11.createHash("sha256").update(`${visitorHash}:${new Date(now).toISOString().slice(0, 13)}`).digest("hex").slice(0, 20)}`;
    const pageTitle = sanitizeLine7(body.pageTitle, 180) || null;
    const referrerHost = extractHost(sanitizeLine7(body.referrer, 400));
    const currentHost = sanitizeLine7(req.get("host") || "", 120).split(":")[0] || "";
    const utmSource = sanitizeLine7(body.utmSource, 60);
    const utmMedium = sanitizeLine7(body.utmMedium, 60);
    const trafficSource = classifyTrafficSource({
      referrerHost,
      currentHost,
      utmSource,
      utmMedium
    });
    const deviceType = detectDeviceType(ua);
    const parsedDuration = Number(body.durationMs);
    const durationMs = Number.isFinite(parsedDuration) && parsedDuration > 0 ? Math.min(36e5, Math.round(parsedDuration)) : 0;
    const db = getDb();
    let isReturning = 0;
    if (hadCookie) {
      const prior = db.prepare(
        `SELECT id FROM site_analytics_events
           WHERE visitor_hash = ? AND session_id != ?
           LIMIT 1`
      ).get(visitorHash, sessionId);
      if (prior) {
        isReturning = 1;
      }
    }
    db.prepare(
      `INSERT INTO site_analytics_events (
         id, visitor_hash, session_id, event_type, path, page_title,
         referrer_host, traffic_source, utm_source, utm_medium,
         device_type, duration_ms, is_returning, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `evt_${crypto11.randomUUID()}`,
      visitorHash,
      sessionId,
      eventType,
      pathname,
      pageTitle,
      referrerHost || null,
      trafficSource,
      utmSource || null,
      utmMedium || null,
      deviceType,
      durationMs,
      isReturning,
      new Date(now).toISOString()
    );
    res.setHeader("Cache-Control", "no-store");
    res.status(202).json({ ok: true });
  });
  return router;
}
function getIsoWeekKey(dateStr) {
  const d = /* @__PURE__ */ new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 864e5 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}
function createAdminAnalyticsRouter() {
  const router = Router11();
  router.get("/", (req, res) => {
    const db = getDb();
    const requestedDays = Number(req.query.days);
    const days = [7, 30, 90, 365].includes(requestedDays) ? requestedDays : 30;
    const now = /* @__PURE__ */ new Date();
    const cutoffIso = new Date(
      now.getTime() - days * 24 * 60 * 60 * 1e3
    ).toISOString();
    const summaryRow = db.prepare(
      `SELECT
           COUNT(DISTINCT session_id) AS totalVisitors,
           COUNT(DISTINCT visitor_hash) AS uniqueVisitors,
           COUNT(*) AS pageViews,
           COUNT(DISTINCT CASE WHEN is_returning = 1 THEN visitor_hash ELSE NULL END) AS returningVisitors
         FROM site_analytics_events
         WHERE event_type = 'pageview' AND created_at >= ?`
    ).get(cutoffIso);
    const returningMultiSessionRow = db.prepare(
      `SELECT COUNT(*) AS cnt FROM (
           SELECT visitor_hash
           FROM site_analytics_events
           WHERE event_type = 'pageview' AND created_at >= ?
           GROUP BY visitor_hash
           HAVING COUNT(DISTINCT session_id) > 1 OR MAX(is_returning) = 1
         )`
    ).get(cutoffIso);
    const engagementRow = db.prepare(
      `SELECT AVG(session_duration) AS avgDurationMs
         FROM (
           SELECT session_id, SUM(duration_ms) AS session_duration
           FROM site_analytics_events
           WHERE created_at >= ? AND duration_ms > 0
           GROUP BY session_id
         )`
    ).get(cutoffIso);
    const enquiriesRow = db.prepare(
      `SELECT COUNT(*) AS cnt FROM enquiries WHERE submitted_at >= ?`
    ).get(cutoffIso);
    const totalAllTimeVisitorsRow = db.prepare(
      `SELECT
           COUNT(DISTINCT session_id) AS totalVisitors,
           COUNT(DISTINCT visitor_hash) AS uniqueVisitors,
           COUNT(*) AS pageViews
         FROM site_analytics_events
         WHERE event_type = 'pageview'`
    ).get();
    const totalVisitors = summaryRow?.totalVisitors || 0;
    const uniqueVisitors = summaryRow?.uniqueVisitors || 0;
    const pageViews = summaryRow?.pageViews || 0;
    const returningVisitors = returningMultiSessionRow?.cnt || 0;
    const avgEngagementSeconds = engagementRow?.avgDurationMs ? Math.round(engagementRow.avgDurationMs / 1e3) : 0;
    const avgPagesPerVisit = totalVisitors > 0 ? Number((pageViews / totalVisitors).toFixed(2)) : 0;
    const periodEnquiries = enquiriesRow?.cnt || 0;
    const enquiryConversionRate = uniqueVisitors > 0 ? Number((periodEnquiries / uniqueVisitors * 100).toFixed(2)) : 0;
    const dailyStart = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1e3);
    const dailyStartIso = `${dailyStart.toISOString().slice(0, 10)}T00:00:00.000Z`;
    const dailyRows = db.prepare(
      `SELECT
           SUBSTR(created_at, 1, 10) AS day,
           COUNT(DISTINCT session_id) AS visitors,
           COUNT(DISTINCT visitor_hash) AS uniqueVisitors,
           COUNT(*) AS pageViews
         FROM site_analytics_events
         WHERE event_type = 'pageview' AND created_at >= ?
         GROUP BY SUBSTR(created_at, 1, 10)
         ORDER BY day ASC`
    ).all(dailyStartIso);
    const dailyEnquiryRows = db.prepare(
      `SELECT SUBSTR(submitted_at, 1, 10) AS day, COUNT(*) AS cnt
         FROM enquiries
         WHERE submitted_at >= ?
         GROUP BY SUBSTR(submitted_at, 1, 10)`
    ).all(dailyStartIso);
    const dailyMap = new Map(dailyRows.map((r) => [r.day, r]));
    const dailyEnqMap = new Map(dailyEnquiryRows.map((r) => [r.day, r.cnt]));
    const dailyTrends = [];
    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1e3);
      const key = d.toISOString().slice(0, 10);
      const hit = dailyMap.get(key);
      dailyTrends.push({
        key,
        label: d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
        visitors: hit?.visitors || 0,
        uniqueVisitors: hit?.uniqueVisitors || 0,
        pageViews: hit?.pageViews || 0,
        enquiries: dailyEnqMap.get(key) || 0
      });
    }
    const weeklyStart = new Date(now.getTime() - 56 * 24 * 60 * 60 * 1e3);
    const weeklyRaw = db.prepare(
      `SELECT SUBSTR(created_at, 1, 10) AS day, session_id, visitor_hash
         FROM site_analytics_events
         WHERE event_type = 'pageview' AND created_at >= ?`
    ).all(weeklyStart.toISOString());
    const weeklyEnqRaw = db.prepare(
      `SELECT SUBSTR(submitted_at, 1, 10) AS day
         FROM enquiries WHERE submitted_at >= ?`
    ).all(weeklyStart.toISOString());
    const weekBuckets = /* @__PURE__ */ new Map();
    for (let i = 7; i >= 0; i -= 1) {
      const d = new Date(now.getTime() - i * 7 * 24 * 60 * 60 * 1e3);
      const wk = getIsoWeekKey(d.toISOString().slice(0, 10));
      if (!weekBuckets.has(wk)) {
        weekBuckets.set(wk, {
          sessions: /* @__PURE__ */ new Set(),
          visitors: /* @__PURE__ */ new Set(),
          pageViews: 0,
          enquiries: 0
        });
      }
    }
    for (const row of weeklyRaw) {
      const wk = getIsoWeekKey(row.day);
      const bucket = weekBuckets.get(wk);
      if (bucket) {
        bucket.sessions.add(row.session_id);
        bucket.visitors.add(row.visitor_hash);
        bucket.pageViews += 1;
      }
    }
    for (const row of weeklyEnqRaw) {
      const wk = getIsoWeekKey(row.day);
      const bucket = weekBuckets.get(wk);
      if (bucket) bucket.enquiries += 1;
    }
    const weeklyTrends = Array.from(weekBuckets.entries()).map(([wk, b]) => ({
      key: wk,
      label: wk,
      visitors: b.sessions.size,
      uniqueVisitors: b.visitors.size,
      pageViews: b.pageViews,
      enquiries: b.enquiries
    }));
    const monthBuckets = /* @__PURE__ */ new Map();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const mk = d.toISOString().slice(0, 7);
      monthBuckets.set(mk, {
        label: d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }),
        visitors: 0,
        uniqueVisitors: 0,
        pageViews: 0,
        enquiries: 0
      });
    }
    const monthlyStartKey = Array.from(monthBuckets.keys())[0] || now.toISOString().slice(0, 7);
    const monthlyRows = db.prepare(
      `SELECT
           SUBSTR(created_at, 1, 7) AS month,
           COUNT(DISTINCT session_id) AS visitors,
           COUNT(DISTINCT visitor_hash) AS uniqueVisitors,
           COUNT(*) AS pageViews
         FROM site_analytics_events
         WHERE event_type = 'pageview' AND SUBSTR(created_at, 1, 7) >= ?
         GROUP BY SUBSTR(created_at, 1, 7)`
    ).all(monthlyStartKey);
    const monthlyEnqRows = db.prepare(
      `SELECT SUBSTR(submitted_at, 1, 7) AS month, COUNT(*) AS cnt
         FROM enquiries
         WHERE SUBSTR(submitted_at, 1, 7) >= ?
         GROUP BY SUBSTR(submitted_at, 1, 7)`
    ).all(monthlyStartKey);
    for (const r of monthlyRows) {
      const b = monthBuckets.get(r.month);
      if (b) {
        b.visitors = r.visitors;
        b.uniqueVisitors = r.uniqueVisitors;
        b.pageViews = r.pageViews;
      }
    }
    for (const r of monthlyEnqRows) {
      const b = monthBuckets.get(r.month);
      if (b) b.enquiries = r.cnt;
    }
    const monthlyTrends = Array.from(monthBuckets.entries()).map(([key, b]) => ({
      key,
      ...b
    }));
    const sourceRows = db.prepare(
      `SELECT
           traffic_source AS source,
           COUNT(DISTINCT session_id) AS visitors,
           COUNT(DISTINCT visitor_hash) AS uniqueVisitors,
           COUNT(*) AS pageViews
         FROM site_analytics_events
         WHERE event_type = 'pageview' AND created_at >= ?
         GROUP BY traffic_source
         ORDER BY visitors DESC, pageViews DESC
         LIMIT 12`
    ).all(cutoffIso);
    const trafficSources = sourceRows.map((s) => ({
      ...s,
      sharePercent: totalVisitors > 0 ? Math.round(s.visitors / totalVisitors * 100) : 0
    }));
    const topPagesRaw = db.prepare(
      `SELECT
           path,
           COUNT(*) AS pageViews,
           COUNT(DISTINCT visitor_hash) AS uniqueVisitors
         FROM site_analytics_events
         WHERE event_type = 'pageview' AND created_at >= ?
         GROUP BY path
         ORDER BY pageViews DESC, uniqueVisitors DESC
         LIMIT 15`
    ).all(cutoffIso);
    const pageDurationRows = db.prepare(
      `SELECT path, AVG(duration_ms) AS avgMs
         FROM site_analytics_events
         WHERE event_type = 'engagement' AND duration_ms > 0 AND created_at >= ?
         GROUP BY path`
    ).all(cutoffIso);
    const durationByPath = new Map(
      pageDurationRows.map((d) => [d.path, Math.round(d.avgMs / 1e3)])
    );
    const topPages = topPagesRaw.map((p) => ({
      ...p,
      avgEngagementSeconds: durationByPath.get(p.path) || 0
    }));
    const deviceBreakdown = db.prepare(
      `SELECT
           COALESCE(device_type, 'Desktop') AS device,
           COUNT(DISTINCT session_id) AS visitors
         FROM site_analytics_events
         WHERE event_type = 'pageview' AND created_at >= ?
         GROUP BY COALESCE(device_type, 'Desktop')
         ORDER BY visitors DESC`
    ).all(cutoffIso);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      rangeDays: days,
      ga4: getGa4Configuration(),
      summary: {
        totalVisitors,
        uniqueVisitors,
        returningVisitors,
        pageViews,
        avgEngagementSeconds,
        avgPagesPerVisit,
        enquiriesInRange: periodEnquiries,
        enquiryConversionRate,
        allTimeTotalVisitors: totalAllTimeVisitorsRow?.totalVisitors || 0,
        allTimeUniqueVisitors: totalAllTimeVisitorsRow?.uniqueVisitors || 0,
        allTimePageViews: totalAllTimeVisitorsRow?.pageViews || 0
      },
      trends: {
        daily: dailyTrends,
        weekly: weeklyTrends,
        monthly: monthlyTrends
      },
      trafficSources,
      topPages,
      deviceBreakdown
    });
  });
  return router;
}

// server/reviews.ts
import crypto12 from "node:crypto";
import { Router as Router12 } from "express";
var REVIEW_PUBLICATION_STATUSES = [
  "DRAFT",
  "PUBLISHED",
  "ARCHIVED"
];
var VALID_PUBLICATION_SET = new Set(REVIEW_PUBLICATION_STATUSES);
function sanitizeLine8(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n]+/g, " ").trim().slice(0, maxLen);
}
function sanitizeMultiline6(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}
function sanitizeDateInput3(value) {
  const raw = sanitizeLine8(value, 30);
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  return null;
}
function createPublicReviewsRouter() {
  const router = Router12();
  router.get("/public", (_req, res) => {
    const db = getDb();
    const reviews = db.prepare(
      `SELECT id, client_name, project_name, rating, feedback_text, review_date, published_at
         FROM client_reviews
         WHERE UPPER(publication_status) = 'PUBLISHED' AND permission_to_publish = 1
         ORDER BY review_date DESC, published_at DESC
         LIMIT 50`
    ).all();
    res.setHeader("Cache-Control", "no-store");
    res.json({ reviews });
  });
  return router;
}
function createAdminReviewsRouter() {
  const router = Router12();
  router.get("/", (req, res) => {
    const db = getDb();
    const statusFilter = sanitizeLine8(req.query.status, 30).toUpperCase();
    const whereSql = statusFilter && statusFilter !== "ALL" && VALID_PUBLICATION_SET.has(statusFilter) ? "WHERE UPPER(r.publication_status) = ?" : "";
    const params = whereSql ? [statusFilter] : [];
    const reviews = db.prepare(
      `SELECT
           r.*,
           UPPER(r.publication_status) AS publication_status,
           p.project_ref,
           c.email AS client_email,
           c.company AS client_company
         FROM client_reviews r
         LEFT JOIN projects p ON p.id = r.project_id
         LEFT JOIN clients c ON c.id = r.client_id
         ${whereSql}
         ORDER BY r.review_date DESC, r.created_at DESC
         LIMIT 200`
    ).all(...params);
    const summary = db.prepare(
      `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN UPPER(publication_status) = 'PUBLISHED' AND permission_to_publish = 1 THEN 1 ELSE 0 END) AS published,
           SUM(CASE WHEN UPPER(publication_status) = 'DRAFT' THEN 1 ELSE 0 END) AS draft,
           SUM(CASE WHEN UPPER(publication_status) = 'ARCHIVED' THEN 1 ELSE 0 END) AS archived,
           SUM(CASE WHEN permission_to_publish = 1 THEN 1 ELSE 0 END) AS withPermission,
           AVG(rating) AS averageRating
         FROM client_reviews`
    ).get();
    res.setHeader("Cache-Control", "no-store");
    res.json({
      stats: {
        total: summary?.total || 0,
        published: summary?.published || 0,
        draft: summary?.draft || 0,
        archived: summary?.archived || 0,
        withPermission: summary?.withPermission || 0,
        averageRating: summary?.averageRating ? Number(summary.averageRating.toFixed(1)) : 0
      },
      reviews
    });
  });
  router.post("/", (req, res) => {
    const db = getDb();
    const body = req.body ?? {};
    const clientId = sanitizeLine8(body.clientId, 80) || null;
    const projectId = sanitizeLine8(body.projectId, 80) || null;
    let clientName = sanitizeLine8(body.clientName, 140);
    let projectName = sanitizeLine8(body.projectName, 180);
    if (projectId) {
      const p = db.prepare(
        `SELECT p.title, p.client_id, c.full_name AS client_name
           FROM projects p
           LEFT JOIN clients c ON c.id = p.client_id
           WHERE p.id = ?`
      ).get(projectId);
      if (p) {
        if (!projectName) projectName = p.title;
        if (!clientName && p.client_name) clientName = p.client_name;
      }
    }
    if (clientId && !clientName) {
      const c = db.prepare("SELECT full_name FROM clients WHERE id = ?").get(clientId);
      if (c) clientName = c.full_name;
    }
    if (clientName.length < 2) {
      res.status(400).json({ error: "Client name must be at least 2 characters." });
      return;
    }
    if (projectName.length < 2) {
      res.status(400).json({ error: "Project name must be at least 2 characters." });
      return;
    }
    const rating = Math.round(Number(body.rating));
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: "Rating must be an integer between 1 and 5." });
      return;
    }
    const feedbackText = sanitizeMultiline6(body.feedbackText, 3e3);
    if (feedbackText.length < 10) {
      res.status(400).json({
        error: "Written feedback must be at least 10 characters."
      });
      return;
    }
    const permissionToPublish = body.permissionToPublish === true;
    const rawStatus = sanitizeLine8(body.publicationStatus, 20).toUpperCase() || "DRAFT";
    const publicationStatus = VALID_PUBLICATION_SET.has(rawStatus) ? rawStatus : "DRAFT";
    if (publicationStatus === "PUBLISHED" && !permissionToPublish) {
      res.status(400).json({
        error: "Reviews cannot be published without explicit client permission to publish."
      });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const reviewDate = sanitizeDateInput3(body.reviewDate) || nowIso.slice(0, 10);
    const reviewId = `rev_${crypto12.randomUUID()}`;
    db.prepare(
      `INSERT INTO client_reviews (
         id, client_id, project_id, client_name, project_name,
         rating, feedback_text, review_date, permission_to_publish,
         publication_status, published_at, created_by_admin_id, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      reviewId,
      clientId,
      projectId,
      clientName,
      projectName,
      rating,
      feedbackText,
      reviewDate,
      permissionToPublish ? 1 : 0,
      publicationStatus,
      publicationStatus === "PUBLISHED" ? nowIso : null,
      getWritableAdminId(req),
      nowIso,
      nowIso
    );
    const created = db.prepare("SELECT * FROM client_reviews WHERE id = ?").get(reviewId);
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json({ review: created });
  });
  router.patch("/:id", (req, res) => {
    const db = getDb();
    const id = sanitizeLine8(req.params.id, 80);
    const existing = db.prepare(
      `SELECT id, client_name, project_name, rating, feedback_text, review_date,
                permission_to_publish, UPPER(publication_status) AS publication_status, published_at
         FROM client_reviews WHERE id = ?`
    ).get(id);
    if (!existing) {
      res.status(404).json({ error: "Client review not found." });
      return;
    }
    const body = req.body ?? {};
    const clientName = body.clientName !== void 0 ? sanitizeLine8(body.clientName, 140) : existing.client_name;
    const projectName = body.projectName !== void 0 ? sanitizeLine8(body.projectName, 180) : existing.project_name;
    if (clientName.length < 2 || projectName.length < 2) {
      res.status(400).json({ error: "Client name and project name are required." });
      return;
    }
    const rating = body.rating !== void 0 ? Math.round(Number(body.rating)) : existing.rating;
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: "Rating must be between 1 and 5." });
      return;
    }
    const feedbackText = body.feedbackText !== void 0 ? sanitizeMultiline6(body.feedbackText, 3e3) : existing.feedback_text;
    if (feedbackText.length < 10) {
      res.status(400).json({ error: "Written feedback must be at least 10 characters." });
      return;
    }
    const permissionToPublish = typeof body.permissionToPublish === "boolean" ? body.permissionToPublish : existing.permission_to_publish === 1;
    const requestedStatus = sanitizeLine8(body.publicationStatus, 20).toUpperCase();
    let publicationStatus = VALID_PUBLICATION_SET.has(requestedStatus) ? requestedStatus : existing.publication_status;
    if (requestedStatus === "PUBLISHED" && !permissionToPublish) {
      res.status(400).json({
        error: "Reviews cannot be published without explicit client permission to publish."
      });
      return;
    }
    if (!permissionToPublish && publicationStatus === "PUBLISHED") {
      publicationStatus = "DRAFT";
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const reviewDate = body.reviewDate !== void 0 ? sanitizeDateInput3(body.reviewDate) || existing.review_date : existing.review_date;
    const publishedAt = publicationStatus === "PUBLISHED" ? existing.published_at || nowIso : null;
    db.prepare(
      `UPDATE client_reviews
       SET client_name = ?,
           project_name = ?,
           rating = ?,
           feedback_text = ?,
           review_date = ?,
           permission_to_publish = ?,
           publication_status = ?,
           published_at = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(
      clientName,
      projectName,
      rating,
      feedbackText,
      reviewDate,
      permissionToPublish ? 1 : 0,
      publicationStatus,
      publishedAt,
      nowIso,
      existing.id
    );
    const updated = db.prepare("SELECT * FROM client_reviews WHERE id = ?").get(existing.id);
    res.setHeader("Cache-Control", "no-store");
    res.json({ review: updated });
  });
  router.delete("/:id", (req, res) => {
    const db = getDb();
    const id = sanitizeLine8(req.params.id, 80);
    const info = db.prepare("DELETE FROM client_reviews WHERE id = ?").run(id);
    if (info.changes === 0) {
      res.status(404).json({ error: "Review not found." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true });
  });
  return router;
}

// server/app.ts
var lastStartupVerify = null;
var recentFingerprints = /* @__PURE__ */ new Map();
var ipWindowHits = /* @__PURE__ */ new Map();
var DEDUP_WINDOW_MS = 6e4;
var RATE_WINDOW_MS = 10 * 6e4;
var MAX_REQUESTS_PER_WINDOW = 20;
function sanitizeSingleLine2(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n]+/g, " ").trim().slice(0, maxLen);
}
function sanitizeMultiline7(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}
function validatePayload(body) {
  const fullName = sanitizeSingleLine2(body.fullName, 120);
  const email = sanitizeSingleLine2(body.email, 160);
  const phone = sanitizeSingleLine2(body.phone, 40);
  const companyOrOrganization = sanitizeSingleLine2(
    body.companyOrOrganization,
    160
  );
  const projectName = sanitizeSingleLine2(body.projectName, 160);
  const serviceInterest = sanitizeSingleLine2(body.serviceInterest, 120);
  const budgetRange = sanitizeSingleLine2(body.budgetRange, 160);
  const targetTimeline = sanitizeSingleLine2(body.targetTimeline, 120);
  const projectSummary = sanitizeMultiline7(body.projectSummary, 4e3);
  if (fullName.length < 2) {
    return { error: "Full Name must be at least 2 characters." };
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email || !emailRegex.test(email)) {
    return { error: "Please provide a valid email address." };
  }
  if (!serviceInterest) {
    return { error: "Please select a primary service." };
  }
  if (!budgetRange) {
    return { error: "Please select a scope or budget preference." };
  }
  if (projectSummary.length < 20) {
    return {
      error: "Project Scope & Goals must contain at least 20 characters describing your project."
    };
  }
  return {
    data: {
      fullName,
      email,
      companyOrOrganization,
      projectName,
      serviceInterest,
      budgetRange,
      targetTimeline: targetTimeline || "Not specified",
      projectSummary
    },
    phone
  };
}
function pruneMaps(now) {
  for (const [key, timestamp] of recentFingerprints.entries()) {
    if (now - timestamp > DEDUP_WINDOW_MS) {
      recentFingerprints.delete(key);
    }
  }
  for (const [ip, hits] of ipWindowHits.entries()) {
    const active = hits.filter((ts) => now - ts < RATE_WINDOW_MS);
    if (active.length === 0) {
      ipWindowHits.delete(ip);
    } else {
      ipWindowHits.set(ip, active);
    }
  }
}
async function handleEnquiryPost(req, res) {
  const now = Date.now();
  pruneMaps(now);
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";
  const hits = ipWindowHits.get(clientIp) ?? [];
  if (hits.length >= MAX_REQUESTS_PER_WINDOW) {
    res.status(429).json({
      error: "Too many enquiry requests in a short period. Please wait a few minutes or contact us directly by phone, WhatsApp, or email."
    });
    return;
  }
  const body = req.body ?? {};
  if (typeof body.companyWebsite === "string" && body.companyWebsite.trim().length > 0) {
    res.status(400).json({
      error: "Unable to validate enquiry submission."
    });
    return;
  }
  const validation = validatePayload(body);
  if (!validation.data) {
    res.status(400).json({ error: validation.error });
    return;
  }
  const enquiry = validation.data;
  const visitorPhone = validation.phone || "";
  const contentFingerprint = crypto13.createHash("sha256").update(
    `content:${enquiry.email.toLowerCase()}|${enquiry.serviceInterest}|${enquiry.projectSummary}`
  ).digest("hex");
  const requestKey = typeof body.idempotencyKey === "string" && body.idempotencyKey.trim() ? crypto13.createHash("sha256").update(`key:${body.idempotencyKey.trim()}`).digest("hex") : null;
  if (recentFingerprints.has(contentFingerprint) || requestKey && recentFingerprints.has(requestKey)) {
    res.status(409).json({
      error: "This enquiry was already submitted moments ago. If you need to add more details, please modify your summary or contact us directly."
    });
    return;
  }
  const referenceId = `ENQ-${Date.now().toString(36).toUpperCase()}-${crypto13.randomBytes(2).toString("hex").toUpperCase()}`;
  const submittedDate = new Date(now);
  const nowIso = submittedDate.toISOString();
  const normalizedVisitorEmail = enquiry.email.trim().toLowerCase();
  let enquiryId = "";
  try {
    const db = getDb();
    db.exec("BEGIN IMMEDIATE");
    try {
      const existingClient = db.prepare("SELECT id, company, phone FROM clients WHERE email = ?").get(normalizedVisitorEmail);
      let clientId = existingClient?.id;
      const isReturning = Boolean(existingClient);
      if (!clientId) {
        clientId = `cli_${crypto13.randomUUID()}`;
        db.prepare(
          `INSERT INTO clients (id, full_name, email, phone, company, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
        ).run(
          clientId,
          enquiry.fullName,
          normalizedVisitorEmail,
          visitorPhone || null,
          enquiry.companyOrOrganization || null,
          nowIso,
          nowIso
        );
      } else if (!existingClient?.company && enquiry.companyOrOrganization || !existingClient?.phone && visitorPhone) {
        db.prepare(
          `UPDATE clients
           SET company = COALESCE(NULLIF(company, ''), ?),
               phone = COALESCE(NULLIF(phone, ''), ?),
               updated_at = ?
           WHERE id = ?`
        ).run(
          enquiry.companyOrOrganization || null,
          visitorPhone || null,
          nowIso,
          clientId
        );
      }
      enquiryId = `enq_${crypto13.randomUUID()}`;
      db.prepare(
        `INSERT INTO enquiries (
           id, reference_id, client_id, full_name, email, phone, company_or_organization,
           project_name, service_interest, budget_range, target_timeline, project_summary,
           status, smtp_message_id, client_ack_sent, submitted_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', NULL, 0, ?, ?)`
      ).run(
        enquiryId,
        referenceId,
        clientId,
        enquiry.fullName,
        normalizedVisitorEmail,
        visitorPhone || null,
        enquiry.companyOrOrganization || null,
        enquiry.projectName || null,
        enquiry.serviceInterest,
        enquiry.budgetRange,
        enquiry.targetTimeline,
        enquiry.projectSummary,
        nowIso,
        nowIso
      );
      db.prepare(
        `INSERT INTO enquiry_status_history
           (id, enquiry_id, from_status, to_status, note, changed_by_admin_id, changed_by_email, created_at)
         VALUES (?, ?, NULL, 'NEW', 'Enquiry submitted via public website form.', NULL, ?, ?)`
      ).run(
        `ehs_${crypto13.randomUUID()}`,
        enquiryId,
        normalizedVisitorEmail,
        nowIso
      );
      db.prepare(
        `INSERT INTO notifications (id, type, title, message, entity_type, entity_id, is_read, created_at)
         VALUES (?, ?, ?, ?, 'enquiry', ?, 0, ?)`
      ).run(
        `ntf_${crypto13.randomUUID()}`,
        isReturning ? "enquiry_returning" : "enquiry_new",
        isReturning ? `Returning Client Enquiry (${referenceId})` : `New Enquiry (${referenceId})`,
        `${enquiry.fullName} requested ${enquiry.serviceInterest}.`,
        enquiryId,
        nowIso
      );
      db.exec("COMMIT");
    } catch (dbErr) {
      db.exec("ROLLBACK");
      throw dbErr;
    }
  } catch (dbErr) {
    console.log(
      "[enquiry-db] persistence failed:",
      dbErr instanceof Error ? dbErr.message : "unknown"
    );
    res.status(500).json({
      error: "We could not record your enquiry right now. Please try again or reach us directly via phone, WhatsApp, or email."
    });
    return;
  }
  recentFingerprints.set(contentFingerprint, now);
  if (requestKey) {
    recentFingerprints.set(requestKey, now);
  }
  ipWindowHits.set(clientIp, [...hits, now]);
  let emailDelivered = false;
  let clientAcknowledgementSent = false;
  let messageId;
  if (isSmtpConfigured()) {
    try {
      const emailResult = await sendEnquiryEmail(
        enquiry,
        referenceId,
        submittedDate
      );
      emailDelivered = true;
      clientAcknowledgementSent = emailResult.clientAcknowledgementSent;
      messageId = emailResult.messageId;
      const db = getDb();
      db.prepare(
        `UPDATE enquiries
         SET smtp_message_id = ?, client_ack_sent = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        emailResult.messageId,
        emailResult.clientAcknowledgementSent ? 1 : 0,
        (/* @__PURE__ */ new Date()).toISOString(),
        enquiryId
      );
    } catch (err) {
      const details = classifySmtpError(err);
      console.log(
        `[enquiry-smtp] saved in SQLite (ref=${referenceId}); email skipped (code=${details.code}, responseCode=${details.responseCode ?? "none"})`
      );
    }
  }
  res.status(201).json({
    id: referenceId,
    status: "NEW",
    submittedAt: nowIso,
    emailDelivered,
    clientAcknowledgementSent,
    ...messageId ? { messageId } : {}
  });
}
function createExpressApp() {
  initializeDatabase();
  seedAdminFromEnvIfConfigured();
  const app2 = express();
  app2.set("trust proxy", 1);
  app2.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });
  app2.use("/api", (req, res, next) => {
    const originHeader = req.get("origin");
    if (originHeader && isAllowedRequestOrigin(req, originHeader)) {
      res.setHeader("Access-Control-Allow-Origin", originHeader);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, X-CSRF-Token"
      );
      res.setHeader(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, PATCH, DELETE, OPTIONS"
      );
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  const quotationPdfLimitMb = Math.min(
    75,
    Math.max(
      16,
      Math.ceil((Number(process.env.QUOTATION_PDF_MAX_MB ?? 10) || 10) * 1.6) + 2
    )
  );
  const quotationJsonParser = express.json({ limit: `${quotationPdfLimitMb}mb` });
  const attachmentJsonParser = express.json({ limit: "7mb" });
  app2.use("/api/admin/quotations", quotationJsonParser);
  app2.use("/api/portal/quotations", quotationJsonParser);
  app2.use("/api/admin/messages", attachmentJsonParser);
  app2.use("/api/admin/enquiries", attachmentJsonParser);
  app2.use("/api/portal/messages", attachmentJsonParser);
  app2.use("/api/portal/enquiries", attachmentJsonParser);
  app2.use(express.json({ limit: "32kb" }));
  app2.get("/api/health", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const shouldVerify = req.query.verify === "true";
    if (!shouldVerify) {
      res.json({
        ok: true,
        emailConfigured: isSmtpConfigured(),
        transport: "smtp.gmail.com",
        ...lastStartupVerify ? {
          smtpVerified: lastStartupVerify.ok,
          smtpCheckedAt: lastStartupVerify.checkedAt
        } : {}
      });
      return;
    }
    const result = await verifySmtpConnection();
    const checkedAt = (/* @__PURE__ */ new Date()).toISOString();
    lastStartupVerify = { ...result, checkedAt };
    res.status(result.ok ? 200 : 503).json({
      ok: result.ok,
      emailConfigured: result.configured,
      smtpVerified: result.ok,
      checkedAt,
      ...result.errorCode ? { errorCode: result.errorCode } : {},
      ...result.responseCode ? { responseCode: result.responseCode } : {}
    });
  });
  app2.get(
    "/api/smtp/verify",
    requireAuth,
    requireAdmin,
    async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      const result = await verifySmtpConnection();
      const checkedAt = (/* @__PURE__ */ new Date()).toISOString();
      lastStartupVerify = { ...result, checkedAt };
      res.status(result.ok ? 200 : 503).json({
        ok: result.ok,
        emailConfigured: result.configured,
        smtpVerified: result.ok,
        host: result.host,
        port: result.port,
        secure: result.secure,
        requireTLS: Boolean(result.requireTLS),
        smtpUser: result.user,
        recipientEmail: result.recipientEmail,
        userSource: result.userSource || "default",
        passwordSource: result.passwordSource || "unset",
        passwordLength: result.passwordLength ?? 0,
        has16CharAppPassword: Boolean(result.has16CharAppPassword),
        looksLikeGoogleAppPassword: Boolean(result.looksLikeGoogleAppPassword),
        checkedAt,
        ...result.errorCode ? { errorCode: result.errorCode } : {},
        ...result.responseCode ? { responseCode: result.responseCode } : {},
        ...result.command ? { command: result.command } : {},
        message: result.ok ? "Gmail SMTP connection and authentication verified." : result.safeMessage || "Gmail SMTP verification failed."
      });
    }
  );
  app2.use("/api/analytics", createPublicAnalyticsRouter());
  app2.use("/api/reviews", createPublicReviewsRouter());
  app2.post("/api/enquiries", handleEnquiryPost);
  app2.use("/api/admin/auth", createAdminAuthRouter());
  app2.use(
    "/api/admin/system",
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminSystemRouter()
  );
  app2.use(
    "/api/admin/analytics",
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminAnalyticsRouter()
  );
  app2.use(
    "/api/admin/revenue",
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminRevenueRouter()
  );
  app2.use(
    "/api/admin/reviews",
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminReviewsRouter()
  );
  app2.use(
    "/api/admin/quotations",
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminQuotationRouter()
  );
  app2.use(
    "/api/admin/projects",
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminProjectsRouter()
  );
  app2.use(
    "/api/admin/messages",
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminMessagesRouter()
  );
  app2.use(
    "/api/admin",
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminWorkspaceRouter()
  );
  app2.use("/api/client/quotations", createClientQuotationRouter());
  app2.use("/api/portal/auth", createClientAuthRouter());
  app2.use(
    "/api/portal/messages",
    requireClientAuth,
    requireClientCsrf,
    createClientMessagesRouter()
  );
  app2.use(
    "/api/portal",
    requireClientAuth,
    requireClientCsrf,
    createClientPortalRouter()
  );
  app2.use(
    "/api/gmail",
    requireAuth,
    requireAdmin,
    requireCsrf,
    createGmailRouter()
  );
  app2.use("/api", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.status(404).json({
      ok: false,
      code: "API_NOT_FOUND",
      error: "Requested API endpoint was not found."
    });
  });
  app2.use(
    "/api",
    (err, _req, res, next) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      const typed = err;
      const status = typeof typed.status === "number" ? typed.status : typeof typed.statusCode === "number" ? typed.statusCode : 500;
      if (typed.type === "entity.parse.failed") {
        res.status(400).json({
          ok: false,
          code: "INVALID_JSON",
          error: "Invalid JSON request payload."
        });
        return;
      }
      if (typed.type === "entity.too.large") {
        res.status(413).json({
          ok: false,
          code: "PAYLOAD_TOO_LARGE",
          error: "Request payload is too large."
        });
        return;
      }
      console.error("[api-error]", typed.message || "Unhandled API error");
      res.status(status >= 400 && status < 600 ? status : 500).json({
        ok: false,
        code: "INTERNAL_API_ERROR",
        error: status === 400 ? "Invalid request payload." : "Internal server error while processing your request."
      });
    }
  );
  return app2;
}

// server/vercelEntry.ts
var app = createExpressApp();
var vercelEntry_default = app;
export {
  vercelEntry_default as default
};
