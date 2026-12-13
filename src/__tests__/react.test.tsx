import * as React from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  EmailVerificationRequiredAlert,
  EmailVerifiedCard,
  ForgotPasswordForm,
  ResetPasswordForm,
  SOCIAL_PROVIDER_IDS,
  SignInForm,
  SignInModal,
  SignUpForm,
  SocialAuthButtons,
  useResendCooldown,
  type AuthAdapter,
  type ResendCooldownStatus,
} from "../index";

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface NodeProcessLike {
  on(event: string, listener: (reason: unknown) => void): void;
  off(event: string, listener: (reason: unknown) => void): void;
}

async function captureUnhandledRejections(
  run: () => Promise<void>,
): Promise<unknown[]> {
  const proc = (globalThis as { process?: NodeProcessLike }).process;
  const captured: unknown[] = [];
  const handler = (reason: unknown) => {
    captured.push(reason);
  };
  proc?.on("unhandledRejection", handler);
  try {
    await run();
    await new Promise((r) => setTimeout(r, 0));
    return captured;
  } finally {
    proc?.off("unhandledRejection", handler);
  }
}

afterEach(() => {
  vi.useRealTimers();
});

describe("SocialAuthButtons", () => {
  it("renders all 7 built-in brand providers as OAuth links when no signInSocial handler is passed", () => {
    render(
      <SocialAuthButtons
        providers={SOCIAL_PROVIDER_IDS}
        nextUrl="/workspace"
      />,
    );

    expect(screen.getByText("Continue with GitHub").closest("a")?.getAttribute("href")).toBe(
      "/auth/github/redirect?next=%2Fworkspace",
    );
    expect(screen.getByText("Continue with Google")).toBeTruthy();
    expect(screen.getByText("Continue with Discord")).toBeTruthy();
    expect(screen.getByText("Continue with GitLab")).toBeTruthy();
    expect(screen.getByText("Continue with Linear")).toBeTruthy();
    expect(screen.getByText("Continue with X")).toBeTruthy();
    expect(screen.getByText("Continue with Apple")).toBeTruthy();
  });

  it("invokes authAdapter.signInSocial and surfaces errors", async () => {
    const signInSocial = vi
      .fn<NonNullable<AuthAdapter["signInSocial"]>>()
      .mockResolvedValueOnce({ ok: false, error: "OAuth popup closed" });
    const onError = vi.fn();

    render(
      <SocialAuthButtons
        providers={["github", "linear"]}
        authAdapter={{ signInSocial }}
        nextUrl="/app"
        onError={onError}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Continue with Linear" }));

    await waitFor(() => {
      expect(signInSocial).toHaveBeenCalledWith({
        provider: "linear",
        next: "/app",
      });
    });

    expect((await screen.findByRole("alert")).textContent).toContain(
      "OAuth popup closed",
    );
    expect(onError).toHaveBeenCalledWith("linear", "OAuth popup closed");
  });
});

describe("SignInForm & SignInModal", () => {
  it("submits credentials through authAdapter and handles remember switch and navigation", async () => {
    const signInEmail = vi
      .fn<NonNullable<AuthAdapter["signInEmail"]>>()
      .mockResolvedValue({ ok: true, redirectTo: "/dashboard" });
    const onSuccess = vi.fn();
    const onNavigate = vi.fn();

    render(
      <SignInForm
        appName="Acme"
        authAdapter={{ signInEmail }}
        nextUrl="/dashboard"
        onSuccess={onSuccess}
        onNavigate={onNavigate}
      />,
    );

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "kitze@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "supersecret123" },
    });

    const rememberSwitch = screen.getByRole("switch");
    expect(rememberSwitch.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(rememberSwitch);
    expect(rememberSwitch.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(signInEmail).toHaveBeenCalledWith({
        email: "kitze@example.com",
        password: "supersecret123",
        remember: false,
        next: "/dashboard",
      });
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("Forgot password?"));
    expect(onNavigate).toHaveBeenCalledWith("/forgot-password");
  });

  it("opens SignInModal, closes on Escape, reopens, and closes on successful login", async () => {
    const signInEmail = vi
      .fn<NonNullable<AuthAdapter["signInEmail"]>>()
      .mockResolvedValue({ ok: true });

    function ControlledModal() {
      const [open, setOpen] = React.useState(true);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open sign in
          </button>
          <SignInModal
            open={open}
            onOpenChange={setOpen}
            authAdapter={{ signInEmail }}
          />
        </div>
      );
    }

    render(<ControlledModal />);

    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Open sign in" }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "user@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});

describe("SignUpForm, ForgotPasswordForm, ResetPasswordForm & EmailVerifiedCard", () => {
  it("validates password confirmation mismatch before calling signUpEmail", async () => {
    const signUpEmail = vi.fn();

    render(
      <SignUpForm
        authAdapter={{ signUpEmail }}
        showVerificationSentState={true}
      />,
    );

    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "Alex" },
    });
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "alex@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "password123" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "different123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));

    expect(await screen.findByText("Passwords do not match.")).toBeTruthy();
    expect(signUpEmail).not.toHaveBeenCalled();

    signUpEmail.mockResolvedValueOnce({ ok: true });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));

    await waitFor(() => {
      expect(signUpEmail).toHaveBeenCalledWith({
        name: "Alex",
        email: "alex@example.com",
        password: "password123",
        passwordConfirmation: "password123",
        next: "/app",
      });
    });

    expect(await screen.findByText("Check your email")).toBeTruthy();
  });

  it("handles forgot password and reset password flows", async () => {
    const forgotPassword = vi.fn().mockResolvedValue({
      ok: true,
      message: "Reset link sent to inbox.",
    });

    const { unmount } = render(
      <ForgotPasswordForm authAdapter={{ forgotPassword }} />,
    );

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "alex@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send Reset Link" }));

    expect(await screen.findByText("Reset link sent to inbox.")).toBeTruthy();
    unmount();

    const resetPassword = vi.fn().mockResolvedValue({ ok: true });
    render(
      <ResetPasswordForm
        token="tok_123"
        email="alex@example.com"
        authAdapter={{ resetPassword }}
      />,
    );

    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "newsecret123" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "newsecret123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update Password" }));

    await waitFor(() => {
      expect(resetPassword).toHaveBeenCalledWith({
        token: "tok_123",
        email: "alex@example.com",
        password: "newsecret123",
        passwordConfirmation: "newsecret123",
      });
    });
  });

  it("renders EmailVerifiedCard with primary and secondary actions", () => {
    const onNavigate = vi.fn();
    render(
      <EmailVerifiedCard
        email="alex@example.com"
        appName="Acme"
        primaryHref="/app"
        secondaryLabel="Open Settings"
        secondaryHref="/settings"
        onNavigate={onNavigate}
      />,
    );

    expect(screen.getByText("Your email is verified!")).toBeTruthy();
    expect(screen.getByText(/alex@example\.com/)).toBeTruthy();
    fireEvent.click(screen.getByText("Continue to Workspace"));
    expect(onNavigate).toHaveBeenCalledWith("/app");
    fireEvent.click(screen.getByText("Open Settings"));
    expect(onNavigate).toHaveBeenCalledWith("/settings");
  });
});

