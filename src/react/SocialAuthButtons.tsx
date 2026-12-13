import * as React from "react";

import {
  extractAuthError,
  normalizeAuthResult,
  sanitizeNextUrl,
} from "../core/cooldown";
import {
  SOCIAL_PROVIDER_LABELS,
  type AuthAdapter,
  type NormalizedAuthResult,
  type SocialProviderId,
} from "../core/types";
import { SocialProviderIcon, SpinnerIcon } from "./icons";
import { cx } from "./utils";

export interface SocialProviderOption {
  id: SocialProviderId;
  /** Override display label (e.g. "GitHub Enterprise"). */
  label?: string;
  /** Explicit redirect URL (useful for Laravel Socialite / server OAuth redirects). */
  href?: string;
  /** Optional custom icon element overriding the built-in brand SVG. */
  icon?: React.ReactNode;
  disabled?: boolean;
}

export type SocialProviderInput = SocialProviderId | SocialProviderOption;

export interface SocialAuthButtonsClassNames {
  root?: string;
  button?: string;
  icon?: string;
  label?: string;
  error?: string;
}

export interface SocialAuthButtonsProps {
  providers?: readonly SocialProviderInput[];
  authAdapter?: Pick<AuthAdapter, "signInSocial" | "getSocialRedirectUrl">;
  nextUrl?: string | null;
  /** Text prefix rendered before the provider label. @default "Continue with" */
  labelPrefix?: string;
  /** Stack vertically or render as a 2-column grid. @default "stack" */
  layout?: "stack" | "grid";
  disabled?: boolean;
  onPendingChange?: (pending: boolean, provider: SocialProviderId | null) => void;
  onSuccess?: (
    provider: SocialProviderId,
    result: NormalizedAuthResult,
  ) => void;
  onError?: (provider: SocialProviderId, message: string) => void;
  className?: string;
  classNames?: SocialAuthButtonsClassNames;
}

function normalizeProvider(input: SocialProviderInput): SocialProviderOption {
  return typeof input === "string" ? { id: input } : input;
}

function defaultSocialRedirectUrl(
  provider: SocialProviderId,
  next?: string,
): string {
  const query = next ? `?next=${encodeURIComponent(next)}` : "";
  return `/auth/${provider}/redirect${query}`;
}

export function SocialAuthButtons({
  providers = ["github", "google"],
  authAdapter,
  nextUrl,
  labelPrefix = "Continue with",
  layout = "stack",
  disabled = false,
  onPendingChange,
  onSuccess,
  onError,
  className,
  classNames,
}: SocialAuthButtonsProps): React.ReactElement | null {
  const [pendingProvider, setPendingProvider] =
    React.useState<SocialProviderId | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const mountedRef = React.useRef(true);
  const pendingRef = React.useRef<SocialProviderId | null>(null);
  const onPendingChangeRef = React.useRef(onPendingChange);
  onPendingChangeRef.current = onPendingChange;

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pendingRef.current !== null) {
        pendingRef.current = null;
        onPendingChangeRef.current?.(false, null);
      }
    };
  }, []);

  const normalizedProviders = React.useMemo(
    () => providers.map(normalizeProvider),
    [providers],
  );

  if (normalizedProviders.length === 0) {
    return null;
  }

  const safeNext = nextUrl ? sanitizeNextUrl(nextUrl, "") || undefined : undefined;

  const handleSocialClick = async (provider: SocialProviderOption) => {
    if (
      !authAdapter?.signInSocial ||
      disabled ||
      provider.disabled ||
      pendingRef.current !== null
    ) {
      return;
    }

    const fallbackMessage = `${provider.label ?? SOCIAL_PROVIDER_LABELS[provider.id]} sign-in failed.`;

    pendingRef.current = provider.id;
    setErrorMessage(null);
    setPendingProvider(provider.id);
    onPendingChangeRef.current?.(true, provider.id);

    let outcome:
      | { ok: true; result: NormalizedAuthResult }
      | { ok: false; error: string };

    try {
      const raw = await authAdapter.signInSocial({
        provider: provider.id,
        next: safeNext,
      });
      const result = normalizeAuthResult(raw);
      if (!result.ok) {
        outcome = { ok: false, error: result.error ?? fallbackMessage };
      } else {
        outcome = { ok: true, result };
      }
    } catch (err) {
      const { error } = extractAuthError(err, fallbackMessage);
      outcome = { ok: false, error };
    }

    if (!mountedRef.current) {
      return;
    }

    try {
      if (!outcome.ok) {
        setErrorMessage(outcome.error);
        onError?.(provider.id, outcome.error);
        return;
      }
      onSuccess?.(provider.id, outcome.result);
    } finally {
      pendingRef.current = null;
      if (mountedRef.current) {
        setPendingProvider(null);
      }
      onPendingChangeRef.current?.(false, null);
    }
  };

  const buttonClasses = cx(
    "inline-flex h-10 w-full items-center justify-center gap-2.5 rounded-lg border border-neutral-300 bg-white px-4 text-sm font-medium text-neutral-900 shadow-xs transition-colors hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900 disabled:pointer-events-none disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800 dark:focus-visible:outline-neutral-100",
    classNames?.button,
  );

  return (
    <div
      data-slot="social-auth-buttons"
      className={cx("space-y-2.5", className, classNames?.root)}
    >
      <div
        className={cx(
          "grid gap-2.5",
          layout === "grid" && normalizedProviders.length > 1 && "sm:grid-cols-2",
        )}
      >
        {normalizedProviders.map((provider) => {
          const displayName =
            provider.label ?? SOCIAL_PROVIDER_LABELS[provider.id];
          const text = labelPrefix ? `${labelPrefix} ${displayName}` : displayName;
          const isPending = pendingProvider === provider.id;
          const isDisabled =
            disabled || Boolean(provider.disabled) || pendingProvider !== null;
          const iconNode = isPending ? (
            <SpinnerIcon className={classNames?.icon} />
          ) : (
            (provider.icon ?? (
              <SocialProviderIcon
                provider={provider.id}
                className={classNames?.icon}
              />
            ))
          );

          if (authAdapter?.signInSocial && !provider.href) {
            return (
              <button
                key={provider.id}
                type="button"
                data-slot="social-auth-button"
                data-provider={provider.id}
                disabled={isDisabled}
                onClick={() => {
                  void handleSocialClick(provider);
                }}
                className={buttonClasses}
              >
                {iconNode}
                <span className={classNames?.label}>{text}</span>
              </button>
            );
          }

          const href =
            provider.href ??
            authAdapter?.getSocialRedirectUrl?.(provider.id, safeNext) ??
            defaultSocialRedirectUrl(provider.id, safeNext);

          return (
            <a
              key={provider.id}
              href={isDisabled ? undefined : href}
              aria-disabled={isDisabled || undefined}
              data-slot="social-auth-button"
              data-provider={provider.id}
              className={cx(
                buttonClasses,
                isDisabled && "pointer-events-none opacity-50",
              )}
            >
              {iconNode}
              <span className={classNames?.label}>{text}</span>
            </a>
          );
        })}
      </div>

      {errorMessage && (
        <p
          role="alert"
          data-slot="social-auth-error"
          className={cx(
            "text-xs text-red-600 dark:text-red-400",
            classNames?.error,
          )}
        >
          {errorMessage}
        </p>
      )}
    </div>
  );
}
