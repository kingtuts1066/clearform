import React from 'react';
import {
  FileUp,
  Camera,
  Sparkles,
  BookOpen,
  ShieldCheck,
  Home,
  HeartHandshake,
  Stethoscope,
  Scale,
  GraduationCap,
  Briefcase,
  Hand,
  Eye,
  Brain,
  Languages,
  Users,
  FileCheck2,
  Mic,
  Lock,
  MonitorSmartphone,
  Compass,
  ArrowRight,
  Settings,
  Contrast,
  ZoomIn,
  ZoomOut,
  FileText,
  ExternalLink,
  Code2,
} from 'lucide-react';

const GITHUB_REPO_URL = 'https://github.com/kingtuts1066/clearform';

const FAQ_ITEMS = [
  {
    q: 'How do I fill in a non-interactive or scanned PDF form for free?',
    a: 'Open your PDF in ClearForm and click Detect Fields. ClearForm automatically finds blank lines, rectangular boxes, character comb grids, and checkboxes using vector and scanned-image analysis plus local OCR, then lets you type or dictate neatly on top without altering the original file.',
  },
  {
    q: 'Can I take a photo of a physical paper form and fill it in digitally?',
    a: 'Yes. Click Scan a Paper Form (Photo / Camera) to take photos with your webcam or upload smartphone photos of multi-page housing, benefit, medical, or legal forms. ClearForm straightens tilted pages, removes shadows locally, builds a printable A4 or US Letter PDF, runs local OCR, and detects fillable fields automatically.',
  },
  {
    q: 'Does ClearForm upload my personal, medical, or legal information to the cloud?',
    a: 'No. ClearForm processes PDFs, camera photos, OCR, connected guidance booklets, and exports 100% locally on your own device with zero accounts and zero telemetry. Even optional AI features connect only to local loopback servers like Ollama or LM Studio unless you explicitly opt in to an external endpoint.',
  },
  {
    q: 'How do connected “How to fill in this form” guidance documents work?',
    a: 'Many government and council forms come with a separate instruction booklet. Import that guide in PDF, Word (.docx), HTML, Markdown, or Text format into ClearForm’s Guidance Hub, and ClearForm automatically matches section and question numbers to show the exact official rules beside every field — completely offline.',
  },
  {
    q: 'Does ClearForm work without AI, and which local AI apps are supported?',
    a: 'Every core feature — PDF viewing, photo scanning, OCR, field detection, connected guidance matching, Guided Mode, voice tools, validation, and PDF export — works 100% offline with AI turned off. When you want plain-language explanations or translations, ClearForm connects to Ollama, LM Studio, llama.cpp, WiCi Infer, or any OpenAI-compatible local server.',
  },
  {
    q: 'Will ClearForm sign legal documents like a Power of Attorney automatically?',
    a: 'No. Official documents such as Lasting Powers of Attorney and statutory declarations usually require handwritten wet-ink signatures and independent adult witnesses. ClearForm flags signature and witness boxes as reminders and never generates or inserts fake signatures.',
  },
];
import { useSettingsStore } from '../state/settingsStore';
import type { ThemeId } from '../types';

interface LandingPageProps {
  hasOpenDocument: boolean;
  openDocumentName: string;
  onEnterWorkspace: () => void;
  onOpenPdf: () => void;
  onScanPhoto: () => void;
  onTryPracticeForm: () => void;
  onOpenSettings: () => void;
  onOpenDisclaimer: () => void;
}

const FORM_CATEGORIES = [
  {
    icon: <Home size={24} aria-hidden="true" />,
    title: 'Housing & Local Council',
    examples: 'Council housing registers, tenancy applications, council tax reductions, home adaptation & disability facility grants, landlord references.',
  },
  {
    icon: <HeartHandshake size={24} aria-hidden="true" />,
    title: 'Benefits & Financial Support',
    examples: 'PIP, Attendance Allowance, Universal Credit, Carer’s Allowance, Blue Badge parking applications, Pension Credit, and heating grants.',
  },
  {
    icon: <Stethoscope size={24} aria-hidden="true" />,
    title: 'Health & Social Care',
    examples: 'GP & hospital intake forms, social care needs assessments, prescription exemptions, patient transport, and medical insurance claims.',
  },
  {
    icon: <Scale size={24} aria-hidden="true" />,
    title: 'Legal & Life Planning',
    examples: 'Lasting Powers of Attorney, probate checklists, statutory declarations, court fee remission forms, and safeguarding paperwork.',
  },
  {
    icon: <GraduationCap size={24} aria-hidden="true" />,
    title: 'Education & Family',
    examples: 'School & college admissions, EHCP & SEN support requests, student finance, childcare funding, and nursery registration forms.',
  },
  {
    icon: <Briefcase size={24} aria-hidden="true" />,
    title: 'Work, Travel & Everyday Admin',
    examples: 'Access to Work, job applications, passport & visa renewals, railcards, priority utility registers, banking mandates, and charity grants.',
  },
];

