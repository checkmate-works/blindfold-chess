/**
 * The shortest password sign-up accepts. It must equal Supabase's
 * "Minimum password length" (Authentication > Settings > Password), which
 * enforces it for every client; web checks it before sending and mobile
 * names it in its placeholder and error copy.
 */
export const MIN_PASSWORD_LENGTH = 6;
