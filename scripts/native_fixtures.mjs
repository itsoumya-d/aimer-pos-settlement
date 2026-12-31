// Runs the original `isSimplifiedTaxInvoiceEligible` of this repo and writes fixtures/issimplifiedtaxinvoiceeligible.json.
// The Go core in go/issimplifiedtaxinvoiceeligible must give the same answer for every case.
import { mkdirSync, writeFileSync } from "node:fs";
import * as original from "../src/packs.ts";

const isSimplifiedTaxInvoiceEligible = original.isSimplifiedTaxInvoiceEligible ?? original.default?.isSimplifiedTaxInvoiceEligible;

// Each case: ["short_name", [first argument, second argument, ...]].
const CASES = [
  ["sg_below_limit", [50000, "sg"]],
  ["sg_above_limit", [100001, "sg"]],
  ["nl_below_limit", [9999, "nl"]],
  ["gb_at_limit", [25000, "gb"]],
  ["nz_no_limit_rule", [1000, "nz"]],
  ["us_no_limit_rule", [500, "us"]],
  ["in_no_limit_rule", [1500, "in"]],
  ["limit_sg_exact_boundary", [100000, "sg"]],
  ["limit_nl_over_by_one_cent", [10001, "nl"]],
  ["zero_cents_gb", [0, "gb"]],
  ["unicode_whitespace_sg", ["  SG  ", 10000].reverse()],
  ["empty_country_error", [1000, "   "]],
  ["negative_total_cents", [-1, "sg"]],
  ["invalid_unsupported_country", [1000, "au"]],
];

// Calls the original function with the arguments of one case.
function call(args) {
  return isSimplifiedTaxInvoiceEligible(...args);
}

const cases = CASES.map(([name, args]) => {
  const given = JSON.parse(JSON.stringify(args));
  try {
    return { name, args: given, expected: call(args) ?? null };
  } catch (error) {
    return { name, args: given, error: error.name };
  }
});
const data = { unit: "issimplifiedtaxinvoiceeligible", source: "src/packs.ts:isSimplifiedTaxInvoiceEligible", cases };
mkdirSync(new URL("../fixtures/", import.meta.url), { recursive: true });
writeFileSync(new URL("../fixtures/issimplifiedtaxinvoiceeligible.json", import.meta.url), JSON.stringify(data, null, 2) + "\n");
process.stdout.write(`${cases.length} cases written to fixtures/issimplifiedtaxinvoiceeligible.json\n`);
