#!/usr/bin/env node
/**
 * catalog-audit — Zero-Dep AI Shopping Catalog & Price/Stock Accuracy Auditor
 * Built for Brief #8 & Live Feed #14 (33% ChatGPT / 26.5% Gemini e-commerce accuracy gap).
 * Checks HTML for JSON-LD Product/Offer schema, Microdata, OpenGraph/Twitter tags,
 * price/currency sanity, stock availability, conflicting price signals,
 * brand requirements, GTIN length validity, and optional llms.txt readiness.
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
    const raw = String(m[1]).replace(/[^0-9.]/g, '');
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) prices.push(num);
  }
  return prices;
}

export function extractMetaCurrency(html) {
  const re = /<meta[^>]+(?:property|name)=["'](?:product:price:currency|og:price:currency)["'][^>]+content=["']([^"']+)["'][^>]*>/i;
  const m = re.exec(html);
  return m ? m[1].trim().toUpperCase() : null;
}

export function extractMetaAvailability(html) {
  const re = /<meta[^>]+(?:property|name)=["'](?:product:availability|og:availability)["'][^>]+content=["']([^"']+)["'][^>]*>/i;
  const m = re.exec(html);
  return m ? m[1].trim() : null;
}

export function extractMicrodataProduct(html) {
  const isProduct = /itemscope[^>]+itemtype=["'][^"']*schema\.org\/Product["']/i.test(html);
  if (!isProduct) return null;

  let price = null;
  let currency = null;
  let availability = null;
  let sku = null;
  let brand = null;

  const priceMatch = /itemprop=["']price["'][^>]+content=["']([^"']+)["']/i.exec(html) ||
                     /<[^>]+itemprop=["']price["'][^>]*>([^<]+)<\/[^>]+>/i.exec(html);
  if (priceMatch) {
    const p = Number(priceMatch[1].replace(/[^0-9.]/g, ''));
    if (Number.isFinite(p) && p > 0) price = p;
  }

  const curMatch = /itemprop=["']priceCurrency["'][^>]+content=["']([^"']+)["']/i.exec(html) ||
                   /<[^>]+itemprop=["']priceCurrency["'][^>]*>([^<]+)<\/[^>]+>/i.exec(html);
  if (curMatch) currency = curMatch[1].trim().toUpperCase();

  const availMatch = /itemprop=["']availability["'][^>]+(?:href|content)=["']([^"']+)["']/i.exec(html);
  if (availMatch) availability = availMatch[1].trim();

  const skuMatch = /itemprop=["'](?:sku|gtin13|gtin|gtin8|gtin12|gtin14)["'][^>]+content=["']([^"']+)["']/i.exec(html) ||
                   /<[^>]+itemprop=["'](?:sku|gtin13|gtin|gtin8|gtin12|gtin14)["'][^>]*>([^<]+)<\/[^>]+>/i.exec(html);
  if (skuMatch) sku = skuMatch[1].trim();

  const brandMatch = /itemprop=["']brand["'][^>]+content=["']([^"']+)["']/i.exec(html) ||
                     /<[^>]+itemprop=["']brand["'][^>]*>([^<]+)<\/[^>]+>/i.exec(html);
  if (brandMatch) brand = brandMatch[1].trim();

  return { price, currency, availability, sku, brand };
}

export function validateGtin(val) {
  if (!val) return true;
  const clean = String(val).replace(/[^0-9]/g, '');
  return [8, 12, 13, 14].includes(clean.length);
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

  const microdata = extractMicrodataProduct(html);

  if (products.length === 0 && !microdata) {
    findings.push({ code: 'CAT002', severity: 'critical', msg: 'Missing schema.org Product JSON-LD / Microdata — AI shopping agents must scrape raw HTML' });
    score -= 40;
  }

  let jsonLdPrice = null;
  let jsonLdCurrency = null;
  let availability = null;
  let sku = null;
  let brand = null;
  let gtin = null;

  if (products.length > 0) {
    const p = products[0];
    sku = p.sku || p.gtin13 || p.gtin || p.gtin12 || p.gtin8 || p.gtin14 || p.mpn || null;
    gtin = p.gtin13 || p.gtin || p.gtin12 || p.gtin8 || p.gtin14 || null;
    brand = p.brand ? (typeof p.brand === 'object' ? p.brand.name : p.brand) : null;

    if (!sku && microdata?.sku) sku = microdata.sku;
    if (!brand && microdata?.brand) brand = microdata.brand;

    if (!sku) {
      findings.push({ code: 'CAT003', severity: 'medium', msg: 'Missing sku/gtin identifier on Product JSON-LD' });
      score -= 10;
    }

    if (!brand) {
      findings.push({ code: 'CAT012', severity: 'medium', msg: 'Missing brand attribute on Product (required by OpenAI & Google Shopping feeds)' });
      score -= 10;
    }

    if (gtin && !validateGtin(gtin)) {
      findings.push({ code: 'CAT013', severity: 'high', msg: `Invalid GTIN digit length (${String(gtin).length}); must be 8, 12, 13, or 14 digits` });
      score -= 15;
    }

    const rawOffers = p.offers;
    const offer = Array.isArray(rawOffers) ? rawOffers[0] : rawOffers;
    if (!offer || typeof offer !== 'object') {
      if (microdata && microdata.price) {
        jsonLdPrice = microdata.price;
        jsonLdCurrency = microdata.currency;
        availability = microdata.availability;
      } else {
        findings.push({ code: 'CAT004', severity: 'critical', msg: 'Product JSON-LD missing Offer object (price & stock invisible to agents)' });
        score -= 30;
      }
    } else {
      jsonLdPrice = offer.price !== undefined ? Number(offer.price) : (offer.lowPrice !== undefined ? Number(offer.lowPrice) : null);
      jsonLdCurrency = offer.priceCurrency ? String(offer.priceCurrency).trim().toUpperCase() : null;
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
  } else if (microdata) {
    sku = microdata.sku;
    brand = microdata.brand;
    jsonLdPrice = microdata.price;
    jsonLdCurrency = microdata.currency;
    availability = microdata.availability;
    if (!sku) {
      findings.push({ code: 'CAT003', severity: 'medium', msg: 'Missing sku/gtin identifier on Product Microdata' });
      score -= 10;
    }
    if (!brand) {
      findings.push({ code: 'CAT012', severity: 'medium', msg: 'Missing brand attribute on Product Microdata' });
      score -= 10;
    }
    if (jsonLdPrice === null) {
      findings.push({ code: 'CAT005', severity: 'critical', msg: 'Microdata missing numeric price' });
      score -= 20;
    }
    if (!jsonLdCurrency) {
      findings.push({ code: 'CAT006', severity: 'medium', msg: 'Microdata missing priceCurrency' });
      score -= 10;
    }
    if (!availability || !/InStock|OutOfStock|PreOrder|BackOrder|LimitedAvailability/i.test(String(availability))) {
      findings.push({ code: 'CAT007', severity: 'high', msg: 'Microdata missing standard availability' });
      score -= 20;
    }
  }

  const metaPrices = extractMetaPrices(html);
  if (jsonLdPrice !== null && metaPrices.length > 0 && metaPrices.some((mp) => Math.abs(mp - jsonLdPrice) > 0.01)) {
    findings.push({ code: 'CAT008', severity: 'critical', msg: `Conflicting price signal: Structured Data (${jsonLdPrice}) vs meta tags (${metaPrices.join(', ')})` });
    score -= 25;
  }

  const metaCurrency = extractMetaCurrency(html);
  if (jsonLdCurrency && metaCurrency && jsonLdCurrency !== metaCurrency) {
    findings.push({ code: 'CAT010', severity: 'high', msg: `Conflicting currency: Structured Data (${jsonLdCurrency}) vs meta tag (${metaCurrency})` });
    score -= 15;
  }

  const metaAvail = extractMetaAvailability(html);
  if (availability && metaAvail) {
    const isLdInStock = /InStock/i.test(availability);
    const isMetaInStock = /instock|in stock/i.test(metaAvail);
    const isLdOut = /OutOfStock/i.test(availability);
    const isMetaOut = /outofstock|out of stock/i.test(metaAvail);
    if ((isLdInStock && isMetaOut) || (isLdOut && isMetaInStock)) {
      findings.push({ code: 'CAT011', severity: 'critical', msg: `Conflicting availability signal: Structured Data (${availability}) vs meta tag (${metaAvail})` });
      score -= 25;
    }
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
    extracted: {
      sku,
      brand,
      gtin,
      price: jsonLdPrice,
      currency: jsonLdCurrency,
      availability,
      metaPrices,
      metaCurrency,
      metaAvailability: metaAvail
    },
    findings,
  };
}
