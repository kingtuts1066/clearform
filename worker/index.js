import { EmailMessage } from 'cloudflare:email';
import { handleFeedbackPost, jsonResponse } from './feedbackCore.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/feedback') {
      if (request.method === 'POST') {
        return handleFeedbackPost(request, env, { emailMessageCtor: EmailMessage });
      }
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: { Allow: 'POST, OPTIONS' },
        });
      }
      return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405);
    }

    return env.ASSETS.fetch(request);
  },
};
