import { beforeEach, describe, expect, it, vi } from "vitest";

// No live AI calls: the Gemini helpers, the catalog and the integration lookup are mocked.
class GeminiImageError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.status = ({ not_configured: 501, blocked: 422, empty: 502, timeout: 504, failed: 502 } as Record<string, number>)[code];
  }
}
const generateText = vi.fn();
const generateImage = vi.fn();
const getIntegrationValue = vi.fn();
vi.mock("@/lib/ai/gemini-image", () => ({ GeminiImageError, generateImage: (...a: unknown[]) => generateImage(...a) }));
vi.mock("@/lib/ai/gemini-text", () => ({ generateText: (...a: unknown[]) => generateText(...a) }));
vi.mock("@/lib/integrations/runtime", () => ({ getIntegrationValue: (...a: unknown[]) => getIntegrationValue(...a) }));
vi.mock("@/lib/wall-studio/server", () => ({
  loadStudioCatalog: async () => ({
    products: [
      { id: "id-palm", slug: "palm-verde", name: "Palm Verde", category: "wallpaper", accent_hex: "#2f6b4f" },
      { id: "id-navy", slug: "navy-gold", name: "Navy Gold", category: "wall_wrap", accent_hex: "#1e2a4a" },
    ],
    rules: {},
  }),
}));

// Keep the rate limiter in memory (never the database) in tests.
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");

const { GET, POST } = await import("./route");

const PHOTO = "data:image/jpeg;base64," + Buffer.from("fake-jpeg").toString("base64");
let ip = 0;
function post(body: unknown, address = `10.0.0.${++ip}`) {
  return new Request("http://localhost/api/wall-studio/ai", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": address },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  generateText.mockReset();
  generateImage.mockReset();
  getIntegrationValue.mockReset();
});

describe("GET /api/wall-studio/ai", () => {
  it("says whether AI is switched on, without the key", async () => {
    getIntegrationValue.mockResolvedValue("secret-key");
    const res = await GET();
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ configured: true });
    expect(text).not.toContain("secret-key");
    getIntegrationValue.mockResolvedValue(undefined);
    expect(await (await GET()).json()).toEqual({ configured: false });
  });
});

describe("POST /api/wall-studio/ai", () => {
  it("rejects unknown tools and missing photos before calling the AI", async () => {
    expect((await POST(post({ mode: "nope" }))).status).toBe(400);
    expect((await POST(post({ mode: "find-wall" }))).status).toBe(400);
    expect((await POST(post({ mode: "find-wall", photo: "data:image/gif;base64,AAAA" }))).status).toBe(400);
    expect((await POST(post({ mode: "pattern", prompt: "x" }))).status).toBe(400);
    expect(generateText).not.toHaveBeenCalled();
  });

  it("finds the wall and returns validated corners", async () => {
    generateText.mockResolvedValue(
      JSON.stringify({
        wall: { corners: [[0.1, 0.1], [0.9, 0.12], [0.9, 0.88], [0.1, 0.9]] },
        openings: [{ kind: "window", corners: [[0.3, 0.3], [0.5, 0.3], [0.5, 0.5], [0.3, 0.5]] }],
        confidence: 0.7,
      }),
    );
    const res = await POST(post({ mode: "find-wall", photo: PHOTO }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.wall).toHaveLength(4);
    expect(data.wall[0]).toEqual({ x: 0.1, y: 0.1 });
    expect(data.cutouts).toHaveLength(1);
    expect(data.kinds).toEqual(["window"]);
    const call = generateText.mock.calls[0][0];
    expect(call.json).toBe(true);
    expect(call.media[0].mimeType).toBe("image/jpeg");
  });

  it("refuses an answer it can't trust", async () => {
    generateText.mockResolvedValue('{"wall": {"corners": [[0.1, 0.1], [0.2, 0.1]]}}');
    const res = await POST(post({ mode: "find-wall", photo: PHOTO }));
    expect(res.status).toBe(422);
    expect((await res.json()).code).toBe("unusable");
  });

  it("explains kindly when AI isn't configured", async () => {
    generateText.mockRejectedValue(new GeminiImageError("not_configured", "GEMINI_API_KEY is missing"));
    const res = await POST(post({ mode: "find-wall", photo: PHOTO }));
    expect(res.status).toBe(501);
    const data = await res.json();
    expect(data.code).toBe("not_configured");
    expect(data.error).toMatch(/aren't switched on/);
    expect(data.error).not.toMatch(/GEMINI/);
  });

  it("suggests only catalog designs, with their ids", async () => {
    generateText.mockResolvedValue(
      JSON.stringify({ room: "Cosy den", suggestions: [{ slug: "navy-gold", reason: "Matches the navy rug." }, { slug: "made-up", reason: "?" }] }),
    );
    const res = await POST(post({ mode: "suggest", photo: PHOTO, note: "calm please" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      room: "Cosy den",
      suggestions: [{ id: "id-navy", slug: "navy-gold", name: "Navy Gold", reason: "Matches the navy rug." }],
    });
    expect(generateText.mock.calls[0][0].prompt).toContain("palm-verde | Palm Verde");
    expect(generateText.mock.calls[0][0].prompt).toContain("calm please");
  });

  it("makes a pattern with the image model (room photo only when asked)", async () => {
    generateImage.mockResolvedValue({ mimeType: "image/png", data: "QUJD", model: "m" });
    const res = await POST(post({ mode: "pattern", prompt: "blue terrazzo", photo: PHOTO, use_room_colours: false }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ image: "data:image/png;base64,QUJD", prompt: "blue terrazzo" });
    expect(generateImage.mock.calls[0][0]).toMatchObject({ aspectRatio: "1:1", images: [] });
    await POST(post({ mode: "pattern", prompt: "blue terrazzo", photo: PHOTO, use_room_colours: true }));
    expect(generateImage.mock.calls[1][0].images).toHaveLength(1);
  });

  it("limits the costly pattern tool to 3 per address per hour", async () => {
    generateImage.mockResolvedValue({ mimeType: "image/png", data: "QUJD", model: "m" });
    const address = "203.0.113.9";
    for (let i = 0; i < 3; i++) expect((await POST(post({ mode: "pattern", prompt: "stripes" }, address))).status).toBe(200);
    const res = await POST(post({ mode: "pattern", prompt: "stripes" }, address));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBeTruthy();
    expect(generateImage).toHaveBeenCalledTimes(3);
  });

  it("limits the photo tools per address", async () => {
    generateText.mockResolvedValue('{"wall": {"corners": [[0.1,0.1],[0.9,0.1],[0.9,0.9],[0.1,0.9]]}}');
    const address = "203.0.113.10";
    let last = 200;
    for (let i = 0; i < 13; i++) last = (await POST(post({ mode: "find-wall", photo: PHOTO }, address))).status;
    expect(last).toBe(429);
    expect(generateText).toHaveBeenCalledTimes(12);
  });
});
