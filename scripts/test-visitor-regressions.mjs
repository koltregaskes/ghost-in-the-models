// Browser regression tests for defects a visitor could hit.
// Run: npm run test:regressions   (installed Edge by default; PLAYWRIGHT_CHANNEL overrides)
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const origin = 'https://launch.test';
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const watchdog = setTimeout(() => { console.error('Regression tests exceeded 120 seconds.'); process.exit(124); }, 120000);
watchdog.unref();
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge', timeout: 15000 });
let checks = 0;
const ok = (condition, message) => { assert.ok(condition, message); checks += 1; };
const equal = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };
// Each defect is reported on its own, so one failure does not hide the others.
const failures = [];
async function section(name, run) {
  try { await run(); console.log(`ok - ${name}`); }
  catch (error) { failures.push(name); console.error(`not ok - ${name}\n  ${String(error.message).split('\n')[0]}`); }
}

// Serves the repository the way GitHub Pages does: unknown paths get 404.html with status 404.
async function open(options) {
  const context = await browser.newContext(options);
  context.setDefaultTimeout(10000);
  const missing = [];
  await context.route(`${origin}/**`, async route => {
    const url = new URL(route.request().url());
    let file = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (!file || file.endsWith('/')) file += 'index.html';
    const target = path.resolve(root, file);
    try { await route.fulfill({ status: 200, contentType: types[path.extname(file)] || 'application/octet-stream', body: await readFile(target) }); }
    catch {
      missing.push(url.pathname);
      await route.fulfill({ status: 404, contentType: 'text/html', body: await readFile(path.join(root, '404.html')) });
    }
  });
  return { context, page: await context.newPage(), missing };
}

