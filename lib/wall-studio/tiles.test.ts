import { describe, expect, it } from "vitest";

// @ts-expect-error -- untyped script module
import { DESIGNS, panelMigrationSql, PANEL_NEW_SLUGS, updateSvgSql } from "../../scripts/wall-studio/designs.mjs";
import { SURFACE_W } from "@/lib/wall-studio/constants";
import { drawnTilePx, REAL_SIZE_SCALE, tileInches } from "@/lib/wall-studio/tiles";
import { DEFAULT_ADJUST } from "@/lib/wall-studio/walls";

type Design = { slug: string; svg: string };

describe("real-world tile size", () => {
  it("reads data-tile-in from the svg root only", () => {
    expect(tileInches('<svg xmlns="http://www.w3.org/2000/svg" width="240" data-tile-in="24"><rect/></svg>')).toBe(24);
    expect(tileInches('<svg width="240"><g data-tile-in="24"/></svg>')).toBeNull();
    expect(tileInches('<svg data-tile-in="0"></svg>')).toBeNull();
    expect(tileInches(null)).toBeNull();
  });

  it("draws sized tiles true to the wall's width; the default scale is true size", () => {
    expect(DEFAULT_ADJUST.scale).toBe(REAL_SIZE_SCALE);
    // 24 in tile on a 20 ft wall = a tenth of the surface.
    expect(drawnTilePx(REAL_SIZE_SCALE, 24, 20, SURFACE_W)).toBeCloseTo(SURFACE_W / 10);
    // Same slats on a wall twice as wide take half the surface pixels.
    expect(drawnTilePx(REAL_SIZE_SCALE, 24, 40, SURFACE_W)).toBeCloseTo(SURFACE_W / 20);
    // The slider multiplies.
    expect(drawnTilePx(REAL_SIZE_SCALE * 2, 24, 20, SURFACE_W)).toBeCloseTo(SURFACE_W / 5);
    // Unsized designs keep the plain pixel size.
    expect(drawnTilePx(300, null, 20, SURFACE_W)).toBe(300);
  });

  it("slat, fluted and tambour panels are tagged at true size", () => {
    const panels = (DESIGNS as Design[]).filter((d) => /^wp-(slat|fluted|tambour)/.test(d.slug));
    expect(panels.length).toBe(14);
    for (const d of panels) expect(tileInches(d.svg)).toBe(24);
    // Acoustic slats: 15 per 24 in, about 1.6 in apart like real 27 mm / 13 mm panels.
    const oak = panels.find((d) => d.slug === "wp-slat-oak")!;
    // Each face is drawn twice: plain, then under the grain filter.
    expect(oak.svg.match(/fill="url\(#w\)"/g)?.length).toBe(30);
  });

  it("the panel migration redraws 8 designs and adds Shou Sugi Ban and colour-match slats", () => {
    const sql: string = panelMigrationSql({ active: true });
    expect(sql.match(/^update /gm)?.length).toBe(8);
    for (const slug of PANEL_NEW_SLUGS as string[]) expect(sql).toContain(`('${slug}',`);
    expect(sql).toContain("on conflict (slug) do nothing");
    expect(panelMigrationSql({ active: false })).toMatch(/, false, now\(\)/);
  });

  it("writes tile_svg updates for named slugs only", () => {
    const sql: string = updateSvgSql(["wp-slat-oak"]);
    expect(sql.match(/^update /gm)?.length).toBe(1);
    expect(sql).toContain("where slug = 'wp-slat-oak'");
    expect(() => updateSvgSql(["nope"])).toThrow(/Unknown/);
  });
});
