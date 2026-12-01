import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseDocument } from "yaml";

test("OpenAPI contract parses and documents authenticated operations", () => {
  const document = parseDocument(readFileSync("docs/openapi.yaml", "utf8"), { uniqueKeys: true });
  assert.equal(document.errors.length, 0, document.errors.map(error => error.message).join("\n"));
  const spec = document.toJS();
  assert.equal(spec.openapi, "3.1.0");
  assert.ok(Object.keys(spec.paths).length >= 20);
  assert.ok(spec.paths["/api/v1/webhooks/{provider}"]?.post);
  assert.ok(spec.paths["/docs"]?.get);
  assert.ok(spec.paths["/openapi.json"]?.get);
  assert.ok(spec.components.securitySchemes.bearerAuth);
});
