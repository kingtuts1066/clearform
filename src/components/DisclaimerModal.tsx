import React from 'react';
import { ShieldAlert, CheckCircle2 } from 'lucide-react';

interface DisclaimerModalProps {
  open: boolean;
  mustAcknowledge?: boolean;
  onAccept: () => void;
  onClose?: () => void;
}

export const DisclaimerModal: React.FC<DisclaimerModalProps> = ({
  open,
  mustAcknowledge = false,
  onAccept,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="disclaimer-title"
    >
      <div className="modal-dialog">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <ShieldAlert size={28} aria-hidden="true" color="var(--warning)" />
          <h2 id="disclaimer-title" style={{ margin: 0 }}>
            Important Legal &amp; Accessibility Notice
          </h2>
        </div>

        <p style={{ margin: 0 }}>
          <strong>ClearForm</strong> is designed to help you read, understand, and neatly overlay
          information onto PDF forms while keeping the original document untouched. Before you
          begin, please read and note the following:
        </p>

        <ul style={{ margin: 0, paddingLeft: '1.3rem', display: 'grid', gap: '0.45rem' }}>
          <li>
            <strong>Not legal advice:</strong> This software assists with document completion only.
            It does not provide legal, financial, medical, or professional advice.
          </li>
          <li>
            <strong>AI explanations can be wrong:</strong> Any optional AI explanations, summaries,
            or translations may contain mistakes or omissions. Always verify against official
            guidance.
          </li>
          <li>
            <strong>You remain responsible for all entries:</strong> Please carefully check every
            name, date, address, and tick box before printing or submitting your form.
          </li>
          <li>
            <strong>Physical signatures &amp; witnesses:</strong> Legal documents such as Powers of
            Attorney typically require physical handwritten signatures in ink, dated in the right
            order, and witnessed by independent adults. ClearForm will <em>never</em> generate or
            insert signatures, witness declarations, or certifications.
          </li>
          <li>
            <strong>No guarantee of acceptance:</strong> Exporting a completed PDF does not
            guarantee acceptance by any government agency, court, bank, or organisation.
          </li>
          <li>
            <strong>Local-first privacy:</strong> Your PDFs are processed locally on your device by
            default, with no accounts, no telemetry, and no cloud uploads unless you explicitly
            configure and opt in to an external AI server.
          </li>
        </ul>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.5rem' }}>
          {!mustAcknowledge && onClose && (
            <button type="button" className="btn" onClick={onClose}>
              Close
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={onAccept}>
            <CheckCircle2 size={20} aria-hidden="true" />
            I Understand — Continue
          </button>
        </div>
      </div>
    </div>
  );
};
