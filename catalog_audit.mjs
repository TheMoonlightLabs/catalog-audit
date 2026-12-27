#!/usr/bin/env node
/**
 * catalog-audit — Zero-Dep AI Shopping Catalog & Price/Stock Accuracy Auditor
 * Built for Brief #8 (33% ChatGPT / 26.5% Gemini e-commerce accuracy gap).
 * Checks HTML for JSON-LD Product/Offer schema, price, currency, stock availability,
 * conflicting price signals, and optional llms.txt readiness.
 */

export function extractJsonLdBlocks(html) {
  const blocks = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(m[1].trim());
      if (Array.isArray(parsed)) blocks.push(...parsed);
      else if (parsed && Array.isArray(parsed['@graph'])) blocks.push(...parsed['@graph']);
      else if (parsed) blocks.push(parsed);
    } catch {
      blocks.push({ __parseError: true });
    }
  }
  return blocks;
}

export function extractMetaPrices(html) {
  const prices = [];
  const re = /<meta[^>]+(?:property|name)=["'](?:product:price:amount|og:price:amount|twitter:data1)["'][^>]+content=["']([^"']+)["'][^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const num = Number(String(m[1]).replace(/[^0-9.]/g, ''));
    if (Number.isFinite(num) && num > 0) prices.push(num);
  }
  return prices;
}

export function auditProductHtml(html, { url = '', hasLlmsTxt = null } = {}) {
  const findings = [];
  let score = 100;
  const blocks = extractJsonLdBlocks(html);
  const parseErrors = blocks.filter((b) => b.__parseError).length;
  if (parseErrors > 0) {
    findings.push({ code: 'CAT001', severity: 'high', msg: `${parseErrors} invalid JSON-LD script block(s) failed JSON.parse` });
    score -= 20;
  }

  const products = blocks.filter((b) => {
    const t = b['@type'];
    return t === 'Product' || (Array.isArray(t) && t.includes('Product'));
  });

  if (products.length === 0) {
    findings.push({ code: 'CAT002', severity: 'critical', msg: 'Missing schema.org Product JSON-LD — AI shopping agents must scrape raw HTML' });
    score -= 40;
  }

  let jsonLdPrice = null;
  let jsonLdCurrency = null;
  let availability = null;
  let sku = null;

  if (products.length > 0) {
    const p = products[0];
    sku = p.sku || p.gtin13 || p.gtin || null;
    if (!sku) {
      findings.push({ code: 'CAT003', severity: 'medium', msg: 'Missing sku/gtin identifier on Product JSON-LD' });
      score -= 10;
    }
    const rawOffers = p.offers;
    const offer = Array.isArray(rawOffers) ? rawOffers[0] : rawOffers;
    if (!offer || typeof offer !== 'object') {
      findings.push({ code: 'CAT004', severity: 'critical', msg: 'Product JSON-LD missing Offer object (price & stock invisible to agents)' });
      score -= 30;
    } else {
      jsonLdPrice = offer.price !== undefined ? Number(offer.price) : (offer.lowPrice !== undefined ? Number(offer.lowPrice) : null);
      jsonLdCurrency = offer.priceCurrency || null;
      availability = offer.availability || null;
      if (jsonLdPrice === null || !Number.isFinite(jsonLdPrice)) {
        findings.push({ code: 'CAT005', severity: 'critical', msg: 'Offer missing numeric price / lowPrice' });
        score -= 20;
      }
      if (!jsonLdCurrency) {
        findings.push({ code: 'CAT006', severity: 'medium', msg: 'Offer missing ISO-4217 priceCurrency' });
        score -= 10;
      }
      if (!availability || !/InStock|OutOfStock|PreOrder|BackOrder|LimitedAvailability/i.test(String(availability))) {
        findings.push({ code: 'CAT007', severity: 'high', msg: 'Offer missing standard schema.org availability (InStock/OutOfStock)' });
        score -= 20;
      }
    }
  }

  const metaPrices = extractMetaPrices(html);
  if (jsonLdPrice !== null && metaPrices.length > 0 && metaPrices.some((mp) => Math.abs(mp - jsonLdPrice) > 0.01)) {
    findings.push({ code: 'CAT008', severity: 'critical', msg: `Conflicting price signal: JSON-LD (${jsonLdPrice}) vs meta tags (${metaPrices.join(', ')})` });
    score -= 25;
  }

  if (hasLlmsTxt === false) {
    findings.push({ code: 'CAT009', severity: 'low', msg: 'Site missing /llms.txt product catalog index for AI agents' });
    score -= 5;
  }

  score = Math.max(0, Math.min(100, score));
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 55 ? 'C' : 'F';

  return {
    url,
    score,
    grade,
    extracted: { sku, price: jsonLdPrice, currency: jsonLdCurrency, availability, metaPrices },
    findings,
  };
}
