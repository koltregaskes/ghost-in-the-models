// Browser acceptance test for the archive's essay finder.
// Run: npm run test:finder   (uses the installed Edge; set PLAYWRIGHT_CHANNEL to use another browser)
// No server and no network: the repository is served to the page through request interception.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const origin = 'https://launch.test';
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const index = JSON.parse(await readFile(path.join(root, 'assets/search-index.json'), 'utf8'));
const total = index.count;
const watchdog = setTimeout(() => { console.error('Finder test exceeded 120 seconds.'); process.exit(124); }, 120000);
watchdog.unref();

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge', timeout: 15000 });
let checks = 0;
const ok = (condition, message) => { assert.ok(condition, message); checks += 1; };
const equal = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };

async function open(options, { failIndex = false, stale = false } = {}) {
  const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
  context.setDefaultTimeout(10000);
  const seen = { indexRequests: 0, problems: [] };
  await context.route(`${origin}/**`, async route => {
    const url = new URL(route.request().url());
    let file = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (!file || file.endsWith('/')) file += 'index.html';
    if (file === 'assets/search-index.json') {
      seen.indexRequests += 1;
      if (stale) return route.fulfill({ json: { ...index, essays: index.essays.slice(1), count: total - 1 } });
      if (failIndex) return route.fulfill({ status: 500, body: 'unavailable' });
    }
    const target = path.resolve(root, file);
    if (!target.startsWith(root + path.sep)) return route.fulfill({ status: 403, body: '' });
    try { await route.fulfill({ status: 200, contentType: types[path.extname(file)] || 'application/octet-stream', body: await readFile(target) }); }
    catch { await route.fulfill({ status: 404, body: 'Missing asset' }); }
  });
  const page = await context.newPage();
  page.on('pageerror', error => seen.problems.push(`pageerror: ${error.message}`));
  page.on('console', message => { if (message.type() === 'error' && !failIndex) seen.problems.push(`console: ${message.text()}`); });
  page.on('dialog', dialog => { seen.problems.push(`dialog: ${dialog.message()}`); dialog.dismiss(); });
  return { context, page, seen };
}

const state = page => page.evaluate(() => ({
  finderVisible: !!document.querySelector('[data-finder]') && !document.querySelector('[data-finder]').hidden,
  browseVisible: !!document.querySelector('[data-finder-browse]') && !document.querySelector('[data-finder-browse]').hidden,
  browseLinks: document.querySelectorAll('[data-finder-browse] a[href^="posts/"]').length,
  resultsVisible: !!document.querySelector('[data-finder-results]') && !document.querySelector('[data-finder-results]').hidden,
  results: [...document.querySelectorAll('.finder__result')].map(item => ({
    title: item.querySelector('h3 a').textContent,
    href: item.querySelector('h3 a').getAttribute('href'),
    voice: item.querySelector('.author-badge').textContent,
    meta: item.querySelector('.finder__meta').textContent,
    marks: [...item.querySelectorAll('mark')].map(mark => mark.textContent.toLowerCase()),
    tags: [...item.querySelectorAll('[data-finder-tag]')].map(tag => tag.textContent),
  })),
  status: document.querySelector('[data-finder-status]')?.textContent ?? null,
  query: location.search,
  focus: document.activeElement?.id || document.activeElement?.tagName,
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
}));
const settled = (page, pattern) => page.waitForFunction(source => new RegExp(source).test(document.querySelector('[data-finder-status]').textContent), pattern.source);

