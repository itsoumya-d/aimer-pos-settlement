# aimer-pos-settlement

A `TypeScript` / `React` / `Vite` restaurant POS settlement and day-close engine (plus a `Go` stdlib parity core for simplified tax invoice eligibility): orders, discounts, 6 country tax packs (`nz`, `in`, `us`, `sg`, `nl`, `gb`), tips, split payments, refunds, processor fees, net settlement, cash variance, stock depletion, and an append-only audit trail.

## Verified Status & Measured Numbers

Verified locally and on green `main` CI runs [`52868242515`](https://github.com/itsoumya-d/aimer-pos-settlement/actions/runs/52868242515) (`ci`) and [`52868242475`](https://github.com/itsoumya-d/aimer-pos-settlement/actions/runs/52868242475) (`native`):
- **TypeScript / Vitest suites:** **`2 / 2` files, `56 / 56` tests passing** in `1.92s` (`tests/pos.test.ts` `34`, `tests/packs.test.ts` `22`)
- **Go native core (`go/issimplifiedtaxinvoiceeligible`):** **`7 / 7` unit tests + `14 / 14` parity cases** passing with `-race`
- **Statutory rule packs:** **`6` jurisdictions** (`nz`, `in`, `us`, `sg`, `nl`, `gb`), each pinned to official authority URLs

## Quick Start

```bash
npm ci
npm run build
npm test
(cd go && go test -race ./...)
```

## Why this exists

A restaurant close is not a single total. The operator has to prove that every
order was sent to the kitchen, every payment landed against the right order,
GST and tips are separated, refunds never exceed captured money, processor fees
are attributed to the right method, stock came down once, and the cash drawer
matches the cash payments. This service makes those rules explicit and testable.

## Formulas

```text
subtotal       = sum(unitPrice * quantity)
discount       = min(subtotal, requestedDiscount)
taxable        = subtotal - discount
gst            = round(taxable * 0.15)
total          = taxable + gst + tip + serviceFee
captured       = sum(payments)
refunds        = sum(refunds)
processorFee   = sum(payment * methodFeeRate)
netSettlement  = captured - refunds - processorFee
outstanding    = max(0, total - captured + refunds)
overpaid       = max(0, captured - refunds - total)
cashVariance   = countedCash - expectedCash
```

An order flows `open → sent_to_kitchen → served → paid`; only open orders can
be voided, only kitchen orders can be served, stock is decremented once on the
kitchen transition, and refunds cannot exceed the payment they reverse.

## UI

The AutoFront close screen shows gross sales, GST, captured, net settlement and
cash variance; an order/payment table; a payment mix; a full day-close
reconciliation; and close checks for outstanding balances, overpayments, stock
and cash variance.

## Run

```bash
npm install
npm run dev
# or
npm run build
npm run preview
```

## Test

```bash
npm test
npm run build
```

Vitest covers subtotal, discount capping, GST, tips, service fees, split
payments, duplicate payments, overpayment, refunds, order states, stock
depletion, processor fees, net settlement, cash variance, close anomalies and
audit order.

## Design tokens

From Aimer's public site:

- Heading/body: Manrope
- Primary red: `#D42D37`
- Ink: `#09152B`
- Surface: `#F9F9F9`
- Muted: `#5E5E5E`
- Background: `#FFFFFF`
- Radius: `8px`
- Spacing unit: `8px`

## Supported Jurisdictions & Country Packs

Rules as of 2026-12-20 (`0/4 -> 4/4` United Kingdom statutory rule tests passing, `56/56` Vitest checks green). Every statutory rule is kept as data with verified official source links:

| Jurisdiction | Code | Currency | Restaurant GST | Payment Processing Fees | Statutory Ceilings | Official Regulatory Authority |
|:---|:---|:---|:---|:---|:---|:---|
| New Zealand | `nz` (default) | NZD | 15.0% GST | EFTPOS 1.5%, Alipay 2.0% | N/A | [Inland Revenue Department](https://www.ird.govt.nz/gst) |
| India | `in` | INR | 5.0% GST (2.5% CGST + 2.5% SGST) | UPI 0.0% MDR, Card 1.8% | ₹2,00,000 / bill (Sec 269ST) | [CBIC](https://cbic-gst.gov.in/gst-goods-services-rates.html) / [RBI](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=11842) |
| United States | `us` | USD | 8.25% Sales Tax | Card 2.2% | $10,000 / bill (IRS Form 8300) | [CDTFA](https://www.cdtfa.ca.gov/taxes-and-fees/rates.aspx) / [IRS](https://www.irs.gov/businesses/small-businesses-self-employed/form-8300-and-reporting-cash-payments-of-over-10000) / [Federal Reserve](https://www.federalreserve.gov/paymentsystems/regii-about.htm) |
| Singapore | `sg` | SGD | 9.0% GST (applied to goods + service charge) | Acquirer-contracted (not fixed by statute) | S$1,000 simplified tax invoice (incl. GST) | [IRAS Current GST Rates](https://www.iras.gov.sg/taxes/goods-services-tax-(gst)/basics-of-gst/current-gst-rates) / [IRAS Invoicing](https://www.iras.gov.sg/taxes/goods-services-tax-(gst)/basics-of-gst/invoicing-price-display-and-record-keeping/invoicing-customers) |
| Netherlands | `nl` | EUR | 9.0% BTW (`voedingsmiddelen`: food & non-alcoholic drinks) | Acquirer-contracted (EU Reg 2015/751 caps interchange only) | €100 simplified invoice (`vereenvoudigde factuur`, incl. BTW); €2,999.99 cash limit (`€3,000+` banned, Wwft) | [Belastingdienst BTW 9%](https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/zakelijk/btw/tarieven_en_vrijstellingen/goederen_9_btw/voedingsmiddelen) / [Belastingdienst Vereenvoudigde Factuur](https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/zakelijk/btw/administratie_bijhouden/facturen_maken/factuureisen/aangepaste_regels_facturen/vereenvoudigde_factuur) / [DFEI Wwft](https://www.dfei.nl/toezicht-wwft/verbod-op-contante-betalingen-van-euro-3-000-of-meer) |
| United Kingdom | `gb` | GBP | 20.0% VAT (standard rate on food/drink consumed on premises) | Acquirer-contracted (not fixed by HMRC) | £250.00 simplified VAT invoice (incl. VAT, Notice 700/21); HVD cash rule denominated in EUR (€10,000, see Not covered yet) | [GOV.UK VAT Rates](https://www.gov.uk/vat-rates) / [HMRC Notice 709/1](https://www.gov.uk/guidance/catering-takeaway-food-and-vat-notice-7091) / [HMRC Notice 700/21](https://www.gov.uk/guidance/record-keeping-for-vat-notice-70021) |

Not covered yet:
- Australia (`au`) state/regional GST variations.
- United Kingdom zero-rated cold takeaway food vs standard-rated hot/on-premises catering splits, acquirer MDR fee schedules, and GBP conversion of HMRC's High Value Dealer cash-payment registration threshold (`€10,000` or equivalent under MLR 2017 — omitted rather than hard-coding an FX rate; see [GOV.UK HVD guidance](https://www.gov.uk/guidance/money-laundering-regulations-high-value-dealer-registration)).
- Singapore PayNow / NETS / card acquirer MDR schedules (not statutorily capped in MAS Payment Services Act) and SPF precious-metals cash-transaction reporting thresholds.
- Netherlands mixed-rate hospitality orders combining 9% food/non-alcoholic items (`voedingsmiddelen`) with 21% standard-rate alcoholic beverages (`>0.5%` beer / `>1.2%` other drinks), and iDEAL/card acquirer merchant MDR schedules (Regulation (EU) 2015/751 Articles 3–4 cap consumer interchange at 0.2% debit / 0.3% credit rather than total merchant MDR).

Not legal or tax advice - check the official source.

## CI

```bash
npm ci
npm run build
npm test
```

## Native core (Go)

`go/issimplifiedtaxinvoiceeligible` is the Go version of `isSimplifiedTaxInvoiceEligible` in `src/packs.ts`. It checks whether an integer minor-unit invoice total is within a jurisdiction's simplified tax invoice ceiling using only the Go standard library.

Why native: It runs without a Node runtime, uses `int64` minor units with zero file I/O, and returns typed errors for negative totals or unknown country codes.

Run its tests: `cd go && go test -race ./...`

Parity: the Go code and the original give the same answer on all 14 cases of `fixtures/issimplifiedtaxinvoiceeligible.json`, which `scripts/native_fixtures.mjs` writes by running the original.
