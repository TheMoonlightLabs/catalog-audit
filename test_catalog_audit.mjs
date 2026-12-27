import test from 'node:test';
import assert from 'node:assert/strict';
import { auditProductHtml, validateGtin } from './catalog_audit.mjs';

test('passes well-formed Product JSON-LD with matching meta price, InStock, brand and GTIN', () => {
  const html = `
    <html><head>
      <meta property="product:price:amount" content="129.99" />
      <meta property="product:price:currency" content="USD" />
      <meta property="product:availability" content="in stock" />
      <script type="application/ld+json">
      {"@context":"https://schema.org","@type":"Product","name":"Trail Pack","sku":"TP-42","brand":{"@type":"Brand","name":"TrailCo"},"gtin13":"0123456789012","offers":{"@type":"Offer","price":"129.99","priceCurrency":"USD","availability":"https://schema.org/InStock"}}
      </script>
    </head></html>`;
  const res = auditProductHtml(html, { url: 'https://shop.example/p/1', hasLlmsTxt: true });
  assert.equal(res.score, 100);
  assert.equal(res.grade, 'A');
  assert.equal(res.findings.length, 0);
  assert.equal(res.extracted.price, 129.99);
  assert.equal(res.extracted.currency, 'USD');
  assert.equal(res.extracted.brand, 'TrailCo');
  assert.equal(res.extracted.gtin, '0123456789012');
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
    {"@type":"Product","sku":"SKU-1","brand":"Acme","offers":{"@type":"Offer","price":119.00,"priceCurrency":"USD","availability":"https://schema.org/InStock"}}
    </script>`;
  const res = auditProductHtml(html, { hasLlmsTxt: true });
  assert.ok(res.findings.some((f) => f.code === 'CAT008'));
  assert.equal(res.score, 75);
});

test('flags missing availability (CAT007) and malformed JSON-LD (CAT001)', () => {
  const html = `
    <script type="application/ld+json">{bad json</script>
    <script type="application/ld+json">{"@type":"Product","sku":"X1","brand":"Acme","offers":{"@type":"Offer","price":49,"priceCurrency":"USD"}}</script>`;
  const res = auditProductHtml(html, { hasLlmsTxt: true });
  assert.ok(res.findings.some((f) => f.code === 'CAT001'));
  assert.ok(res.findings.some((f) => f.code === 'CAT007'));
  assert.equal(res.grade, 'C');
});

test('supports Microdata Product schema fallback when JSON-LD is absent', () => {
  const html = `
    <div itemscope itemtype="http://schema.org/Product">
      <span itemprop="name">Micro Backpack</span>
      <span itemprop="brand">MicroBrand</span>
      <span itemprop="sku">MB-99</span>
      <span itemprop="price" content="59.95">$59.95</span>
      <meta itemprop="priceCurrency" content="USD" />
      <link itemprop="availability" href="https://schema.org/InStock" />
    </div>`;
  const res = auditProductHtml(html, { hasLlmsTxt: true });
  assert.equal(res.score, 100);
  assert.equal(res.grade, 'A');
  assert.equal(res.extracted.sku, 'MB-99');
  assert.equal(res.extracted.brand, 'MicroBrand');
  assert.equal(res.extracted.price, 59.95);
  assert.equal(res.extracted.currency, 'USD');
});

test('flags currency mismatch CAT010 and availability mismatch CAT011', () => {
  const html = `
    <meta property="og:price:amount" content="100.00" />
    <meta property="og:price:currency" content="EUR" />
    <meta property="og:availability" content="outofstock" />
    <script type="application/ld+json">
    {"@type":"Product","sku":"TEST-100","brand":"Acme","offers":{"@type":"Offer","price":100.00,"priceCurrency":"USD","availability":"https://schema.org/InStock"}}
    </script>`;
  const res = auditProductHtml(html, { hasLlmsTxt: true });
  assert.ok(res.findings.some((f) => f.code === 'CAT010'));
  assert.ok(res.findings.some((f) => f.code === 'CAT011'));
  assert.ok(res.score < 75);
});

test('flags missing brand CAT012 when required by shopping feeds', () => {
  const html = `
    <script type="application/ld+json">
    {"@type":"Product","name":"Unbranded Mug","sku":"MUG-1","offers":{"@type":"Offer","price":15,"priceCurrency":"USD","availability":"https://schema.org/InStock"}}
    </script>`;
  const res = auditProductHtml(html, { hasLlmsTxt: true });
  assert.ok(res.findings.some((f) => f.code === 'CAT012'));
  assert.equal(res.score, 90);
});

test('flags invalid GTIN length CAT013 (Live Feed #14)', () => {
  const html = `
    <script type="application/ld+json">
    {"@type":"Product","name":"Bad GTIN Gadget","brand":"Acme","sku":"GAD-1","gtin13":"12345","offers":{"@type":"Offer","price":25,"priceCurrency":"USD","availability":"https://schema.org/InStock"}}
    </script>`;
  const res = auditProductHtml(html, { hasLlmsTxt: true });
  assert.ok(res.findings.some((f) => f.code === 'CAT013'));
  assert.ok(res.score <= 85);
});
