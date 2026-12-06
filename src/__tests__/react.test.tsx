import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  type AuthAdapter,
} from "../index";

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

  it("opens SignInModal, closes on Escape and closes on successful login", async () => {
    const signInEmail = vi
      .fn<NonNullable<AuthAdapter["signInEmail"]>>()
      .mockResolvedValue({ ok: true });
    const onOpenChange = vi.fn();

    render(
      <SignInModal
        open={true}
        onOpenChange={onOpenChange}
        authAdapter={{ signInEmail }}
      />,
    );

    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);

    onOpenChange.mockClear();
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "user@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(onOpenChange).toHaveBeenCalledWith(false);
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
