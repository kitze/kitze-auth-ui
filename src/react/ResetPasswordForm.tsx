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
  KeyRoundIcon,
  SpinnerIcon,
} from "./icons";
import {
  AuthLink,
  cx,
  resolveFormErrorMessage,
  validateEmailField,
  type AuthNavigationProps,
} from "./utils";

const RESET_PASSWORD_VISIBLE_FIELDS = [
  "email",
  "password",
  "passwordConfirmation",
  "password_confirmation",
] as const;

export interface ResetPasswordFormClassNames {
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

export interface ResetPasswordFormProps extends AuthNavigationProps {
  token: string;
  email?: string;
  authAdapter?: Pick<AuthAdapter, "resetPassword">;
  brand?: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  emailReadOnly?: boolean;
  minPasswordLength?: number;
  signInHref?: string | null;
  submitLabel?: string;
  submittingLabel?: string;
  card?: boolean;
  onSuccess?: (result: NormalizedAuthResult) => void;
  onError?: (error: string, fieldErrors: AuthFieldErrors) => void;
  className?: string;
  classNames?: ResetPasswordFormClassNames;
}

const INPUT_CLASS =
  "flex h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-neutral-900 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus-visible:outline-neutral-100";

const SUBMIT_BUTTON_CLASS =
  "inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900 disabled:pointer-events-none disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:outline-neutral-100";

export function ResetPasswordForm({
  token,
  email: initialEmail = "",
  authAdapter,
  brand,
  title = "Set a new password",
  description,
  emailReadOnly = false,
  minPasswordLength = 8,
  signInHref = "/signin",
  submitLabel = "Update Password",
  submittingLabel = "Updating password...",
  card = true,
  Link,
  onNavigate,
  onSuccess,
  onError,
  className,
  classNames,
}: ResetPasswordFormProps): React.ReactElement {
  const idPrefix = React.useId();
  const emailId = `${idPrefix}-email`;
  const passwordId = `${idPrefix}-password`;
  const confirmId = `${idPrefix}-confirm`;

  const [email, setEmail] = React.useState(initialEmail);
  const [password, setPassword] = React.useState("");
  const [passwordConfirmation, setPasswordConfirmation] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(
    null,
  );
  const [formError, setFormError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<AuthFieldErrors>({});

  const mountedRef = React.useRef(true);
  const submittingRef = React.useRef(false);
  const requestGenRef = React.useRef(0);
  const prevContextRef = React.useRef({ token, initialEmail });

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestGenRef.current += 1;
    };
  }, []);

  React.useEffect(() => {
    if (
      prevContextRef.current.token === token &&
      prevContextRef.current.initialEmail === initialEmail
    ) {
      return;
    }
    prevContextRef.current = { token, initialEmail };
    requestGenRef.current += 1;
    submittingRef.current = false;
    setEmail(initialEmail);
    setPassword("");
    setPasswordConfirmation("");
    setSubmitting(false);
    setSuccessMessage(null);
    setFormError(null);
    setFieldErrors({});
  }, [token, initialEmail]);

  const hasHandler = Boolean(authAdapter?.resetPassword);

  const resolvedDescription =
    description ??
    (email
      ? `Choose a strong new password for ${email}.`
      : "Choose a strong new password for your account.");

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authAdapter?.resetPassword || submittingRef.current) {
      return;
    }

    setSuccessMessage(null);

    const clientErrors: AuthFieldErrors = {};
    const emailError = validateEmailField(email, event.currentTarget);
    if (emailError) {
      clientErrors.email = emailError;
    }
    if (password.length < minPasswordLength) {
      clientErrors.password = `Password must be at least ${minPasswordLength} characters.`;
    }
    if (password !== passwordConfirmation) {
      clientErrors.passwordConfirmation = "Passwords do not match.";
    }

    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      setFormError(null);
      onError?.("Please fix the highlighted fields.", clientErrors);
      return;
    }

    const gen = requestGenRef.current;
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
      const raw = await authAdapter.resetPassword({
        token,
        email: email.trim(),
        password,
        passwordConfirmation,
      });
      const result = normalizeAuthResult(raw);

      if (!result.ok) {
        const bannerError = resolveFormErrorMessage(
          result.error,
          result.fieldErrors,
          RESET_PASSWORD_VISIBLE_FIELDS,
          "Unable to update password.",
        );
        const callbackError =
          result.error ?? bannerError ?? "Unable to update password.";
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
        "Unable to reset password. Your reset link may have expired.",
      );
      outcome = {
        ok: false,
        bannerError: extracted.error,
        callbackError: extracted.error,
        fieldErrors: extracted.fieldErrors,
      };
    }

    if (!mountedRef.current || gen !== requestGenRef.current) {
      return;
    }

    try {
      if (!outcome.ok) {
        setFormError(outcome.bannerError);
        setFieldErrors(outcome.fieldErrors);
        onError?.(outcome.callbackError, outcome.fieldErrors);
        return;
      }

      setSuccessMessage(
        outcome.result.message ??
          "Your password has been updated. You can sign in now.",
      );
      setPassword("");
      setPasswordConfirmation("");
      onSuccess?.(outcome.result);
    } finally {
      if (gen === requestGenRef.current) {
        submittingRef.current = false;
        if (mountedRef.current) {
          setSubmitting(false);
        }
      }
    }
  };

  return (
    <div
      data-slot="reset-password-form"
      className={cx(
        "w-full",
        card &&
          "mx-auto max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-950",
        className,
        classNames?.root,
      )}
    >
      <div
        data-slot="reset-password-header"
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
          {resolvedDescription}
        </p>
      </div>

      <div className="space-y-4">
        {successMessage && (
          <div
            role="status"
            data-slot="reset-password-status"
            className={cx(
              "flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-900 dark:text-emerald-200",
              classNames?.statusBanner,
            )}
          >
            <CheckCircleIcon className="mt-0.5 text-emerald-600 dark:text-emerald-400" />
            <span>{successMessage}</span>
          </div>
        )}

        {formError && (
          <div
            role="alert"
            data-slot="reset-password-error"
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
          noValidate
          className={cx("space-y-4", classNames?.form)}
        >
          <div className="space-y-1.5">
            <label
              htmlFor={emailId}
              className="block text-sm font-medium text-neutral-900 dark:text-neutral-100"
            >
              Email
            </label>
            <input
              id={emailId}
              name="email"
              type="email"
              required
              readOnly={emailReadOnly}
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.email) || undefined}
              className={cx(
                INPUT_CLASS,
                emailReadOnly && "bg-neutral-50 dark:bg-neutral-900/60",
                classNames?.input,
              )}
            />
            {fieldErrors.email && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={passwordId}
              className="block text-sm font-medium text-neutral-900 dark:text-neutral-100"
            >
              New password
            </label>
            <input
              id={passwordId}
              name="password"
              type="password"
              required
              minLength={minPasswordLength}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={`At least ${minPasswordLength} characters`}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.password) || undefined}
              className={cx(INPUT_CLASS, classNames?.input)}
            />
            {fieldErrors.password && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={confirmId}
              className="block text-sm font-medium text-neutral-900 dark:text-neutral-100"
            >
              Confirm new password
            </label>
            <input
              id={confirmId}
              name="password_confirmation"
              type="password"
              required
              minLength={minPasswordLength}
              autoComplete="new-password"
              value={passwordConfirmation}
              onChange={(e) => setPasswordConfirmation(e.target.value)}
              placeholder="Repeat your new password"
              disabled={submitting}
              aria-invalid={
                Boolean(
                  fieldErrors.passwordConfirmation ??
                    fieldErrors.password_confirmation,
                ) || undefined
              }
              className={cx(INPUT_CLASS, classNames?.input)}
            />
            {(fieldErrors.passwordConfirmation ??
              fieldErrors.password_confirmation) && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {fieldErrors.passwordConfirmation ??
                  fieldErrors.password_confirmation}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || !hasHandler}
            className={cx(SUBMIT_BUTTON_CLASS, classNames?.submitButton)}
          >
            {submitting ? <SpinnerIcon /> : <KeyRoundIcon />}
            <span>{submitting ? submittingLabel : submitLabel}</span>
          </button>
        </form>

        {signInHref && (
          <div
            data-slot="reset-password-footer"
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
