import QRCode from "qrcode";
import { describe, expect, it } from "vitest";

import { qrPath, qrText } from "./qr";

describe("qrPath", () => {
  it("draws every dark module, merged into runs, inside 100×100", () => {
    const { d, modules } = qrPath("https://controlp.io");
    const qr = QRCode.create("https://controlp.io", { errorCorrectionLevel: "M" });
    expect(modules).toBe(qr.modules.size);
    let dark = 0;
    for (let y = 0; y < modules; y++) for (let x = 0; x < modules; x++) if (qr.modules.get(y, x)) dark++;
    // Sum of run widths (in modules) equals the dark module count.
    const unit = 100 / modules;
    const widths = [...d.matchAll(/M[\d.]+ [\d.]+h([\d.]+)/g)].map((m) => Math.round(Number(m[1]) / unit));
    expect(widths.reduce((a, b) => a + b, 0)).toBe(dark);
    const nums = [...d.matchAll(/M([\d.]+) ([\d.]+)/g)].flatMap((m) => [Number(m[1]), Number(m[2])]);
    expect(Math.max(...nums)).toBeLessThan(100);
  });
});

describe("qrText", () => {
  it("builds each preset", () => {
    expect(qrText("url", { url: "controlp.io/shop" })).toEqual({ text: "https://controlp.io/shop" });
    expect(qrText("url", { url: "javascript:alert(1)" })).toHaveProperty("error");
    expect(qrText("phone", { phone: "(480) 555-0142" })).toEqual({ text: "tel:4805550142" });
    expect(qrText("email", { email: "hi@example.com", subject: "Quote please" })).toEqual({ text: "mailto:hi@example.com?subject=Quote%20please" });
    expect(qrText("wifi", { ssid: "Cafe;Guest", password: "beans" })).toEqual({ text: "WIFI:T:WPA;S:Cafe\\;Guest;P:beans;;" });
    expect(qrText("wifi", { ssid: "Open" })).toEqual({ text: "WIFI:T:nopass;S:Open;;" });
    expect(qrText("text", { text: "  hello " })).toEqual({ text: "hello" });
    expect(qrText("text", {})).toHaveProperty("error");
    expect(qrText("nope", {})).toHaveProperty("error");
  });
});
