import nzPack from "../packs/nz/rules.json" with { type: "json" };
import inPack from "../packs/in/rules.json" with { type: "json" };
import usPack from "../packs/us/rules.json" with { type: "json" };
import sgPack from "../packs/sg/rules.json" with { type: "json" };
import nlPack from "../packs/nl/rules.json" with { type: "json" };
import gbPack from "../packs/gb/rules.json" with { type: "json" };
import type { PaymentMethod, PosSettings } from "./pos.js";

export type CountryCode = "nz" | "in" | "us" | "sg" | "nl" | "gb";

export interface CountryRule {
  id: string;
  decision: string;
  rate?: number;
  cgst_rate?: number;
  sgst_rate?: number;
  fee_rate?: number;
  method?: string;
  applies_to_service_fee?: boolean;
  max_single_cash_receipt_paise?: number;
  max_single_cash_receipt_cents?: number;
  max_simplified_tax_invoice_cents?: number;
  source_url: string;
  checked_on: string;
}

export interface CountryPack {
  country: CountryCode;
  name: string;
  currency: string;
  rules: CountryRule[];
}

const PACKS: Record<string, CountryPack> = {
  nz: nzPack as CountryPack,
  in: inPack as CountryPack,
  us: usPack as CountryPack,
  sg: sgPack as CountryPack,
  nl: nlPack as CountryPack,
  gb: gbPack as CountryPack,
};

const LOCALE_BY_COUNTRY: Record<CountryCode, string> = {
  nz: "en-NZ",
  in: "en-IN",
  us: "en-US",
  sg: "en-SG",
  nl: "nl-NL",
  gb: "en-GB",
};

export function loadCountryPack(country: string): CountryPack {
  const normalized = country.toLowerCase().trim();
  const pack = PACKS[normalized];
  if (!pack) {
    throw new Error(`unsupported country pack: "${country}"`);
  }
  return pack;
}

export function getPosSettingsForCountry(country: string = "nz"): PosSettings {
  const pack = loadCountryPack(country);
  const gstRule = pack.rules.find((r) => r.decision === "goods_and_services_tax_rate" || r.decision === "restaurant_gst_rate");
  const serviceGstRule = pack.rules.find((r) => r.decision === "gst_includes_service_charge");
  const cashLimitRule = pack.rules.find((r) => r.decision === "cash_transaction_limit");
  const simplifiedInvoiceRule = pack.rules.find((r) => r.decision === "simplified_tax_invoice_limit");

  const methodFees: Record<PaymentMethod, number> = {
    cash: 0,
    eftpos: 0.015,
    alipay: 0.02,
    wechat: 0.02,
    unionpay: 0.018,
    upi: 0,
    card: 0.018,
  };

  for (const rule of pack.rules) {
    if (rule.decision === "payment_processor_fee" && rule.method && rule.fee_rate !== undefined) {
      methodFees[rule.method as PaymentMethod] = rule.fee_rate;
    }
  }

  const maxCashLimit = cashLimitRule?.max_single_cash_receipt_cents ?? cashLimitRule?.max_single_cash_receipt_paise;

  return {
    country: pack.country,
    currency: pack.currency,
    gstRate: gstRule?.rate ?? 0.15,
    methodFees,
    maxCashReceiptCents: maxCashLimit,
    gstOnServiceFee: Boolean(serviceGstRule?.applies_to_service_fee),
    maxSimplifiedTaxInvoiceCents: simplifiedInvoiceRule?.max_simplified_tax_invoice_cents,
  };
}

export function isSimplifiedTaxInvoiceEligible(totalCents: number, country: string = "nz"): boolean {
  if (!Number.isInteger(totalCents) || totalCents < 0) {
    throw new Error(`totalCents must be a non-negative integer: ${totalCents}`);
  }
  const settings = getPosSettingsForCountry(country);
  if (settings.maxSimplifiedTaxInvoiceCents === undefined) {
    return false;
  }
  return totalCents <= settings.maxSimplifiedTaxInvoiceCents;
}

export function formatCurrency(cents: number, country: string = "nz"): string {
  const pack = loadCountryPack(country);
  const locale = LOCALE_BY_COUNTRY[pack.country] ?? "en-NZ";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: pack.currency,
    minimumFractionDigits: 2,
  }).format(cents / 100);
}
