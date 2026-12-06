import * as React from "react";

import { ArrowRightIcon, CheckCircleIcon } from "./icons";
import { AuthLink, cx, type AuthNavigationProps } from "./utils";

export interface EmailVerifiedCardClassNames {
  root?: string;
  iconWrapper?: string;
  badge?: string;
  title?: string;
  description?: string;
  actions?: string;
  primaryAction?: string;
  secondaryAction?: string;
}

export interface EmailVerifiedCardProps extends AuthNavigationProps {
  email?: string | null;
  appName?: string;
  badgeLabel?: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  primaryLabel?: React.ReactNode;
  primaryHref?: string;
  onPrimaryAction?: () => void;
  secondaryLabel?: React.ReactNode;
  secondaryHref?: string | null;
  onSecondaryAction?: () => void;
  className?: string;
  classNames?: EmailVerifiedCardClassNames;
}

export function EmailVerifiedCard({
  email,
  appName,
  badgeLabel = "Verified",
  title = "Your email is verified!",
  description,
  primaryLabel = "Continue to Workspace",
  primaryHref = "/app",
  onPrimaryAction,
  secondaryLabel,
  secondaryHref,
  onSecondaryAction,
  Link,
  onNavigate,
  className,
  classNames,
}: EmailVerifiedCardProps): React.ReactElement {
  const resolvedDescription =
    description ??
    `Thanks for confirming your address${email ? ` (${email})` : ""}. Your ${appName ? `${appName} ` : ""}account is all set.`;

  const primaryClass = cx(
    "inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200",
    classNames?.primaryAction,
  );

  const secondaryClass = cx(
    "inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 text-sm font-medium text-neutral-900 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800",
    classNames?.secondaryAction,
  );

  return (
    <div
      data-slot="email-verified-card"
      className={cx(
        "mx-auto w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 text-center shadow-sm dark:border-neutral-800 dark:bg-neutral-950",
        className,
        classNames?.root,
      )}
    >
      <div className="flex flex-col items-center">
        <div
          data-slot="email-verified-icon"
          className={cx(
            "mb-3 flex size-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
            classNames?.iconWrapper,
          )}
        >
          <CheckCircleIcon className="size-8" />
        </div>

        {badgeLabel && (
          <span
            data-slot="email-verified-badge"
            className={cx(
              "mb-2 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300",
              classNames?.badge,
            )}
          >
            {badgeLabel}
          </span>
        )}

        <h2
          data-slot="email-verified-title"
          className={cx(
            "text-2xl font-semibold tracking-tight text-neutral-950 dark:text-neutral-50",
            classNames?.title,
          )}
        >
          {title}
        </h2>

        <p
          data-slot="email-verified-description"
          className={cx(
            "mt-1.5 text-sm text-neutral-600 dark:text-neutral-400",
            classNames?.description,
          )}
        >
          {resolvedDescription}
        </p>
      </div>

      <div
        data-slot="email-verified-actions"
        className={cx("mt-6 flex flex-col gap-2.5", classNames?.actions)}
      >
        {onPrimaryAction ? (
          <button type="button" onClick={onPrimaryAction} className={primaryClass}>
            <span>{primaryLabel}</span>
            <ArrowRightIcon />
          </button>
        ) : (
          <AuthLink
            href={primaryHref}
            Link={Link}
            onNavigate={onNavigate}
            className={primaryClass}
          >
            <span>{primaryLabel}</span>
            <ArrowRightIcon />
          </AuthLink>
        )}

        {secondaryLabel &&
          (onSecondaryAction ? (
            <button
              type="button"
              onClick={onSecondaryAction}
              className={secondaryClass}
            >
              {secondaryLabel}
            </button>
          ) : secondaryHref ? (
            <AuthLink
              href={secondaryHref}
              Link={Link}
              onNavigate={onNavigate}
              className={secondaryClass}
            >
              {secondaryLabel}
            </AuthLink>
          ) : null)}
      </div>
    </div>
  );
}
