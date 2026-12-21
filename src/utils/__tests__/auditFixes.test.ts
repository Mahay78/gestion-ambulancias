import { describe, expect, it } from 'vitest';
import {
  csvCell,
  escapeHtml,
  isSafePrintImageSrc,
} from '../shareAndPrint';
import { readLicensePlateWithAi } from '../aiCopilot';
import { isDynamicImportChunkError } from '../chunkRecovery';

describe('security hardening: HTML, images, CSV and OCR', () => {
  it('escapes HTML special characters to prevent XSS in printable documents and emails', () => {
    const payload = `<script>alert("xss")</script> & 'quote'`;
    const escaped = escapeHtml(payload);
    expect(escaped).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#039;quote&#039;'
    );
    expect(escaped).not.toContain('<script>');
  });

  it('allows safe raster data URLs and https URLs while rejecting svg+xml and javascript URIs', () => {
    expect(isSafePrintImageSrc('data:image/jpeg;base64,/9j/4AAQSkZJRg==')).toBe(
      true
    );
    expect(isSafePrintImageSrc('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(
      isSafePrintImageSrc(
        'https://firebasestorage.googleapis.com/v0/b/test/o/photo.jpg?alt=media'
      )
    ).toBe(true);

    expect(
      isSafePrintImageSrc('data:image/svg+xml;base64,PHN2Zy8+')
    ).toBe(false);
    expect(isSafePrintImageSrc('javascript:alert(1)')).toBe(false);
    expect(isSafePrintImageSrc('https://evil.com/a"onerror="alert(1)')).toBe(
      false
    );
    expect(isSafePrintImageSrc('')).toBe(false);
  });

  it('neutralizes CSV formula injection prefixes while preserving quotes', () => {
    expect(csvCell('=CMD()')).toBe(`"'=CMD()"`);
    expect(csvCell('+1234')).toBe(`"'+1234"`);
    expect(csvCell('-50')).toBe(`"'-50"`);
    expect(csvCell('@SUM(A1:A2)')).toBe(`"'@SUM(A1:A2)"`);
    expect(csvCell('Normal "text"')).toBe(`"Normal ""text"""`);
  });

  it('returns an honest error without fabricating plates when Gemini API key is missing', async () => {
    const res = await readLicensePlateWithAi('data:image/jpeg;base64,/9j/4AAQ==');
    expect(res.ok).toBe(false);
    expect(res.plate).toBeUndefined();
    expect(res.error).toContain('Gemini');
  });

  it('detects stale dynamic import chunk errors after deployments', () => {
    expect(
      isDynamicImportChunkError(
        new TypeError(
          'Failed to fetch dynamically imported module: https://mahay78.github.io/gestion-ambulancias/assets/ManagerPinModal-BSlwajVg.js'
        )
      )
    ).toBe(true);
    expect(isDynamicImportChunkError(new Error('ChunkLoadError: Loading chunk 4 failed'))).toBe(
      true
    );
    expect(isDynamicImportChunkError(new Error('Cannot read properties of undefined'))).toBe(
      false
    );
  });
});
