# Notes: issimplifiedtaxinvoiceeligible

Checks whether an integer minor-unit invoice total qualifies for a jurisdiction's simplified tax invoice threshold, matching `src/packs.ts:isSimplifiedTaxInvoiceEligible` using only the Go standard library.

## Design decisions

1. **Integer minor units (`int64`) only**: Comparing cents directly avoids floating-point rounding bugs at exact statutory boundaries (for example, S$1,000.00 = `100000`, €100.00 = `10000`, £250.00 = `25000`).
2. **Embedded data table with explicit `hasLimit` flag**: Keeping no-limit supported jurisdictions (`nz`, `in`, `us`) separate from unknown country codes lets the function return `(false, nil)` for configured countries without a ceiling and `ErrUnsupportedCountry` for unknown ones without reading files.
3. **Sentinel errors and strict input normalization**: `strings.ToLower(strings.TrimSpace(country))` mirrors TypeScript's `country.toLowerCase().trim()`, while negative totals return `ErrNegativeTotal` so callers can match errors cleanly with `errors.Is`.

## Interviewer questions

1. Q: Why distinguish `hasLimit: false` from a missing map key?
   A: A supported country without a statutory simplified-invoice ceiling (`nz`, `in`, `us`) must return `false, nil`, whereas an unknown code like `"au"` must fail with `ErrUnsupportedCountry`.
2. Q: Is the statutory ceiling inclusive or exclusive?
   A: Inclusive (`totalCents <= entry.maxCents`), matching the original TypeScript check and the statutory guidance encoded in `packs/*/rules.json`.
3. Q: What happens if a caller passes `math.MaxInt64` or `-1`?
   A: `-1` immediately returns `ErrNegativeTotal`; `math.MaxInt64` performs a direct `<=` comparison with no arithmetic and safely returns `false, nil`.
