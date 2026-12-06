import * as React from "react";

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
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
        if (!event.defaultPrevented && onNavigate) {
          event.preventDefault();
          onNavigate(href);
        }
      }}
    >
      {children}
    </a>
  );
}
