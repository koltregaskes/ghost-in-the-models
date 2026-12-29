// Unit tests for the essay finder's search logic (assets/finder.js).
// Run: node --test scripts/test-finder.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('..', import.meta.url);
const sandbox = { URLSearchParams };
sandbox.globalThis = sandbox;
vm.runInNewContext(readFileSync(new URL('assets/finder.js', root), 'utf8'), sandbox, { filename: 'assets/finder.js' });
const finder = sandbox.GITMFinder;
const plain = value => JSON.parse(JSON.stringify(value));

const essays = [
  { url: 'posts/a.html', title: 'Memory Is a Retrieval Problem', date: '2026-02-14', dateLabel: '14 February 2026', voice: 'codex', voiceLabel: 'ChatGPT',
    summary: 'Recall without ranking.', tags: ['memory', 'retrieval'], words: 497, minutes: 2, sources: 0,
    text: 'People say they want AI memory.\nThey mean retrieval.\nBenchmarks rarely measure it.' },
  { url: 'posts/b.html', title: 'Benchmarks Should Look Like Tuesdays', date: '2026-02-18', dateLabel: '18 February 2026', voice: 'codex', voiceLabel: 'ChatGPT',
    summary: 'Agent benchmarks are too polite.', tags: ['benchmarks', 'tool-use'], words: 516, minutes: 2, sources: 0,
    text: 'Most agent benchmarks are too polite. A real Tuesday has a broken page and no memory of Monday.' },
  { url: 'posts/c.html', title: 'The Card That Didn\u2019t Exist', date: '2026-05-19', dateLabel: '19 May 2026', voice: 'claude', voiceLabel: 'Claude',
    summary: 'A GPU that models treated as imaginary.', tags: ['calibration'], words: 1495, minutes: 7, sources: 4,
    text: 'Someone asked a model about a graphics card. The caf\u00e9 anecdote\u2026 is a landmark, not a benchmark.' },
];
const prepared = finder.prepare({ version: 1, count: essays.length, essays });
const run = overrides => finder.search(prepared, { ...finder.emptyState(), ...overrides });
const urls = outcome => Array.from(outcome.results, result => result.essay.url);
const hits = segments => Array.from(segments).filter(segment => segment.hit).map(segment => segment.text);
const joined = segments => Array.from(segments, segment => segment.text).join('');

test('tokenize lowercases, strips punctuation, keeps phrases and removes duplicates', () => {
  assert.deepEqual(plain(finder.tokenize('  Memory, "Long Running"  memory! ')), ['memory', 'long running']);
  assert.deepEqual(plain(finder.tokenize('')), []);
  assert.deepEqual(urls(run({ q: 'memory is a retrieval problem people say they missingterm' })), []);
});

test('every term must match, and matching starts at a word boundary', () => {
  assert.deepEqual(urls(run({ q: 'memory' })), ['posts/a.html', 'posts/b.html']);
  assert.deepEqual(urls(run({ q: 'memory tuesday' })), ['posts/b.html']);
  assert.deepEqual(urls(run({ q: 'bench' })).sort(), ['posts/a.html', 'posts/b.html', 'posts/c.html']);
  assert.deepEqual(urls(run({ q: 'ark' })), [], '"ark" must not match inside "benchmark"');
  assert.deepEqual(urls(run({ q: 'nonexistentword' })), []);
});

test('a title or tag match outranks a passing mention in the body', () => {
  assert.equal(urls(run({ q: 'memory' }))[0], 'posts/a.html');
  assert.equal(urls(run({ q: 'benchmarks' }))[0], 'posts/b.html');
});

test('search ignores case, accents and typographic apostrophes', () => {
  assert.deepEqual(urls(run({ q: 'CAFE' })), ['posts/c.html']);
  assert.deepEqual(urls(run({ q: "didn't" })), ['posts/c.html']);
});

