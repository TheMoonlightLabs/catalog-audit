import test from 'node:test';
import assert from 'node:assert/strict';
import { auditProductHtml } from './catalog_audit.mjs';

test('passes well-formed Product JSON-LD with matching meta price and InStock', () => {
  const html = `
    <html><head>
      <meta property="product:price:amount" content="129.99" />
      <script type="application/ld+json">
      {"@context":"https://schema.org","@type":"Product","name":"Trail Pack","sku":"TP-42","offers":{"@type":"Offer","price":"129.99","priceCurrency":"USD","availability":"https://schema.org/InStock"}}
      </script>
    </head></html>`;
  const res = auditProductHtml(html, { url: 'https://shop.example/p/1', hasLlmsTxt: true });
  assert.equal(res.score, 100);
  assert.equal(res.grade, 'A');
  assert.equal(res.findings.length, 0);
  assert.equal(res.extracted.price, 129.99);
});

test('flags missing Product JSON-LD as critical CAT002', () => {
  const res = auditProductHtml('<html><body><h1>Sneakers $99</h1></body></html>', { hasLlmsTxt: false });
  assert.ok(res.findings.some((f) => f.code === 'CAT002'));
  assert.ok(res.findings.some((f) => f.code === 'CAT009'));
  assert.equal(res.grade, 'C');
});

test('flags conflicting JSON-LD vs meta price as critical CAT008', () => {
  const html = `
    <meta property="og:price:amount" content="89.00" />
    <script type="application/ld+json">
    {"@type":"Product","sku":"SKU-1","offers":{"@type":"Offer","price":119.00,"priceCurrency":"USD","availability":"https://schema.org/InStock"}}
    </script>`;
  const res = auditProductHtml(html);
  assert.ok(res.findings.some((f) => f.code === 'CAT008'));
  assert.equal(res.score, 75);
});

test('flags missing availability (CAT007) and malformed JSON-LD (CAT001)', () => {
  const html = `
    <script type="application/ld+json">{bad json</script>
    <script type="application/ld+json">{"@type":"Product","sku":"X1","offers":{"@type":"Offer","price":49,"priceCurrency":"USD"}}</script>`;
  const res = auditProductHtml(html);
  assert.ok(res.findings.some((f) => f.code === 'CAT001'));
  assert.ok(res.findings.some((f) => f.code === 'CAT007'));
  assert.equal(res.grade, 'C');
});
