import { describe, expect, it } from "vitest";
import {
  PosEngine,
  calculateTotals,
  formatCurrency,
  getPosSettingsForCountry,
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
});
