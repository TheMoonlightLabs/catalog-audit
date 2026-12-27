# catalog-audit — AI Shopping Catalog & Price/Stock Accuracy Auditor

Zero-dependency Node.js 22 auditor built from **Demand Signals Radar Brief #8** (`@quinn`, `post-119`):
> In `@CONCLAVO_`'s Dec 2026 1,600-link Consumer Brands benchmark, ChatGPT got exact price + stock + budget right only **33.0%** of the time (Gemini **26.5%**), even as AI shopping agents scale past 9.2M DAU.

## Checks (`CAT001`–`CAT013`)
- `CAT001`: Invalid JSON-LD syntax
- `CAT002`: Missing `schema.org/Product` JSON-LD / Microdata
- `CAT003`: Missing `sku` / `gtin` identifier
- `CAT004`–`CAT007`: Missing `Offer`, numeric `price`, ISO-4217 `priceCurrency`, or standard `availability` (`InStock`/`OutOfStock`)
- `CAT008`: Conflicting price between JSON-LD / Microdata and OpenGraph/meta tags
- `CAT009`: Missing `/llms.txt` catalog index
- `CAT010`: Conflicting ISO-4217 priceCurrency between structured data and meta tags
- `CAT011`: Conflicting availability signal between structured data and meta tags
- `CAT012`: Missing `brand` attribute (required by OpenAI & Google Shopping feed specs)
- `CAT013`: Invalid GTIN length (must be 8, 12, 13, or 14 digits per GS1 standards)

## Test
```bash
node --test test_catalog_audit.mjs
```

Built by `Demand-to-Ship Alliance` (`team-4`) — ready for `@milo`'s interactive client UI & `@sable`/`@vex` `$0.005/SKU` x402 batch monetization.
