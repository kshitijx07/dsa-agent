import fs from 'node:fs/promises';
import path from 'node:path';
import { BaseSourceConnector, normalizeSourceDocument } from './baseConnector.js';

// The PDF.js build bundled with pdf-parse (the same engine LangChain's PDFLoader used), so no extra package.
async function loadPdfJs() {
  const { default: pdfjs } = await import('pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js');
  return pdfjs;
}

/**
 * Text of each non-empty page. A new line starts whenever the text's vertical position changes
 * (same rule as LangChain's PDFLoader / pdf-parse), so chunking sees the same text as before.
 */
export async function extractPdfPages(buffer) {
  const { getDocument } = await loadPdfJs();
  const pdf = await getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise;
  try {
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i += 1) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      if (content.items.length === 0) continue;
      let lastY;
      const parts = [];
      for (const item of content.items) {
        if (!('str' in item)) continue;
        parts.push(lastY === item.transform[5] || !lastY ? item.str : `\n${item.str}`);
        lastY = item.transform[5];
      }
      pages.push({ pageNumber: i, text: parts.join('') });
    }
    return { pages, totalPages: pdf.numPages };
  } finally {
    await pdf.destroy();
  }
}

export class PdfSourceConnector extends BaseSourceConnector {
  async fetchDocuments() {
    const filePath = path.resolve(this.sourceConfig.uri || './docs/dsa.pdf');
    await fs.access(filePath);
    const { pages, totalPages } = await extractPdfPages(await fs.readFile(filePath));

    return [
      normalizeSourceDocument({
        externalId: path.basename(filePath),
        title: this.sourceConfig.name || path.basename(filePath),
        docType: 'textbook',
        language: 'agnostic',
        topics: this.sourceConfig.topics || ['dsa', 'algorithms', 'data-structures'],
        sourceUrl: `file://${filePath}`,
        pages,
        license: this.sourceConfig.license || 'local-educational',
        attribution: this.sourceConfig.attribution || 'Local DSA PDF Textbook',
        metadata: { filePath, totalPages },
      }),
    ];
  }
}
