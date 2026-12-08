import type { ReactNode } from 'react';

import { FaAndroid, FaApple } from 'react-icons/fa';
import { LuGlobe } from 'react-icons/lu';

import type { SignupPlatform } from '@/lib/users/signup-platform';

const SIGNUP_PLATFORM_ICONS: Record<SignupPlatform, ReactNode> = {
  web: <LuGlobe className="size-4 text-muted-foreground" aria-hidden="true" />,
  ios: <FaApple className="size-4 text-foreground" aria-hidden="true" />,
  android: <FaAndroid className="size-4 text-foreground" aria-hidden="true" />,
};

/**
 * The users-list "Signup platform" cell as an icon, the way the signup-method
 * cell is: the name moves to `title` (hover) and `aria-label` (screen
 * readers). A member with no recorded platform has no icon to stand for it
 * and keeps the muted text.
 */
export function SignupPlatformIcon({
  platform,
  label,
}: {
  platform: SignupPlatform | null;
  label: string;
}) {
  if (!platform) {
    return <span className="whitespace-nowrap text-xs text-muted-foreground">{label}</span>;
  }
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex">
      {SIGNUP_PLATFORM_ICONS[platform]}
    </span>
  );
}
