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
import { CheckCircleIcon, SpinnerIcon, UserPlusIcon } from "./icons";
import {
  SocialAuthButtons,
  type SocialProviderInput,
} from "./SocialAuthButtons";
import { AuthLink, cx, type AuthNavigationProps } from "./utils";

export interface SignUpFormClassNames {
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
  successPanel?: string;
  submitButton?: string;
  footer?: string;
  divider?: string;
}

export interface SignUpFormProps extends AuthNavigationProps {
  authAdapter?: Pick<
    AuthAdapter,
    "signUpEmail" | "signInSocial" | "getSocialRedirectUrl"
  >;
  brand?: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  appName?: string;
  socialProviders?: readonly SocialProviderInput[];
  socialLabelPrefix?: string;
  socialLayout?: "stack" | "grid";
  nextUrl?: string | null;
  minPasswordLength?: number;
  requirePasswordConfirmation?: boolean;
  showNameField?: boolean;
  showEmailForm?: boolean;
  /** Render the built-in "Check your email" confirmation state after successful signup. @default false */
  showVerificationSentState?: boolean;
  card?: boolean;
  signInHref?: string | null;
  submitLabel?: string;
  submittingLabel?: string;
  dividerText?: string;
  initialError?: string | null;
  initialFieldErrors?: AuthFieldErrors;
  onSuccess?: (result: NormalizedAuthResult) => void;
  onError?: (error: string, fieldErrors: AuthFieldErrors) => void;
  className?: string;
  classNames?: SignUpFormClassNames;
}

const INPUT_CLASS =
  "flex h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-neutral-900 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus-visible:outline-neutral-100";

const SUBMIT_BUTTON_CLASS =
  "inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900 disabled:pointer-events-none disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:outline-neutral-100";

