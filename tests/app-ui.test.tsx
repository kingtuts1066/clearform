import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import App from '../src/App';

describe('ClearForm UI accessibility and legal disclaimer workflow', () => {
  it('presents the legal disclaimer on first launch and reveals the accessible 3-panel workspace after acceptance', () => {
    localStorage.clear();
    render(<App />);

    // First launch shows the clear legal notice
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText(/Not legal advice/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Physical signatures & witnesses/i)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /I Understand — Continue/i }));

    // Workspace landmarks & core actions are accessible
    expect(screen.getByRole('heading', { name: /ClearForm/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open PDF Document/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Try Built-In Practice Form/i })).toBeInTheDocument();
    expect(screen.getByText(/Local AI \(localhost\)/i)).toBeInTheDocument();
  });
});
