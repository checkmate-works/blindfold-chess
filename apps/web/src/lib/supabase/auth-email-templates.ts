/**
 * The auth emails' subjects and bodies as the hosted Supabase project stores
 * them, and how they differ from the ones in this repository.
 *
 * The hosted project never reads `supabase/config.toml`, so an edit there or
 * in `supabase/templates/` reaches production only through
 * `scripts/push-email-templates.ts`, which does the reading and the HTTP
 * calls around these pure functions.
 */
import { createTwoFilesPatch } from 'diff';
import { parse } from 'smol-toml';
import { z } from 'zod';

/** The emails this repository has a template for, by their name in `config.toml`. */
const TEMPLATE_NAMES = ['confirmation', 'recovery', 'email_change'] as const;
type TemplateName = (typeof TEMPLATE_NAMES)[number];

type SubjectField = `mailer_subjects_${TemplateName}`;
type BodyField = `mailer_templates_${TemplateName}_content`;
type AuthEmailField = SubjectField | BodyField;

/** The Management API's auth config fields this repository owns, and only those. */
export type AuthEmailPayload = Record<AuthEmailField, string>;

export type AuthEmailDifference = {
  field: AuthEmailField;
  kind: 'subject' | 'body';
  local: string;
  /** `null` when the hosted project returned no text for the field. */
  remote: string | null;
};

const templateSchema = z.object({
  subject: z.string().min(1),
  content_path: z.string().min(1),
});

const configSchema = z.object({
  auth: z.object({
    email: z.object({
      template: z.object({
        confirmation: templateSchema,
        recovery: templateSchema,
        email_change: templateSchema,
      }),
    }),
  }),
});

/**
 * Builds the six fields from the text of `config.toml`. `readTemplate` gets
 * each `content_path` as written there; the Supabase CLI resolves it against
 * the directory that holds `supabase/`, not against `config.toml`.
 *
 * Throws when a subject or path is missing or a body is blank, so that a
 * broken file cannot be sent as an empty email.
 */
export function buildAuthEmailPayload(
  configToml: string,
  readTemplate: (contentPath: string) => string
): AuthEmailPayload {
  const templates = configSchema.parse(parse(configToml)).auth.email.template;
  const fields = TEMPLATE_NAMES.flatMap((name): [AuthEmailField, string][] => {
    const { subject, content_path: contentPath } = templates[name];
    const body = readTemplate(contentPath);
    if (body.trim() === '') throw new Error(`${contentPath} is empty`);
    return [
      [`mailer_subjects_${name}`, subject],
      [`mailer_templates_${name}_content`, body],
    ];
  });
  return Object.fromEntries(fields) as AuthEmailPayload;
}

/**
 * The fields of `local` that the hosted auth config holds differently.
 *
 * Every other field of `remote` is ignored: they are not this repository's to
 * set, and some change by themselves (`custom_oauth_max_providers` was seen
 * going from 3 to 32767 after a PATCH that did not name it).
 */
export function diffAuthEmails(
  local: AuthEmailPayload,
  remote: Record<string, unknown>
): AuthEmailDifference[] {
  return (Object.keys(local) as AuthEmailField[]).flatMap((field) => {
    const value = remote[field];
    const remoteText = typeof value === 'string' ? value : null;
    if (remoteText === local[field]) return [];
    return [
      {
        field,
        kind: field.startsWith('mailer_subjects_') ? ('subject' as const) : ('body' as const),
        local: local[field],
        remote: remoteText,
      },
    ];
  });
}

/** A subject in full; a body as its two lengths and a unified diff. */
export function describeDifference({ field, kind, local, remote }: AuthEmailDifference): string {
  if (kind === 'subject') {
    return [
      field,
      `  production: ${remote === null ? '(not set)' : JSON.stringify(remote)}`,
      `  local:      ${JSON.stringify(local)}`,
    ].join('\n');
  }
  const remoteLength = remote === null ? 'not set' : `${remote.length} characters`;
  return [
    `${field} (production: ${remoteLength}, local: ${local.length} characters)`,
    createTwoFilesPatch('production', 'local', remote ?? '', local).trimEnd(),
  ].join('\n');
}
