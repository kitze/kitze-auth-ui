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

  React.useEffect(() => {
    if (!open || !closeOnEscape) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onOpenChange(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, closeOnEscape, onOpenChange]);

  if (!open) {
    return null;
  }

  const handleSuccess = (result: NormalizedAuthResult) => {
    if (closeOnSuccess) {
      onOpenChange(false);
    }
    onSuccess?.(result);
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
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-slot="signin-modal-panel"
        className={cx(
          "relative w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl dark:border-neutral-800 dark:bg-neutral-950",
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
