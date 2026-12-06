import * as React from "react";

import { extractAuthError, normalizeAuthResult } from "../core/cooldown";
import type {
  AuthAdapter,
  ResendCooldownOptions,
  ResendCooldownStatus,
  ResendVerificationResult,
} from "../core/types";
import { AlertTriangleIcon, SpinnerIcon } from "./icons";
import { useResendCooldown } from "./useResendCooldown";
import { cx } from "./utils";

export interface EmailVerificationRequiredAlertClassNames {
  root?: string;
  icon?: string;
  content?: string;
  title?: string;
  description?: string;
  button?: string;
  countdown?: string;
  error?: string;
}

export interface EmailVerificationRequiredAlertProps
  extends ResendCooldownOptions {
  email?: string;
  authAdapter?: Pick<AuthAdapter, "resendVerification">;
  /** Direct callback alternative to `authAdapter.resendVerification`. */
  onResend?: () =>
    | Promise<ResendVerificationResult | void>
    | ResendVerificationResult
    | void;
  /** Whether resending is enabled in the current environment. @default true */
  canResendEnabled?: boolean;
  initialStatus?: ResendCooldownStatus | null;
  initialTimestamps?: readonly (string | number)[];
  storageKey?: string;
  tickMs?: number;
  title?: React.ReactNode;
  description?: React.ReactNode;
  sentDescription?: React.ReactNode;
  resendLabel?: string;
  resendingLabel?: string;
  disabledEnvironmentMessage?: React.ReactNode;
  onSuccess?: (status: ResendCooldownStatus) => void;
  onError?: (error: string) => void;
  className?: string;
  classNames?: EmailVerificationRequiredAlertClassNames;
}

export function EmailVerificationRequiredAlert({
  email,
  authAdapter,
  onResend,
  canResendEnabled = true,
  initialStatus,
  initialTimestamps,
  cooldownMs,
  maxPerHour,
  windowMs,
  storageKey,
  tickMs,
  title = "Email not verified",
  description,
  sentDescription = "We sent a new verification link. Open it to verify your account.",
  resendLabel = "Resend verification email",
  resendingLabel = "Sending...",
  disabledEnvironmentMessage = "Email verification sending is not enabled in this environment.",
  onSuccess,
  onError,
  className,
  classNames,
}: EmailVerificationRequiredAlertProps): React.ReactElement {
  const [sending, setSending] = React.useState(false);
  const [sentMessage, setSentMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const cooldown = useResendCooldown({
    cooldownMs,
    maxPerHour,
    windowMs,
    initialStatus,
    initialTimestamps,
    storageKey,
    tickMs,
  });

  const resolvedDescription =
    description ??
    (email
      ? `Verify ${email} to unlock all features in your account.`
      : "Verify your email address to unlock all features in your account.");

  const handleResend = async () => {
    const trigger =
      onResend ??
      (authAdapter?.resendVerification
        ? () => authAdapter.resendVerification?.({ email })
        : null);

    if (!trigger || !canResendEnabled || !cooldown.canResend || sending) {
      return;
    }

    setSending(true);
    setErrorMessage(null);

    try {
      const raw = await trigger();
      const result = normalizeAuthResult(raw);

      if (!result.ok) {
        const message = result.error ?? "Could not send verification email.";
        setErrorMessage(message);
        if (raw && raw.resendStatus) {
          cooldown.syncServerStatus(raw.resendStatus);
        }
        onError?.(message);
        return;
      }

      let nextStatus: ResendCooldownStatus;
      if (raw && raw.resendStatus) {
        cooldown.syncServerStatus(raw.resendStatus);
        nextStatus = raw.resendStatus;
      } else {
        nextStatus = cooldown.recordSend();
      }

      setSentMessage(result.message ?? null);
      onSuccess?.(nextStatus);
    } catch (err) {
      const { error } = extractAuthError(
        err,
        "Could not send verification email. Please try again.",
      );
      setErrorMessage(error);
      onError?.(error);
    } finally {
      setSending(false);
    }
  };

  const showSentCopy = sentMessage !== null || cooldown.sendsInLastHour > 0;

  return (
    <div
      role="status"
      data-slot="email-verification-alert"
      data-can-resend={cooldown.canResend ? "true" : "false"}
      className={cx(
        "rounded-xl border border-amber-300/80 bg-amber-50/90 px-4 py-3 text-sm text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-100",
        className,
        classNames?.root,
      )}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangleIcon
          className={cx(
            "mt-0.5 text-amber-600 dark:text-amber-400",
            classNames?.icon,
          )}
        />
        <div className={cx("flex-1 space-y-2", classNames?.content)}>
          <div>
            <p
              data-slot="email-verification-title"
              className={cx("font-medium", classNames?.title)}
            >
              {title}
            </p>
            <p
              data-slot="email-verification-description"
              className={cx(
                "mt-0.5 text-amber-900/80 dark:text-amber-100/80",
                classNames?.description,
              )}
            >
              {showSentCopy ? (sentMessage ?? sentDescription) : resolvedDescription}
            </p>
          </div>

          {errorMessage && (
            <p
              role="alert"
              data-slot="email-verification-error"
              className={cx(
                "text-xs text-red-700 dark:text-red-300",
                classNames?.error,
              )}
            >
              {errorMessage}
            </p>
          )}

          {canResendEnabled ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-slot="email-verification-resend-button"
                disabled={!cooldown.canResend || sending}
                onClick={() => {
                  void handleResend();
                }}
                className={cx(
                  "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-amber-400/70 bg-white/90 px-3 text-xs font-medium text-amber-950 transition-colors hover:bg-white disabled:pointer-events-none disabled:opacity-55 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100 dark:hover:bg-amber-900/60",
                  classNames?.button,
                )}
              >
                {sending && <SpinnerIcon className="size-3.5" />}
                <span>
                  {sending
                    ? resendingLabel
                    : !cooldown.canResend
                      ? `${resendLabel} (${cooldown.formattedDelay})`
                      : resendLabel}
                </span>
              </button>

              {!cooldown.canResend && (
                <p
                  data-slot="email-verification-countdown"
                  className={cx(
                    "text-xs text-amber-900/75 dark:text-amber-200/75",
                    classNames?.countdown,
                  )}
                >
                  {cooldown.isHourlyLimited
                    ? `Hourly limit reached (${cooldown.sendsInLastHour}/${cooldown.maxPerHour}). You can resend again in ${cooldown.formattedDelay}.`
                    : `You can resend again in ${cooldown.formattedDelay}.`}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-amber-900/75 dark:text-amber-200/75">
              {disabledEnvironmentMessage}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
