import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  type AuthEmailPayload,
  buildAuthEmailPayload,
  describeDifference,
  diffAuthEmails,
} from './auth-email-templates';

const CONFIG = `
[auth]
site_url = "http://localhost:3000"

[auth.email.template.confirmation]
subject = "Confirm"
content_path = "./supabase/templates/confirmation.html"

[auth.email.template.recovery]
subject = "Reset"
content_path = "./supabase/templates/recovery.html"

[auth.email.template.email_change]
subject = "Change"
content_path = "./supabase/templates/email_change.html"
`;

const PAYLOAD: AuthEmailPayload = {
  mailer_subjects_confirmation: 'Confirm',
  mailer_templates_confirmation_content: '<p>confirm</p>\n',
  mailer_subjects_recovery: 'Reset',
  mailer_templates_recovery_content: '<p>reset</p>\n',
  mailer_subjects_email_change: 'Change',
  mailer_templates_email_change_content: '<p>change</p>\n',
};

describe('buildAuthEmailPayload', () => {
  it('maps the three templates to the six Management API fields and nothing else', () => {
    const bodies: Record<string, string> = {
      './supabase/templates/confirmation.html': '<p>confirm</p>\n',
      './supabase/templates/recovery.html': '<p>reset</p>\n',
      './supabase/templates/email_change.html': '<p>change</p>\n',
    };
    expect(buildAuthEmailPayload(CONFIG, (contentPath) => bodies[contentPath]!)).toEqual(PAYLOAD);
  });

  it('refuses a config without a subject', () => {
    expect(() =>
      buildAuthEmailPayload(CONFIG.replace('subject = "Reset"', ''), () => '<p></p>')
    ).toThrow(/subject/);
  });

  it('refuses a blank body', () => {
    expect(() => buildAuthEmailPayload(CONFIG, () => '\n')).toThrow(
      './supabase/templates/confirmation.html is empty'
    );
  });

  it("reads this repository's own config.toml and templates", () => {
    const root = path.resolve(__dirname, '../../..');
    const payload = buildAuthEmailPayload(
      readFileSync(path.join(root, 'supabase/config.toml'), 'utf8'),
      (contentPath) => readFileSync(path.resolve(root, contentPath), 'utf8')
    );
    // Each body links with its own `type`, so a swapped path shows here.
    expect(payload.mailer_templates_confirmation_content).toMatch(/token_hash=.*&type=signup"/);
    expect(payload.mailer_templates_recovery_content).toContain('&type=recovery"');
    expect(payload.mailer_templates_email_change_content).toContain('&type=email_change"');
  });
});

describe('diffAuthEmails', () => {
  it('finds nothing when the six fields match, whatever the other fields hold', () => {
    expect(
      diffAuthEmails(PAYLOAD, {
        ...PAYLOAD,
        custom_oauth_max_providers: 32767,
        mailer_subjects_invite: 'You have been invited',
      })
    ).toEqual([]);
  });

  it('reports only the fields that differ', () => {
    expect(
      diffAuthEmails(PAYLOAD, { ...PAYLOAD, mailer_subjects_recovery: 'Reset Your Password' })
    ).toEqual([
      {
        field: 'mailer_subjects_recovery',
        kind: 'subject',
        local: 'Reset',
        remote: 'Reset Your Password',
      },
    ]);
  });

  it('reports a field the project has no value for', () => {
    const { mailer_subjects_recovery: _, ...withoutSubject } = PAYLOAD;
    const remote = { ...withoutSubject, mailer_templates_recovery_content: null };
    expect(diffAuthEmails(PAYLOAD, remote)).toMatchObject([
      { field: 'mailer_subjects_recovery', kind: 'subject', remote: null },
      { field: 'mailer_templates_recovery_content', kind: 'body', remote: null },
    ]);
  });
});

describe('describeDifference', () => {
  it('shows both subjects in full', () => {
    const text = describeDifference({
      field: 'mailer_subjects_recovery',
      kind: 'subject',
      local: 'Reset',
      remote: 'Reset Your Password',
    });
    expect(text).toContain('production: "Reset Your Password"');
    expect(text).toContain('local:      "Reset"');
  });

  it('shows a body as its lengths and a unified diff', () => {
    const text = describeDifference({
      field: 'mailer_templates_recovery_content',
      kind: 'body',
      local: '<h1>Hi</h1>\n<p>new</p>\n',
      remote: '<h1>Hi</h1>\n<p>old</p>\n',
    });
    expect(text).toContain('production: 23 characters, local: 23 characters');
    expect(text).toContain('\n <h1>Hi</h1>\n-<p>old</p>\n+<p>new</p>');
  });
});
