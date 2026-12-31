import { describe, expect, it } from "vitest";

import { cleanProspect, mapHeader, normalizeWebsite, opportunityFromProspect, parseCsv, prospectFromPlace, prospectKey, prospectsFromCsv, type Prospect } from "@/lib/admin/prospects/prospects";

describe("prospects", () => {
  it("cleans input and normalizes website and email", () => {
    expect(cleanProspect({ business_name: "  " })).toBeNull();
    expect(cleanProspect({ name: "Joe's Tacos", email: "BAD", website: "joestacos.com", rating: "4.67", review_count: "12.2", lat: "" })).toMatchObject({
      business_name: "Joe's Tacos", email: null, website: "https://joestacos.com", rating: 4.7, review_count: 12, lat: null,
    });
    expect(normalizeWebsite("localhost")).toBeNull();
    expect(normalizeWebsite("http://x.co/path/")).toBe("http://x.co/path");
  });

  it("builds dedupe keys", () => {
    expect(prospectKey({ business_name: "A", place_id: "p1" })).toBe("place:p1");
    expect(prospectKey({ business_name: "A", email: "Hi@X.com" })).toBe("email:hi@x.com");
    expect(prospectKey({ business_name: "Joe's Tacos!", city: " Mesa " })).toBe("name:joestacos|mesa");
  });

  it("parses CSV with quotes, escaped quotes, CRLF and a BOM", () => {
    const text = "\uFEFFName,Notes\r\n\"Acme, Inc\",\"Said \"\"call back\"\"\"\r\nBeta,\"multi\nline\"\r\n,\r\n";
    expect(parseCsv(text)).toEqual([["Name", "Notes"], ["Acme, Inc", 'Said "call back"'], ["Beta", "multi\nline"]]);
  });

  it("maps headers and imports rows, skipping blanks and duplicates", () => {
    expect(mapHeader("Company Name")).toBe("business_name");
    expect(mapHeader("E-mail")).toBe("email");
    expect(mapHeader("Favorite color")).toBeNull();
    const csv = "Company,Email,City,Zip Code,Favorite color\nAcme,a@acme.com,Mesa,85201,blue\nAcme again,A@acme.com,Mesa,,\n,x@y.com,,,\nBeta,,Tempe,,\n";
    const result = prospectsFromCsv(csv);
    expect(result.prospects.map((prospect) => prospect.business_name)).toEqual(["Acme", "Beta"]);
    expect(result.prospects[0]).toMatchObject({ email: "a@acme.com", city: "Mesa", zip: "85201", source: "import" });
    expect(result.skipped).toBe(2);
    expect(result.columns).toEqual(["business_name", "email", "city", "zip"]);
  });

  it("turns a Places result into a prospect and drops closed businesses", () => {
    const place = {
      id: "ChIJ123", displayName: { text: "Sunrise Dental" }, formattedAddress: "100 Main St, Mesa, AZ 85201, USA",
      addressComponents: [
        { longText: "100", types: ["street_number"] }, { longText: "Main Street", types: ["route"] },
        { longText: "Mesa", types: ["locality"] }, { longText: "Arizona", shortText: "AZ", types: ["administrative_area_level_1"] },
        { longText: "85201", types: ["postal_code"] },
      ],
      location: { latitude: 33.4, longitude: -111.8 }, nationalPhoneNumber: "(480) 555-0100", websiteUri: "https://sunrise.example",
      rating: 4.8, userRatingCount: 210, primaryTypeDisplayName: { text: "Dentist" }, businessStatus: "OPERATIONAL",
    };
    expect(prospectFromPlace(place)).toMatchObject({
      business_name: "Sunrise Dental", address: "100 Main Street", city: "Mesa", state: "AZ", zip: "85201", lat: 33.4, lng: -111.8,
      place_id: "ChIJ123", rating: 4.8, review_count: 210, category: "Dentist", source: "google_places",
    });
    expect(prospectFromPlace({ ...place, businessStatus: "CLOSED_PERMANENTLY" })).toBeNull();
  });

  it("builds the pipeline opportunity", () => {
    const prospect = { business_name: "Sunrise Dental", category: "Dentist", contact_name: "Dr. Lee", email: "lee@sunrise.example", phone: "480", website: "https://sunrise.example", address: "100 Main", city: "Mesa", state: "AZ", zip: "85201", notes: "Needs signage", source: "google_places" } as Prospect;
    expect(opportunityFromProspect(prospect)).toEqual({
      name: "Sunrise Dental (Dentist)", company: "Sunrise Dental", contact_name: "Dr. Lee", contact_email: "lee@sunrise.example", contact_phone: "480",
      source: "Prospect (Google Places)", description: "Needs signage\nWebsite: https://sunrise.example\nAddress: 100 Main, Mesa, AZ, 85201\nCategory: Dentist",
    });
  });
});
