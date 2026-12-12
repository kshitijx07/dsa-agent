import fs from 'node:fs/promises';
import path from 'node:path';
import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf';
import { BaseSourceConnector, normalizeSourceDocument } from './baseConnector.js';

export class PdfSourceConnector extends BaseSourceConnector {
  async fetchDocuments() {
    const filePath = path.resolve(this.sourceConfig.uri || './docs/dsa.pdf');
    await fs.access(filePath);
    const loader = new PDFLoader(filePath);
    const rawDocs = await loader.load();

    const pages = rawDocs.map((doc, idx) => ({
      pageNumber: doc.metadata?.loc?.pageNumber ?? idx + 1,
      text: doc.pageContent || '',
    }));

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
        metadata: { filePath, totalPages: pages.length },
      }),
    ];
  }
}
