/**
 * Pure core logic for ClearForm's /api/feedback Cloudflare Worker endpoint:
 * validation, MIME construction, Cloudflare Turnstile Siteverify, D1 persistence,
 * and Email Routing delivery.
 */

export const ALLOWED_TOPICS = [
  'General feedback',
  'Report a problem',
  'Suggest a feature',
  'Share how ClearForm helped me',
  'Charity or organisational enquiry',
  'Something else',
];

export const TURNSTILE_ACTION = 'feedback';
const RECIPIENT_EMAIL = 'kingtuts1066@gmail.com';
const SENDER_EMAIL = 'feedback@clear-form.uk';

/** Strips CR/LF and control characters from header values to prevent MIME header injection. */
export function sanitizeHeader(value, maxLen = 160) {
  return String(value ?? '')
    .replace(/[\r\n\x00-\x1F\x7F]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/** Basic strict email sanity check for optional reply-to addresses. */
export function isValidOptionalEmail(value) {
  if (!value) return true;
  if (value.length > 200) return false;
  return /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]{2,}$/.test(value);
}

/**
 * Builds a clean RFC-5322 plain-text MIME email payload compatible with cloudflare:email EmailMessage.
 */
export function buildFeedbackMimeMessage({
  id,
  topic,
  name,
  email,
  organisation,
  orgInterest,
  publishConsent,
  message,
  createdAt,
}) {
  const safeTopic = sanitizeHeader(topic, 80);
  const safeName = sanitizeHeader(name, 120) || 'Anonymous';
  const safeEmail = sanitizeHeader(email, 200);
  const safeOrg = sanitizeHeader(organisation, 160);
  const safeOrgInterest = sanitizeHeader(orgInterest, 120);
  const msgId = `<${id}@clear-form.uk>`;

  const subjectPrefix =
    safeTopic === 'Charity or organisational enquiry'
      ? '[ClearForm Organisation Enquiry]'
      : '[ClearForm Feedback]';

  const headers = [
    `From: ClearForm Feedback <${SENDER_EMAIL}>`,
    `To: David Evans <${RECIPIENT_EMAIL}>`,
    `Subject: ${subjectPrefix} ${safeTopic}${safeOrg ? ` — ${safeOrg}` : ''}`,
    `Date: ${new Date(createdAt).toUTCString()}`,
    `Message-ID: ${msgId}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
  ];

  if (safeEmail && isValidOptionalEmail(safeEmail)) {
    headers.push(`Reply-To: ${safeName.replace(/[<>"]/g, '')} <${safeEmail}>`);
  }

  const bodyLines = [
    'New ClearForm Website Feedback',
    '==============================',
    `Submission ID        : ${id}`,
    `Received (UTC)       : ${createdAt}`,
    `Topic                : ${safeTopic}`,
    `Name                 : ${safeName}`,
    `Email                : ${safeEmail || '(not provided — anonymous)'}`,
  ];

  if (safeOrg || safeOrgInterest) {
    bodyLines.push(`Organisation         : ${safeOrg || '(not specified)'}`);
    if (safeOrgInterest) {
      bodyLines.push(`Collaboration focus  : ${safeOrgInterest}`);
    }
  }

  bodyLines.push(
    `Permission to publish: ${
      publishConsent
        ? 'YES — user consented to anonymous/first-name testimonial'
        : 'No (private feedback only)'
    }`,
    '',
    'Message:',
    '--------',
    String(message ?? '').trim(),
    '',
    '---',
    'Backed up in Cloudflare D1 database: clearform-feedback'
  );

  return `${headers.join('\r\n')}\r\n\r\n${bodyLines.join('\r\n')}\r\n`;
}

export function validateFeedbackPayload(raw) {
  const honeypot = String(raw?.website ?? '').trim();
  if (honeypot) {
    return { ok: true, isSpam: true };
  }

  const topic = String(raw?.topic ?? '').trim();
  const name = String(raw?.name ?? '').trim().slice(0, 120);
  const email = String(raw?.email ?? '').trim().slice(0, 200);
  const organisation = String(raw?.organisation ?? '').trim().slice(0, 160);
  const orgInterest = String(raw?.orgInterest ?? '').trim().slice(0, 120);
  const publishConsent =
    raw?.publishConsent === true ||
    raw?.publishConsent === 'true' ||
    raw?.publishConsent === 'on' ||
    raw?.publishConsent === '1';
  const message = String(raw?.message ?? '').trim();
  const turnstileToken = String(raw?.['cf-turnstile-response'] ?? raw?.turnstileToken ?? '').trim();

  if (!ALLOWED_TOPICS.includes(topic)) {
    return { ok: false, error: 'Please choose what you would like to tell us.' };
  }
  if (message.length < 5) {
    return { ok: false, error: 'Please write or dictate a short message (at least 5 characters).' };
  }
  if (message.length > 5000) {
    return { ok: false, error: 'Message is too long (maximum 5,000 characters).' };
  }
  if (!isValidOptionalEmail(email)) {
    return { ok: false, error: 'Please enter a valid email address, or leave the email field blank.' };
  }

  return {
    ok: true,
    isSpam: false,
    data: {
      topic,
      name,
      email,
      organisation,
      orgInterest,
      publishConsent,
      message,
      turnstileToken,
    },
  };
}

/**
 * Canonical Cloudflare Turnstile server-side Siteverify check.
 * Fails closed unless success === true, action matches 'feedback', and hostname is allowlisted.
 */
export async function verifyTurnstileToken({
  token,
  secret,
  expectedHostnamesRaw,
  remoteIp,
  fetchFn = fetch,
}) {
  const expectedHostnames = new Set(
    String(expectedHostnamesRaw ?? '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
  );

  if (
    typeof secret !== 'string' ||
    secret.length === 0 ||
    typeof token !== 'string' ||
    token.length === 0 ||
    token.length > 2048 ||
    expectedHostnames.size === 0
  ) {
    return { ok: false, reason: 'missing_verification' };
  }

  const params = new URLSearchParams({
    secret,
    response: token,
  });
  if (remoteIp) {
    params.set('remoteip', remoteIp);
  }

  let result;
  try {
    const resp = await fetchFn('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(10_000),
      body: params,
    });
    if (!resp.ok) {
      return { ok: false, reason: `siteverify_http_${resp.status}` };
    }
    result = await resp.json();
  } catch {
    return { ok: false, reason: 'siteverify_network_error' };
  }

  const returnedHost = String(result?.hostname ?? '').toLowerCase();
  if (
    result?.success !== true ||
    result?.action !== TURNSTILE_ACTION ||
    !expectedHostnames.has(returnedHost)
  ) {
    return {
      ok: false,
      reason: 'verification_failed',
      codes: result?.['error-codes'] ?? [],
    };
  }

  return { ok: true };
}

export function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function parseSubmissionBody(request) {
  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json')) {
    return await request.json();
  }
  if (
    contentType.includes('application/x-www-form-urlencoded') ||
    contentType.includes('multipart/form-data')
  ) {
    const form = await request.formData();
    return {
      topic: form.get('topic'),
      name: form.get('name'),
      email: form.get('email'),
      organisation: form.get('organisation'),
      orgInterest: form.get('orgInterest'),
      publishConsent: form.get('publishConsent'),
      message: form.get('message'),
      website: form.get('website'),
      'cf-turnstile-response': form.get('cf-turnstile-response'),
    };
  }
  return null;
}

export async function handleFeedbackPost(request, env, deps = {}) {
  const acceptsHtml =
    (request.headers.get('accept') || '').includes('text/html') &&
    !(request.headers.get('content-type') || '').includes('application/json');

  let rawBody;
  try {
    rawBody = await parseSubmissionBody(request);
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid request body.' }, 400);
  }

  const check = validateFeedbackPayload(rawBody);
  if (!check.ok) {
    return jsonResponse({ ok: false, error: check.error }, 400);
  }

  // Silently accept honeypot bot submissions without saving or emailing
  if (check.isSpam) {
    if (acceptsHtml) {
      return Response.redirect(new URL('/feedback.html?sent=1', request.url).toString(), 303);
    }
    return jsonResponse({ ok: true, id: 'ignored' }, 200);
  }

  const {
    topic,
    name,
    email,
    organisation,
    orgInterest,
    publishConsent,
    message,
    turnstileToken,
  } = check.data;

  // Verify Cloudflare Turnstile token (fails closed when TURNSTILE_SECRET is configured)
  if (env.TURNSTILE_SECRET) {
    const clientIp =
      request.headers.get('CF-Connecting-IP') ||
      request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
      '';
    const tsCheck = await verifyTurnstileToken({
      token: turnstileToken,
      secret: env.TURNSTILE_SECRET,
      expectedHostnamesRaw: env.TURNSTILE_HOSTNAMES,
      remoteIp: clientIp,
      fetchFn: deps.fetchFn ?? fetch,
    });
    if (!tsCheck.ok) {
      console.warn(
        JSON.stringify({
          event: 'feedback_turnstile_rejected',
          reason: tsCheck.reason,
        })
      );
      return jsonResponse(
        {
          ok: false,
          error:
            'Automatic spam verification could not be completed. Please wait a second and try sending again.',
        },
        403
      );
    }
  }

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  // 1. Always store durable backup in Cloudflare D1 first
  if (env.FEEDBACK_DB) {
    try {
      await env.FEEDBACK_DB.prepare(
        `INSERT INTO feedback_submissions
          (id, topic, name, email, organisation, org_interest, publish_consent, message, email_delivered, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, ?9)`
      )
        .bind(
          id,
          topic,
          name || null,
          email || null,
          organisation || null,
          orgInterest || null,
          publishConsent ? 1 : 0,
          message,
          createdAt
        )
        .run();
    } catch (dbErr) {
      console.error(
        JSON.stringify({
          event: 'feedback_d1_error',
          id,
          error: dbErr instanceof Error ? dbErr.message : String(dbErr),
        })
      );
      return jsonResponse(
        { ok: false, error: 'Unable to save your feedback right now. Please try again in a moment.' },
        500
      );
    }
  }

  // 2. Deliver email notification via Cloudflare Email Routing send_email binding
  let emailDelivered = false;
  let emailError = null;

  if (env.FEEDBACK_EMAIL && deps.emailMessageCtor) {
    try {
      const rawMime = buildFeedbackMimeMessage({
        id,
        topic,
        name,
        email,
        organisation,
        orgInterest,
        publishConsent,
        message,
        createdAt,
      });
      const mimeMsg = new deps.emailMessageCtor(SENDER_EMAIL, RECIPIENT_EMAIL, rawMime);
      await env.FEEDBACK_EMAIL.send(mimeMsg);
      emailDelivered = true;
    } catch (mailErr) {
      emailError = mailErr instanceof Error ? mailErr.message : String(mailErr);
      console.error(JSON.stringify({ event: 'feedback_email_error', id, error: emailError }));
    }

    if (env.FEEDBACK_DB) {
      try {
        await env.FEEDBACK_DB.prepare(
          `UPDATE feedback_submissions SET email_delivered = ?1, email_error = ?2 WHERE id = ?3`
        )
          .bind(emailDelivered ? 1 : 0, emailError, id)
          .run();
      } catch {
        // Non-fatal: submission is already safely saved in D1
      }
    }
  }

  console.log(
    JSON.stringify({
      event: 'feedback_submitted',
      id,
      topic,
      has_email: Boolean(email),
      has_organisation: Boolean(organisation),
      publish_consent: publishConsent,
      email_delivered: emailDelivered,
    })
  );

  if (acceptsHtml) {
    return Response.redirect(new URL('/feedback.html?sent=1', request.url).toString(), 303);
  }

  return jsonResponse(
    {
      ok: true,
      id,
      emailDelivered,
      message: 'Thank you — your feedback has been received.',
    },
    200
  );
}
