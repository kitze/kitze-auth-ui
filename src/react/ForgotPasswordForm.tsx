import * as React from "react";

import { extractAuthError, normalizeAuthResult } from "../core/cooldown";
import type {
  AuthAdapter,
  AuthFieldErrors,
  NormalizedAuthResult,
} from "../core/types";
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  MailIcon,
  SpinnerIcon,
} from "./icons";
import {
  AuthLink,
  cx,
  resolveFormErrorMessage,
  type AuthNavigationProps,
} from "./utils";

const FORGOT_PASSWORD_VISIBLE_FIELDS = ["email"] as const;

export interface ForgotPasswordFormClassNames {
  root?: string;
  header?: string;
  title?: string;
  description?: string;
  statusBanner?: string;
  errorBanner?: string;
  form?: string;
  input?: string;
  submitButton?: string;
  footer?: string;
}

export interface ForgotPasswordFormProps extends AuthNavigationProps {
  authAdapter?: Pick<AuthAdapter, "forgotPassword">;
  brand?: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  defaultEmail?: string;
  statusMessage?: string | null;
  signInHref?: string | null;
  submitLabel?: string;
  submittingLabel?: string;
  card?: boolean;
  onSuccess?: (result: NormalizedAuthResult) => void;
  onError?: (error: string, fieldErrors: AuthFieldErrors) => void;
  className?: string;
  classNames?: ForgotPasswordFormClassNames;
}

const INPUT_CLASS =
  "flex h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-neutral-900 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus-visible:outline-neutral-100";

const SUBMIT_BUTTON_CLASS =
  "inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900 disabled:pointer-events-none disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:outline-neutral-100";

export function ForgotPasswordForm({
  authAdapter,
  brand,
  title = "Reset your password",
  description = "Enter your account email and we will send you a password reset link.",
  defaultEmail = "",
  statusMessage: initialStatusMessage = null,
  signInHref = "/signin",
  submitLabel = "Send Reset Link",
  submittingLabel = "Sending link...",
  card = true,
  Link,
  onNavigate,
  onSuccess,
  onError,
  className,
  classNames,
}: ForgotPasswordFormProps): React.ReactElement {
  const emailId = React.useId();
  const [email, setEmail] = React.useState(defaultEmail);
  const [submitting, setSubmitting] = React.useState(false);
  const [operationStatus, setOperationStatus] = React.useState<string | null>(
    null,
  );
  const [formError, setFormError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<AuthFieldErrors>({});

  const mountedRef = React.useRef(true);
  const submittingRef = React.useRef(false);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  React.useEffect(() => {
    setOperationStatus(null);
  }, [initialStatusMessage]);

  const hasHandler = Boolean(authAdapter?.forgotPassword);
  const displayedStatus =
    operationStatus ?? (formError ? null : initialStatusMessage);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authAdapter?.forgotPassword || submittingRef.current) {
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setOperationStatus(null);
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
      const raw = await authAdapter.forgotPassword({ email: email.trim() });
      const result = normalizeAuthResult(raw);

      if (!result.ok) {
        const bannerError = resolveFormErrorMessage(
          result.error,
          result.fieldErrors,
          FORGOT_PASSWORD_VISIBLE_FIELDS,
          "Unable to send reset link.",
        );
        const callbackError =
          result.error ?? bannerError ?? "Unable to send reset link.";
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
        "Unable to send reset link. Please try again.",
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

      setOperationStatus(
        outcome.result.message ??
          "If an account exists for that email, we sent a password reset link.",
      );
      onSuccess?.(outcome.result);
    } finally {
      submittingRef.current = false;
      if (mountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  return (
    <div
      data-slot="forgot-password-form"
      className={cx(
        "w-full",
        card &&
          "mx-auto max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-950",
        className,
        classNames?.root,
      )}
    >
      <div
        data-slot="forgot-password-header"
        className={cx(
          "mb-5 flex flex-col items-center text-center",
          classNames?.header,
        )}
      >
        {brand && <div className="mb-2">{brand}</div>}
        <h2
          className={cx(
            "text-2xl font-semibold tracking-tight text-neutral-950 dark:text-neutral-50",
            classNames?.title,
          )}
        >
          {title}
        </h2>
        <p
          className={cx(
            "mt-1 text-sm text-neutral-600 dark:text-neutral-400",
            classNames?.description,
          )}
        >
          {description}
        </p>
      </div>

      <div className="space-y-4">
        {displayedStatus && (
          <div
            role="status"
            data-slot="forgot-password-status"
            className={cx(
              "flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-900 dark:text-emerald-200",
              classNames?.statusBanner,
            )}
          >
            <CheckCircleIcon className="mt-0.5 text-emerald-600 dark:text-emerald-400" />
            <span>{displayedStatus}</span>
          </div>
        )}

        {formError && (
          <div
            role="alert"
            data-slot="forgot-password-error"
            className={cx(
              "rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300",
              classNames?.errorBanner,
            )}
          >
            {formError}
          </div>
        )}

        <form
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          className={cx("space-y-4", classNames?.form)}
        >
          <div className="space-y-1.5">
            <label
              htmlFor={emailId}
              className="block text-sm font-medium text-neutral-900 dark:text-neutral-100"
            >
              Email address
            </label>
            <input
              id={emailId}
              name="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.email) || undefined}
              className={cx(INPUT_CLASS, classNames?.input)}
            />
            {fieldErrors.email && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || !hasHandler}
            className={cx(SUBMIT_BUTTON_CLASS, classNames?.submitButton)}
          >
            {submitting ? <SpinnerIcon /> : <MailIcon />}
            <span>{submitting ? submittingLabel : submitLabel}</span>
          </button>
        </form>

        {signInHref && (
          <div
            data-slot="forgot-password-footer"
            className={cx("text-center", classNames?.footer)}
          >
            <AuthLink
              href={signInHref}
              Link={Link}
              onNavigate={onNavigate}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-neutral-100"
            >
              <ArrowLeftIcon className="size-3.5" />
              <span>Back to sign in</span>
            </AuthLink>
          </div>
        )}
      </div>
    </div>
  );
}
