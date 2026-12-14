// src/tests/docsPortal.test.jsx
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../store/AuthContext', () => ({
  useAuth: () => ({
    user: { email: 'disitha@scot.lk', displayName: 'Disitha Ranasinghe' },
    isAdmin: true,
    loading: false,
  }),
}));

const mockFetchLiveDocumentation = vi.fn();
const mockSaveLiveDocumentation = vi.fn();
const mockResetLiveDocumentation = vi.fn();

vi.mock('../services/docsService', () => ({
  fetchLiveDocumentation: (...args) => mockFetchLiveDocumentation(...args),
  saveLiveDocumentation: (...args) => mockSaveLiveDocumentation(...args),
  resetLiveDocumentation: (...args) => mockResetLiveDocumentation(...args),
  subscribeToDocUpdates: () => () => {},
}));

import { sanitizeDocHtml, processDocHtml } from '../utils/docSanitizer';
import DocPage from '../pages/DocPage';
import DocEditorPage from '../pages/DocEditorPage';

describe('Interactive Documentation Portal (/doc & /doc/edit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchLiveDocumentation.mockResolvedValue(null);
    mockSaveLiveDocumentation.mockImplementation(async ({ title, html, adminEmail }) => ({
      id: 'user_manual',
      title,
      html,
      updatedBy: adminEmail,
      updatedAt: '2026-12-14T09:00:00.000Z',
    }));
    mockResetLiveDocumentation.mockResolvedValue(true);
  });

  it('sanitizes dangerous tags and inline handlers while preserving semantic documentation HTML', () => {
    const dirty =
      '<section id="s1"><h2>Guide</h2><script>alert(1)</script><img src="/docs-images/01-login.png" onclick="evil()" alt="Login" /><a href="javascript:alert(2)">Bad</a></section>';
    const clean = sanitizeDocHtml(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('/docs-images/01-login.png');

    const processed = processDocHtml('<section><h2>My Custom Step</h2><figure><img src="/a.png" alt="A" /><figcaption>Step A</figcaption></figure></section>');
    expect(processed.headings).toHaveLength(1);
    expect(processed.headings[0].text).toBe('My Custom Step');
    expect(processed.images).toHaveLength(1);
    expect(processed.images[0].caption).toBe('Step A');
  });

  it('DocPage (/doc) renders default guide, dynamic TOC, live search filter, and opens HD lightbox on screenshot click', async () => {
    render(
      <MemoryRouter initialEntries={['/doc']}>
        <DocPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/SCOT Facility Management System — Interactive User Guide/i)).toBeTruthy();
    });

    // Public /doc page must NOT expose edit/customize/gallery buttons
    expect(screen.queryByText(/Edit Docs/i)).toBeNull();
    expect(screen.queryByText(/Customize HTML/i)).toBeNull();
    expect(screen.queryByText(/Browse .* HD Screenshots/i)).toBeNull();

    // Dynamic sidebar TOC has sections extracted from <h2>
    expect(screen.getAllByText(/5\. How to Book a Room/i).length).toBeGreaterThan(0);

    // Clicking a screenshot opens the HD Lightbox modal
    const loginImg = screen.getByAltText(/SCOT Facility Management System Google Sign-In Screen/i);
    fireEvent.click(loginImg);
    expect(screen.getByRole('dialog', { name: /Screenshot Fullscreen Viewer/i })).toBeTruthy();

    // Close lightbox
    fireEvent.click(screen.getByLabelText(/Close lightbox/i));
    expect(screen.queryByRole('dialog', { name: /Screenshot Fullscreen Viewer/i })).toBeNull();

    // Live search filters matching sections
    const searchInput = screen.getByLabelText(/Search documentation/i);
    fireEvent.change(searchInput, { target: { value: 'Staff KPI' } });
    expect(screen.getByText(/matching section/i)).toBeTruthy();
  });

  it('DocEditorPage (/doc/edit) edits HTML, inserts a screenshot from gallery, publishes live, and resets to default', async () => {
    render(
      <MemoryRouter initialEntries={['/doc/edit']}>
        <DocEditorPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Documentation HTML source code/i)).toBeTruthy();
    });

    // Update Title & HTML
    const titleInput = screen.getByLabelText(/Title:/i);
    fireEvent.change(titleInput, { target: { value: 'SCOT Custom Live Manual' } });

    const codeArea = screen.getByLabelText(/Documentation HTML source code/i);
    fireEvent.change(codeArea, {
      target: { value: '<section id="custom"><h2>Updated Section</h2><p>Hello campus</p></section>' },
    });

    // Open Screenshot Gallery & insert an HD screenshot
    fireEvent.click(screen.getByRole('button', { name: /Insert Screenshot/i }));
    const galleryItem = await screen.findByText(/01 · Google @scot\.lk Sign-In/i);
    fireEvent.click(galleryItem);
    expect(codeArea.value).toContain('/docs-images/01-login.png');

    // Switch to Visual Editor mode
    fireEvent.click(screen.getByRole('button', { name: /Visual Editor/i }));
    expect(screen.getByRole('textbox', { name: /Visual documentation editor/i })).toBeTruthy();

    // Save & Publish
    fireEvent.click(screen.getByRole('button', { name: /Save & Publish/i }));
    await waitFor(() => {
      expect(mockSaveLiveDocumentation).toHaveBeenCalledTimes(1);
    });
    expect(mockSaveLiveDocumentation.mock.calls[0][0].title).toBe('SCOT Custom Live Manual');
    expect(mockSaveLiveDocumentation.mock.calls[0][0].adminEmail).toBe('disitha@scot.lk');

    // Reset to Default via confirmation modal
    fireEvent.click(screen.getByRole('button', { name: /Reset Default/i }));
    const confirmResetBtn = await screen.findByRole('button', { name: /Yes, Reset to Default/i });
    fireEvent.click(confirmResetBtn);
    await waitFor(() => {
      expect(mockResetLiveDocumentation).toHaveBeenCalledWith('disitha@scot.lk');
    });
  });
});
