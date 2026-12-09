/**
 * ClearForm Accessible Feedback Page Controller (strictly external JS for CSP compliance).
 * Handles:
 *  - Accessible theme & text-size controls (synced with ClearForm settings if present)
 *  - Conditional Charity / Organisational enquiry fields
 *  - Built-in Voice Dictation (Web Speech API) & Read Message Aloud (TTS)
 *  - Explicit Cloudflare Turnstile widget rendering, single-use token reset & submission
 */
(() => {
  const form = document.getElementById('feedback-form');
  const statusBanner = document.getElementById('form-status');
  const submitBtn = document.getElementById('submit-btn');
  const orgFields = document.getElementById('org-fields');
  const selectOrgBtn = document.getElementById('select-org-btn');
  const messageEl = document.getElementById('message');
  const dictateBtn = document.getElementById('dictate-btn');
  const readbackBtn = document.getElementById('readback-btn');
  const voiceStatus = document.getElementById('voice-status');
  const turnstileContainer = document.getElementById('turnstile-container');

  // 1. Accessibility Theme & Text Scale Controls
  const themes = ['light', 'high-contrast-light', 'dark'];
  let themeIdx = 0;
  let uiScale = 1;

  try {
    const saved = JSON.parse(localStorage.getItem('clearform_settings_v1') || '{}');
    if (saved?.accessibility?.theme) {
      const idx = themes.indexOf(saved.accessibility.theme);
      if (idx >= 0) themeIdx = idx;
      document.documentElement.setAttribute('data-theme', themes[themeIdx]);
    }
    if (typeof saved?.accessibility?.uiScale === 'number') {
      uiScale = Math.max(1, Math.min(1.625, saved.accessibility.uiScale));
      document.documentElement.style.setProperty('--ui-scale', String(uiScale));
    }
  } catch {
    // Ignore storage access errors
  }

  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    themeIdx = (themeIdx + 1) % themes.length;
    document.documentElement.setAttribute('data-theme', themes[themeIdx]);
  });

  document.getElementById('font-smaller')?.addEventListener('click', () => {
    uiScale = Math.max(1, Number((uiScale - 0.125).toFixed(3)));
    document.documentElement.style.setProperty('--ui-scale', String(uiScale));
  });

  document.getElementById('font-larger')?.addEventListener('click', () => {
    uiScale = Math.min(1.75, Number((uiScale + 0.125).toFixed(3)));
    document.documentElement.style.setProperty('--ui-scale', String(uiScale));
  });

  // 2. Show success banner if redirected from non-JS fallback (?sent=1)
  if (new URLSearchParams(window.location.search).get('sent') === '1') {
    showStatus(
      'success',
      'Thank you — your feedback has been received. Every message helps make ClearForm more accessible.'
    );
  }

  function showStatus(kind, text) {
    if (!statusBanner) return;
    statusBanner.className = `status-banner ${kind}`;
    statusBanner.textContent = text;
    statusBanner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // 3. Conditional Organisation / Charity fields
  function syncTopicFields() {
    const selected = form?.querySelector('input[name="topic"]:checked');
    const isOrg = selected && selected.value === 'Charity or organisational enquiry';
    orgFields?.classList.toggle('hidden', !isOrg);
  }

  form?.querySelectorAll('input[name="topic"]').forEach((radio) => {
    radio.addEventListener('change', syncTopicFields);
  });

  selectOrgBtn?.addEventListener('click', () => {
    const orgRadio = form?.querySelector(
      'input[name="topic"][value="Charity or organisational enquiry"]'
    );
    if (orgRadio) {
      orgRadio.checked = true;
      syncTopicFields();
      document.getElementById('organisation')?.focus();
    }
  });
  syncTopicFields();

  // 4. Accessible Voice Dictation & Read-Back Aloud
  const SpeechCtor = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  let recognition = null;
  let listening = false;

  if (!SpeechCtor && dictateBtn) {
    dictateBtn.title = 'Voice dictation requires a browser with Speech Recognition support';
  }

  dictateBtn?.addEventListener('click', () => {
    if (!SpeechCtor) {
      if (voiceStatus) {
        voiceStatus.textContent =
          'Voice dictation is not supported in this browser — you can use your OS voice typing (Win+H on Windows, Dictation on macOS).';
      }
      return;
    }

    if (listening && recognition) {
      recognition.stop();
      return;
    }

    recognition = new SpeechCtor();
    recognition.lang = navigator.language || 'en-GB';
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onstart = () => {
      listening = true;
      dictateBtn.textContent = '⏹ Stop Dictation';
      dictateBtn.classList.add('btn-danger');
      if (voiceStatus) voiceStatus.textContent = 'Listening… speak clearly now.';
    };

    recognition.onresult = (ev) => {
      const additions = [];
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) {
          const t = ev.results[i][0]?.transcript?.trim();
          if (t) additions.push(t);
        }
      }
      if (additions.length > 0 && messageEl) {
        const joined = additions.join(' ');
        messageEl.value = messageEl.value.trim()
          ? `${messageEl.value.trim()} ${joined}`
          : joined;
      }
    };

    recognition.onerror = (ev) => {
      if (voiceStatus) voiceStatus.textContent = `Microphone notice: ${ev.error}`;
    };

    recognition.onend = () => {
      listening = false;
      dictateBtn.textContent = '🎤 Speak Your Message (Voice Dictation)';
      dictateBtn.classList.remove('btn-danger');
      if (voiceStatus && voiceStatus.textContent.startsWith('Listening')) {
        voiceStatus.textContent = 'Dictation added to your message.';
      }
    };

    try {
      recognition.start();
    } catch (err) {
      if (voiceStatus) voiceStatus.textContent = `Could not start microphone: ${err}`;
    }
  });

  readbackBtn?.addEventListener('click', () => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const text = messageEl?.value?.trim();
    if (!text) {
      if (voiceStatus) voiceStatus.textContent = 'Your message box is currently empty.';
      return;
    }
    const utt = new SpeechSynthesisUtterance(text);
    utt.rate = 0.95;
    window.speechSynthesis.speak(utt);
  });

  // 5. Explicit Cloudflare Turnstile Render & Token Lifecycle Management
  let turnstileWidgetId = null;
  let turnstileToken = '';

  function mountTurnstile() {
    if (!turnstileContainer || !window.turnstile || turnstileWidgetId !== null) return;
    const sitekey = turnstileContainer.getAttribute('data-sitekey');
    const action = turnstileContainer.getAttribute('data-action') || 'feedback';
    if (!sitekey) return;

    turnstileWidgetId = window.turnstile.render(turnstileContainer, {
      sitekey,
      action,
      theme: 'auto',
      callback: (token) => {
        turnstileToken = token;
      },
      'expired-callback': () => {
        turnstileToken = '';
      },
      'error-callback': () => {
        turnstileToken = '';
      },
    });
  }

  // Wait briefly for deferred Turnstile script if not ready yet
  if (window.turnstile) {
    mountTurnstile();
  } else {
    let attempts = 0;
    const poll = window.setInterval(() => {
      attempts++;
      if (window.turnstile) {
        window.clearInterval(poll);
        mountTurnstile();
      } else if (attempts > 40) {
        window.clearInterval(poll);
      }
    }, 250);
  }

  function resetTurnstile() {
    turnstileToken = '';
    if (window.turnstile && turnstileWidgetId !== null) {
      try {
        window.turnstile.reset(turnstileWidgetId);
      } catch {
        // Ignore reset error
      }
    }
  }

  // 6. Accessible Fetch Submission
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const selectedTopic = form.querySelector('input[name="topic"]:checked')?.value || '';
    const message = messageEl?.value?.trim() || '';
    const name = document.getElementById('name')?.value?.trim() || '';
    const email = document.getElementById('email')?.value?.trim() || '';
    const organisation = document.getElementById('organisation')?.value?.trim() || '';
    const orgInterest = document.getElementById('orgInterest')?.value?.trim() || '';
    const publishConsent = Boolean(document.getElementById('publishConsent')?.checked);
    const website = document.getElementById('website')?.value || '';

    if (message.length < 5) {
      showStatus('error', 'Please write or dictate a short message (at least 5 characters) before sending.');
      messageEl?.focus();
      return;
    }

    const hiddenToken =
      turnstileToken ||
      form.querySelector('input[name="cf-turnstile-response"]')?.value ||
      '';

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending…';
    }

    try {
      const resp = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: selectedTopic,
          name,
          email,
          organisation,
          orgInterest,
          publishConsent,
          message,
          website,
          'cf-turnstile-response': hiddenToken,
        }),
      });
      const data = await resp.json();

      if (!resp.ok || !data.ok) {
        showStatus('error', data.error || 'Could not send your message. Please try again.');
        resetTurnstile();
        return;
      }

      showStatus(
        'success',
        `Thank you! Your message has been received (Ref: ${String(data.id).slice(0, 8)}). Your feedback helps make ClearForm better for everyone.`
      );
      form.reset();
      syncTopicFields();
      resetTurnstile();
    } catch {
      showStatus(
        'error',
        'Network error while sending feedback. Please check your connection and try again.'
      );
      resetTurnstile();
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Send Feedback';
      }
    }
  });
})();
