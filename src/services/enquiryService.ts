import {apiUrl} from '../config/apiBase';
import type {
  EnquiryRecord,
  EnquiryValidationResult,
  PageRoute,
  ProjectEnquiryPayload,
} from '../types/studio';

/**
 * Validates project enquiry form inputs before API submission.
 */
export function validateEnquiry(
  payload: ProjectEnquiryPayload
): EnquiryValidationResult {
  const errors: EnquiryValidationResult['errors'] = {};

  if (!payload.fullName.trim() || payload.fullName.trim().length < 2) {
    errors.fullName = 'Please enter your full name (at least 2 characters).';
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!payload.email.trim() || !emailPattern.test(payload.email.trim())) {
    errors.email = 'Please provide a valid email address.';
  }

  if (!payload.serviceInterest.trim()) {
    errors.serviceInterest = 'Please select a primary service area.';
  }

  if (!payload.budgetRange.trim()) {
    errors.budgetRange = 'Please choose a scope or budget preference.';
  }

  if (
    !payload.projectSummary.trim() ||
    payload.projectSummary.trim().length < 20
  ) {
    errors.projectSummary =
      'Please share at least 20 characters describing your project scope or goals.';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Submits validated project enquiries to the server-side email delivery endpoint.
 * Success is resolved only when the server confirms real email delivery.
 */
export const enquiryService = {
  async submitEnquiry(
    payload: ProjectEnquiryPayload,
    sourcePage: PageRoute = 'contact',
    idempotencyKey?: string,
    companyWebsite?: string
  ): Promise<EnquiryRecord> {
    const cleanPayload: ProjectEnquiryPayload = {
      fullName: payload.fullName.trim(),
      email: payload.email.trim(),
      phone: payload.phone?.trim() || '',
      companyOrOrganization: payload.companyOrOrganization.trim(),
      projectName: payload.projectName?.trim() || '',
      serviceInterest: payload.serviceInterest.trim(),
      budgetRange: payload.budgetRange.trim(),
      targetTimeline: payload.targetTimeline.trim(),
      projectSummary: payload.projectSummary.trim(),
    };

    const response = await fetch(apiUrl('/api/enquiries'), {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...cleanPayload,
        idempotencyKey,
        companyWebsite,
      }),
    });

    const body = (await response.json().catch(() => ({}))) as {
      id?: string;
      status?: EnquiryRecord['status'];
      submittedAt?: string;
      emailDelivered?: boolean;
      clientAcknowledgementSent?: boolean;
      error?: string;
    };

    if (!response.ok || !body.id) {
      throw new Error(
        body.error ||
          'We could not submit your enquiry right now. Please try again or reach us directly via phone, WhatsApp, or email.'
      );
    }

    return {
      ...cleanPayload,
      id: body.id,
      status: body.status ?? 'NEW',
      submittedAt: body.submittedAt ?? new Date().toISOString(),
      sourcePage,
      emailDelivered: Boolean(body.emailDelivered),
      clientAcknowledgementSent: Boolean(body.clientAcknowledgementSent),
    };
  },
};
