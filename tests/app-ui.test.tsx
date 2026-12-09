import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import App from '../src/App';

describe('ClearForm Home Page, legal disclaimer, and accessible workspace workflow', () => {
  it('shows the ClearForm landing page with logo and broad form examples, then enters the workspace through the legal notice', () => {
    localStorage.clear();
    render(<App />);

    // Landing page displays the ClearForm logo, creator credit, GitHub link, and generalized everyday use cases
    expect(screen.getByAltText(/ClearForm — Accessible PDF/i)).toBeInTheDocument();
    expect(screen.getByText(/Housing & Local Council/i)).toBeInTheDocument();
    expect(screen.getByText(/Benefits & Financial Support/i)).toBeInTheDocument();
    expect(screen.getByText(/Who ClearForm is designed to help/i)).toBeInTheDocument();
    expect(screen.getByText(/David Evans/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View on GitHub/i })).toHaveAttribute(
      'href',
      'https://github.com/kingtuts1066/clearform'
    );

    // Enter workspace -> first-time Legal Disclaimer modal appears
    fireEvent.click(screen.getByRole('button', { name: /Open Workspace/i }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText(/Not legal advice/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Physical signatures & witnesses/i)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /I Understand — Continue/i }));

    // Workspace controls and clickable logo back to Home are present
    expect(screen.getByRole('button', { name: /ClearForm — Return to Home page/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open PDF Document/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Scan Paper Form/i })).toBeInTheDocument();
    expect(screen.getByText(/Local AI \(localhost\)/i)).toBeInTheDocument();

    // Open Connected Guidance Hub tab and load sample official guide
    fireEvent.click(screen.getByRole('tab', { name: /Guidance/i }));
    fireEvent.click(screen.getByRole('button', { name: /Load Sample POA Guide/i }));
    expect(screen.getAllByText(/How-to-Fill-In-Practice-POA-Guide\.txt/i).length).toBeGreaterThan(0);

    // Open Scan Photo / Camera modal cleanly
    fireEvent.click(screen.getByRole('button', { name: /Scan Paper Form/i }));
    expect(screen.getByText(/Scan Physical Paper Form/i)).toBeInTheDocument();
  });
});
