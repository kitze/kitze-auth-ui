import * as React from "react";

import type { NormalizedAuthResult } from "../core/types";
import { CloseIcon } from "./icons";
import { SignInForm, type SignInFormProps } from "./SignInForm";
import { cx } from "./utils";

export interface SignInModalClassNames {
  overlay?: string;
  panel?: string;
  closeButton?: string;
}

export interface SignInModalProps
  extends Omit<SignInFormProps, "card" | "classNames"> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Automatically call `onOpenChange(false)` when sign-in succeeds. @default true */
  closeOnSuccess?: boolean;
  /** Close when pressing Escape. @default true */
  closeOnEscape?: boolean;
  /** Close when clicking the backdrop overlay. @default true */
  closeOnOverlayClick?: boolean;
  formClassNames?: SignInFormProps["classNames"];
  classNames?: SignInModalClassNames;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) =>
      !el.hasAttribute("hidden") &&
      el.getAttribute("aria-hidden") !== "true" &&
      el.getAttribute("aria-disabled") !== "true",
  );
}

export function SignInModal({
  open,
  onOpenChange,
  closeOnSuccess = true,
  closeOnEscape = true,
  closeOnOverlayClick = true,
  title = "Sign in to your account",
  description = "Access your workspace, settings, and billing.",
  showRememberMe = false,
  onSuccess,
  className,
  classNames,
  formClassNames,
  ...formProps
}: SignInModalProps): React.ReactElement | null {
  const titleId = React.useId();
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const activeSessionRef = React.useRef<symbol | null>(null);
  const [sessionToken, setSessionToken] = React.useState<symbol | null>(() =>
    open ? Symbol("signin-modal-session") : null,
  );

  const onOpenChangeRef = React.useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const closeOnEscapeRef = React.useRef(closeOnEscape);
  closeOnEscapeRef.current = closeOnEscape;

  const closeOnSuccessRef = React.useRef(closeOnSuccess);
  closeOnSuccessRef.current = closeOnSuccess;

  const onSuccessRef = React.useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  React.useEffect(() => {
    if (!open) {
      activeSessionRef.current = null;
      setSessionToken(null);
      return;
    }

    const token = Symbol("signin-modal-session");
    activeSessionRef.current = token;
    setSessionToken(token);

    const previousActiveElement =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      const focusables = getFocusableElements(panel);
      const initialTarget = focusables[0] ?? panel;
      initialTarget.focus();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && closeOnEscapeRef.current) {
        event.preventDefault();
        onOpenChangeRef.current(false);
        return;
      }

      if (event.key === "Tab") {
        const currentPanel = panelRef.current;
        if (!currentPanel) {
          return;
        }
        const focusables = getFocusableElements(currentPanel);
        if (focusables.length === 0) {
          event.preventDefault();
          currentPanel.focus();
          return;
        }
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        const active = document.activeElement;

        if (event.shiftKey) {
          if (
            active === first ||
            active === currentPanel ||
            !currentPanel.contains(active)
          ) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !currentPanel.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (activeSessionRef.current === token) {
        activeSessionRef.current = null;
      }
      if (previousActiveElement && previousActiveElement.isConnected) {
        previousActiveElement.focus();
      }
    };
  }, [open]);

  if (!open) {
    return null;
  }

  const capturedSession = sessionToken;

  const handleSuccess = (result: NormalizedAuthResult) => {
    if (
      capturedSession === null ||
      activeSessionRef.current !== capturedSession
    ) {
      return;
    }
    if (closeOnSuccessRef.current) {
      onOpenChangeRef.current(false);
    }
    onSuccessRef.current?.(result);
  };

  return (
    <div
      data-slot="signin-modal-overlay"
      onClick={(event) => {
        if (closeOnOverlayClick && event.target === event.currentTarget) {
          onOpenChange(false);
        }
      }}
      className={cx(
        "fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs",
        classNames?.overlay,
      )}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-slot="signin-modal-panel"
        className={cx(
          "relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl focus:outline-none dark:border-neutral-800 dark:bg-neutral-950",
          className,
          classNames?.panel,
        )}
      >
        <button
          type="button"
          aria-label="Close sign in dialog"
          data-slot="signin-modal-close"
          onClick={() => onOpenChange(false)}
          className={cx(
            "absolute top-4 right-4 inline-flex size-8 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100",
            classNames?.closeButton,
          )}
        >
          <CloseIcon />
        </button>

        <span id={titleId} className="sr-only">
          {typeof title === "string" ? title : "Sign in"}
        </span>

        <SignInForm
          {...formProps}
          title={title}
          description={description}
          showRememberMe={showRememberMe}
          card={false}
          classNames={formClassNames}
          onSuccess={handleSuccess}
        />
      </div>
    </div>
  );
}
