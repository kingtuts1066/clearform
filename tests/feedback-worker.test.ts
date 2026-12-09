import { describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_TOPICS,
  buildFeedbackMimeMessage,
  handleFeedbackPost,
  sanitizeHeader,
  validateFeedbackPayload,
  verifyTurnstileToken,
} from '../worker/feedbackCore.js';

describe('Cloudflare Worker /api/feedback handler', () => {
  it('validates allowed topics, anonymous optional fields, publish consent, org fields, and honeypot', () => {
    expect(ALLOWED_TOPICS).toContain('Charity or organisational enquiry');
    expect(validateFeedbackPayload({ topic: 'Invalid', message: 'Hello there' }).ok).toBe(false);
    expect(validateFeedbackPayload({ topic: 'General feedback', message: 'Hi' }).ok).toBe(false);
    expect(
      validateFeedbackPayload({
        topic: 'Report a problem',
        email: 'not-an-email',
        message: 'Something broke when zooming.',
      }).ok
    ).toBe(false);

    // Fully anonymous submission is accepted cleanly
    const anon = validateFeedbackPayload({
      topic: 'General feedback',
      message: 'This made filling in my council form so much easier.',
    });
    expect(anon.ok).toBe(true);
    expect(anon.data?.name).toBe('');
    expect(anon.data?.email).toBe('');
    expect(anon.data?.publishConsent).toBe(false);

    // Organisation enquiry with publish consent
    const org = validateFeedbackPayload({
      topic: 'Charity or organisational enquiry',
      organisation: 'Meadowbrook Citizens Advice',
      orgInterest: 'Testing ClearForm with staff or clients',
      publishConsent: true,
      message: 'We would love to test ClearForm with our advisers.',
    });
    expect(org.ok).toBe(true);
    expect(org.data?.organisation).toBe('Meadowbrook Citizens Advice');
    expect(org.data?.publishConsent).toBe(true);

    // Honeypot catches bots silently
    const bot = validateFeedbackPayload({
      topic: 'General feedback',
      message: 'Buy spam links',
      website: 'https://spam.example',
    });
    expect(bot.ok).toBe(true);
    expect(bot.isSpam).toBe(true);
  });

  it('prevents MIME header injection and formats charity enquiry & publish consent cleanly', () => {
    expect(sanitizeHeader('Hello\r\nBcc: evil@example.com')).toBe('Hello Bcc: evil@example.com');
    const raw = buildFeedbackMimeMessage({
      id: 'sub-123',
      topic: 'Charity or organisational enquiry',
      name: 'Sam',
      email: 'sam@charity.org.uk',
      organisation: 'Helping Hands UK',
      orgInterest: 'Recommending ClearForm to people we support',
      publishConsent: true,
      message: 'Would love to share this with our clients!',
      createdAt: '2026-12-09T16:55:00.000Z',
    });
    expect(raw).toContain('From: ClearForm Feedback <feedback@clear-form.uk>');
    expect(raw).toContain('To: David Evans <kingtuts1066@gmail.com>');
    expect(raw).toContain('Reply-To: Sam <sam@charity.org.uk>');
    expect(raw).toContain('[ClearForm Organisation Enquiry]');
    expect(raw).toContain('Helping Hands UK');
    expect(raw).toContain('YES — user consented');
  });

  it('enforces Turnstile siteverify (action + hostname + success) and fails closed', async () => {
    const okFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ success: true, action: 'feedback', hostname: 'clear-form.uk' }),
        { status: 200 }
      )
    );
    const pass = await verifyTurnstileToken({
      token: 'valid-token',
      secret: 'test-secret',
      expectedHostnamesRaw: 'clear-form.uk,clearform.kingtuts1066.workers.dev',
      remoteIp: '203.0.113.10',
      fetchFn: okFetch,
    });
    expect(pass.ok).toBe(true);

    // Wrong hostname rejected
    const wrongHostFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ success: true, action: 'feedback', hostname: 'evil.example' }),
        { status: 200 }
      )
    );
    const badHost = await verifyTurnstileToken({
      token: 'valid-token',
      secret: 'test-secret',
      expectedHostnamesRaw: 'clear-form.uk',
      fetchFn: wrongHostFetch,
    });
    expect(badHost.ok).toBe(false);

    // Missing token rejected without calling siteverify
    const missing = await verifyTurnstileToken({
      token: '',
      secret: 'test-secret',
      expectedHostnamesRaw: 'clear-form.uk',
      fetchFn: okFetch,
    });
    expect(missing.ok).toBe(false);
  });

  it('persists submission to D1 and sends email via send_email binding when Turnstile passes', async () => {
    const runMock = vi.fn().mockResolvedValue({ success: true });
    const bindMock = vi.fn().mockReturnValue({ run: runMock });
    const prepareMock = vi.fn().mockReturnValue({ bind: bindMock });
    const sendMock = vi.fn().mockResolvedValue(undefined);
    const siteverifyFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ success: true, action: 'feedback', hostname: 'clear-form.uk' }),
        { status: 200 }
      )
    );

    class MockEmailMessage {
      constructor(
        public from: string,
        public to: string,
        public raw: string
      ) {}
    }

    const req = new Request('https://clear-form.uk/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.4' },
      body: JSON.stringify({
        topic: 'Share how ClearForm helped me',
        name: 'Jordan',
        publishConsent: true,
        message: 'ClearForm was so easy to read on high contrast mode.',
        'cf-turnstile-response': 'real-token-123',
      }),
    });

    const resp = await handleFeedbackPost(
      req,
      {
        FEEDBACK_DB: { prepare: prepareMock },
        FEEDBACK_EMAIL: { send: sendMock },
        TURNSTILE_SECRET: 'secret-val',
        TURNSTILE_HOSTNAMES: 'clear-form.uk',
      },
      { emailMessageCtor: MockEmailMessage, fetchFn: siteverifyFetch }
    );
    const json = (await resp.json()) as { ok: boolean; emailDelivered: boolean; id: string };

    expect(resp.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.emailDelivered).toBe(true);
    expect(siteverifyFetch).toHaveBeenCalledTimes(1);
    expect(prepareMock).toHaveBeenCalledTimes(2);
    expect(sendMock).toHaveBeenCalledTimes(1);
  });
});