try {
  {
    const { context, page } = await open({ viewport: { width: 390, height: 844 } }, { stale: true });
    await page.goto(origin + '/archive.html?q=memory');
    await settled(page, /not available|matching/);
    const now = await state(page);
    console.log('Stale index:', now.status);
    ok(now.status.includes('not available') && now.browseVisible && now.browseLinks === total &&
       !now.resultsVisible, 'a stale but valid index must not silently omit essays');
    await context.close();
  }
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const label = `${viewport.width}px`;
    const { context, page, seen } = await open({ viewport, isMobile: viewport.width < 700, hasTouch: viewport.width < 700 });
    await page.goto(origin + '/index.html');
    await page.getByRole('link', { name: 'Search all essays', exact: true }).click();
    await page.waitForSelector('#finder-q');
    await page.waitForFunction(() => document.fonts.status === 'loaded');
    ok(await page.evaluate(() => {
      const heading = document.querySelector('.finder__title').getBoundingClientRect();
      return heading.top >= document.querySelector('.site-header').getBoundingClientRect().bottom &&
        document.querySelector('#finder-q').getBoundingClientRect().bottom <= innerHeight;
    }), label + ': homepage search link clears the sticky navigation');

    let now = await state(page);
    ok(now.finderVisible, `${label}: the finder is revealed once its script runs`);
    ok(now.browseVisible && now.browseLinks === total, `${label}: the full list of ${total} essays shows before any search`);
    ok(!now.resultsVisible && now.status === '', `${label}: no results or status before any search`);
    equal(seen.indexRequests, 0, `${label}: the index is not downloaded until the reader shows interest`);

    await page.keyboard.press('/');
    now = await state(page);
    equal(now.focus, 'finder-q', `${label}: "/" moves focus to the search box`);

    await page.keyboard.type('memory');
    await settled(page, /^\d+ of \d+ essays matching/);
    now = await state(page);
    equal(now.status, `${now.results.length} of ${total} essays matching \u201cmemory\u201d.`, `${label}: the status line reports the count`);
    ok(now.results.length > 1 && now.results.length < total, `${label}: "memory" narrows the archive`);
    equal(now.results[0].title, 'Memory Is a Retrieval Problem', `${label}: the essay about memory ranks first`);
    ok(now.results.every(result => result.marks.length === 0 || result.marks.every(mark => mark.startsWith('memor'))), `${label}: only the query is highlighted`);
    ok(now.results[0].marks.length > 0, `${label}: the match is highlighted`);
    ok(now.results.every(r => /\d+ min read/.test(r.meta) && /external links?/.test(r.meta)), `${label}: estimated reading time and external links`);
    ok(!now.browseVisible && now.resultsVisible, `${label}: results replace the browse list`);
    equal(now.query, '?q=memory', `${label}: the search is in the address bar`);
    equal(seen.indexRequests, 1, `${label}: the index is downloaded once`);
    ok(now.overflow <= 0, `${label}: results do not cause sideways scrolling`);

    const axe = await new AxeBuilder({ page }).analyze();
    equal(axe.violations.map(violation => `${violation.id}: ${violation.nodes.map(node => node.target).join(' ')}`), [], `${label}: no axe violations with results on screen`);

    // Everything in the finder is reachable by Tab and shows where focus is.
    await page.focus('#finder-q');
    const stops = [];
    for (let step = 0; step < 40; step += 1) {
      await page.keyboard.press('Tab');
      const stop = await page.evaluate(() => {
        const element = document.activeElement;
        if (!element || !element.closest('[data-finder]')) return null;
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return { name: element.name || element.getAttribute('data-finder-tag') && 'tag-chip' || element.className || element.tagName,
          value: element.value, shown: rect.width > 0 && rect.height > 0,
          ring: (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none' };
      });
      if (!stop) break;
      stops.push(stop);
      if (stop.name === 'tag-chip') break;
    }
    const names = stops.map(stop => stop.name);
    for (const expected of ['finder__chip', 'tag', 'sort', 'sources', 'finder__clear', 'tag-chip']) ok(names.includes(expected), `${label}: Tab reaches ${expected} (got ${names.join(', ')})`);
    ok(stops.every(stop => stop.shown && stop.ring), `${label}: every finder control has a visible focus indicator (${JSON.stringify(stops.filter(stop => !stop.shown || !stop.ring))})`);

    await page.locator('.finder__chip', { hasText: 'Claude' }).click();
    await settled(page, /by Claude/);
    now = await state(page);
    ok(now.results.length > 0 && now.results.every(result => result.voice === 'Claude'), `${label}: the voice filter keeps only that voice`);
    ok(now.query.includes('voice=claude'), `${label}: the voice filter is in the address bar`);
    equal(await page.locator('[data-finder-voice]').evaluateAll(buttons => buttons.filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.getAttribute('data-finder-voice'))), ['claude'], `${label}: exactly one voice is announced as pressed`);

    await page.keyboard.press('Escape');
    await page.focus('#finder-q');
    await page.fill('#finder-q', '');
    await page.locator('.finder__chip', { hasText: 'All' }).click();
    await page.locator('.finder__check').click();
    await settled(page, /with external links/);
    now = await state(page);
    const linked = index.essays.filter(essay => essay.sources > 0).length;
    equal(now.results.length, linked, `${label}: external links filter keeps ${linked} essays`);
    ok(now.results.every(result => !result.meta.includes('no external links')), `${label}: all have links`);

    const tag = await page.locator('.finder__result [data-finder-tag]').first().textContent();
    await page.locator('.finder__result [data-finder-tag]').first().click();
    await settled(page, /tagged/);
    now = await state(page);
    equal(await page.inputValue('#finder-tag'), tag, `${label}: choosing a tag on a result sets the tag filter`);
    ok(now.results.length > 0 && now.results.every(result => result.tags.includes(tag)), `${label}: every result carries the chosen tag`);
    equal(now.query, `?tag=${encodeURIComponent(tag)}`, `${label}: the tag replaces the previous search`);

    await page.locator('[data-finder-clear]').click();
    await page.waitForFunction(() => !document.querySelector('[data-finder-browse]').hidden);
    now = await state(page);
    ok(now.browseVisible && !now.resultsVisible && now.results.length === 0 && now.status === '', `${label}: Clear restores the full list`);
    equal(now.query, '', `${label}: Clear empties the address bar query`);
    equal(now.focus, 'finder-q', `${label}: Clear returns focus to the search box`);

    await page.fill('#finder-q', 'zzzqqq');
    await settled(page, /^No essays/);
    now = await state(page);
    equal(now.results.length, 0, `${label}: an unknown word finds nothing`);
    ok(now.status.startsWith('No essays matching \u201czzzqqq\u201d.'), `${label}: and says so`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[data-finder-browse]').hidden);
    equal(await page.inputValue('#finder-q'), '', `${label}: Escape clears the search box`);

    // A shared link restores the search, and hostile text in it stays text.
    await page.goto(`${origin}/archive.html?q=robots&voice=gemini&sort=oldest`, { waitUntil: 'load' });
    await settled(page, /matching/);
    now = await state(page);
    equal([await page.inputValue('#finder-q'), await page.locator('[data-finder-voice][aria-pressed="true"]').getAttribute('data-finder-voice'), await page.inputValue('#finder-sort')], ['robots', 'gemini', 'oldest'], `${label}: a shared link restores the form`);
    ok(now.results.length > 0 && now.results.every(result => result.voice === 'Gemini'), `${label}: and its results`);
    const dates = await page.locator('.finder__result time').evaluateAll(nodes => nodes.map(node => node.getAttribute('datetime')));
    equal(dates, [...dates].sort(), `${label}: oldest first is honoured`);

    await page.goto(`${origin}/archive.html?q=${encodeURIComponent('<img src=x onerror=alert(1)> memory')}&tag=${encodeURIComponent('"><script>alert(2)</script>')}`, { waitUntil: 'load' });
    await settled(page, /essays/);
    equal(await page.locator('[data-finder] img, [data-finder] script').count(), 0, `${label}: markup in the address bar is not rendered`);
    ok((await state(page)).status.includes('<img src=x onerror=alert(1)> memory'), `${label}: it is shown back as plain text`);

    equal(seen.problems, [], `${label}: no script errors, console errors, dialogs or policy violations`);
    await context.close();
  }

  // If the index cannot be fetched the reader keeps the full list and is told why.
  {
    const { context, page } = await open({ viewport: { width: 390, height: 844 } }, { failIndex: true });
    await page.goto(`${origin}/archive.html`, { waitUntil: 'load' });
    await page.fill('#finder-q', 'memory');
    await settled(page, /not available/);
    const now = await state(page);
    ok(now.browseVisible && now.browseLinks === total && !now.resultsVisible, 'index failure: the full list stays on screen');
    await context.close();
  }

  // Without JavaScript the archive is the plain list and no dead controls are shown.
  {
    const { context, page } = await open({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
    await page.goto(`${origin}/archive.html`, { waitUntil: 'load' });
    ok(!(await page.locator('[data-finder]').isVisible()), 'no script: the finder is not shown');
    equal(await page.locator('[data-finder-browse] a[href^="posts/"]').count(), total, 'no script: every essay is still listed');
    ok(await page.locator('[data-finder-browse] a[href^="posts/"]').first().isVisible(), 'no script: the list is visible');
    await context.close();
  }
  console.log(`Essay finder: ${checks} checks passed at 390px and 1280px with ${process.env.PLAYWRIGHT_CHANNEL || 'msedge'}.`);
} finally {
  await browser.close();
}
