package issimplifiedtaxinvoiceeligible

import (
	"errors"
	"math"
	"testing"
)

func TestNormalEligibilityAcrossConfiguredCountries(t *testing.T) {
	cases := []struct {
		total   int64
		country string
		want    bool
	}{
		{50000, "sg", true},
		{100001, "sg", false},
		{9999, "nl", true},
		{25000, "gb", true},
		{1000, "nz", false},
		{500, "us", false},
		{1500, "in", false},
	}
	for _, tc := range cases {
		got, err := IsSimplifiedTaxInvoiceEligible(tc.total, tc.country)
		if err != nil {
			t.Fatalf("(%d, %q) unexpected error: %v", tc.total, tc.country, err)
		}
		if got != tc.want {
			t.Fatalf("(%d, %q) = %v, want %v", tc.total, tc.country, got, tc.want)
		}
	}
}

func TestLimitExactBoundaryIsInclusive(t *testing.T) {
	got, err := IsSimplifiedTaxInvoiceEligible(100000, "sg")
	if err != nil || !got {
		t.Fatalf("sg boundary got (%v, %v), want (true, nil)", got, err)
	}
	over, err := IsSimplifiedTaxInvoiceEligible(10001, "nl")
	if err != nil || over {
		t.Fatalf("nl over-boundary got (%v, %v), want (false, nil)", over, err)
	}
}

func TestZeroTotalIsEligibleWhenRuleExists(t *testing.T) {
	got, err := IsSimplifiedTaxInvoiceEligible(0, "gb")
	if err != nil || !got {
		t.Fatalf("zero gb got (%v, %v), want (true, nil)", got, err)
	}
}

func TestNormalizesCountryWhitespaceAndCase(t *testing.T) {
	got, err := IsSimplifiedTaxInvoiceEligible(10000, "  SG  ")
	if err != nil || !got {
		t.Fatalf("padded SG got (%v, %v), want (true, nil)", got, err)
	}
}

func TestNegativeTotalReturnsError(t *testing.T) {
	_, err := IsSimplifiedTaxInvoiceEligible(-1, "sg")
	if !errors.Is(err, ErrNegativeTotal) {
		t.Fatalf("got %v, want ErrNegativeTotal", err)
	}
}

func TestEmptyAndInvalidCountryReturnError(t *testing.T) {
	for _, bad := range []string{"", "   ", "au"} {
		_, err := IsSimplifiedTaxInvoiceEligible(1000, bad)
		if !errors.Is(err, ErrUnsupportedCountry) {
			t.Fatalf("country %q: got %v, want ErrUnsupportedCountry", bad, err)
		}
	}
}

func TestMaxInt64LimitNeverOverflows(t *testing.T) {
	got, err := IsSimplifiedTaxInvoiceEligible(math.MaxInt64, "sg")
	if err != nil || got {
		t.Fatalf("MaxInt64 sg got (%v, %v), want (false, nil)", got, err)
	}
}
