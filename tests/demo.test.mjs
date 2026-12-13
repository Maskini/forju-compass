import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';

const { GET } = createRequire(import.meta.url)('../app/demo/route.ts');

test('the demo keeps visitors on the page with an embedded chat and both recordings', async () => {
  const page = await GET().text();
  const links = Array.from(page.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi), match => match[1]);
  for (const href of links) {
    const target = new URL(href, 'https://compass.test/demo');
    assert.doesNotMatch(target.pathname, /^\/preview(?:\/|$)/i);
  }
  assert.match(page, /<script\b[^>]*src="\/compass-widget\.js"/);
  assert.match(page, /<video\b[^>]*id="workshop-video"/);
  assert.match(page, /<video\b[^>]*id="project-video"/);
  assert.ok(links.includes('https://forju.at/de/projects/schulworkshops'));
});