export function SignUpForm({
  authAdapter,
  brand,
  title = "Create your account",
  description,
  appName,
  socialProviders = [],
  socialLabelPrefix = "Sign up with",
  socialLayout = "stack",
  nextUrl,
  minPasswordLength = 8,
  requirePasswordConfirmation = true,
  showNameField = true,
  showEmailForm = true,
  showVerificationSentState = false,
  card = true,
  signInHref = "/signin",
  submitLabel = "Create Account",
  submittingLabel = "Creating account...",
  dividerText = "or sign up with email",
  initialError = null,
  initialFieldErrors,
  Link,
  onNavigate,
  onSuccess,
  onError,
  className,
  classNames,
}: SignUpFormProps): React.ReactElement {
  const idPrefix = React.useId();
  const nameId = `${idPrefix}-name`;
  const emailId = `${idPrefix}-email`;
  const passwordId = `${idPrefix}-password`;
  const confirmId = `${idPrefix}-password-confirmation`;

  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [passwordConfirmation, setPasswordConfirmation] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [submittedMessage, setSubmittedMessage] = React.useState<string | null>(
    null,
  );
  const [formError, setFormError] = React.useState<string | null>(initialError);
  const [fieldErrors, setFieldErrors] = React.useState<AuthFieldErrors>(
    initialFieldErrors ?? {},
  );

  React.useEffect(() => {
    setFormError(initialError);
  }, [initialError]);

  React.useEffect(() => {
    if (initialFieldErrors) {
      setFieldErrors(initialFieldErrors);
    }
  }, [initialFieldErrors]);

  const safeNext = sanitizeNextUrl(nextUrl, "/app");
  const resolvedSignInHref =
    signInHref && nextUrl ? buildAuthHref(signInHref, safeNext) : signInHref;
  const hasSocial = socialProviders.length > 0;
  const resolvedDescription =
    description ??
    (appName
      ? `Get started with ${appName} in seconds.`
      : "Enter your details to create a new account.");

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authAdapter?.signUpEmail) {
      return;
    }

    const clientErrors: AuthFieldErrors = {};
    if (showNameField && !name.trim()) {
      clientErrors.name = "Please enter your name.";
    }
    if (password.length < minPasswordLength) {
      clientErrors.password = `Password must be at least ${minPasswordLength} characters.`;
    }
    if (requirePasswordConfirmation && password !== passwordConfirmation) {
      clientErrors.passwordConfirmation = "Passwords do not match.";
    }

    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      setFormError(null);
      onError?.("Please fix the highlighted fields.", clientErrors);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setFieldErrors({});

    try {
      const raw = await authAdapter.signUpEmail({
        name: name.trim(),
        email: email.trim(),
        password,
        passwordConfirmation: requirePasswordConfirmation
          ? passwordConfirmation
          : password,
        next: safeNext,
      });
      const result = normalizeAuthResult(raw);

      if (!result.ok) {
        const message = result.error ?? "Unable to create account.";
        setFormError(result.error);
        setFieldErrors(result.fieldErrors);
        onError?.(message, result.fieldErrors);
        return;
      }

      if (showVerificationSentState) {
        setSubmittedMessage(
          result.message ??
            "Check your email for a verification link to finish setting up your account.",
        );
      }
      onSuccess?.(result);
    } catch (err) {
      const extracted = extractAuthError(
        err,
        "Unable to create account. Please try again.",
      );
      setFormError(extracted.error);
      setFieldErrors(extracted.fieldErrors);
      onError?.(extracted.error, extracted.fieldErrors);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-slot="signup-form"
      className={cx(
        "w-full",
        card &&
          "mx-auto max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-950",
        className,
        classNames?.root,
      )}
    >
      <div
        data-slot="signup-header"
        className={cx(
          "mb-5 flex flex-col items-center text-center",
          classNames?.header,
        )}
      >
        {brand && <div className="mb-2">{brand}</div>}
        <h2
          data-slot="signup-title"
          className={cx(
            "text-2xl font-semibold tracking-tight text-neutral-950 dark:text-neutral-50",
            classNames?.title,
          )}
        >
          {submittedMessage ? "Check your email" : title}
        </h2>
        <p
          data-slot="signup-description"
          className={cx(
            "mt-1 text-sm text-neutral-600 dark:text-neutral-400",
            classNames?.description,
          )}
        >
          {submittedMessage ?? resolvedDescription}
        </p>
      </div>

      <div
        data-slot="signup-content"
        className={cx("space-y-4", classNames?.content)}
      >
        {submittedMessage ? (
          <div
            role="status"
            data-slot="signup-success"
            className={cx(
              "flex flex-col items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center",
              classNames?.successPanel,
            )}
          >
            <CheckCircleIcon className="size-8 text-emerald-600 dark:text-emerald-400" />
            <p className="text-sm text-emerald-950 dark:text-emerald-100">
              We sent a confirmation link to <strong>{email}</strong>.
            </p>
            {resolvedSignInHref && (
              <AuthLink
                href={resolvedSignInHref}
                Link={Link}
                onNavigate={onNavigate}
                className="text-xs font-medium text-neutral-900 underline underline-offset-4 dark:text-neutral-100"
              >
                Return to sign in
              </AuthLink>
            )}
          </div>
        ) : (
          <>
            {formError && (
              <div
                role="alert"
                data-slot="signup-error"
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
                  onSuccess={(_provider, result) => onSuccess?.(result)}
                  onError={(_provider, message) => onError?.(message, {})}
                />
                {showEmailForm && (
                  <div
                    data-slot="signup-divider"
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
                noValidate
                data-slot="signup-email-form"
                className={cx("space-y-3", classNames?.form)}
              >
                {showNameField && (
                  <div className={cx("space-y-1.5", classNames?.field)}>
                    <label
                      htmlFor={nameId}
                      className={cx(
                        "block text-sm font-medium text-neutral-900 dark:text-neutral-100",
                        classNames?.label,
                      )}
                    >
                      Full name
                    </label>
                    <input
                      id={nameId}
                      name="name"
                      type="text"
                      required
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Rivera"
                      disabled={submitting}
                      aria-invalid={Boolean(fieldErrors.name) || undefined}
                      className={cx(INPUT_CLASS, classNames?.input)}
                    />
                    {fieldErrors.name && (
                      <p
                        role="alert"
                        className={cx(
                          "text-xs text-red-600 dark:text-red-400",
                          classNames?.fieldError,
                        )}
                      >
                        {fieldErrors.name}
                      </p>
                    )}
                  </div>
                )}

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
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alex@example.com"
                    disabled={submitting}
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
                  <label
                    htmlFor={passwordId}
                    className={cx(
                      "block text-sm font-medium text-neutral-900 dark:text-neutral-100",
                      classNames?.label,
                    )}
                  >
                    Password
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

                {requirePasswordConfirmation && (
                  <div className={cx("space-y-1.5", classNames?.field)}>
                    <label
                      htmlFor={confirmId}
                      className={cx(
                        "block text-sm font-medium text-neutral-900 dark:text-neutral-100",
                        classNames?.label,
                      )}
                    >
                      Confirm password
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
                      placeholder="Repeat your password"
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
                      <p
                        role="alert"
                        className={cx(
                          "text-xs text-red-600 dark:text-red-400",
                          classNames?.fieldError,
                        )}
                      >
                        {fieldErrors.passwordConfirmation ??
                          fieldErrors.password_confirmation}
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className={cx(SUBMIT_BUTTON_CLASS, classNames?.submitButton)}
                >
                  {submitting ? <SpinnerIcon /> : <UserPlusIcon />}
                  <span>{submitting ? submittingLabel : submitLabel}</span>
                </button>
              </form>
            )}

            {resolvedSignInHref && (
              <p
                data-slot="signup-footer"
                className={cx(
                  "text-center text-xs text-neutral-600 dark:text-neutral-400",
                  classNames?.footer,
                )}
              >
                Already have an account?{" "}
                <AuthLink
                  href={resolvedSignInHref}
                  Link={Link}
                  onNavigate={onNavigate}
                  className="font-medium text-neutral-900 underline underline-offset-4 dark:text-neutral-100"
                >
                  Sign in
                </AuthLink>
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
