#!/usr/bin/env node
// Checks the reference amount formatting against the shared cases (also run by the web app's tests).
import { readFileSync } from "node:fs";
import { formatAmount } from "../design/components/amount.js";

const cases = JSON.parse(readFileSync(new URL("../design/components/amount-cases.json", import.meta.url), "utf8"));
const plain = (s) => s.replaceAll("\u00a0", " ");

let failed = 0;
for (const { value, asset, perUnit, shown, full } of cases) {
  const r = formatAmount(value, asset, { perUnit: perUnit === true });
  const ok = plain(r.shown) === shown && plain(r.full) === full && !r.shown.includes(" ");
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${value} → ${JSON.stringify(plain(r.shown))} / full ${JSON.stringify(plain(r.full))}`);
}
if (failed) process.exit(1);
console.log("ok: amounts use no-break spaces, the true minus sign and full precision on demand");
