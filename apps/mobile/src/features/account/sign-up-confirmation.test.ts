import { afterEach, describe, expect, it, vi } from "vitest";

import { confirmSignUpCode } from "./sign-up-confirmation";

type Auth = Parameters<typeof confirmSignUpCode>[0];
type AuthErrorLike = { code: string | undefined; message: string };

const INPUT = {
  email: "player@example.com",
  token: "123456",
  password: "typed-on-sign-up-1",
};

/**
 * A stand-in for `supabase.auth` holding only the two calls the
 * confirmation makes. Each `updateUser` call takes the next queued answer.
 */
function fakeAuth(options: {
  verifyError?: AuthErrorLike | null;
  updateResults?: Array<AuthErrorLike | null | "throw">;
}) {
  const updateResults = [...(options.updateResults ?? [null])];
  const verifyOtp = vi.fn(async () => ({
    data: { user: null, session: null },
    error: options.verifyError ?? null,
  }));
  const updateUser = vi.fn(async () => {
    const next = updateResults.shift() ?? null;
    if (next === "throw") throw new Error("network down");
    return { data: { user: null }, error: next };
  });
  return {
    auth: { verifyOtp, updateUser } as unknown as Auth,
    verifyOtp,
    updateUser,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("confirmSignUpCode", () => {
  it("verifies the code typed for the address as an email OTP", async () => {
    const { auth, verifyOtp } = fakeAuth({});
    await confirmSignUpCode(auth, INPUT);
    expect(verifyOtp).toHaveBeenCalledWith({
      email: INPUT.email,
      token: INPUT.token,
      type: "email",
    });
  });

  it("reports the error code and leaves the password alone when the code is refused", async () => {
    const { auth, updateUser } = fakeAuth({
      verifyError: { code: "otp_expired", message: "expired" },
    });
    const result = await confirmSignUpCode(auth, INPUT);
    expect(result).toEqual({ ok: false, code: "otp_expired" });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("sets the password typed on the sign-up screen once the code is confirmed", async () => {
    const { auth, updateUser } = fakeAuth({ updateResults: [null] });
    const result = await confirmSignUpCode(auth, INPUT);
    expect(result).toEqual({ ok: true, passwordSet: true });
    expect(updateUser).toHaveBeenCalledTimes(1);
    expect(updateUser).toHaveBeenCalledWith({ password: INPUT.password });
  });

  it("counts the password as set when the account already has that password", async () => {
    const { auth, updateUser } = fakeAuth({
      updateResults: [{ code: "same_password", message: "same" }],
    });
    const result = await confirmSignUpCode(auth, INPUT);
    expect(result).toEqual({ ok: true, passwordSet: true });
    expect(updateUser).toHaveBeenCalledTimes(1);
  });

  it("tries the password once more after a failed first attempt", async () => {
    const { auth, updateUser } = fakeAuth({
      updateResults: [{ code: "unexpected_failure", message: "boom" }, null],
    });
    const result = await confirmSignUpCode(auth, INPUT);
    expect(result).toEqual({ ok: true, passwordSet: true });
    expect(updateUser).toHaveBeenCalledTimes(2);
    expect(updateUser).toHaveBeenNthCalledWith(2, { password: INPUT.password });
  });

  it("treats a thrown update like a failed one and retries it", async () => {
    const { auth, updateUser } = fakeAuth({ updateResults: ["throw", null] });
    const result = await confirmSignUpCode(auth, INPUT);
    expect(result).toEqual({ ok: true, passwordSet: true });
    expect(updateUser).toHaveBeenCalledTimes(2);
  });

  it("stays confirmed but reports the password unset after two failures", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { auth, updateUser } = fakeAuth({
      updateResults: [
        { code: "unexpected_failure", message: "boom" },
        { code: "unexpected_failure", message: "boom" },
      ],
    });
    const result = await confirmSignUpCode(auth, INPUT);
    expect(result).toEqual({ ok: true, passwordSet: false });
    expect(updateUser).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
