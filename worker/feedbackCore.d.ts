export const ALLOWED_TOPICS: string[];
export const TURNSTILE_ACTION: string;

export function sanitizeHeader(value: unknown, maxLen?: number): string;
export function isValidOptionalEmail(value: string): boolean;
export function buildFeedbackMimeMessage(params: {
  id: string;
  topic: string;
  name?: string;
  email?: string;
  organisation?: string;
  orgInterest?: string;
  publishConsent?: boolean;
  message: string;
  createdAt: string;
}): string;

export function validateFeedbackPayload(raw: Record<string, unknown>): {
  ok: boolean;
  isSpam?: boolean;
  error?: string;
  data?: {
    topic: string;
    name: string;
    email: string;
    organisation: string;
    orgInterest: string;
    publishConsent: boolean;
    message: string;
    turnstileToken: string;
  };
};

export function verifyTurnstileToken(params: {
  token: string;
  secret: string;
  expectedHostnamesRaw: string;
  remoteIp?: string;
  fetchFn?: typeof fetch;
}): Promise<{ ok: boolean; reason?: string; codes?: string[] }>;

export function handleFeedbackPost(
  request: Request,
  env: Record<string, unknown>,
  deps?: {
    emailMessageCtor?: new (from: string, to: string, raw: string) => unknown;
    fetchFn?: typeof fetch;
  }
): Promise<Response>;
