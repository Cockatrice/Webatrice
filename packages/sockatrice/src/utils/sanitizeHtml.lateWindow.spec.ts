it('passes HTML through without a window and sanitizes later calls when a window becomes available', async () => {
  const message = '<div><a href="https://example.com">Rules</a></div>';
  vi.stubGlobal('window', undefined);
  try {
    const { sanitizeHtml } = await import('./sanitizeHtml.util');
    expect(sanitizeHtml(message)).toBe(message);

    vi.unstubAllGlobals();
    const result = sanitizeHtml(message);
    expect(result).not.toContain('<div>');
    expect(result).toContain('href="https://example.com"');
    expect(result).toContain('target="_blank"');
    expect(result).toContain('rel="noopener noreferrer"');
  } finally {
    vi.unstubAllGlobals();
  }
});