const WHO_BENEFITS = [
  {
    icon: <Hand size={24} aria-hidden="true" />,
    title: 'People with Arthritis, Hand Tremors, or Reduced Mobility',
    desc: 'Skip painful handwriting in tiny boxes. Type comfortably, dictate answers with your voice, nudge boxes with big accessible buttons, and use a 3-second steady camera timer when scanning paper pages.',
  },
  {
    icon: <Eye size={24} aria-hidden="true" />,
    title: 'People with Low Vision or Visual Fatigue',
    desc: 'Scale the interface up to 175%, switch to WCAG High-Contrast Light or Dark themes, turn on wide-spaced high-legibility text, and have questions and official guidance read aloud.',
  },
  {
    icon: <Brain size={24} aria-hidden="true" />,
    title: 'People Navigating Dyslexia, Literacy Barriers, or Complex Jargon',
    desc: 'Switch to calm, one-question-at-a-time Guided Mode. Attach official “how to fill in” guides and optionally ask a local AI to turn dense official wording into short, everyday sentences.',
  },
  {
    icon: <Languages size={24} aria-hidden="true" />,
    title: 'People Completing Forms in a Second Language',
    desc: 'Translate form questions and guidance into your preferred language, dictate or type in the language you are most comfortable with, and verify a side-by-side back-translation before inserting.',
  },
  {
    icon: <Users size={24} aria-hidden="true" />,
    title: 'Family Carers, Advocates & Support Workers',
    desc: 'Help loved ones or clients complete long multi-page forms accurately across multiple sessions using passphrase-encrypted local drafts — then print clean, legible forms ready for ink signatures.',
  },
  {
    icon: <FileCheck2 size={24} aria-hidden="true" />,
    title: 'Anyone Tired of Unfillable PDFs & Tiny Paper Boxes',
    desc: 'Turn stubborn flat PDFs or phone photos of paper forms into neatly typed, properly aligned documents — including individual character comb boxes for postcodes and dates.',
  },
];

const HOW_IT_WORKS = [
  {
    step: '1',
    title: 'Open a PDF or Snap a Paper Form',
    desc: 'Open any digital, interactive, or scanned PDF — or take photos of a paper form with your camera. ClearForm straightens tilted pages and removes shadows locally.',
  },
  {
    step: '2',
    title: 'Connect the Official Guide',
    desc: 'Attach the accompanying “How to fill in this form” PDF, Word document, or saved webpage. ClearForm links instructions straight to matching question numbers — even offline.',
  },
  {
    step: '3',
    title: 'Fill Calmly, Your Way',
    desc: 'Auto-detected boxes, blank lines, comb grids, and checkboxes let you type, speak by voice, or step through one question at a time in Guided Mode.',
  },
  {
    step: '4',
    title: 'Check, Print & Sign in Ink',
    desc: 'Run offline formatting checks, export a crisp printable PDF without changing the original file, and sign physically in ink wherever required.',
  },
];

