import type { ReactNode } from 'react';

import { FaApple } from 'react-icons/fa';

import type { SignupMethod } from '../_lib/signup-method';

/** Envelope outline, for email + password signups. */
function EnvelopeIcon() {
  return (
    <svg
      className="size-4 text-muted-foreground"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
    </svg>
  );
}

/** The four-colour Google "G". */
function GoogleIcon() {
  return (
    <svg className="size-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

/** The Apple mark, in the text colour as Apple's own monochrome logo is. */
function AppleIcon() {
  return <FaApple className="size-4 text-foreground" aria-hidden="true" />;
}

const SIGNUP_METHOD_ICONS: Record<Exclude<SignupMethod, 'unknown'>, ReactNode> = {
  google: <GoogleIcon />,
  apple: <AppleIcon />,
  email: <EnvelopeIcon />,
};

/**
 * The users-list "Signup method" cell as an icon. The name moves to `title`
 * (hover) and `aria-label` (screen readers), so the column stays narrow and
 * scans at a glance. `unknown` has no icon to stand for it and keeps its text.
 */
export function SignupMethodIcon({ method, label }: { method: SignupMethod; label: string }) {
  if (method === 'unknown') {
    return <span className="text-xs text-muted-foreground">{label}</span>;
  }
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex">
      {SIGNUP_METHOD_ICONS[method]}
    </span>
  );
}
