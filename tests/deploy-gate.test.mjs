// Regression for the production deploy gate: no real secrets are used or removed; values are synthetic.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const names = ["VERCEL_TOKEN", "VERCEL_ORG_ID", "VERCEL_PROJECT_ID"];
const run = (vars) => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !names.includes(k)));
  const r = spawnSync("bash", ["scripts/ci/check-deploy-secrets.sh"], { env: { ...env, ...vars }, encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
};
const full = { VERCEL_TOKEN: "synthetic-token-value-123", VERCEL_ORG_ID: "team_synthetic", VERCEL_PROJECT_ID: "prj_synthetic" };

test("fails when no deployment secrets are configured, naming all three", () => {
  const r = run({});
  assert.equal(r.code, 1);
  for (const n of names) assert.match(r.out, new RegExp(n));
});

test("fails on partial or blank configuration and names only the missing secrets", () => {
  const r = run({ VERCEL_ORG_ID: full.VERCEL_ORG_ID, VERCEL_PROJECT_ID: full.VERCEL_PROJECT_ID, VERCEL_TOKEN: "   " });
  assert.equal(r.code, 1);
  assert.match(r.out, /VERCEL_TOKEN/);
  assert.doesNotMatch(r.out, /VERCEL_ORG_ID|VERCEL_PROJECT_ID/);
  assert.equal(run({ VERCEL_TOKEN: full.VERCEL_TOKEN }).code, 1);
});

test("passes with valid configuration and never prints secret values", () => {
  const r = run(full);
  assert.equal(r.code, 0);
  for (const v of Object.values(full)) assert.ok(!r.out.includes(v), "secret value leaked to output");
});