describe("EmailVerificationRequiredAlert & useResendCooldown", () => {
  it("runs a live 60s countdown after resending and re-enables once cooldown expires", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T10:00:00.000Z"));

    const resendVerification = vi.fn().mockResolvedValue({ ok: true });

    render(
      <EmailVerificationRequiredAlert
        email="alex@example.com"
        authAdapter={{ resendVerification }}
      />,
    );

    const button = screen.getByRole("button", {
      name: /Resend verification email/i,
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(button);
      await Promise.resolve();
    });

    expect(resendVerification).toHaveBeenCalledWith({
      email: "alex@example.com",
    });
    expect(button.disabled).toBe(true);
    expect(screen.getByText(/You can resend again in 60s\./)).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.getByText(/You can resend again in 30s\./)).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    expect(button.disabled).toBe(false);
  });

  it("enforces hourly resend limit after 5 sends within an hour", async () => {
    vi.useFakeTimers();
    const base = new Date("2026-12-06T10:00:00.000Z").getTime();
    vi.setSystemTime(base);

    const previousSends = [
      base - 20 * 60_000,
      base - 15 * 60_000,
      base - 10 * 60_000,
      base - 5 * 60_000,
    ];
    const resendVerification = vi.fn().mockResolvedValue({ ok: true });

    render(
      <EmailVerificationRequiredAlert
        authAdapter={{ resendVerification }}
        initialTimestamps={previousSends}
      />,
    );

    const button = screen.getByRole("button") as HTMLButtonElement;
    expect(button.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(button);
      await Promise.resolve();
    });

    expect(button.disabled).toBe(true);
    expect(screen.getByText(/Hourly limit reached \(5\/5\)/)).toBeTruthy();
  });
});

