/**
 * Where an email sign-up's failure is shown, and with which message: under
 * the field it is about, or, for one no field owns, in the form's
 * `FormError` box.
 */
export type SignUpError = {
  /** `null`: no one field owns it. */
  field: "password" | "confirm" | null;
  /** The `t()` key of the message. */
  key: string;
};

/** The two passwords differ: the confirmation field's error. */
export const PASSWORD_MISMATCH: SignUpError = {
  field: "confirm",
  key: "account.signUp.passwordMismatch",
};

/**
 * The error for a code from `/api/mobile/v1/sign-up` (or `callMobileApi`'s
 * own failure). The server checks the password's rules and answers
 * `password:<rule>`, which belongs to the password field; a rate limit and
 * any other failure belong to the form.
 *
 * The keys this returns: account.validation.password.{tooShort,
 * missingLetter,missingDigit,weak}, account.signUp.rateLimited,
 * account.signUp.emailSignUpError.
 */
export function signUpErrorOf(code: string | null | undefined): SignUpError {
  if (code?.startsWith("password:")) {
    return {
      field: "password",
      key: `account.validation.password.${code.slice("password:".length)}`,
    };
  }
  if (code === "rateLimited") {
    return { field: null, key: "account.signUp.rateLimited" };
  }
  return { field: null, key: "account.signUp.emailSignUpError" };
}
