import * as React from "react";

import {
  buildAuthHref,
  extractAuthError,
  normalizeAuthResult,
  sanitizeNextUrl,
} from "../core/cooldown";
import type {
  AuthAdapter,
  AuthFieldErrors,
  NormalizedAuthResult,
} from "../core/types";
import { CheckCircleIcon, LockIcon, SpinnerIcon } from "./icons";
import {
  SocialAuthButtons,
  type SocialProviderInput,
} from "./SocialAuthButtons";
import {
  AuthLink,
  cx,
  resolveFormErrorMessage,
  type AuthNavigationProps,
} from "./utils";

const SIGNIN_VISIBLE_FIELDS = ["email", "password"] as const;

export interface SignInFormClassNames {
  root?: string;
  header?: string;
  title?: string;
  description?: string;
  content?: string;
  form?: string;
  field?: string;
  label?: string;
  input?: string;
  fieldError?: string;
  errorBanner?: string;
  statusBanner?: string;
  rememberRow?: string;
  submitButton?: string;
  footer?: string;
  divider?: string;
}

export interface SignInFormProps extends AuthNavigationProps {
  authAdapter?: Pick<
    AuthAdapter,
    "signInEmail" | "signInSocial" | "getSocialRedirectUrl"
  >;
  /** Brand logo or icon rendered above the heading. */
  brand?: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  appName?: string;
  socialProviders?: readonly SocialProviderInput[];
  socialLabelPrefix?: string;
  socialLayout?: "stack" | "grid";
  nextUrl?: string | null;
  defaultEmail?: string;
  showRememberMe?: boolean;
  defaultRemember?: boolean;
  /** Render the outer bordered card container. Set `false` inside modals. @default true */
  card?: boolean;
  /** Hide the email/password form for OAuth-only apps. @default true */
  showEmailForm?: boolean;
  forgotPasswordHref?: string | null;
  signUpHref?: string | null;
  submitLabel?: string;
  submittingLabel?: string;
  dividerText?: string;
  statusMessage?: string | null;
  initialError?: string | null;
  initialFieldErrors?: AuthFieldErrors;
  /** Clear password field after submission finishes. @default false */
  resetPasswordOnFinish?: boolean;
  autoFocusEmail?: boolean;
  onSuccess?: (result: NormalizedAuthResult) => void;
  onError?: (error: string, fieldErrors: AuthFieldErrors) => void;
  className?: string;
  classNames?: SignInFormClassNames;
}

const INPUT_CLASS =
  "flex h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-neutral-900 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus-visible:outline-neutral-100";

const SUBMIT_BUTTON_CLASS =
  "inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900 disabled:pointer-events-none disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:outline-neutral-100";

