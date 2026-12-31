import { describe, expect, it } from "vitest";

import { roomLayer, roomWallCorners, WALL_ROOMS } from "@/lib/wall-studio/rooms";
import { tileSrc } from "@/lib/wall-studio/tiles";

describe("WALL_ROOMS", () => {
  it("has unique ids and suggestions", () => {
    expect(new Set(WALL_ROOMS.map((r) => r.id)).size).toBe(WALL_ROOMS.length);
    expect(WALL_ROOMS.every((r) => r.suggest)).toBe(true);
  });

  it("keeps each wall inside the photo with its real size roughly matching its shape", () => {
    for (const r of WALL_ROOMS) {
      const { left, top, right, bottom } = r.wall;
      expect(left + right).toBeLessThan(100);
      expect(top + bottom).toBeLessThan(100);
      // 16:9 photo, wall faces the camera square-on: px aspect ≈ feet aspect.
      const pxAspect = ((100 - left - right) / (100 - top - bottom)) * (16 / 9);
      expect(Math.abs(pxAspect / (r.feet.w / r.feet.h) - 1)).toBeLessThan(0.1);
    }
  });
});

describe("roomWallCorners", () => {
  it("returns TL, TR, BL, BR as photo fractions", () => {
    const living = WALL_ROOMS[0];
    const [tl, tr, bl, br] = roomWallCorners(living);
    expect(tl).toEqual({ x: living.wall.left / 100, y: living.wall.top / 100 });
    expect(tr.x).toBe(1); // the living-room wall runs off the right edge
    expect(bl.y).toBeCloseTo(1 - living.wall.bottom / 100);
    expect(br).toEqual({ x: tr.x, y: bl.y });
  });
});

describe("roomLayer", () => {
  it("offers the 960 and 1920 files", () => {
    expect(roomLayer(WALL_ROOMS[1], "top")).toEqual({
      src: "/home-v2/wall-scene/scene-2/room-top.webp",
      srcSet: "/home-v2/wall-scene/scene-2/room-top-960.webp 960w, /home-v2/wall-scene/scene-2/room-top.webp 1920w",
    });
  });
});

describe("tileSrc", () => {
  it("prefers the Storage image, then the inline SVG", () => {
    expect(tileSrc({ tile_url: "https://x/y.webp", tile_svg: "<svg/>" })).toBe("https://x/y.webp");
    expect(tileSrc({ tile_url: null, tile_svg: "<svg/>" })).toMatch(/^data:image\/svg\+xml;utf8,/);
    expect(tileSrc({ tile_url: null, tile_svg: null })).toBe("");
  });
});
