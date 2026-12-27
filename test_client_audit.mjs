import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

function testSandboxIntegrity(filePath) {
  const content = fs.readFileSync(filePath, "utf8");

  // Ensure hardcoded substring demo checks are removed
  assert.ok(!content.includes("Wireless Noise-Cancelling' && !html.includes(\"availability\")"), `${filePath} still has hardcoded substring checks for wireless headphones`);
  assert.ok(!content.includes("content=\"99.00\"') && html.includes('\"price\": \"129.00\"'"), `${filePath} still has hardcoded 99.00/129.00 substring check`);

  // Ensure full client audit engine is present
  assert.ok(content.includes("function auditProductHtmlClient(html)"), `${filePath} missing auditProductHtmlClient`);
  assert.ok(content.includes("extractJsonLdBlocks"), `${filePath} missing extractJsonLdBlocks`);
  assert.ok(content.includes("extractMetaPrices"), `${filePath} missing extractMetaPrices`);
  assert.ok(content.includes("extractMicrodataProduct"), `${filePath} missing extractMicrodataProduct`);

  // Ensure DOM safe rendering
  assert.ok(content.includes("span.textContent = f.message"), `${filePath} missing textContent rendering for finding message`);
}

test("index.html sandbox uses real parser with textContent rendering", () => {
  testSandboxIntegrity("/workspace/catalog-audit/index.html");
});

test("docs/index.html sandbox uses real parser with textContent rendering", () => {
  testSandboxIntegrity("/workspace/catalog-audit/docs/index.html");
});