export function SignInForm({
  authAdapter,
  brand,
  title = "Welcome back",
  description,
  appName,
  socialProviders = [],
  socialLabelPrefix = "Continue with",
  socialLayout = "stack",
  nextUrl,
  defaultEmail = "",
  showRememberMe = true,
  defaultRemember = true,
  card = true,
  showEmailForm = true,
  forgotPasswordHref = "/forgot-password",
  signUpHref = "/signup",
  submitLabel = "Sign in",
  submittingLabel = "Signing in...",
  dividerText = "or continue with email",
  statusMessage = null,
  initialError = null,
  initialFieldErrors,
  resetPasswordOnFinish = false,
  autoFocusEmail = false,
  Link,
  onNavigate,
  onSuccess,
  onError,
  className,
  classNames,
}: SignInFormProps): React.ReactElement {
  const idPrefix = React.useId();
  const emailId = `${idPrefix}-email`;
  const passwordId = `${idPrefix}-password`;
  const rememberId = `${idPrefix}-remember`;

  const [email, setEmail] = React.useState(defaultEmail);
  const [password, setPassword] = React.useState("");
  const [remember, setRemember] = React.useState(defaultRemember);
  const [submitting, setSubmitting] = React.useState(false);
  const [socialPending, setSocialPending] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(initialError);
  const [fieldErrors, setFieldErrors] = React.useState<AuthFieldErrors>(
    initialFieldErrors ?? {},
  );

  const mountedRef = React.useRef(true);
  const submittingRef = React.useRef(false);
  const socialPendingRef = React.useRef(false);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  React.useEffect(() => {
    setFormError(initialError);
  }, [initialError]);

  React.useEffect(() => {
    setFieldErrors(initialFieldErrors ?? {});
  }, [initialFieldErrors]);

  const busy = submitting || socialPending;
  const hasEmailHandler = Boolean(authAdapter?.signInEmail);

  const safeNext = sanitizeNextUrl(nextUrl, "/app");
  const resolvedSignUpHref =
    signUpHref && nextUrl ? buildAuthHref(signUpHref, safeNext) : signUpHref;
  const hasSocial = socialProviders.length > 0;
  const resolvedDescription =
    description ??
    (appName
      ? `Sign in to your ${appName} account to continue.`
      : "Sign in to your account to continue.");

  const handleSocialPendingChange = React.useCallback((pending: boolean) => {
    socialPendingRef.current = pending;
    setSocialPending(pending);
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      !authAdapter?.signInEmail ||
      submittingRef.current ||
      socialPendingRef.current
    ) {
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setFormError(null);
    setFieldErrors({});

    let outcome:
      | { ok: true; result: NormalizedAuthResult }
      | {
          ok: false;
          bannerError: string | null;
          callbackError: string;
          fieldErrors: AuthFieldErrors;
        };

    try {
      const raw = await authAdapter.signInEmail({
        email: email.trim(),
        password,
        remember,
        next: safeNext,
      });
      const result = normalizeAuthResult(raw);

      if (!result.ok) {
        const bannerError = resolveFormErrorMessage(
          result.error,
          result.fieldErrors,
          SIGNIN_VISIBLE_FIELDS,
          "Invalid email or password.",
        );
        const callbackError =
          result.error ?? bannerError ?? "Invalid email or password.";
        outcome = {
          ok: false,
          bannerError,
          callbackError,
          fieldErrors: result.fieldErrors,
        };
      } else {
        outcome = { ok: true, result };
      }
    } catch (err) {
      const extracted = extractAuthError(
        err,
        "Unable to sign in. Please try again.",
      );
      outcome = {
        ok: false,
        bannerError: extracted.error,
        callbackError: extracted.error,
        fieldErrors: extracted.fieldErrors,
      };
    }

    if (!mountedRef.current) {
      submittingRef.current = false;
      return;
    }

    try {
      if (!outcome.ok) {
        setFormError(outcome.bannerError);
        setFieldErrors(outcome.fieldErrors);
        onError?.(outcome.callbackError, outcome.fieldErrors);
        return;
      }

      onSuccess?.(outcome.result);
    } finally {
      submittingRef.current = false;
      if (mountedRef.current) {
        setSubmitting(false);
        if (resetPasswordOnFinish) {
          setPassword("");
        }
      }
    }
  };

  return (
    <div
      data-slot="signin-form"
      className={cx(
        "w-full",
        card &&
          "mx-auto max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-950",
        className,
        classNames?.root,
      )}
    >
      {(brand || title || resolvedDescription) && (
        <div
          data-slot="signin-header"
          className={cx(
            "mb-5 flex flex-col items-center text-center",
            classNames?.header,
          )}
        >
          {brand && <div className="mb-2">{brand}</div>}
          {title && (
            <h2
              data-slot="signin-title"
              className={cx(
                "text-2xl font-semibold tracking-tight text-neutral-950 dark:text-neutral-50",
                classNames?.title,
              )}
            >
              {title}
            </h2>
          )}
          {resolvedDescription && (
            <p
              data-slot="signin-description"
              className={cx(
                "mt-1 text-sm text-neutral-600 dark:text-neutral-400",
                classNames?.description,
              )}
            >
              {resolvedDescription}
            </p>
          )}
        </div>
      )}

      <div
        data-slot="signin-content"
        className={cx("space-y-4", classNames?.content)}
      >
        {statusMessage && (
          <div
            role="status"
            data-slot="signin-status"
            className={cx(
              "flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200",
              classNames?.statusBanner,
            )}
          >
            <CheckCircleIcon className="mt-0.5 text-emerald-600 dark:text-emerald-400" />
            <span>{statusMessage}</span>
          </div>
        )}

        {formError && (
          <div
            role="alert"
            data-slot="signin-error"
            className={cx(
              "rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300",
              classNames?.errorBanner,
            )}
          >
            {formError}
          </div>
        )}

        {hasSocial && (
          <>
            <SocialAuthButtons
              providers={socialProviders}
              authAdapter={authAdapter}
              nextUrl={safeNext}
              labelPrefix={socialLabelPrefix}
              layout={socialLayout}
              disabled={submitting}
              onPendingChange={handleSocialPendingChange}
              onSuccess={(_provider, result) => onSuccess?.(result)}
              onError={(_provider, message) => onError?.(message, {})}
            />
            {showEmailForm && (
              <div
                data-slot="signin-divider"
                className={cx(
                  "flex items-center gap-3 py-0.5",
                  classNames?.divider,
                )}
              >
                <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
                <span className="shrink-0 text-xs text-neutral-500 dark:text-neutral-400">
                  {dividerText}
                </span>
                <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
              </div>
            )}
          </>
        )}

        {showEmailForm && (
          <form
            onSubmit={(event) => {
              void handleSubmit(event);
            }}
            data-slot="signin-email-form"
            className={cx("space-y-3.5", classNames?.form)}
          >
            <div className={cx("space-y-1.5", classNames?.field)}>
              <label
                htmlFor={emailId}
                className={cx(
                  "block text-sm font-medium text-neutral-900 dark:text-neutral-100",
                  classNames?.label,
                )}
              >
                Email
              </label>
              <input
                id={emailId}
                name="email"
                type="email"
                required
                autoFocus={autoFocusEmail}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                disabled={busy}
                aria-invalid={Boolean(fieldErrors.email) || undefined}
                className={cx(INPUT_CLASS, classNames?.input)}
              />
              {fieldErrors.email && (
                <p
                  role="alert"
                  className={cx(
                    "text-xs text-red-600 dark:text-red-400",
                    classNames?.fieldError,
                  )}
                >
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div className={cx("space-y-1.5", classNames?.field)}>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={passwordId}
                  className={cx(
                    "block text-sm font-medium text-neutral-900 dark:text-neutral-100",
                    classNames?.label,
                  )}
                >
                  Password
                </label>
                {forgotPasswordHref && (
                  <AuthLink
                    href={forgotPasswordHref}
                    Link={Link}
                    onNavigate={onNavigate}
                    className="text-xs text-neutral-500 underline-offset-4 hover:text-neutral-900 hover:underline dark:text-neutral-400 dark:hover:text-neutral-100"
                  >
                    Forgot password?
                  </AuthLink>
                )}
              </div>
              <input
                id={passwordId}
                name="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                disabled={busy}
                aria-invalid={Boolean(fieldErrors.password) || undefined}
                className={cx(INPUT_CLASS, classNames?.input)}
              />
              {fieldErrors.password && (
                <p
                  role="alert"
                  className={cx(
                    "text-xs text-red-600 dark:text-red-400",
                    classNames?.fieldError,
                  )}
                >
                  {fieldErrors.password}
                </p>
              )}
            </div>

            {showRememberMe && (
              <div
                data-slot="signin-remember"
                className={cx(
                  "flex items-center justify-between rounded-lg border border-neutral-200 px-3 py-2.5 dark:border-neutral-800",
                  classNames?.rememberRow,
                )}
              >
                <label
                  htmlFor={rememberId}
                  className="cursor-pointer text-xs text-neutral-700 dark:text-neutral-300"
                >
                  Keep me signed in on this device
                </label>
                <button
                  id={rememberId}
                  type="button"
                  role="switch"
                  aria-checked={remember}
                  disabled={busy}
                  onClick={() => setRemember((prev) => !prev)}
                  className={cx(
                    "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900 dark:focus-visible:outline-neutral-100",
                    remember
                      ? "bg-neutral-900 dark:bg-neutral-100"
                      : "bg-neutral-300 dark:bg-neutral-700",
                  )}
                >
                  <span
                    className={cx(
                      "pointer-events-none block size-4 rounded-full bg-white shadow-xs transition-transform dark:bg-neutral-950",
                      remember ? "translate-x-4" : "translate-x-0.5",
                    )}
                  />
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={busy || !hasEmailHandler}
              className={cx(SUBMIT_BUTTON_CLASS, classNames?.submitButton)}
            >
              {submitting ? <SpinnerIcon /> : <LockIcon />}
              <span>{submitting ? submittingLabel : submitLabel}</span>
            </button>
          </form>
        )}

        {resolvedSignUpHref && (
          <p
            data-slot="signin-footer"
            className={cx(
              "text-center text-xs text-neutral-600 dark:text-neutral-400",
              classNames?.footer,
            )}
          >
            Don&apos;t have an account yet?{" "}
            <AuthLink
              href={resolvedSignUpHref}
              Link={Link}
              onNavigate={onNavigate}
              className="font-medium text-neutral-900 underline underline-offset-4 dark:text-neutral-100"
            >
              Create an account
            </AuthLink>
          </p>
        )}
      </div>
    </div>
  );
}