const FEATURE_PILLARS = [
  {
    icon: <Camera size={22} aria-hidden="true" />,
    title: 'Paper Photo & Camera Scanner',
    desc: 'Turn phone or webcam photos of physical paper forms into clean A4/Letter PDFs with 4-corner straightening, shadow removal, local OCR, and automatic box/line detection.',
  },
  {
    icon: <BookOpen size={22} aria-hidden="true" />,
    title: 'Connected Guidance Hub',
    desc: 'Import government booklets (.pdf, .docx, .html, .txt, .md) and see the matching official instructions automatically next to every field — completely offline.',
  },
  {
    icon: <Compass size={22} aria-hidden="true" />,
    title: 'Calm Guided Mode',
    desc: 'Hide the busy toolbar and focus on one question at a time with large controls, read-aloud audio, official rules, and a live preview of your exact answer on the page.',
  },
  {
    icon: <Mic size={22} aria-hidden="true" />,
    title: 'Local Voice Dictation & Read-Aloud',
    desc: 'Dictate answers and navigate hands-free (“next field”, “explain this field”, “tick box”) using local Whisper speech recognition and built-in OS voices.',
  },
  {
    icon: <Sparkles size={22} aria-hidden="true" />,
    title: 'Optional Local AI Assistant',
    desc: 'Connect Ollama, LM Studio, llama.cpp, or WiCi Infer running on your own computer. Plain-language help with zero subscriptions, zero invented personal info, and prompt-injection protection.',
  },
  {
    icon: <Lock size={22} aria-hidden="true" />,
    title: 'Privacy-First & Encrypted Drafts',
    desc: 'No accounts, no cloud uploads, and no tracking. Save work-in-progress with optional AES-256-GCM passphrase encryption and automatic local draft recovery.',
  },
  {
    icon: <MonitorSmartphone size={22} aria-hidden="true" />,
    title: 'Windows, macOS & Browser',
    desc: 'Available as a fast standalone Rust desktop app for PC and Mac, or right in your web browser with local-only processing.',
  },
  {
    icon: <ShieldCheck size={22} aria-hidden="true" />,
    title: 'Respects Real-World Signing Rules',
    desc: 'Never alters your original PDF and never fabricates signatures or witness declarations — flags physical ink signature and witness areas clearly before printing.',
  },
];

const NEXT_THEME: Record<ThemeId, ThemeId> = {
  light: 'high-contrast-light',
  'high-contrast-light': 'dark',
  dark: 'high-contrast-dark',
  'high-contrast-dark': 'light',
};

