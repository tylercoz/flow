/* global URL, console, window */
// Usage (from dsl/): node src/parsers/spike/check.mjs   with a dev or preview server already on :5398.
// Parses the fixtures in a real browser worker and prints wasm MIME types and timings.
import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const read = (p) => readFileSync(new URL(`../../../fixtures/rust/${p}`, import.meta.url), 'utf8')
const big = Array.from({ length: 1000 }, (_, i) => `pub struct S${i} { a: u32 }\nimpl S${i} {\n    pub fn f(&self) -> u32 {\n        self.a + ${i}\n    }\n}\n`).join('')

const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  const wasm = []
  page.on('response', (r) => r.url().endsWith('.wasm') && wasm.push(`${r.status()} ${r.headers()['content-type']} ${r.url()}`))
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
  await page.goto('http://localhost:5398/')
  for (const [name, src] of [['basic', read('basic/src/lib.rs')], ['broken', read('edge/src/broken.rs')], ['5000 lines', big], ['5000 lines again', big]]) {
    const r = await page.evaluate((s) => window.parseInWorker(s), src)
    console.log(name, r.ok ? { ms: +r.ms.toFixed(1), hasError: r.hasError, items: r.items.length, errors: r.errors } : r.error)
    if (name === 'broken') console.log(r.sexp)
  }
  console.log(wasm.join('\n'))
} finally {
  await browser.close()
}
