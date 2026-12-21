import 'server-only';

import { TEXT_CHECK_REQUIRED_ENV } from '@/lib/content/text-check';
import { contentCheckMode } from '@/lib/moderation/content-check-runtime';
import { AVATAR_CHECK_REQUIRED_ENV } from '@/lib/users/avatar-check';

export type CheckEnvVar = { name: string; present: boolean };

/**
 * How one automated content check is set up in the running deployment, as
 * far as it can be told without calling AWS.
 *
 * - `mode`: `stub` outside production (local development, Preview), where the
 *   check never calls AWS and the variables are not read; `service` otherwise.
 * - `env`: whether each variable the check needs against the service is set.
 *   Presence only: the value never leaves this function.
 * - `status`: `stub`; `unconfigured` when the service is used and a variable
 *   is missing (the check then answers `unconfigured` and judges nothing);
 *   `configured` when every variable is set. `configured` says nothing about
 *   whether AWS accepts the values — that shows in the verdict counts, not
 *   here.
 */
export type CheckConfiguration = {
  mode: 'service' | 'stub';
  env: CheckEnvVar[];
  status: 'stub' | 'unconfigured' | 'configured';
};

/**
 * The {@link CheckConfiguration} for a check that needs `names`. A variable
 * set to the empty string counts as missing, as the checks themselves treat
 * it.
 */
export function checkConfiguration(names: readonly string[]): CheckConfiguration {
  const mode = contentCheckMode();
  const env = names.map((name) => ({ name, present: Boolean(process.env[name]) }));
  const status =
    mode === 'stub' ? 'stub' : env.every((v) => v.present) ? 'configured' : 'unconfigured';
  return { mode, env, status };
}

/** The avatar check's (Amazon Rekognition) {@link CheckConfiguration}. */
export function avatarCheckConfiguration(): CheckConfiguration {
  return checkConfiguration(AVATAR_CHECK_REQUIRED_ENV);
}

/** The post text check's (Amazon Bedrock Guardrails) {@link CheckConfiguration}. */
export function postTextCheckConfiguration(): CheckConfiguration {
  return checkConfiguration(TEXT_CHECK_REQUIRED_ENV);
}