describe("useResendCooldown regressions", () => {
  it("returns accurate synchronous status from recordSend() when reaching the hourly limit", () => {
    vi.useFakeTimers();
    const base = new Date("2026-12-06T10:00:00.000Z").getTime();
    vi.setSystemTime(base);

    const previousSends = [
      base - 20 * 60_000,
      base - 15 * 60_000,
      base - 10 * 60_000,
      base - 5 * 60_000,
    ];

    const { result } = renderHook(() =>
      useResendCooldown({ initialTimestamps: previousSends }),
    );

    let returned!: ResendCooldownStatus;
    act(() => {
      returned = result.current.recordSend(base);
    });

    expect(returned.sendsInLastHour).toBe(5);
    expect(returned.canResend).toBe(false);
    expect(returned.reason).toBe("hourly_limit");
    expect(returned).toEqual(result.current.status);
  });

  it("writes to localStorage exactly once per recordSend() under React.StrictMode", () => {
    const setItemSpy = vi.spyOn(window.localStorage, "setItem");

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <React.StrictMode>{children}</React.StrictMode>
    );

    const { result } = renderHook(
      () => useResendCooldown({ storageKey: "strict-mode-key" }),
      { wrapper },
    );

    act(() => {
      result.current.recordSend(1_700_000_000_000);
    });

    expect(setItemSpy).toHaveBeenCalledTimes(1);
    setItemSpy.mockRestore();
  });

  it("advances stale clock when rerendered with an already-expired deadline", () => {
    vi.useFakeTimers();
    const t1000 = new Date("2026-12-06T10:00:00.000Z").getTime();
    vi.setSystemTime(t1000);

    const { result, rerender } = renderHook(
      ({ initialStatus }: { initialStatus?: ResendCooldownStatus | null }) =>
        useResendCooldown({ initialStatus }),
      { initialProps: { initialStatus: null as ResendCooldownStatus | null } },
    );

    expect(result.current.canResend).toBe(true);

    // Advance system clock while idle, then supply a deadline that already passed.
    vi.setSystemTime(t1000 + 5 * 60_000);
    rerender({
      initialStatus: {
        canResend: false,
        canResendAt: new Date(t1000 + 4 * 60_000).toISOString(),
        maxPerHour: 5,
        sendsInLastHour: 1,
        reason: "cooldown",
      },
    });

    expect(result.current.canResend).toBe(true);
    expect(result.current.remainingMs).toBe(0);
  });

  it("expires historical sendsInLastHour while in the ready state without user interaction", () => {
    vi.useFakeTimers();
    const base = new Date("2026-12-06T10:00:00.000Z").getTime();
    vi.setSystemTime(base);

    const { result } = renderHook(() =>
      useResendCooldown({ cooldownMs: 60_000, windowMs: 60 * 60_000 }),
    );

    act(() => {
      result.current.recordSend(base);
    });
    expect(result.current.canResend).toBe(false);
    expect(result.current.sendsInLastHour).toBe(1);

    act(() => {
      vi.advanceTimersByTime(61_000);
    });
    expect(result.current.canResend).toBe(true);
    expect(result.current.sendsInLastHour).toBe(1);

    act(() => {
      vi.advanceTimersByTime(60 * 60_000);
    });
    expect(result.current.canResend).toBe(true);
    expect(result.current.sendsInLastHour).toBe(0);
  });

  it("handles undated blocked, expired, and refreshed server statuses consistently", () => {
    vi.useFakeTimers();
    const base = new Date("2026-12-06T10:00:00.000Z").getTime();
    vi.setSystemTime(base);

    // Undated blocked status stays blocked and renders without (0s)
    const undatedBlocked: ResendCooldownStatus = {
      canResend: false,
      canResendAt: null,
      maxPerHour: 5,
      sendsInLastHour: 5,
      reason: "hourly_limit",
    };

    const { unmount } = render(
      <EmailVerificationRequiredAlert
        onResend={vi.fn()}
        initialStatus={undatedBlocked}
      />,
    );
    const btn = screen.getByRole("button") as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).not.toContain("(0s)");
    expect(screen.getByText(/Please try again later\./)).toBeTruthy();
    unmount();

    // Expired server snapshot drops sendsInLastHour after window elapses, and
    // refreshed server snapshot lowers count immediately.
    const { result } = renderHook(() =>
      useResendCooldown({
        windowMs: 60 * 60_000,
        initialStatus: {
          canResend: false,
          canResendAt: new Date(base + 60_000).toISOString(),
          maxPerHour: 5,
          sendsInLastHour: 4,
          reason: "cooldown",
        },
      }),
    );

    expect(result.current.sendsInLastHour).toBe(4);
    expect(result.current.canResend).toBe(false);

    act(() => {
      result.current.syncServerStatus({
        canResend: true,
        canResendAt: null,
        maxPerHour: 5,
        sendsInLastHour: 2,
        reason: "ready",
      });
    });
    expect(result.current.canResend).toBe(true);
    expect(result.current.sendsInLastHour).toBe(2);

    act(() => {
      vi.advanceTimersByTime(60 * 60_000 + 1_000);
    });
    expect(result.current.sendsInLastHour).toBe(0);
  });

  it("does not double-count overlapping initialTimestamps and persisted localStorage history", () => {
    vi.useFakeTimers();
    const base = new Date("2026-12-06T10:00:00.000Z").getTime();
    vi.setSystemTime(base);

    const shared = [base - 300_000, base - 200_000, base - 100_000];
    window.localStorage.setItem("overlap-key", JSON.stringify(shared));

    const { result } = renderHook(() =>
      useResendCooldown({
        storageKey: "overlap-key",
        initialTimestamps: shared,
      }),
    );

    expect(result.current.sendsInLastHour).toBe(3);
  });

  it("isolates timestamps when storageKey changes without remounting", () => {
    vi.useFakeTimers();
    const base = new Date("2026-12-06T10:00:00.000Z").getTime();
    vi.setSystemTime(base);

    const keyAHistory = [base - 300_000];
    const keyBHistory = [base - 400_000, base - 200_000];
    window.localStorage.setItem("acct-a", JSON.stringify(keyAHistory));
    window.localStorage.setItem("acct-b", JSON.stringify(keyBHistory));

    const { result, rerender } = renderHook(
      ({ storageKey }: { storageKey: string }) =>
        useResendCooldown({ storageKey }),
      { initialProps: { storageKey: "acct-a" } },
    );

    expect(result.current.sendsInLastHour).toBe(1);

    rerender({ storageKey: "acct-b" });
    expect(result.current.sendsInLastHour).toBe(2);

    act(() => {
      result.current.recordSend(base);
    });

    expect(JSON.parse(window.localStorage.getItem("acct-a") ?? "[]")).toEqual(
      keyAHistory,
    );
    expect(JSON.parse(window.localStorage.getItem("acct-b") ?? "[]")).toEqual([
      ...keyBHistory,
      base,
    ]);
  });

  it("reconciles concurrent updates across tabs and StorageEvents without overwriting", () => {
    vi.useFakeTimers();
    const base = new Date("2026-12-06T10:00:00.000Z").getTime();
    vi.setSystemTime(base);

    const hookA = renderHook(() =>
      useResendCooldown({ storageKey: "shared-tab-key" }),
    );
    const hookB = renderHook(() =>
      useResendCooldown({ storageKey: "shared-tab-key" }),
    );

    act(() => {
      hookA.result.current.recordSend(base);
    });
    expect(hookA.result.current.sendsInLastHour).toBe(1);
    expect(hookB.result.current.sendsInLastHour).toBe(1);

    // Simulate another tab writing an independent event and firing StorageEvent.
    const otherTabTs = base + 2_000;
    const otherTabList = [base, otherTabTs];
    window.localStorage.setItem("shared-tab-key", JSON.stringify(otherTabList));
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "shared-tab-key",
          newValue: JSON.stringify(otherTabList),
        }),
      );
    });

    expect(hookA.result.current.sendsInLastHour).toBe(2);
    expect(hookB.result.current.sendsInLastHour).toBe(2);

    const thirdTs = base + 3_000;
    act(() => {
      hookB.result.current.recordSend(thirdTs);
    });
    expect(hookA.result.current.sendsInLastHour).toBe(3);
    expect(hookB.result.current.sendsInLastHour).toBe(3);
  });

  it("hydrates without mismatch when localStorage is prepopulated before hydrateRoot", async () => {
    const now = Date.now();
    window.localStorage.setItem("ssr-hydrate-key", JSON.stringify([now]));

    const element = (
      <EmailVerificationRequiredAlert
        email="ssr@example.com"
        storageKey="ssr-hydrate-key"
        onResend={vi.fn()}
      />
    );

    const ssrHtml = renderToString(element);
    const container = document.createElement("div");
    container.innerHTML = ssrHtml;
    document.body.appendChild(container);

    const recoverableErrors: unknown[] = [];
    let root: ReturnType<typeof hydrateRoot> | null = null;

    try {
      await act(async () => {
        root = hydrateRoot(container, element, {
          onRecoverableError(error) {
            recoverableErrors.push(error);
          },
        });
      });

      expect(recoverableErrors).toEqual([]);
      const btn = container.querySelector(
        '[data-slot="email-verification-resend-button"]',
      ) as HTMLButtonElement | null;
      expect(btn?.disabled).toBe(true);
    } finally {
      await act(async () => {
        root?.unmount();
      });
      container.remove();
    }
  });

  it("persists timestamps in localStorage (isolation test 1 of 2)", () => {
    const { result } = renderHook(() =>
      useResendCooldown({ storageKey: "isolation-shared-key" }),
    );
    expect(result.current.sendsInLastHour).toBe(0);
    act(() => {
      result.current.recordSend(Date.now());
    });
    expect(result.current.sendsInLastHour).toBe(1);
  });

  it("starts with clean localStorage in subsequent tests (isolation test 2 of 2)", () => {
    const { result } = renderHook(() =>
      useResendCooldown({ storageKey: "isolation-shared-key" }),
    );
    expect(result.current.sendsInLastHour).toBe(0);
  });
});