export const LandingPage: React.FC<LandingPageProps> = ({
  hasOpenDocument,
  openDocumentName,
  onEnterWorkspace,
  onOpenPdf,
  onScanPhoto,
  onTryPracticeForm,
  onOpenSettings,
  onOpenDisclaimer,
}) => {
  const accessibility = useSettingsStore((s) => s.accessibility);
  const updateAccessibility = useSettingsStore((s) => s.updateAccessibility);

  return (
    <div className="landing-page">
      {/* Top Navigation */}
      <header className="landing-header">
        <div className="landing-header-inner">
          <div className="landing-brand-lockup">
            <a href="#hero-heading" aria-label="ClearForm Home">
              <img
                src="/clearform-logo.png"
                alt="ClearForm logo"
                width={1024}
                height={682}
                className="landing-nav-logo"
              />
            </a>
          </div>

          <nav className="landing-section-links" aria-label="Page sections">
            <a href="#forms" className="landing-anchor-link">Forms</a>
            <a href="#who-it-helps" className="landing-anchor-link">Who It Helps</a>
            <a href="#how-it-works" className="landing-anchor-link">How It Works</a>
            <a href="#features" className="landing-anchor-link">Features</a>
            <a href="#faq" className="landing-anchor-link">FAQ</a>
          </nav>

          <nav className="landing-nav-actions" aria-label="Quick accessibility and launch controls">
            <button
              type="button"
              className="btn btn-compact"
              onClick={() => updateAccessibility({ theme: NEXT_THEME[accessibility.theme] })}
              title="Cycle Light, High-Contrast, and Dark themes"
            >
              <Contrast size={16} aria-hidden="true" />
              Theme
            </button>
            <button
              type="button"
              className="btn btn-compact"
              onClick={() =>
                updateAccessibility({ uiScale: Math.max(1, Number((accessibility.uiScale - 0.125).toFixed(3))) })
              }
              aria-label="Decrease text size"
              title="Smaller text"
            >
              <ZoomOut size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn btn-compact"
              onClick={() =>
                updateAccessibility({ uiScale: Math.min(1.75, Number((accessibility.uiScale + 0.125).toFixed(3))) })
              }
              aria-label="Increase text size"
              title="Larger text"
            >
              <ZoomIn size={16} aria-hidden="true" />
            </button>
            <button type="button" className="btn btn-compact" onClick={onOpenSettings}>
              <Settings size={16} aria-hidden="true" />
              Settings
            </button>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-compact"
              title="View ClearForm open-source repository on GitHub"
            >
              <Code2 size={16} aria-hidden="true" />
              GitHub
              <ExternalLink size={13} aria-hidden="true" />
            </a>
            <button type="button" className="btn btn-primary" onClick={onEnterWorkspace}>
              {hasOpenDocument ? 'Back to Document' : 'Open Workspace'}
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </nav>
        </div>
      </header>

      <main id="main-workspace" className="landing-main">
        {/* Active Document Resume Banner */}
        {hasOpenDocument && (
          <div className="landing-container" style={{ paddingTop: '1rem', paddingBottom: 0 }}>
            <div className="landing-resume-banner">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <FileText size={20} aria-hidden="true" color="var(--accent)" />
                <span>
                  Document currently open: <strong>{openDocumentName}</strong>
                </span>
              </div>
              <button type="button" className="btn btn-compact btn-primary" onClick={onEnterWorkspace}>
                Resume Editing
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Hero Section */}
        <section className="landing-hero" aria-labelledby="hero-heading">
          <div className="landing-container landing-hero-inner">
            <div className="landing-hero-logo-plaque">
              <img
                src="/clearform-logo.png"
                alt="ClearForm — Accessible PDF & Paper Form Assistant"
                width={1024}
                height={682}
                fetchPriority="high"
                decoding="async"
                className="landing-hero-logo"
              />
            </div>

            <h1 id="hero-heading" className="landing-hero-title">
              Fill out any PDF or paper form — calmly, clearly, and privately.
            </h1>

            <p className="landing-hero-subtitle">
              ClearForm helps you read, understand, and neatly fill in PDFs and photographed paper
              forms — from housing and benefit applications to healthcare, legal, and everyday
              forms — using large accessible controls, connected official guides, voice dictation,
              and optional local AI. Everything stays private on your own device.
            </p>

            <div className="landing-hero-ctas">
              <button type="button" className="btn btn-primary landing-cta-lg" onClick={onOpenPdf}>
                <FileUp size={20} aria-hidden="true" />
                Open a PDF Form
              </button>
              <button type="button" className="btn btn-primary landing-cta-lg" onClick={onScanPhoto}>
                <Camera size={20} aria-hidden="true" />
                Scan a Paper Form (Photo / Camera)
              </button>
              <button type="button" className="btn landing-cta-lg" onClick={onTryPracticeForm}>
                <Sparkles size={20} aria-hidden="true" />
                Try Practice Form
              </button>
            </div>

            <div className="landing-trust-strip" role="list" aria-label="Core privacy and access guarantees">
              <span className="landing-trust-pill" role="listitem">
                <ShieldCheck size={16} aria-hidden="true" /> 100% Local &amp; Private by Default
              </span>
              <span className="landing-trust-pill" role="listitem">
                <Lock size={16} aria-hidden="true" /> No Account or Subscription
              </span>
              <span className="landing-trust-pill" role="listitem">
                <MonitorSmartphone size={16} aria-hidden="true" /> Windows, macOS &amp; Browser
              </span>
              <span className="landing-trust-pill" role="listitem">
                <Eye size={16} aria-hidden="true" /> Designed for WCAG 2.2 AA
              </span>
            </div>
          </div>
        </section>

        {/* Everyday & Important Forms Section */}
        <section id="forms" className="landing-section" aria-labelledby="forms-heading">
          <div className="landing-container">
            <div className="landing-section-head">
              <span className="badge">Built for Real-Life Paperwork</span>
              <h2 id="forms-heading" className="landing-section-title">
                From housing and benefits to medical and legal forms
              </h2>
              <p className="landing-section-lead">
                Life is full of stubborn PDFs and paper packets that were never designed to be easy
                to fill out. ClearForm works with virtually any standard form while preserving the
                exact official layout required for printing and submission.
              </p>
            </div>

            <div className="landing-grid-3">
              {FORM_CATEGORIES.map((item) => (
                <article key={item.title} className="landing-card">
                  <div className="landing-icon-chip">{item.icon}</div>
                  <h3 className="landing-card-title">{item.title}</h3>
                  <p className="landing-card-body">{item.examples}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Who Benefits Section */}
        <section id="who-it-helps" className="landing-section landing-section-alt" aria-labelledby="who-heading">
          <div className="landing-container">
            <div className="landing-section-head">
              <span className="badge badge-success">Accessibility at the Heart</span>
              <h2 id="who-heading" className="landing-section-title">
                Who ClearForm is designed to help
              </h2>
              <p className="landing-section-lead">
                Accessibility isn’t an afterthought here — ClearForm was created so more people can
                handle their own important documents with confidence, accuracy, and dignity.
              </p>
            </div>

            <div className="landing-grid-3">
              {WHO_BENEFITS.map((person) => (
                <article key={person.title} className="landing-card">
                  <div className="landing-icon-chip landing-icon-chip-accent">{person.icon}</div>
                  <h3 className="landing-card-title">{person.title}</h3>
                  <p className="landing-card-body">{person.desc}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="landing-section" aria-labelledby="steps-heading">
          <div className="landing-container">
            <div className="landing-section-head">
              <span className="badge">Simple 4-Step Flow</span>
              <h2 id="steps-heading" className="landing-section-title">
                How ClearForm turns paper or PDF forms into stress-free steps
              </h2>
            </div>

            <ol className="landing-steps-grid">
              {HOW_IT_WORKS.map((s) => (
                <li key={s.step} className="landing-card landing-step-card">
                  <div className="landing-step-num" aria-hidden="true">
                    {s.step}
                  </div>
                  <h3 className="landing-card-title">{s.title}</h3>
                  <p className="landing-card-body">{s.desc}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Key Features Grid */}
        <section id="features" className="landing-section landing-section-alt" aria-labelledby="features-heading">
          <div className="landing-container">
            <div className="landing-section-head">
              <span className="badge">Everything Included — Free &amp; Open Source</span>
              <h2 id="features-heading" className="landing-section-title">
                Thoughtful tools that stay out of your way until you need them
              </h2>
            </div>

            <div className="landing-grid-4">
              {FEATURE_PILLARS.map((feat) => (
                <article key={feat.title} className="landing-card">
                  <div className="landing-icon-chip">{feat.icon}</div>
                  <h3 className="landing-card-title">{feat.title}</h3>
                  <p className="landing-card-body">{feat.desc}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Frequently Asked Questions (Matches FAQPage JSON-LD 1:1) */}
        <section id="faq" className="landing-section" aria-labelledby="faq-heading">
          <div className="landing-container">
            <div className="landing-section-head">
              <span className="badge">Common Questions</span>
              <h2 id="faq-heading" className="landing-section-title">
                Frequently asked questions about ClearForm
              </h2>
              <p className="landing-section-lead">
                Straightforward answers about privacy, scanning paper forms, offline access, and
                legal signing rules.
              </p>
            </div>

            <div className="landing-faq-list">
              {FAQ_ITEMS.map((item) => (
                <details key={item.q} className="landing-faq-item">
                  <summary className="landing-faq-question">{item.q}</summary>
                  <p className="landing-faq-answer">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Bottom Ready-to-Start Banner */}
        <section className="landing-section landing-section-alt" aria-labelledby="cta-heading">
          <div className="landing-container">
            <div className="landing-cta-banner">
              <h2 id="cta-heading" style={{ margin: 0, fontSize: '1.6rem' }}>
                Ready to tackle your form without the frustration?
              </h2>
              <p style={{ margin: 0, maxWidth: 640, color: 'var(--text-secondary)' }}>
                Start right now with your own PDF or a photo of a paper form, or try our safe
                fictional practice form first to explore Guided Mode and Connected Guidance.
              </p>
              <div className="landing-hero-ctas">
                <button type="button" className="btn btn-primary landing-cta-lg" onClick={onOpenPdf}>
                  <FileUp size={20} aria-hidden="true" />
                  Open a PDF Form
                </button>
                <button type="button" className="btn landing-cta-lg" onClick={onScanPhoto}>
                  <Camera size={20} aria-hidden="true" />
                  Scan Paper Photo
                </button>
                <button type="button" className="btn landing-cta-lg" onClick={onTryPracticeForm}>
                  Try Practice Form
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <div>
            <strong>ClearForm</strong> — Open-source (MIT) accessible PDF &amp; paper form assistant.
            Local-first processing with zero telemetry.
            <div style={{ marginTop: '0.3rem', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Independently solo-developed by <strong>David Evans</strong>.
            </div>
            <div style={{ marginTop: '0.25rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              ClearForm assists with document completion only and does not provide legal, financial,
              or medical advice. Always verify entries and sign physically in ink where required.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <a href="/feedback.html" className="btn btn-compact btn-primary">
              Give Feedback
            </a>
            <a href="/privacy.html" className="btn btn-compact">
              Privacy Policy
            </a>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-compact"
            >
              <Code2 size={15} aria-hidden="true" />
              View on GitHub
              <ExternalLink size={13} aria-hidden="true" />
            </a>
            <button type="button" className="btn btn-compact" onClick={onOpenDisclaimer}>
              Full Legal Disclaimer
            </button>
            <button type="button" className="btn btn-compact" onClick={onOpenSettings}>
              Accessibility &amp; AI Settings
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
