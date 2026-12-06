# @kitze/auth-ui

Framework-agnostic React 19 authentication UI components with zero runtime dependencies. Drop into Next.js, TanStack Start, or Laravel (PHP, Go, Rust) + Inertia.js using a single typed `AuthAdapter`.

## Features

- **Zero runtime dependencies:** Built-in inline brand SVGs (`github`, `google`, `discord`, `gitlab`, `linear`, `x`, `apple`), accessible dialogs, and Tailwind-friendly styling with `className` and slot `classNames` overrides.
- **Adapter-driven:** Wire once to Better Auth, NextAuth, Clerk, Supabase, or Laravel + Inertia.js via `AuthAdapter`.
- **Complete auth flows:** `SignInForm`, `SignUpForm`, `SignInModal`, `ForgotPasswordForm`, `ResetPasswordForm`, `EmailVerifiedCard`, `SocialAuthButtons`, and `EmailVerificationRequiredAlert`.
- **Resend cooldown state machine:** `useResendCooldown` implements a 60-second resend cooldown plus a 5-per-hour rolling limit with a live countdown timer, optional `localStorage` persistence, and server-status hydration.
- **Safe redirects & clean subpath exports:** Built-in `sanitizeNextUrl` prevents open redirects, with RSC-safe `@kitze/auth-ui/core` and client `@kitze/auth-ui/react` entry points.

## Install

```bash
pnpm add @kitze/auth-ui
```

Peer dependencies: `react >= 19`, `react-dom >= 19`.

## Quick Start

### Next.js + Better Auth

```tsx
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SignInForm, type AuthAdapter } from "@kitze/auth-ui";
import { authClient } from "@/lib/auth-client";

export function LoginPage() {
  const router = useRouter();

  const authAdapter: AuthAdapter = {
    async signInEmail({ email, password, remember }) {
      const res = await authClient.signIn.email({
        email,
        password,
        rememberMe: remember,
      });
      if (res.error) {
        return { ok: false, error: res.error.message ?? "Sign in failed." };
      }
      return { ok: true };
    },
    async signInSocial({ provider, next }) {
      const res = await authClient.signIn.social({
        provider,
        callbackURL: next ?? "/app",
      });
      if (res.error) {
        return { ok: false, error: res.error.message };
      }
      return { ok: true };
    },
  };

  return (
    <SignInForm
      appName="MyApp"
      authAdapter={authAdapter}
      socialProviders={["github", "google", "discord"]}
      Link={Link}
      onSuccess={() => router.push("/app")}
    />
  );
}
```

### TanStack Start

```tsx
import { Link, useNavigate } from "@tanstack/react-router";
import { SignUpForm, type AuthAdapter } from "@kitze/auth-ui";

export function RegisterRoute() {
  const navigate = useNavigate();

  const authAdapter: AuthAdapter = {
    async signUpEmail(input) {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const body = await res.json();
        return { ok: false, error: body.message, fieldErrors: body.errors };
      }
      return { ok: true };
    },
  };

  return (
    <SignUpForm
      appName="MyApp"
      authAdapter={authAdapter}
      socialProviders={["github", "google"]}
      showVerificationSentState
      onNavigate={(href) => navigate({ to: href })}
    />
  );
}
```

### Laravel (Go / Rust / PHP) + Inertia.js

```tsx
import { Link, router } from "@inertiajs/react";
import { SignInForm, type AuthAdapter } from "@kitze/auth-ui";

export default function SignInPage({ next }: { next?: string }) {
  const authAdapter: AuthAdapter = {
    signInEmail: (input) =>
      new Promise((resolve) => {
        router.post("/signin", input, {
          onSuccess: () => resolve({ ok: true }),
          onError: (errors) => resolve({ ok: false, fieldErrors: errors }),
        });
      }),
    getSocialRedirectUrl: (provider, target) =>
      `/auth/${provider}/redirect${target ? `?next=${encodeURIComponent(target)}` : ""}`,
  };

  return (
    <SignInForm
      appName="MyApp"
      nextUrl={next}
      authAdapter={authAdapter}
      socialProviders={["github", "google"]}
      Link={Link}
    />
  );
}
```

### Email Verification Cooldown Banner

```tsx
import { EmailVerificationRequiredAlert } from "@kitze/auth-ui";

export function VerificationBanner({ email }: { email: string }) {
  return (
    <EmailVerificationRequiredAlert
      email={email}
      storageKey={`verify-cooldown:${email}`}
      authAdapter={{
        async resendVerification() {
          const res = await fetch("/api/auth/resend-verification", {
            method: "POST",
          });
          if (!res.ok) {
            return { ok: false, error: "Could not resend verification email." };
          }
          return { ok: true };
        },
      }}
    />
  );
}
```

## API Reference

### Components & Hooks (`@kitze/auth-ui` / `@kitze/auth-ui/react`)

| Export | Description |
| --- | --- |
| `SignInForm` | Email/password sign-in form with optional social OAuth buttons, remember-me switch, forgot-password and sign-up links. |
| `SignUpForm` | Account registration form with client-side password length & confirmation validation and optional post-signup verification view. |
| `SignInModal` | Accessible modal dialog (`role="dialog"`, Escape & backdrop dismiss) wrapping `SignInForm`. |
| `ForgotPasswordForm` | Password reset request form with status and error banners. |
| `ResetPasswordForm` | Password update form accepting `token` and `email` with mismatch validation. |
| `EmailVerifiedCard` | Post-verification confirmation card with primary and optional secondary navigation actions. |
| `EmailVerificationRequiredAlert` | Amber alert with built-in 60s cooldown + 5/hour rate-limit countdown and resend button. |
| `SocialAuthButtons` | OAuth button group supporting `github`, `google`, `discord`, `gitlab`, `linear`, `x`, and `apple` via async adapter or redirect href. |
| `useResendCooldown` | React hook exposing `canResend`, `formattedDelay`, `remainingSeconds`, `isHourlyLimited`, `recordSend`, `syncServerStatus`, and `reset`. |

### Pure Core Utilities (`@kitze/auth-ui/core`, RSC/Node safe)

| Export | Description |
| --- | --- |
| `computeResendCooldownStatus` | Computes cooldown and 5-per-hour rolling limit status from send timestamps. |
| `formatResendRetryDelay` | Formats remaining wait time (`45s`, `12 min`, `1h 5m`). |
| `getResendBlockMessage` | Generates human-readable wait message for blocked resend attempts. |
| `sanitizeNextUrl` / `buildAuthHref` | Validates internal redirect paths and safely appends `?next=...`. |
| `normalizeAuthResult` / `extractAuthError` | Normalizes adapter results and Laravel/Better Auth/Zod error shapes. |

## License

MIT. See [LICENSE](LICENSE).
