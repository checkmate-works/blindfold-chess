'use client';

import { useState } from 'react';

/**
 * A localized submit error. A plain string is the form's own, shown in the
 * banner above the fields; `{ field, message }` belongs to one field, shown
 * under it (`AuthField`'s `error`), so the user is pointed at the box to
 * retype. `field` is the field's `id`.
 */
export type AuthSubmitError = string | { field: string; message: string };

/**
 * Owns the state machine shared by every email/password auth form (sign-in,
 * sign-up, forgot-password, reset-password): the error / `isLoading` state,
 * the `preventDefault` → clear → optional validate → set-loading → run-action
 * flow, the `'error' in result` server-error discrimination, and the
 * thrown-error catch. Each form supplies only the bits that differ — the
 * action, how to localize an error code, what to do on success, and any
 * pre-submit validation.
 */
interface UseAuthSubmitOptions<TSuccess extends object> {
  /** The server action to invoke on submit. */
  action: () => Promise<{ error: string } | TSuccess>;
  /**
   * Map a server-action error code to a localized message, the form's or a
   * field's. Also invoked with `'unknown'` when the action throws, so the
   * same generic-fallback path handles both cases.
   */
  resolveError: (error: string) => AuthSubmitError;
  /** Run on success — typically navigates away or flips local UI state. */
  onSuccess: (result: TSuccess) => void;
  /**
   * Optional synchronous pre-submit validation. Return a localized error to
   * abort before the action runs, or `null` to proceed.
   */
  validate?: () => AuthSubmitError | null;
}

export interface UseAuthSubmitReturn {
  /** The form's error for the banner; `''` when there is none. */
  error: string;
  /** The error of the field with this `id`, or `null`. */
  fieldError: (field: string) => string | null;
  /**
   * Clears the error. Call it when the user edits a field: they are acting
   * on it, and a field left red while being retyped reads as still wrong.
   */
  clearError: () => void;
  isLoading: boolean;
  handleSubmit: (e: React.SubmitEvent) => Promise<void>;
}

export function useAuthSubmit<TSuccess extends object>({
  action,
  resolveError,
  onSuccess,
  validate,
}: UseAuthSubmitOptions<TSuccess>): UseAuthSubmitReturn {
  const [submitError, setSubmitError] = useState<AuthSubmitError | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.SubmitEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (validate) {
      const validationError = validate();
      if (validationError) {
        setSubmitError(validationError);
        return;
      }
    }

    setIsLoading(true);
    try {
      const result = await action();
      if ('error' in result) {
        setSubmitError(resolveError(result.error));
        setIsLoading(false);
        return;
      }
      // On success the form typically navigates away (or swaps to a "sent"
      // view), so `isLoading` is intentionally left set.
      onSuccess(result);
    } catch {
      setSubmitError(resolveError('unknown'));
      setIsLoading(false);
    }
  };

  return {
    error: typeof submitError === 'string' ? submitError : '',
    fieldError: (field) =>
      submitError !== null && typeof submitError !== 'string' && submitError.field === field
        ? submitError.message
        : null,
    clearError: () => setSubmitError(null),
    isLoading,
    handleSubmit,
  };
}
