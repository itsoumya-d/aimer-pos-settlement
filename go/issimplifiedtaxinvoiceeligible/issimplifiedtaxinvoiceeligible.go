// Package issimplifiedtaxinvoiceeligible checks whether an integer minor-unit invoice total qualifies for a country's simplified tax invoice limit. The Go version of `isSimplifiedTaxInvoiceEligible` in `src/packs.ts`.
package issimplifiedtaxinvoiceeligible

import (
	"errors"
	"strings"
)

// ErrNegativeTotal indicates that totalCents was below zero.
var ErrNegativeTotal = errors.New("totalCents must be a non-negative integer")

// ErrUnsupportedCountry indicates that the requested country pack is not configured.
var ErrUnsupportedCountry = errors.New("unsupported country pack")

// simplifiedLimitByCountry mirrors the simplified_tax_invoice_limit rules from packs/*/rules.json.
// Present keys with ok == false represent supported jurisdictions without a configured limit.
var simplifiedLimitByCountry = map[string]struct {
	hasLimit bool
	maxCents int64
}{
	"nz": {hasLimit: false},
	"in": {hasLimit: false},
	"us": {hasLimit: false},
	"sg": {hasLimit: true, maxCents: 100000},
	"nl": {hasLimit: true, maxCents: 10000},
	"gb": {hasLimit: true, maxCents: 25000},
}

// IsSimplifiedTaxInvoiceEligible reports whether totalCents is within the configured
// simplified tax invoice ceiling for country.
func IsSimplifiedTaxInvoiceEligible(totalCents int64, country string) (bool, error) {
	if totalCents < 0 {
		return false, ErrNegativeTotal
	}
	normalized := strings.ToLower(strings.TrimSpace(country))
	entry, ok := simplifiedLimitByCountry[normalized]
	if !ok {
		return false, ErrUnsupportedCountry
	}
	if !entry.hasLimit {
		return false, nil
	}
	return totalCents <= entry.maxCents, nil
}
