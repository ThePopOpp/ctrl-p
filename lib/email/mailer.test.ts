import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const smtpSend = vi.fn();
vi.mock("nodemailer", () => ({
  default: { createTransport: vi.fn(() => ({ sendMail: smtpSend })) },
}));

import { isEmailConfigured, mailFrom, mailReplyTo, sendEmail } from "./mailer";

const KEYS = [
  "RESEND_API_KEY",
  "RESEND_FROM_EMAIL",
  "RESEND_REPLY_TO",
  "EMAIL_FROM",
  "EMAIL_REPLY_TO",
  "SMTP_FROM",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_PASSWORD",
  "SMTP_SECURE",
];
const saved: Record<string, string | undefined> = {};

function setEnv(values: Record<string, string>) {
  for (const key of KEYS) delete process.env[key];
  Object.assign(process.env, values);
}

const fetchMock = vi.fn();

beforeEach(() => {
  for (const key of KEYS) saved[key] = process.env[key];
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  smtpSend.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const RESEND = { RESEND_API_KEY: "re_test", RESEND_FROM_EMAIL: "hello@controlp.io", RESEND_REPLY_TO: "hello@controlp.io" };
const SMTP = { SMTP_HOST: "smtp.example.com", SMTP_PORT: "465", SMTP_USER: "user", SMTP_PASSWORD: "pw" };

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("addresses", () => {
  it("prefers RESEND_* over EMAIL_*", () => {
    setEnv({ ...RESEND, EMAIL_FROM: "old@controlp.io", EMAIL_REPLY_TO: "old@controlp.io" });
    expect(mailFrom()).toBe("hello@controlp.io");
    expect(mailReplyTo()).toBe("hello@controlp.io");
  });

  it("adds a display name and quotes unsafe ones", () => {
    setEnv({ EMAIL_FROM: "ControlP <hello@controlp.io>" });
    expect(mailFrom("ControlP.io")).toBe("ControlP.io <hello@controlp.io>");
    expect(mailFrom("Smith, Jo via ControlP.io")).toBe('"Smith, Jo via ControlP.io" <hello@controlp.io>');
  });

  it("is configured with either Resend or SMTP", () => {
    setEnv({});
    expect(isEmailConfigured()).toBe(false);
    setEnv(RESEND);
    expect(isEmailConfigured()).toBe(true);
    setEnv(SMTP);
    expect(isEmailConfigured()).toBe(true);
  });
});

describe("sendEmail", () => {
  it("sends through the Resend API first", async () => {
    setEnv({ ...RESEND, ...SMTP });
    fetchMock.mockResolvedValue(jsonResponse(200, { id: "email_123" }));

    const result = await sendEmail({ to: "a@b.com, c@d.com", subject: "Hi", text: "Body" });

    expect(result).toEqual({ messageId: "email_123", provider: "resend" });
    expect(smtpSend).not.toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.Authorization).toBe("Bearer re_test");
    expect(JSON.parse(init.body)).toEqual({
      from: "hello@controlp.io",
      to: ["a@b.com", "c@d.com"],
      subject: "Hi",
      text: "Body",
      reply_to: "hello@controlp.io",
    });
  });

  it("falls back to SMTP when Resend is down", async () => {
    setEnv({ ...RESEND, ...SMTP });
    fetchMock.mockResolvedValue(jsonResponse(503, { message: "unavailable" }));
    smtpSend.mockResolvedValue({ messageId: "<smtp-1>" });

    const result = await sendEmail({ to: "a@b.com", subject: "Hi", html: "<p>Hi</p>" });

    expect(result).toEqual({ messageId: "<smtp-1>", provider: "smtp" });
    expect(smtpSend.mock.calls[0][0]).toMatchObject({ from: "hello@controlp.io", replyTo: "hello@controlp.io", to: ["a@b.com"], html: "<p>Hi</p>" });
  });

  it("falls back to SMTP when Resend can't be reached", async () => {
    setEnv({ ...RESEND, ...SMTP });
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    smtpSend.mockResolvedValue({ messageId: "<smtp-2>" });

    await expect(sendEmail({ to: "a@b.com", subject: "Hi", text: "x" })).resolves.toMatchObject({ provider: "smtp" });
  });

  it("does not resend over SMTP when Resend rejects the message itself", async () => {
    setEnv({ ...RESEND, ...SMTP });
    fetchMock.mockResolvedValue(jsonResponse(422, { message: "Invalid `to` field." }));

    await expect(sendEmail({ to: "bad", subject: "Hi", text: "x" })).rejects.toThrow("Invalid `to` field.");
    expect(smtpSend).not.toHaveBeenCalled();
  });

  it("uses SMTP alone when there is no Resend key", async () => {
    setEnv({ ...SMTP, EMAIL_FROM: "hello@controlp.io" });
    smtpSend.mockResolvedValue({ messageId: "<smtp-3>" });

    await expect(sendEmail({ to: "a@b.com", subject: "Hi", text: "x" })).resolves.toMatchObject({ provider: "smtp" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws when nothing is configured", async () => {
    setEnv({});
    await expect(sendEmail({ to: "a@b.com", subject: "Hi", text: "x" })).rejects.toThrow(/RESEND_API_KEY/);
  });
});
