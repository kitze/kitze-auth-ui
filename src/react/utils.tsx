import * as React from "react";

import type { AuthFieldErrors } from "../core/types";

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function resolveFormErrorMessage(
  error: string | null,
  fieldErrors: AuthFieldErrors,
  visibleFields: readonly string[],
  fallback: string,
): string | null {
  if (typeof error === "string" && error.trim().length > 0) {
    return error;
  }

  for (const field of visibleFields) {
    const value = fieldErrors[field];
    if (typeof value === "string" && value.trim().length > 0) {
      return null;
    }
  }

  for (const value of Object.values(fieldErrors)) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value;
    }
  }

  return fallback;
}

export function validateEmailField(
  email: string,
  form: HTMLFormElement,
): string | null {
  const trimmed = email.trim();
  if (!trimmed) {
    return "Please enter your email address.";
  }
  const emailControl = form.elements.namedItem("email");
  if (emailControl instanceof HTMLInputElement) {
    if (!emailControl.checkValidity()) {
      return "Please enter a valid email address.";
    }
    return null;
  }
  if (!/^[^\s@]+@[^\s@]+$/.test(trimmed)) {
    return "Please enter a valid email address.";
  }
  return null;
}

export interface AuthLinkProps {
  href: string;
  className?: string;
  children?: React.ReactNode;
  onClick?: React.MouseEventHandler<HTMLAnchorElement>;
}

export type AuthLinkComponent = React.ComponentType<AuthLinkProps>;

export interface AuthNavigationProps {
  /** Custom Link component (e.g. Next.js `Link`, Inertia `Link`, TanStack `Link`). */
  Link?: AuthLinkComponent;
  /** Optional imperative navigation handler (intercepts default anchor clicks when provided). */
  onNavigate?: (href: string) => void;
}

export function AuthLink({
  href,
  Link,
  onNavigate,
  className,
  children,
  onClick,
}: AuthLinkProps & AuthNavigationProps): React.ReactElement {
  if (Link) {
    return (
      <Link href={href} className={className} onClick={onClick}>
        {children}
      </Link>
    );
  }

  return (
    <a
      href={href}
      className={className}
      onClick={(event) => {
        onClick?.(event);
        if (
          !event.defaultPrevented &&
          event.button === 0 &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey &&
          !event.altKey &&
          onNavigate
        ) {
          event.preventDefault();
          onNavigate(href);
        }
      }}
    >
      {children}
    </a>
  );
}
