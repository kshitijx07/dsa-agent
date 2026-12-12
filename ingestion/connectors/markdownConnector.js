import fs from 'node:fs/promises';
import path from 'node:path';
import { BaseSourceConnector, normalizeSourceDocument } from './baseConnector.js';

export class MarkdownSourceConnector extends BaseSourceConnector {
  async fetchDocuments() {
    const targetPath = path.resolve(this.sourceConfig.uri);
    const stat = await fs.stat(targetPath);
    const files = [];

    if (stat.isDirectory()) {
      const entries = await fs.readdir(targetPath, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile() && /\.(md|markdown|txt)$/i.test(entry.name)) {
          files.push(path.join(targetPath, entry.name));
        }
      }
    } else {
      files.push(targetPath);
    }

    const docs = [];
    for (const file of files) {
      const rawText = await fs.readFile(file, 'utf8');
      const headingMatch = rawText.match(/^#\s+(.+)$/m);
      docs.push(
        normalizeSourceDocument({
          externalId: path.basename(file),
          title: headingMatch ? headingMatch[1].trim() : path.basename(file),
          docType: this.sourceConfig.docType || 'note',
          language: this.sourceConfig.language || 'agnostic',
          topics: this.sourceConfig.topics || ['dsa'],
          sourceUrl: `file://${file}`,
          rawText,
          license: this.sourceConfig.license || 'internal',
          attribution: this.sourceConfig.attribution || 'Markdown Technical Notes',
          metadata: { file },
        })
      );
    }
    return docs;
  }
}
