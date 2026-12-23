'use server';

import { escapeHtml } from '@blindfold-chess/features/utils';
import { Resend } from 'resend';

import { notifyAdmins } from '@/lib/admin-notifications/notify';
import { db } from '@/lib/db';
import { guardByIpRateLimit } from '@/lib/security/rate-limit-ip';
import { captureError } from '@/lib/sentry/capture-error';
import { handleServerActionError } from '@/lib/server-action-error';

import type { ContactFormData } from './contact-schema';
import { contactFormSchema } from './contact-schema';

const resend = new Resend(process.env.RESEND_API_KEY);

export type ContactFormState = {
  success: boolean;
  error?: string;
};

export async function submitContactForm(data: ContactFormData): Promise<ContactFormState> {
  try {
    const ipRateLimited = await guardByIpRateLimit('contact');
    if (ipRateLimited) {
      return {
        success: false,
        error: 'Too many requests. Please try again later.',
      };
    }

    // Validate form data
    const validatedData = contactFormSchema.parse(data);

    // Send email using Resend
    const result = await resend.emails.send({
      from: process.env.CONTACT_FROM_EMAIL || 'onboarding@resend.dev',
      to: process.env.CONTACT_TO_EMAIL || 'delivered@resend.dev',
      subject: `[Blindfold Chess Contact] ${validatedData.subject}`,
      replyTo: validatedData.email,
      html: `
        <h2>New Contact Form Submission</h2>
        <p><strong>Name:</strong> ${escapeHtml(validatedData.name)}</p>
        <p><strong>Email:</strong> ${escapeHtml(validatedData.email)}</p>
        <p><strong>Subject:</strong> ${escapeHtml(validatedData.subject)}</p>
        <h3>Message:</h3>
        <p>${escapeHtml(validatedData.message).replace(/\n/g, '<br>')}</p>
      `,
    });

    if (result.error) {
      return handleServerActionError(
        new Error(result.error.message || 'Failed to send email'),
        '[submitContactForm] Resend API'
      );
    }

    // The message has been delivered, so a failure here must not be shown to
    // the sender: they would send it again. The row carries nothing of the
    // message or its sender.
    try {
      await notifyAdmins(db, { kind: 'contact_message' });
    } catch (notifyError) {
      captureError(notifyError, '[submitContactForm] admin notification');
    }

    return { success: true };
  } catch (error) {
    return handleServerActionError(error, '[submitContactForm]');
  }
}
