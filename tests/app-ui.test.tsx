import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import App from '../src/App';

describe('ClearForm Home Page, legal disclaimer, and accessible workspace workflow', () => {
  it('shows the ClearForm landing page with logo and broad form examples, then enters the workspace through the legal notice', () => {
    localStorage.clear();
    render(<App />);

    // Landing page displays the ClearForm logo, creator credit, GitHub link, FAQ, and generalized everyday use cases
    expect(screen.getByAltText(/ClearForm — Accessible PDF/i)).toBeInTheDocument();
    expect(screen.getByText(/Housing & Local Council/i)).toBeInTheDocument();
    expect(screen.getByText(/Benefits & Financial Support/i)).toBeInTheDocument();
    expect(screen.getByText(/Who ClearForm is designed to help/i)).toBeInTheDocument();
    expect(screen.getByText(/Frequently asked questions about ClearForm/i)).toBeInTheDocument();
    expect(screen.getByText(/David Evans/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Give Feedback/i })).toHaveAttribute(
      'href',
      '/feedback.html'
    );
    expect(screen.getByRole('link', { name: /Privacy Policy/i })).toHaveAttribute(
      'href',
      '/privacy.html'
    );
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
    expect(screen.getByText(/Built-In Local AI \(On-Device\)/i)).toBeInTheDocument();

    // Open Connected Guidance Hub tab and load sample official guide
    fireEvent.click(screen.getByRole('tab', { name: /Guidance/i }));
    fireEvent.click(screen.getByRole('button', { name: /Load Sample POA Guide/i }));
    expect(screen.getAllByText(/How-to-Fill-In-Practice-POA-Guide\.txt/i).length).toBeGreaterThan(0);

    // Open Scan Photo / Camera modal cleanly
    fireEvent.click(screen.getByRole('button', { name: /Scan Paper Form/i }));
    expect(screen.getByText(/Scan Physical Paper Form/i)).toBeInTheDocument();
  });

  it('ships valid SEO structured data (JSON-LD), robots.txt, sitemap.xml, and webmanifest', () => {
    const html = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
    const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(match).not.toBeNull();
    const jsonLd = JSON.parse(match![1]) as { '@graph': Array<{ '@type': string }> };
    const types = jsonLd['@graph'].map((n) => n['@type']);
    expect(types).toEqual(['WebSite', 'SoftwareApplication', 'FAQPage']);

    expect(html).toContain('rel="canonical" href="https://clear-form.uk/"');
    expect(html).toContain('property="og:image" content="https://clear-form.uk/clearform-logo.png"');
    expect(html).toContain('name="twitter:card"');

    const robots = fs.readFileSync(path.join(process.cwd(), 'public', 'robots.txt'), 'utf8');
    expect(robots).toContain('Sitemap: https://clear-form.uk/sitemap.xml');
    const sitemap = fs.readFileSync(path.join(process.cwd(), 'public', 'sitemap.xml'), 'utf8');
    expect(sitemap).toContain('<loc>https://clear-form.uk/</loc>');
    const manifest = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'public', 'site.webmanifest'), 'utf8')
    ) as { name: string };
    expect(manifest.name).toContain('ClearForm');

    // Security policy & privacy transparency files exist
    expect(fs.readFileSync(path.join(process.cwd(), 'SECURITY.md'), 'utf8')).toContain(
      'security/advisories/new'
    );
    expect(
      fs.readFileSync(path.join(process.cwd(), 'public', '.well-known', 'security.txt'), 'utf8')
    ).toContain('Canonical: https://clear-form.uk/.well-known/security.txt');
    expect(fs.readFileSync(path.join(process.cwd(), 'public', 'privacy.html'), 'utf8')).toContain(
      'UK GDPR'
    );
  });
});
