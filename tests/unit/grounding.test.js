// Coverage gate: a textbook passage counts only when it names the problem's topic.
// The passages are shaped like the real hits on docs/dsa.pdf that the gate was measured on.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assessCoverage, topicPatterns, topicsInPassage, topicName } from '../../core/grounding.js';

const book = (heading, content, pageStart) => ({ heading, title: 'DSA textbook', content, pageStart, visibility: 'shared', docType: 'textbook' });
const BST = book('Chapter 3', 'Binary Search Tree. Binary search trees (BSTs) are very simple to understand.', 30);
const SHELL = book('8.5 Shell Sort', 'Put simply shell sort can be thought of as a more enhanced version of the insertion sort.', 79);
const SEARCH_SUMMARY = book('10.3 Summary', 'In this chapter we have presented a few novel searching algorithms, binary search among them.', 88);
const HASH = book('5.1.1 Insertion', 'Insertion into a hash table is done by computing the hash of the key.', 57);
const MY_NOTE = { heading: 'binary search template', content: 'hi = n - 1', visibility: 'private', docType: 'note' };

describe('Coverage gate', () => {
  it('drops "Binary Search Tree" and "Shell Sort" for a binary search problem, keeps a passage on binary search', () => {
    const g = assessCoverage([BST, SHELL, SEARCH_SUMMARY], { topics: ['arrays', 'searching', 'binary-search'] });
    assert.equal(g.coverage, 'covered');
    assert.deepEqual(g.kept.map((m) => m.pageStart), [88]);
    assert.deepEqual(g.dropped.map((m) => m.pageStart), [30, 79]);
    assert.deepEqual(g.topics, ['binary-search']);
  });

  it('reports not_covered when no textbook passage names any specific topic', () => {
    const g = assessCoverage([BST, SHELL], { topics: ['arrays', 'dynamic-programming'] });
    assert.equal(g.coverage, 'not_covered');
    assert.deepEqual(g.kept, []);
  });

  it('never drops the learner\'s own notes, and own notes alone do not make the textbook "covered"', () => {
    const g = assessCoverage([MY_NOTE, SHELL], { topics: ['dynamic-programming'] });
    assert.deepEqual(g.kept, [MY_NOTE]);
    assert.equal(g.coverage, 'not_covered');
  });

  it('keeps everything when the problem has only general topics (nothing to check against)', () => {
    const g = assessCoverage([BST, SHELL], { topics: ['arrays', 'math'] });
    assert.equal(g.coverage, 'unknown');
    assert.equal(g.kept.length, 2);
  });

  it('matches phrases, not single words, for topics it has no rule for', () => {
    assert.ok(topicPatterns('bit-manipulation')[0].test('Bit manipulation tricks'));
    assert.ok(!topicPatterns('bit-manipulation')[0].test('a bit of manipulation'));
    assert.deepEqual(topicsInPassage(HASH, ['hashing', 'arrays']), ['hashing']);
    assert.deepEqual(topicPatterns('arrays'), [], 'general topics have no pattern');
    assert.equal(topicName('binary-search'), 'binary search');
  });
});
