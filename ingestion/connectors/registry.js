import { PdfSourceConnector } from './pdfConnector.js';
import { MarkdownSourceConnector } from './markdownConnector.js';
import { CodeforcesSourceConnector } from './codeforcesConnector.js';
import { AuthorizedUrlConnector } from './urlConnector.js';
import { GitHubRepoConnector } from './githubConnector.js';

const CONNECTORS = {
  pdf: PdfSourceConnector,
  markdown: MarkdownSourceConnector,
  codeforces: CodeforcesSourceConnector,
  url: AuthorizedUrlConnector,
  github: GitHubRepoConnector,
};

export function createConnector(sourceConfig) {
  const type = sourceConfig.connectorType || sourceConfig.sourceType;
  const ConnectorClass = CONNECTORS[type];
  if (!ConnectorClass) {
    throw new Error(`Unsupported source connector type: ${type}`);
  }
  return new ConnectorClass(sourceConfig);
}

export function listSupportedConnectors() {
  return Object.keys(CONNECTORS);
}
