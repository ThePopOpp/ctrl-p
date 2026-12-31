import { describe, expect, it } from "vitest";

import { applicationPatch, DEFAULT_SCHEDULE, normalizeSchedule, normalizeUrl, parseApplication } from "./application";

const good = {
  name: "  Jane   Smith ",
  title: "Senior Designer",
  bio: "I design signs, banners and vehicle graphics for local businesses, with ten years of print production experience.",
  specialties: ["Banners", "Signs", "Banners", " "],
  portfolio_url: "behance.net/jane",
  hourly_rate: "85",
  application_note: "",
  weekly_schedule: DEFAULT_SCHEDULE,
};

describe("parseApplication", () => {
  it("cleans a valid application", () => {
    const r = parseApplication(good);
    expect("value" in r).toBe(true);
    if (!("value" in r)) return;
    expect(r.value.name).toBe("Jane Smith");
    expect(r.value.specialties).toEqual(["Banners", "Signs"]);
    expect(r.value.portfolio_url).toBe("https://behance.net/jane");
    expect(r.value.hourly_rate).toBe(85);
    expect(r.value.application_note).toBeNull();
  });

  it.each([
    [{ name: "J" }, /name/],
    [{ bio: "Too short." }, /at least/],
    [{ specialties: [] }, /specialty/],
    [{ hourly_rate: 5 }, /hourly rate/],
    [{ hourly_rate: "abc" }, /hourly rate/],
    [{ portfolio_url: "javascript:alert(1)" }, /portfolio/],
    [{ weekly_schedule: { ...DEFAULT_SCHEDULE, mon: { enabled: true, start: "17:00", end: "09:00" } } }, /availability/],
    [{ weekly_schedule: Object.fromEntries(Object.entries(DEFAULT_SCHEDULE).map(([k, d]) => [k, { ...d, enabled: false }])) }, /at least one day/],
  ])("rejects %o", (patch, message) => {
    const r = parseApplication({ ...good, ...patch });
    expect("error" in r && r.error).toMatch(message);
  });
});

describe("normalizeUrl", () => {
  it("accepts http(s) links and adds https", () => {
    expect(normalizeUrl("dribbble.com/x")).toBe("https://dribbble.com/x");
    expect(normalizeUrl("http://example.com")).toBe("http://example.com/");
  });
  it("refuses other schemes and junk", () => {
    expect(normalizeUrl("ftp://example.com")).toBeNull();
    expect(normalizeUrl("not a url")).toBeNull();
    expect(normalizeUrl("")).toBeNull();
  });
});

describe("normalizeSchedule", () => {
  it("fills missing days as unavailable and rejects bad times", () => {
    const s = normalizeSchedule({ mon: { enabled: true, start: "08:00", end: "12:00" } });
    expect(s?.mon).toEqual({ enabled: true, start: "08:00", end: "12:00" });
    expect(s?.sun.enabled).toBe(false);
    expect(normalizeSchedule({ mon: { enabled: true, start: "8am", end: "12:00" } })).toBeNull();
  });
});

describe("applicationPatch", () => {
  const r = parseApplication(good);
  if (!("value" in r)) throw new Error("fixture invalid");
  it("keeps a new or pending application hidden and pending", () => {
    for (const status of [null, "pending", "rejected"] as const) {
      const p = applicationPatch(r.value, status);
      expect(p).toMatchObject({ application_status: "pending", is_active: false, hourly_rate: 85 });
    }
  });
  it("lets an approved designer edit the profile but not the rate, status or visibility", () => {
    const p = applicationPatch(r.value, "approved");
    expect(p).not.toHaveProperty("hourly_rate");
    expect(p).not.toHaveProperty("application_status");
    expect(p).not.toHaveProperty("is_active");
  });
});