describe("Auth forms, modal, and navigation regressions", () => {
  it("renders a visible alert banner when any form adapter returns { ok: false } without error", async () => {
    // SignInForm
    const r1 = render(
      <SignInForm authAdapter={{ signInEmail: vi.fn().mockResolvedValue({ ok: false }) }} />,
    );
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "a@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "secret123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Invalid email or password.",
    );
    r1.unmount();

    // SignUpForm
    const r2 = render(
      <SignUpForm authAdapter={{ signUpEmail: vi.fn().mockResolvedValue({ ok: false, error: "   " }) }} />,
    );
    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "Alex" },
    });
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "a@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "secret123" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "secret123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Unable to create account.",
    );
    r2.unmount();

    // ForgotPasswordForm
    const r3 = render(
      <ForgotPasswordForm
        authAdapter={{ forgotPassword: vi.fn().mockResolvedValue({ ok: false }) }}
      />,
    );
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "a@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send Reset Link" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Unable to send reset link.",
    );
    r3.unmount();

    // ResetPasswordForm with unrendered field error (token)
    const r4 = render(
      <ResetPasswordForm
        token="expired_tok"
        email="a@example.com"
        authAdapter={{
          resetPassword: vi.fn().mockResolvedValue({
            ok: false,
            fieldErrors: { token: "Reset token is invalid." },
          }),
        }}
      />,
    );
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "newsecret123" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "newsecret123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update Password" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Reset token is invalid.",
    );
    r4.unmount();
  });

  it("disables submit and resend actions when no corresponding adapter handler is provided", () => {
    const r1 = render(<SignInForm />);
    expect((screen.getByRole("button", { name: "Sign in" }) as HTMLButtonElement).disabled).toBe(true);
    r1.unmount();

    const r2 = render(<SignUpForm />);
    expect((screen.getByRole("button", { name: "Create Account" }) as HTMLButtonElement).disabled).toBe(true);
    r2.unmount();

    const r3 = render(<ForgotPasswordForm />);
    expect((screen.getByRole("button", { name: "Send Reset Link" }) as HTMLButtonElement).disabled).toBe(true);
    r3.unmount();

    const r4 = render(<ResetPasswordForm token="tok" email="a@example.com" />);
    expect((screen.getByRole("button", { name: "Update Password" }) as HTMLButtonElement).disabled).toBe(true);
    r4.unmount();

    const r5 = render(<EmailVerificationRequiredAlert email="a@example.com" />);
    expect((screen.getByRole("button", { name: /Resend verification email/i }) as HTMLButtonElement).disabled).toBe(true);
    r5.unmount();
  });

  it("validates empty and malformed emails in SignUpForm and ResetPasswordForm", async () => {
    const signUpEmail = vi.fn();
    const r1 = render(<SignUpForm authAdapter={{ signUpEmail }} />);

    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "Alex" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "password123" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));

    expect(await screen.findByText("Please enter your email address.")).toBeTruthy();
    expect(signUpEmail).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "not-an-email" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));
    expect(await screen.findByText("Please enter a valid email address.")).toBeTruthy();
    expect(signUpEmail).not.toHaveBeenCalled();
    r1.unmount();

    const resetPassword = vi.fn();
    const r2 = render(
      <ResetPasswordForm token="tok" authAdapter={{ resetPassword }} />,
    );
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "password123" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update Password" }));
    expect(await screen.findByText("Please enter your email address.")).toBeTruthy();
    expect(resetPassword).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "bad-email" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update Password" }));
    expect(await screen.findByText("Please enter a valid email address.")).toBeTruthy();
    expect(resetPassword).not.toHaveBeenCalled();
    r2.unmount();
  });

  it("does not misclassify consumer callback errors as auth failures or invoke onError twice", async () => {
    // 1. SignInForm onSuccess throws
    const onSuccessThrows = vi.fn(() => {
      throw new Error("router navigation crashed");
    });
    const onErrorSpy = vi.fn();

    const rejections1 = await captureUnhandledRejections(async () => {
      const { unmount } = render(
        <SignInForm
          authAdapter={{ signInEmail: vi.fn().mockResolvedValue({ ok: true }) }}
          onSuccess={onSuccessThrows}
          onError={onErrorSpy}
        />,
      );
      fireEvent.change(screen.getByLabelText("Email"), {
        target: { value: "a@example.com" },
      });
      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: "password123" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

      await waitFor(() => {
        expect(onSuccessThrows).toHaveBeenCalledTimes(1);
      });
      expect(onErrorSpy).not.toHaveBeenCalled();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(
        (screen.getByRole("button", { name: "Sign in" }) as HTMLButtonElement).disabled,
      ).toBe(false);
      unmount();
    });
    expect(rejections1).toHaveLength(1);

    // 2. SignInForm onError throws -> must not invoke onError a second time
    const onErrorThrows = vi.fn(() => {
      throw new Error("telemetry crashed");
    });

    const rejections2 = await captureUnhandledRejections(async () => {
      const { unmount } = render(
        <SignInForm
          authAdapter={{
            signInEmail: vi.fn().mockResolvedValue({
              ok: false,
              error: "Bad credentials",
            }),
          }}
          onError={onErrorThrows}
        />,
      );
      fireEvent.change(screen.getByLabelText("Email"), {
        target: { value: "a@example.com" },
      });
      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: "password123" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

      await waitFor(() => {
        expect(onErrorThrows).toHaveBeenCalledTimes(1);
      });
      expect(screen.getByRole("alert").textContent).toBe("Bad credentials");
      unmount();
    });
    expect(rejections2).toHaveLength(1);

    // 3. SocialAuthButtons onSuccess throws -> does not call onError
    const socialOnSuccess = vi.fn(() => {
      throw new Error("social redirect boom");
    });
    const socialOnError = vi.fn();
    const rejections3 = await captureUnhandledRejections(async () => {
      const { unmount } = render(
        <SocialAuthButtons
          providers={["github"]}
          authAdapter={{ signInSocial: vi.fn().mockResolvedValue({ ok: true }) }}
          onSuccess={socialOnSuccess}
          onError={socialOnError}
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: "Continue with GitHub" }));
      await waitFor(() => {
        expect(socialOnSuccess).toHaveBeenCalledTimes(1);
      });
      expect(socialOnError).not.toHaveBeenCalled();
      expect(screen.queryByRole("alert")).toBeNull();
      unmount();
    });
    expect(rejections3).toHaveLength(1);

    // 4. EmailVerificationRequiredAlert onSuccess throws -> does not call onError
    const resendOnSuccess = vi.fn(() => {
      throw new Error("toast boom");
    });
    const resendOnError = vi.fn();
    const rejections4 = await captureUnhandledRejections(async () => {
      const { unmount } = render(
        <EmailVerificationRequiredAlert
          onResend={vi.fn().mockResolvedValue({ ok: true })}
          onSuccess={resendOnSuccess}
          onError={resendOnError}
        />,
      );
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => {
        expect(resendOnSuccess).toHaveBeenCalledTimes(1);
      });
      expect(resendOnError).not.toHaveBeenCalled();
      expect(screen.queryByRole("alert")).toBeNull();
      unmount();
    });
    expect(rejections4).toHaveLength(1);
  });

  it("prevents concurrent social and email submissions in SignInForm and SignUpForm", async () => {
    const socialDeferred = createDeferred<{ ok: boolean }>();
    const signInSocial = vi.fn().mockReturnValue(socialDeferred.promise);
    const signInEmail = vi.fn().mockResolvedValue({ ok: true });

    const r1 = render(
      <SignInForm
        socialProviders={["github"]}
        authAdapter={{ signInEmail, signInSocial }}
      />,
    );

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "a@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "password123" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Continue with GitHub" }));

    const submitBtn = screen.getByRole("button", { name: "Sign in" }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
    fireEvent.submit(submitBtn.closest("form")!);
    expect(signInEmail).not.toHaveBeenCalled();

    await act(async () => {
      socialDeferred.resolve({ ok: true });
      await socialDeferred.promise;
    });
    expect(submitBtn.disabled).toBe(false);
    r1.unmount();

    const signUpDeferred = createDeferred<{ ok: boolean }>();
    const signUpSocial = vi.fn().mockReturnValue(signUpDeferred.promise);
    const signUpEmail = vi.fn().mockResolvedValue({ ok: true });

    const r2 = render(
      <SignUpForm
        socialProviders={["google"]}
        authAdapter={{ signUpEmail, signInSocial: signUpSocial }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sign up with Google" }));
    const signUpBtn = screen.getByRole("button", { name: "Create Account" }) as HTMLButtonElement;
    expect(signUpBtn.disabled).toBe(true);
    fireEvent.submit(signUpBtn.closest("form")!);
    expect(signUpEmail).not.toHaveBeenCalled();

    await act(async () => {
      signUpDeferred.resolve({ ok: true });
      await signUpDeferred.promise;
    });
    expect(signUpBtn.disabled).toBe(false);
    r2.unmount();
  });

  it("prevents a stale pending submission from closing a reopened SignInModal", async () => {
    const firstRequest = createDeferred<{ ok: boolean }>();
    const signInEmail = vi.fn().mockReturnValueOnce(firstRequest.promise);
    const onSuccess = vi.fn();

    function Wrapper() {
      const [open, setOpen] = React.useState(true);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Reopen
          </button>
          <SignInModal
            open={open}
            onOpenChange={setOpen}
            authAdapter={{ signInEmail }}
            onSuccess={onSuccess}
          />
        </div>
      );
    }

    render(<Wrapper />);

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "a@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    // Close and reopen while first request is still pending.
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    await act(async () => {
      firstRequest.resolve({ ok: true });
      await firstRequest.promise;
    });

    // Reopened modal remains open and stale onSuccess did not fire.
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("manages SignInModal focus, traps Tab traversal, restores opener focus, and constrains viewport height", () => {
    function Wrapper() {
      const [open, setOpen] = React.useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Launch Modal
          </button>
          <SignInModal
            open={open}
            onOpenChange={setOpen}
            socialProviders={SOCIAL_PROVIDER_IDS}
            authAdapter={{ signInEmail: vi.fn() }}
          />
        </div>
      );
    }

    render(<Wrapper />);
    const opener = screen.getByRole("button", { name: "Launch Modal" });
    opener.focus();
    expect(document.activeElement).toBe(opener);

    fireEvent.click(opener);
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("max-h-[calc(100dvh-2rem)]");
    expect(dialog.className).toContain("overflow-y-auto");
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Focus first focusable (close button) -> Shift+Tab wraps to last focusable
    const closeBtn = screen.getByRole("button", { name: "Close sign in dialog" });
    closeBtn.focus();
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(closeBtn);

    // Tab from last focusable wraps back to close button
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    // Escape closes modal and restores focus to opener
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("clears previous success banners on subsequent failed attempts in ForgotPasswordForm and ResetPasswordForm", async () => {
    const forgotPassword = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, message: "Sent reset email." })
      .mockResolvedValueOnce({ ok: false, error: "Rate limited" });

    const r1 = render(
      <ForgotPasswordForm authAdapter={{ forgotPassword }} />,
    );
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "a@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send Reset Link" }));
    expect(await screen.findByText("Sent reset email.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Send Reset Link" }));
    expect(await screen.findByText("Rate limited")).toBeTruthy();
    expect(screen.queryByText("Sent reset email.")).toBeNull();
    r1.unmount();

    const resetPassword = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, message: "Password updated." })
      .mockResolvedValueOnce({ ok: false, error: "Token expired" });

    const r2 = render(
      <ResetPasswordForm
        token="tok"
        email="a@example.com"
        authAdapter={{ resetPassword }}
      />,
    );
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "newsecret123" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "newsecret123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update Password" }));
    expect(await screen.findByText("Password updated.")).toBeTruthy();

    // Failing local validation clears the prior success banner
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "short" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update Password" }));
    expect(await screen.findByText(/at least 8 characters/i)).toBeTruthy();
    expect(screen.queryByText("Password updated.")).toBeNull();
    r2.unmount();
  });

  it("resets form state and ignores stale completions when ResetPasswordForm token or email changes", async () => {
    const firstRequest = createDeferred<{ ok: boolean; error?: string }>();
    const resetPassword = vi.fn().mockReturnValueOnce(firstRequest.promise);
    const onError = vi.fn();

    const { rerender } = render(
      <ResetPasswordForm
        token="tok_a"
        email="a@example.com"
        authAdapter={{ resetPassword }}
        onError={onError}
      />,
    );

    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "password123" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update Password" }));

    // Context changes while first request is still pending.
    rerender(
      <ResetPasswordForm
        token="tok_b"
        email="b@example.com"
        authAdapter={{ resetPassword }}
        onError={onError}
      />,
    );

    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("b@example.com");
    expect((screen.getByLabelText("New password") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Confirm new password") as HTMLInputElement).value).toBe("");

    await act(async () => {
      firstRequest.resolve({ ok: false, error: "Old token expired" });
      await firstRequest.promise;
    });

    expect(screen.queryByText("Old token expired")).toBeNull();
    expect(onError).not.toHaveBeenCalled();
  });

  it("renders verification confirmation state in SignUpForm even when adapter returns empty message", async () => {
    const signUpEmail = vi.fn().mockResolvedValue({ ok: true, message: "" });
    render(
      <SignUpForm
        authAdapter={{ signUpEmail }}
        showVerificationSentState={true}
      />,
    );

    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "Alex" },
    });
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "alex@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "password123" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));

    expect(await screen.findByText("Check your email")).toBeTruthy();
    expect(screen.getByText(/verification link to finish setting up/i)).toBeTruthy();
  });

  it("separates historical send counts from operation sent copy in EmailVerificationRequiredAlert", async () => {
    vi.useFakeTimers();
    const base = new Date("2026-12-06T10:00:00.000Z").getTime();
    vi.setSystemTime(base);

    const onResend = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, message: "Fresh link dispatched." })
      .mockResolvedValueOnce({ ok: false, error: "SMTP unavailable" });

    render(
      <EmailVerificationRequiredAlert
        email="alex@example.com"
        initialTimestamps={[base - 120_000]}
        onResend={onResend}
      />,
    );

    // Initial historical send should NOT show affirmative sent copy.
    expect(
      screen.getByText(/Verify alex@example\.com to unlock all features/),
    ).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button"));
      await Promise.resolve();
    });
    expect(screen.getByText("Fresh link dispatched.")).toBeTruthy();

    // Advance past 60s cooldown and trigger a failed retry.
    act(() => {
      vi.advanceTimersByTime(61_000);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button"));
      await Promise.resolve();
    });

    expect(screen.getByRole("alert").textContent).toBe("SMTP unavailable");
    expect(screen.queryByText("Fresh link dispatched.")).toBeNull();
  });

  it("does not intercept modified clicks on AuthLink when onNavigate is provided", () => {
    const onNavigate = vi.fn();
    render(
      <EmailVerifiedCard primaryHref="#app" onNavigate={onNavigate} />,
    );

    const link = screen.getByText("Continue to Workspace").closest("a")!;

    const ctrlEvent = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      button: 0,
      ctrlKey: true,
    });
    link.dispatchEvent(ctrlEvent);
    expect(ctrlEvent.defaultPrevented).toBe(false);

    const metaEvent = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      button: 0,
      metaKey: true,
    });
    link.dispatchEvent(metaEvent);
    expect(metaEvent.defaultPrevented).toBe(false);

    const shiftEvent = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      button: 0,
      shiftKey: true,
    });
    link.dispatchEvent(shiftEvent);
    expect(shiftEvent.defaultPrevented).toBe(false);

    const middleEvent = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      button: 1,
    });
    link.dispatchEvent(middleEvent);
    expect(middleEvent.defaultPrevented).toBe(false);

    expect(onNavigate).not.toHaveBeenCalled();

    const normalEvent = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      button: 0,
    });
    link.dispatchEvent(normalEvent);
    expect(normalEvent.defaultPrevented).toBe(true);
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledWith("#app");
  });

  it("clears displayed field errors and aria-invalid when initialFieldErrors is removed", () => {
    const r1 = render(
      <SignInForm initialFieldErrors={{ email: "Account locked" }} />,
    );
    expect(screen.getByText("Account locked")).toBeTruthy();
    expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBe("true");

    r1.rerender(<SignInForm initialFieldErrors={undefined} />);
    expect(screen.queryByText("Account locked")).toBeNull();
    expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBeNull();
    r1.unmount();

    const r2 = render(
      <SignUpForm initialFieldErrors={{ email: "Already registered" }} />,
    );
    expect(screen.getByText("Already registered")).toBeTruthy();
    expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBe("true");

    r2.rerender(<SignUpForm initialFieldErrors={undefined} />);
    expect(screen.queryByText("Already registered")).toBeNull();
    expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBeNull();
    r2.unmount();
  });
});
