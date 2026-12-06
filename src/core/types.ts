export type SocialProviderId =
  | "github"
  | "google"
  | "discord"
  | "gitlab"
  | "linear"
  | "x"
  | "apple";

export const SOCIAL_PROVIDER_IDS: readonly SocialProviderId[] = [
  "github",
  "google",
  "discord",
  "gitlab",
  "linear",
  "x",
  "apple",
] as const;

export const SOCIAL_PROVIDER_LABELS: Readonly<Record<SocialProviderId, string>> = {
  github: "GitHub",
  google: "Google",
  discord: "Discord",
  gitlab: "GitLab",
  linear: "Linear",
  x: "X",
  apple: "Apple",
};

export type AuthFieldErrors = Partial<Record<string, string | undefined>>;

export interface AuthActionResult {
  ok?: boolean;
  error?: string | null;
  fieldErrors?: AuthFieldErrors;
  message?: string | null;
  redirectTo?: string | null;
}

export interface ResendCooldownStatus {
  canResend: boolean;
  canResendAt: string | null;
  maxPerHour: number;
  sendsInLastHour: number;
  reason?: "ready" | "cooldown" | "hourly_limit";
}

export interface ResendCooldownOptions {
  /** Minimum delay in ms between consecutive sends. @default 60000 (60s) */
  cooldownMs?: number;
  /** Maximum verification emails allowed within `windowMs`. @default 5 */
  maxPerHour?: number;
  /** Rolling window duration in ms. @default 3600000 (1 hour) */
  windowMs?: number;
}

export interface ResendVerificationResult extends AuthActionResult {
  resendStatus?: ResendCooldownStatus;
}

export interface SignInEmailInput {
  email: string;
  password: string;
  remember: boolean;
  next?: string;
}

export interface SignUpEmailInput {
  name: string;
  email: string;
  password: string;
  passwordConfirmation: string;
  next?: string;
}

export interface SignInSocialInput {
  provider: SocialProviderId;
  next?: string;
}

export interface ForgotPasswordInput {
  email: string;
}

export interface ResetPasswordInput {
  token: string;
  email: string;
  password: string;
  passwordConfirmation: string;
}

export interface ResendVerificationInput {
  email?: string;
}

export interface AuthAdapter {
  signInEmail?: (
    input: SignInEmailInput,
  ) => Promise<AuthActionResult | void> | AuthActionResult | void;
  signUpEmail?: (
    input: SignUpEmailInput,
  ) => Promise<AuthActionResult | void> | AuthActionResult | void;
  signInSocial?: (
    input: SignInSocialInput,
  ) => Promise<AuthActionResult | void> | AuthActionResult | void;
  forgotPassword?: (
    input: ForgotPasswordInput,
  ) => Promise<AuthActionResult | void> | AuthActionResult | void;
  resetPassword?: (
    input: ResetPasswordInput,
  ) => Promise<AuthActionResult | void> | AuthActionResult | void;
  resendVerification?: (
    input?: ResendVerificationInput,
  ) =>
    | Promise<ResendVerificationResult | void>
    | ResendVerificationResult
    | void;
  /**
   * Optional redirect URL builder for link-based OAuth flows (e.g. Laravel Socialite
   * `/auth/${provider}/redirect?next=...`). Used when `signInSocial` is not supplied
   * or a provider entry does not specify its own `href`.
   */
  getSocialRedirectUrl?: (provider: SocialProviderId, next?: string) => string;
}

export interface NormalizedAuthResult {
  ok: boolean;
  error: string | null;
  fieldErrors: AuthFieldErrors;
  message: string | null;
  redirectTo: string | null;
}
