export type {
  AuthActionResult,
  AuthAdapter,
  AuthFieldErrors,
  ForgotPasswordInput,
  NormalizedAuthResult,
  ResendCooldownOptions,
  ResendCooldownStatus,
  ResendVerificationInput,
  ResendVerificationResult,
  ResetPasswordInput,
  SignInEmailInput,
  SignInSocialInput,
  SignUpEmailInput,
  SocialProviderId,
} from "./core/types";

export { SOCIAL_PROVIDER_IDS, SOCIAL_PROVIDER_LABELS } from "./core/types";

export {
  DEFAULT_RESEND_COOLDOWN_MS,
  DEFAULT_RESEND_MAX_PER_HOUR,
  DEFAULT_RESEND_WINDOW_MS,
  buildAuthHref,
  computeResendCooldownStatus,
  extractAuthError,
  formatResendRetryDelay,
  getRecentResendTimestamps,
  getRemainingCooldownMs,
  getResendBlockMessage,
  normalizeAuthResult,
  sanitizeNextUrl,
  toEpochMs,
} from "./core/cooldown";
