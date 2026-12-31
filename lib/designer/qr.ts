import QRCode from "qrcode";

// QR codes for the designer's QR Code tool (public/designer.html), as one SVG
// path drawn in a 100×100 box (the designer's element format for paths), so a
// QR code is a crisp vector layer that prints at any size. Horizontal runs of
// dark modules are merged into one rectangle each to keep the path short.

export const QR_MAX_TEXT = 600;
export type QrLevel = "L" | "M" | "Q" | "H";

export type QrPath = { d: string; modules: number };

const fmt = (n: number) => String(Math.round(n * 1000) / 1000);

export function qrPath(text: string, level: QrLevel = "M"): QrPath {
  const qr = QRCode.create(text, { errorCorrectionLevel: level });
  const n = qr.modules.size;
  const unit = 100 / n;
  const parts: string[] = [];
  for (let y = 0; y < n; y++) {
    let x = 0;
    while (x < n) {
      if (!qr.modules.get(y, x)) {
        x++;
        continue;
      }
      const start = x;
      while (x < n && qr.modules.get(y, x)) x++;
      parts.push(`M${fmt(start * unit)} ${fmt(y * unit)}h${fmt((x - start) * unit)}v${fmt(unit)}h${fmt(-(x - start) * unit)}z`);
    }
  }
  return { d: parts.join(""), modules: n };
}

/** The text to encode for the tool's presets, or an error message. */
export function qrText(kind: string, fields: Record<string, unknown>): { text: string } | { error: string } {
  const f = (k: string, max = 200) => (typeof fields[k] === "string" ? (fields[k] as string).trim().slice(0, max) : "");
  let text = "";
  switch (kind) {
    case "url": {
      let url = f("url", QR_MAX_TEXT);
      if (!url) return { error: "Enter a web address." };
      if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
      try {
        const u = new URL(url);
        if (!/^https?:$/.test(u.protocol)) return { error: "Use a web address that starts with http:// or https://." };
      } catch {
        return { error: "That web address doesn't look right." };
      }
      text = url;
      break;
    }
    case "phone": {
      const phone = f("phone", 40).replace(/[^\d+]/g, "");
      if (phone.replace(/\D/g, "").length < 7) return { error: "Enter a phone number." };
      text = `tel:${phone}`;
      break;
    }
    case "email": {
      const email = f("email", 200);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter an email address." };
      const subject = f("subject", 120);
      text = `mailto:${email}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`;
      break;
    }
    case "wifi": {
      const ssid = f("ssid", 64);
      if (!ssid) return { error: "Enter the Wi-Fi network name." };
      const esc = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");
      const password = f("password", 64);
      text = `WIFI:T:${password ? "WPA" : "nopass"};S:${esc(ssid)};${password ? `P:${esc(password)};` : ""};`;
      break;
    }
    case "text": {
      text = f("text", QR_MAX_TEXT);
      if (!text) return { error: "Enter the text to encode." };
      break;
    }
    default:
      return { error: "Choose what the QR code should open." };
  }
  return { text };
}