try {
  await section('skip links bypass navigation', async () => {
    const { context, page } = await open({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    for (const path of ['posts/2026-12-28-claude.html', 'voice/claude/index.html']) {
      await page.goto(origin + '/' + path);
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      equal(await page.evaluate(() => document.activeElement.tagName), 'H1', path + ': focus lands on the heading');
      await page.keyboard.press('Tab');
      ok(!await page.evaluate(() => !!document.activeElement.closest('.gitm-topbar,.gitm-lifewire')), path + ': Tab bypasses navigation');
    }
    await context.close();
  });
  await section('changing the motion preference stops and restarts portraits', async () => {
    const { context, page } = await open({ viewport: { width: 390, height: 844 } });
    await page.goto(origin + '/index.html');
    await page.waitForSelector('svg.gitm-portrait');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const changes = () => page.evaluate(() => new Promise(resolve => {
      const portraits = [...document.querySelectorAll('svg.gitm-portrait')];
      let writes = 0;
      const observer = new MutationObserver(rows => writes += rows.length);
      portraits.forEach(p => observer.observe(p, { subtree: true, attributes: true, childList: true, characterData: true }));
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => {
        observer.disconnect();
        resolve({ writes, playing: portraits.flatMap(p => p.getAnimations({ subtree: true }))
          .filter(a => a.playState === 'running').length });
      })));
    }));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const reduced = await changes();
    console.log('Reduced motion:', reduced);
    equal(reduced, { writes: 0, playing: 0 }, 'reduced motion must stop CSS and JS portraits');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(() => matchMedia('(prefers-reduced-motion: no-preference)').matches);
    ok((await changes()).writes > 0, 'portrait animation resumes');
    const ticker = page.locator('.gitm-lifewire__track').first();
    await ticker.locator('a').first().focus();
    equal(await ticker.evaluate(n => getComputedStyle(n).animationPlayState), 'paused', 'ticker pauses for keyboard focus');
    await page.locator('.skip-link').focus();
    equal(await ticker.evaluate(n => getComputedStyle(n).animationPlayState), 'running', 'ticker resumes on blur');
    await context.close();
  });
  // 1. The not-found page must work wherever the broken link pointed.
  await section('not-found page works at any depth', async () => { for (const dead of ['/no-such-page.html', '/posts/no-such-essay.html', '/voice/claude/old/room.html']) {
    const { context, page, missing } = await open({ viewport: { width: 390, height: 844 } });
    await page.goto(origin + dead, { waitUntil: 'load' });
    equal(await page.locator('h1').textContent(), '404', `${dead}: the not-found page is shown`);
    const links = await page.locator('a[href]').evaluateAll(nodes => nodes.map(node => new URL(node.href).pathname));
    for (const pathname of ['/about.html', '/contact.html', '/privacy.html', '/archive.html', '/']) ok(links.includes(pathname), `${dead}: links to ${pathname} (got ${links.join(' ')})`);
    equal(missing, [dead], `${dead}: every stylesheet, font and script on the not-found page loads`);
    for (const pathname of new Set(links.filter(pathname => pathname !== dead))) {
      const status = await page.evaluate(target => fetch(target).then(response => response.status), pathname);
      equal(status, 200, `${dead}: its link to ${pathname} is not itself a dead end`);
    }
    await context.close();
  } });

  // 2. Tag chips show a focus ring on the first frame, not after a fade.
  await section('tag chips show a focus ring immediately', async () => { for (const reducedMotion of ['no-preference', 'reduce']) {
    const { context, page } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion });
    await page.goto(`${origin}/tags.html`, { waitUntil: 'load' });
    // Sample synchronously on focus, not a browser round trip later.
    await page.evaluate(() => document.addEventListener('focusin', event => {
      if (!event.target.classList.contains('tag')) return;
      const style = getComputedStyle(event.target);
      window.firstRing = { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
    }));
    let ring = null;
    for (let step = 0; step < 12 && !ring; step += 1) {
      await page.keyboard.press('Tab');
      ring = await page.evaluate(() => window.firstRing);
    }
    ok(ring, `tags (${reducedMotion}): Tab reaches a tag chip`);
    ok(ring.style !== 'none' && ring.width >= 2, `tags (${reducedMotion}): the focused chip has a ${ring.width}px outline immediately`);
    await context.close();
  } });

  // 3. Portraits are decoration for assistive technology and only animate while on screen.
  await section('portraits are hidden from assistive technology', async () => {
    const { context, page } = await open({ viewport: { width: 390, height: 844 } });
    await page.goto(`${origin}/index.html`, { waitUntil: 'load' });
    await page.waitForSelector('svg.gitm-portrait');
    equal(await page.locator('svg.gitm-portrait:not([aria-hidden="true"])').count(), 0, 'home: portraits are hidden from the accessibility tree');
    await context.close();
  });
  await section('portraits off screen do no work', async () => {
    const { context, page } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.goto(`${origin}/index.html`, { waitUntil: 'load' });
    await page.waitForSelector('svg.gitm-portrait');
    const count = await page.locator('svg.gitm-portrait').count();
    ok(count >= 3, `home: ${count} animated portraits`);
    const sample = () => page.evaluate(() => new Promise(resolve => {
      const portraits = [...document.querySelectorAll('svg.gitm-portrait')];
      const writes = portraits.map(() => 0);
      const observers = portraits.map((svg, index) => {
        const observer = new MutationObserver(records => { writes[index] += records.length; });
        observer.observe(svg, { attributes: true, subtree: true, childList: true, characterData: true });
        return observer;
      });
      setTimeout(() => {
        observers.forEach(observer => observer.disconnect());
        resolve(portraits.map((svg, index) => {
          const rect = svg.getBoundingClientRect();
          return { voice: svg.getAttribute('data-voice'), onScreen: rect.bottom > 0 && rect.top < innerHeight, far: rect.top > innerHeight + 200 || rect.bottom < -200, writes: writes[index] };
        }));
      }, 700);
    }));
    await page.waitForTimeout(300);
    let portraits = await sample();
    const visible = portraits.filter(portrait => portrait.onScreen);
    const hidden = portraits.filter(portrait => portrait.far);
    ok(visible.length >= 1 && visible.every(portrait => portrait.writes > 0), `home: the portrait on screen animates (${JSON.stringify(visible)})`);
    ok(hidden.length >= 2, `home: at phone width most portraits start below the fold (${JSON.stringify(portraits)})`);
    equal(hidden.filter(portrait => portrait.writes > 0).map(portrait => `${portrait.voice}: ${portrait.writes} DOM writes in 0.7s`), [], 'home: portraits that are off screen do no work');
    const last = hidden[hidden.length - 1].voice;
    await page.locator(`svg.gitm-portrait[data-voice="${last}"]`).scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    portraits = await sample();
    ok(portraits.find(portrait => portrait.voice === last).writes > 0, `home: the ${last} portrait starts moving when scrolled into view`);
    await context.close();
  });
  if (failures.length) { console.error(`Visitor regressions: ${failures.length} of 6 failed.`); process.exitCode = 1; }
  else console.log(`Visitor regressions: ${checks} checks passed with ${process.env.PLAYWRIGHT_CHANNEL || 'msedge'}.`);
} finally {
  await browser.close();
}
