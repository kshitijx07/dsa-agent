/**
 * Coverage gate: is a retrieved textbook passage really about this problem's topic?
 *
 * Retrieval always returns its nearest passages, even when the book has no section on the topic. Dense
 * similarity cannot tell the two apart: on the indexed dsa.pdf, on-topic and off-topic passages for the 12
 * catalog problems all scored between 0.53 and 0.62 (e.g. "Merge Sort" 0.606 for Merge Intervals, but
 * "Binary Search Tree" 0.615 for Binary Search). So a passage counts only when it names the topic itself.
 */

// Topic tag -> what a passage must say to be about it. `not` removes look-alikes ("binary search tree").
const TOPIC_PHRASES = {
  'binary-search': [/\bbinary search\b(?!\s*trees?\b)/i, /\blower[_ ]bound\b/i, /\bbisect/i],
  hashing: [/\bhash/i],
  'dynamic-programming': [/\bdynamic programming\b/i, /\bmemoi[sz]/i, /\btabulation\b/i],
  dp: [/\bdynamic programming\b/i, /\bmemoi[sz]/i],
  graphs: [/\bgraphs?\b/i, /\bvert(ex|ices)\b/i],
  bfs: [/\bbreadth[- ]first\b/i, /\bBFS\b/],
  dfs: [/\bdepth[- ]first\b/i, /\bDFS\b/],
  'topological-sort': [/\btopological\b/i],
  sorting: [/\bsort(ing|ed)?\b/i],
  stacks: [/\bstacks?\b/i],
  'monotonic-stack': [/\bmonotonic\b/i, /\bstacks?\b/i],
  queues: [/\bqueues?\b/i],
  strings: [/\bstrings?\b/i],
  'two-pointers': [/\btwo pointers?\b/i],
  greedy: [/\bgreedy\b/i],
  trees: [/\btrees?\b/i],
  'binary-tree': [/\bbinary trees?\b/i],
  heap: [/\bheaps?\b/i],
  'linked-list': [/\blinked lists?\b/i],
  'divide-and-conquer': [/\bdivide[- ]and[- ]conquer\b/i],
  recursion: [/\brecursi(on|ve)\b/i],
  'sliding-window': [/\bsliding window\b/i],
  'prefix-sum': [/\bprefix sums?\b/i],
  'union-find': [/\bunion[- ]find\b/i, /\bdisjoint set/i],
  'shortest-path': [/\bshortest path/i, /\bdijkstra/i],
};

// Too general to say anything about whether a passage fits.
// "searching" matched passages on heaps and trees ("search the heap"), so it says nothing either.
const GENERIC = new Set(['arrays', 'array', 'matrix', 'math', 'implementation', 'searching', 'general-dsa', 'personal-notes', 'lesson', 'submission', 'attempt']);

const norm = (t) => String(t || '').toLowerCase().trim().replace(/[_\s]+/g, '-');
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The patterns for one topic tag; an unknown tag must appear as a phrase ("bit-masks" -> "bit masks"). */
export function topicPatterns(topic) {
  const key = norm(topic);
  if (!key || GENERIC.has(key)) return [];
  if (TOPIC_PHRASES[key]) return TOPIC_PHRASES[key];
  const words = key.split('-').filter(Boolean).map(escape);
  return words.length ? [new RegExp(`\\b${words.join('[- ]')}`, 'i')] : [];
}

/** The topics of the problem that a passage talks about. */
export function topicsInPassage(passage, topics = []) {
  const text = `${passage?.heading || ''}\n${passage?.title || ''}\n${passage?.content || passage?.snippet || ''}`;
  return topics.filter((t) => topicPatterns(t).some((rx) => rx.test(text)));
}

/**
 * Splits retrieved passages into ones that are about the problem and ones that are not.
 * Only shared (textbook) passages are judged: the learner's own notes and lessons are kept as they are.
 *   coverage: 'covered'     at least one textbook passage names a topic of the problem
 *             'not_covered' the problem has specific topics and no textbook passage names any
 *             'unknown'     the problem has only general topics (e.g. arrays), so nothing is dropped
 */
export function assessCoverage(matches = [], { topics = [] } = {}) {
  const specific = (topics || []).map(String).filter((t) => topicPatterns(t).length > 0);
  const isBook = (m) => (m?.visibility || 'shared') !== 'private';
  if (specific.length === 0) {
    return { coverage: 'unknown', kept: matches.slice(), dropped: [], topics: [] };
  }
  const kept = [];
  const dropped = [];
  const found = new Set();
  for (const m of matches) {
    if (!isBook(m)) {
      kept.push(m);
      continue;
    }
    const hit = topicsInPassage(m, specific);
    if (hit.length > 0) {
      hit.forEach((t) => found.add(t));
      kept.push(m);
    } else {
      dropped.push(m);
    }
  }
  return { coverage: kept.some(isBook) ? 'covered' : 'not_covered', kept, dropped, topics: [...found] };
}

/** "binary-search" -> "binary search", for messages. */
export const topicName = (t) => String(t || '').replace(/[-_]+/g, ' ').trim();