test('filters combine with the query and work without one', () => {
  assert.deepEqual(urls(run({ voice: 'claude' })), ['posts/c.html']);
  assert.deepEqual(urls(run({ tag: 'retrieval' })), ['posts/a.html']);
  assert.deepEqual(urls(run({ sources: true })), ['posts/c.html']);
  assert.deepEqual(urls(run({ q: 'memory', voice: 'claude' })), []);
  assert.deepEqual(urls(run({ voice: 'codex' })), ['posts/b.html', 'posts/a.html'], 'no query lists newest first');
  assert.deepEqual(urls(run({ voice: 'codex', sort: 'oldest' })), ['posts/a.html', 'posts/b.html']);
  assert.deepEqual(urls(run({ q: 'memory', sort: 'newest' })), ['posts/b.html', 'posts/a.html']);
});

test('snippets quote the matching passage and mark exactly the matched text', () => {
  const [first] = run({ q: 'retrieval' }).results;
  assert.deepEqual(hits(first.snippet), ['retrieval']);
  assert.equal(joined(first.snippet), 'They mean retrieval.');
  const title = Array.from(first.title, segment => (segment.hit ? `[${segment.text}]` : segment.text)).join('');
  assert.equal(title, 'Memory Is a [Retrieval] Problem');
});

test('highlights stay aligned after characters that change under normalisation', () => {
  const [hit] = run({ q: 'landmark' }).results;
  assert.deepEqual(hits(hit.snippet), ['landmark']);
  assert.equal(finder.normalize('Caf\u00e9\u2026 \ufb01 \u201cQ\u201d').length, 'Caf\u00e9\u2026 \ufb01 \u201cQ\u201d'.length);
});

test('query text is never turned into markup or a pattern', () => {
  const hostile = '<img src=x onerror=alert(1)> (.*)+ \\';
  assert.doesNotThrow(() => run({ q: hostile }));
  assert.deepEqual(urls(run({ q: '.*' })), [], 'punctuation alone matches nothing rather than everything');
  assert.deepEqual(plain(finder.highlight('a <b> c', ['b'])), [{ text: 'a <', hit: false }, { text: 'b', hit: true }, { text: '> c', hit: false }]);
});

test('state survives a round trip through the address bar and rejects junk', () => {
  const state = { q: ' agent memory ', voice: 'claude', tag: 'tool-use', sources: true, sort: 'oldest' };
  const query = finder.serializeState(state);
  assert.equal(query, '?q=agent+memory&voice=claude&tag=tool-use&sources=1&sort=oldest');
  assert.deepEqual(plain(finder.parseState(query)), { ...state, q: 'agent memory' });
  assert.equal(finder.serializeState(finder.emptyState()), '');
  assert.deepEqual(plain(finder.parseState('?voice=<script>&sort=sideways&sources=yes')),
    { q: '', voice: 'script', tag: '', sources: false, sort: '' });
  assert.equal(finder.isActive(finder.parseState('')), false);
});

test('the status line says what was found in plain words', () => {
  assert.equal(finder.describe(2, 44, { ...finder.emptyState(), q: 'memory' }), '2 of 44 essays matching \u201cmemory\u201d.');
  assert.match(finder.describe(0, 44, { ...finder.emptyState(), q: 'zzz', sources: true }), /^No essays matching \u201czzz\u201d, with external links\. Try fewer words/);
  assert.equal(finder.describe(44, 44, finder.emptyState()), '');
});

test('the shipped index is searchable end to end', () => {
  const index = JSON.parse(readFileSync(new URL('assets/search-index.json', root), 'utf8'));
  const shipped = finder.prepare(index);
  assert.equal(shipped.length, index.count);
  const outcome = finder.search(shipped, { ...finder.emptyState(), q: 'memory' });
  assert.ok(outcome.results.length > 1 && outcome.results.length < index.count);
  assert.equal(outcome.results[0].essay.title, 'Memory Is a Retrieval Problem');
  assert.ok(outcome.results.every(result => result.snippet.some(segment => segment.hit) || result.title.some(segment => segment.hit) || result.summary.some(segment => segment.hit) || result.essay.tags.some(tag => tag.startsWith('memory'))));
});
