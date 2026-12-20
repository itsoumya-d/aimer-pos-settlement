import { describe, expect, it } from "vitest";
import {
  PosEngine,
  calculateTotals,
  formatCurrency,
  getPosSettingsForCountry,
  isSimplifiedTaxInvoiceEligible,
  loadCountryPack,
  type MenuItem,
} from "../src/pos.js";

const sampleMenu: MenuItem[] = [
  { sku: "thali", name: "Executive Thali", priceCents: 40_000 },
  { sku: "chai", name: "Masala Chai", priceCents: 5_000 },
];

describe("Country packs and jurisdiction rules", () => {
  it("test_unknown_country_rejection: throws when unknown country is requested", () => {
    expect(() => loadCountryPack("zz")).toThrow(/unsupported country pack: "zz"/);
    expect(() => getPosSettingsForCountry("xx")).toThrow(/unsupported country pack: "xx"/);
  });

  it("test_india_restaurant_gst_calculation: applies 5% GST under CBIC restaurant rate", () => {
    // Official source: https://cbic-gst.gov.in/gst-goods-services-rates.html
    const settings = getPosSettingsForCountry("in");
    expect(settings.country).toBe("in");
    expect(settings.gstRate).toBe(0.05);

    const totals = calculateTotals(
      [{ sku: "thali", name: "Executive Thali", quantity: 1, unitPriceCents: 40_000, lineTotalCents: 40_000 }],
      {},
      settings,
    );

    // 40,000 paise (Rs 400) * 0.05 = 2,000 paise (Rs 20) GST
    expect(totals.taxableCents).toBe(40_000);
    expect(totals.gstCents).toBe(2_000);
    expect(totals.totalCents).toBe(42_000);
  });

  it("test_india_upi_zero_mdr_settlement: applies zero processor fee on UPI payments", () => {
    // Official source: https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=11842
    const inSettings = getPosSettingsForCountry("in");
    const engine = new PosEngine(sampleMenu, { thali: 10, chai: 20 }, inSettings);

    const order = engine.createOrder([{ sku: "thali", quantity: 1 }]);
    engine.sendToKitchen(order.id);
    engine.serve(order.id);
    engine.addPayment(order.id, { id: "pay-upi-1", method: "upi", amountCents: order.totals.totalCents });

    const settlement = engine.settlement(order.id);
    expect(settlement.processorFeesCents).toBe(0);
    expect(settlement.netSettlementCents).toBe(order.totals.totalCents);
    expect(settlement.outstandingCents).toBe(0);
  });

  it("test_india_cash_ceiling_violation_rejection: rejects cash payments exceeding Section 269ST limit", () => {
    // Official source: https://incometaxindia.gov.in/pages/acts/income-tax-act.aspx
    const inSettings = getPosSettingsForCountry("in");
    expect(inSettings.maxCashReceiptCents).toBe(20_000_000); // Rs 2,00,000 in paise

    const cateringMenu: MenuItem[] = [{ sku: "banquet", name: "Banquet Booking", priceCents: 25_000_000 }];
    const engine = new PosEngine(cateringMenu, { banquet: 2 }, inSettings);

    const order = engine.createOrder([{ sku: "banquet", quantity: 1 }]);
    engine.sendToKitchen(order.id);
    engine.serve(order.id);

    // Cash payment exceeding 20,000,000 paise throws
    expect(() => {
      engine.addPayment(order.id, { id: "pay-cash-huge", method: "cash", amountCents: 21_000_000 });
    }).toThrow(/statutory cash limit/);

    // Payment within statutory cash limit succeeds
    expect(() => {
      engine.addPayment(order.id, { id: "pay-cash-legal", method: "cash", amountCents: 15_000_000 });
    }).not.toThrow();
  });

  it("test_new_zealand_pack_backwards_compatibility: loads default 15% GST and EFTPOS fee", () => {
    // Official source: https://www.ird.govt.nz/gst
    const nzSettings = getPosSettingsForCountry("nz");
    expect(nzSettings.country).toBe("nz");
    expect(nzSettings.gstRate).toBe(0.15);
    expect(nzSettings.methodFees.eftpos).toBe(0.015);

    const engine = new PosEngine(sampleMenu, { chai: 10 }, nzSettings);
    const order = engine.createOrder([{ sku: "chai", quantity: 2 }]);
    expect(order.totals.subtotalCents).toBe(10_000);
    expect(order.totals.gstCents).toBe(1_500);
  });

  it("test_india_currency_formatting: formats paise in INR currency notation", () => {
    const formatted = formatCurrency(125_050, "in");
    expect(formatted).toContain("1,250.50");
  });

  it("test_us_restaurant_sales_tax_calculation: applies 8.25% benchmark sales tax", () => {
    // Official source: https://www.cdtfa.ca.gov/taxes-and-fees/rates.aspx
    const usSettings = getPosSettingsForCountry("us");
    expect(usSettings.country).toBe("us");
    expect(usSettings.currency).toBe("USD");
    expect(usSettings.gstRate).toBe(0.0825);

    const totals = calculateTotals(
      [{ sku: "burger", name: "Classic Burger", quantity: 1, unitPriceCents: 5_000, lineTotalCents: 5_000 }],
      {},
      usSettings,
    );

    // 5,000 cents ($50.00) * 0.0825 = 412.5 -> 413 cents ($4.13) sales tax
    expect(totals.taxableCents).toBe(5_000);
    expect(totals.gstCents).toBe(413);
    expect(totals.totalCents).toBe(5_413);
  });

  it("test_us_irs_cash_ceiling_enforcement: enforces $10,000 reporting threshold under IRS Form 8300", () => {
    // Official source: https://www.irs.gov/businesses/small-businesses-self-employed/form-8300-and-reporting-cash-payments-of-over-10000
    const usSettings = getPosSettingsForCountry("us");
    expect(usSettings.maxCashReceiptCents).toBe(1_000_000); // $10,000 in cents

    const cateringMenu: MenuItem[] = [{ sku: "wedding", name: "Wedding Catering Package", priceCents: 1_500_000 }];
    const engine = new PosEngine(cateringMenu, { wedding: 2 }, usSettings);

    const order = engine.createOrder([{ sku: "wedding", quantity: 1 }]);
    engine.sendToKitchen(order.id);
    engine.serve(order.id);

    // Cash payment exceeding 1,000,000 cents ($10,000) throws
    expect(() => {
      engine.addPayment(order.id, { id: "pay-cash-irs-limit", method: "cash", amountCents: 1_000_100 });
    }).toThrow(/statutory cash limit/);

    // Payment at or below $10,000 succeeds
    expect(() => {
      engine.addPayment(order.id, { id: "pay-cash-legal-us", method: "cash", amountCents: 1_000_000 });
    }).not.toThrow();
  });

  it("test_us_card_processor_fee_settlement: applies 2.2% card fee under Federal Reserve Reg II", () => {
    // Official source: https://www.federalreserve.gov/paymentsystems/regii-about.htm
    const usSettings = getPosSettingsForCountry("us");
    expect(usSettings.methodFees.card).toBe(0.022);

    const engine = new PosEngine(sampleMenu, { thali: 5 }, usSettings);
    const order = engine.createOrder([{ sku: "thali", quantity: 1 }]);
    engine.sendToKitchen(order.id);
    engine.serve(order.id);

    // Payment with card
    engine.addPayment(order.id, { id: "pay-card-us", method: "card", amountCents: order.totals.totalCents });
    const settlement = engine.settlement(order.id);

    // Processor fee: totalCents * 0.022
    const expectedFee = Math.round(order.totals.totalCents * 0.022);
    expect(settlement.processorFeesCents).toBe(expectedFee);
    expect(settlement.netSettlementCents).toBe(order.totals.totalCents - expectedFee);
    expect(settlement.outstandingCents).toBe(0);
  });

  it("test_us_currency_formatting: formats cents into USD currency string", () => {
    const formatted = formatCurrency(5_413, "us");
    expect(formatted).toBe("$54.13");
  });

  it("test_singapore_iras_9_percent_subtotal_worked_example: applies 9% GST per IRAS worked example", () => {
    // Official source: https://www.iras.gov.sg/taxes/goods-services-tax-(gst)/basics-of-gst/current-gst-rates
    // Worked example: https://www.iras.gov.sg/taxes/goods-services-tax-(gst)/basics-of-gst/invoicing-price-display-and-record-keeping/invoicing-customers
    const sgSettings = getPosSettingsForCountry("sg");
    expect(sgSettings.country).toBe("sg");
    expect(sgSettings.currency).toBe("SGD");
    expect(sgSettings.gstRate).toBe(0.09);

    const totals = calculateTotals(
      [{ sku: "pen", name: "Pen", quantity: 3, unitPriceCents: 128, lineTotalCents: 384 }],
      {},
      sgSettings,
    );
    expect(totals.taxableCents).toBe(384);
    expect(totals.gstCents).toBe(35);
    expect(totals.totalCents).toBe(419);
  });

  it("test_singapore_gst_on_service_charge: charges 9% GST on goods plus service charge", () => {
    // Official source: https://www.iras.gov.sg/taxes/goods-services-tax-(gst)/basics-of-gst/invoicing-price-display-and-record-keeping/displaying-and-quoting-prices
    const sgSettings = getPosSettingsForCountry("sg");
    expect(sgSettings.gstOnServiceFee).toBe(true);

    const totals = calculateTotals(
      [{ sku: "meal", name: "Set Meal", quantity: 1, unitPriceCents: 10_000, lineTotalCents: 10_000 }],
      { serviceFeeCents: 1_000 },
      sgSettings,
    );
    expect(totals.gstCents).toBe(990);
    expect(totals.totalCents).toBe(11_990);
  });

  it("test_singapore_simplified_tax_invoice_threshold: enforces S$1,000 inclusive GST ceiling", () => {
    // Official source: https://www.iras.gov.sg/taxes/goods-services-tax-(gst)/basics-of-gst/invoicing-price-display-and-record-keeping/invoicing-customers
    const sgSettings = getPosSettingsForCountry("sg");
    expect(sgSettings.maxSimplifiedTaxInvoiceCents).toBe(100_000);
    expect(isSimplifiedTaxInvoiceEligible(100_000, "sg")).toBe(true);
    expect(isSimplifiedTaxInvoiceEligible(100_001, "sg")).toBe(false);
    expect(() => isSimplifiedTaxInvoiceEligible(-1, "sg")).toThrow(/non-negative integer/);
  });

  it("test_singapore_currency_and_zero_outstanding_settlement: formats SGD and settles balanced close", () => {
    // Official source: https://www.iras.gov.sg/taxes/goods-services-tax-(gst)/basics-of-gst/current-gst-rates
    const formatted = formatCurrency(11_990, "sg");
    expect(formatted).toContain("119.90");

    const sgSettings = getPosSettingsForCountry("sg");
    const engine = new PosEngine([{ sku: "laksa", name: "Laksa", priceCents: 2_000 }], { laksa: 5 }, sgSettings);
    const order = engine.createOrder([{ sku: "laksa", quantity: 1 }], { serviceFeeCents: 200 });
    engine.sendToKitchen(order.id);
    engine.serve(order.id);
    engine.addPayment(order.id, { id: "pay-sg-cash", method: "cash", amountCents: order.totals.totalCents });

    const close = engine.closeDay(order.totals.totalCents);
    expect(close.anomalies).toEqual([]);
    expect(close.cashVarianceCents).toBe(0);
    expect(order.totals.totalCents).toBe(2_398);
  });

  it("test_netherlands_restaurant_food_btw_calculation: applies 9% BTW on restaurant food and non-alcoholic drinks", () => {
    // Official source: https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/zakelijk/btw/tarieven_en_vrijstellingen/goederen_9_btw/voedingsmiddelen
    const nlSettings = getPosSettingsForCountry("nl");
    expect(nlSettings.country).toBe("nl");
    expect(nlSettings.currency).toBe("EUR");
    expect(nlSettings.gstRate).toBe(0.09);
    expect(nlSettings.gstOnServiceFee).toBe(false);

    const totals = calculateTotals(
      [{ sku: "stamppot", name: "Stamppot & Koffie", quantity: 1, unitPriceCents: 2_500, lineTotalCents: 2_500 }],
      { tipCents: 300 },
      nlSettings,
    );
    expect(totals.taxableCents).toBe(2_500);
    expect(totals.gstCents).toBe(225);
    expect(totals.totalCents).toBe(3_025);
  });

  it("test_netherlands_simplified_invoice_threshold: enforces EUR 100 inclusive BTW ceiling", () => {
    // Official source: https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/zakelijk/btw/administratie_bijhouden/facturen_maken/factuureisen/aangepaste_regels_facturen/vereenvoudigde_factuur
    const nlSettings = getPosSettingsForCountry("nl");
    expect(nlSettings.maxSimplifiedTaxInvoiceCents).toBe(10_000);
    expect(isSimplifiedTaxInvoiceEligible(10_000, "nl")).toBe(true);
    expect(isSimplifiedTaxInvoiceEligible(10_001, "nl")).toBe(false);
    expect(() => isSimplifiedTaxInvoiceEligible(-1, "nl")).toThrow(/non-negative integer/);
  });

  it("test_netherlands_wwft_cash_ceiling_enforcement: enforces Wwft EUR 3,000 statutory cash ban (max EUR 2,999.99)", () => {
    // Official source: https://www.dfei.nl/toezicht-wwft/verbod-op-contante-betalingen-van-euro-3-000-of-meer
    const nlSettings = getPosSettingsForCountry("nl");
    expect(nlSettings.maxCashReceiptCents).toBe(299_999);

    const cateringMenu: MenuItem[] = [{ sku: "banquet-nl", name: "Group Catering", priceCents: 300_000 }];
    const engine = new PosEngine(cateringMenu, { "banquet-nl": 3 }, nlSettings);

    const orderLegal = engine.createOrder([{ sku: "banquet-nl", quantity: 1 }]);
    engine.sendToKitchen(orderLegal.id);
    engine.serve(orderLegal.id);
    expect(() => {
      engine.addPayment(orderLegal.id, { id: "pay-nl-cash-max", method: "cash", amountCents: 299_999 });
    }).not.toThrow();

    const orderBlocked = engine.createOrder([{ sku: "banquet-nl", quantity: 1 }]);
    engine.sendToKitchen(orderBlocked.id);
    engine.serve(orderBlocked.id);
    expect(() => {
      engine.addPayment(orderBlocked.id, { id: "pay-nl-cash-banned", method: "cash", amountCents: 300_000 });
    }).toThrow(/statutory cash limit/);
  });

  it("test_netherlands_currency_and_zero_outstanding_settlement: formats EUR in nl-NL and settles balanced close", () => {
    // Official source: https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/zakelijk/btw/tarieven_en_vrijstellingen/goederen_9_btw/voedingsmiddelen
    const formatted = formatCurrency(11_990, "nl");
    expect(formatted).toContain("€");
    expect(formatted).toContain("119,90");

    expect(() => loadCountryPack("")).toThrow(/unsupported country pack/);
    const nlSettings = getPosSettingsForCountry(" NL ");
    const engine = new PosEngine([{ sku: "kibbeling", name: "Kibbeling", priceCents: 1_000 }], { kibbeling: 5 }, nlSettings);
    const order = engine.createOrder([{ sku: "kibbeling", quantity: 2 }]);
    engine.sendToKitchen(order.id);
    engine.serve(order.id);
    engine.addPayment(order.id, { id: "pay-nl-cash", method: "cash", amountCents: order.totals.totalCents });

    const close = engine.closeDay(order.totals.totalCents);
    expect(close.anomalies).toEqual([]);
    expect(close.cashVarianceCents).toBe(0);
    expect(order.totals.totalCents).toBe(2_180);
  });

  it("test_uk_restaurant_catering_vat_calculation: applies 20% standard-rate VAT per HMRC Notice 709/1", () => {
    // Official source: https://www.gov.uk/guidance/catering-takeaway-food-and-vat-notice-7091
    // Official source: https://www.gov.uk/vat-rates
    const gbSettings = getPosSettingsForCountry("gb");
    expect(gbSettings.country).toBe("gb");
    expect(gbSettings.currency).toBe("GBP");
    expect(gbSettings.gstRate).toBe(0.2);
    expect(gbSettings.maxCashReceiptCents).toBeUndefined();

    const totals = calculateTotals(
      [{ sku: "fish-chips", name: "Fish & Chips (eat-in)", quantity: 2, unitPriceCents: 1_500, lineTotalCents: 3_000 }],
      { tipCents: 300 },
      gbSettings,
    );
    expect(totals.taxableCents).toBe(3_000);
    expect(totals.gstCents).toBe(600);
    expect(totals.totalCents).toBe(3_900);
  });

  it("test_uk_simplified_vat_invoice_threshold: enforces £250.00 incl. VAT ceiling per HMRC Notice 700/21", () => {
    // Official source: https://www.gov.uk/guidance/record-keeping-for-vat-notice-70021
    const gbSettings = getPosSettingsForCountry("gb");
    expect(gbSettings.maxSimplifiedTaxInvoiceCents).toBe(25_000);
    expect(isSimplifiedTaxInvoiceEligible(25_000, "gb")).toBe(true);
    expect(isSimplifiedTaxInvoiceEligible(25_001, "gb")).toBe(false);
    expect(() => isSimplifiedTaxInvoiceEligible(-1, "gb")).toThrow(/non-negative integer/);
  });

  it("test_uk_currency_formatting_and_balanced_settlement: formats GBP in en-GB and settles eat-in order", () => {
    // Official source: https://www.gov.uk/vat-rates
    const formatted = formatCurrency(3_900, "gb");
    expect(formatted).toBe("£39.00");

    const gbSettings = getPosSettingsForCountry(" GB ");
    const engine = new PosEngine([{ sku: "sunday-roast", name: "Sunday Roast", priceCents: 2_500 }], { "sunday-roast": 5 }, gbSettings);
    const order = engine.createOrder([{ sku: "sunday-roast", quantity: 1 }]);
    engine.sendToKitchen(order.id);
    engine.serve(order.id);
    engine.addPayment(order.id, { id: "pay-gb-cash", method: "cash", amountCents: order.totals.totalCents });

    const close = engine.closeDay(order.totals.totalCents);
    expect(close.anomalies).toEqual([]);
    expect(close.cashVarianceCents).toBe(0);
    expect(order.totals.totalCents).toBe(3_000);
  });

  it("test_uk_default_unchanged_and_unknown_country_rejected: preserves nz default and errors clearly on unknown code", () => {
    // Official source: https://www.gov.uk/vat-rates
    expect(getPosSettingsForCountry().country).toBe("nz");
    expect(() => loadCountryPack("zz")).toThrow(/unsupported country pack: "zz"/);
  });
});
