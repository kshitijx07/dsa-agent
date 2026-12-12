import crypto from 'node:crypto';
import { redactPII } from '../../core/utils/piiRedactor.js';

export function normalizeText(text) {
  return String(text || '')
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function hashContent(text) {
  return crypto.createHash('sha256').update(String(text || ''), 'utf8').digest('hex');
}

export function normalizeSourceDocument(doc) {
  const cleanPages = Array.isArray(doc.pages)
    ? doc.pages.map((p, idx) => ({
        pageNumber: p.pageNumber ?? idx + 1,
        text: redactPII(normalizeText(p.text)),
      }))
    : [];

  const cleanText = redactPII(normalizeText(doc.rawText || cleanPages.map((p) => p.text).join('\n\n')));
  return {
    externalId: String(doc.externalId),
    title: normalizeText(doc.title || doc.externalId),
    docType: doc.docType || 'concept',
    language: doc.language || 'agnostic',
    difficulty: doc.difficulty || null,
    topics: Array.isArray(doc.topics) ? doc.topics : [],
    sourceUrl: doc.sourceUrl || null,
    pages: cleanPages,
    rawText: cleanText,
    contentHash: hashContent(cleanText),
    metadata: {
      ...(doc.metadata || {}),
      attribution: doc.attribution || '',
      license: doc.license || 'unspecified',
    },
  };
}

export class BaseSourceConnector {
  constructor(sourceConfig) {
    this.sourceConfig = sourceConfig;
  }

  async fetchDocuments() {
    throw new Error('fetchDocuments() must be implemented by concrete SourceConnector');
  }
}
