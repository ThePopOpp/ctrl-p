// Regenerates lib/designer/design-assets.ts from the designer's fonts.js, shapes.js
// and iconTypes (public/designer.html). Run: node scripts/gen-design-assets.cjs
const fs=require("fs"),vm=require("vm");
const win={};vm.runInNewContext(fs.readFileSync("public/designer/js/fonts.js","utf8"),{window:win});
vm.runInNewContext(fs.readFileSync("public/designer/js/shapes.js","utf8"),{window:win});
const html=fs.readFileSync("public/designer.html","utf8");
const start=html.indexOf("const iconTypes = [");const block=html.slice(start,html.indexOf("];",start));
const icons=[...block.matchAll(/\['([a-z0-9-]+)','([^']*)','([^']*)'\]/g)].map(m=>[m[1],m[3]]);
const keysOnly=[...block.matchAll(/\['([a-z0-9-]+)','/g)].map(m=>m[1]);
if(icons.length!==keysOnly.length) throw new Error("icon parse mismatch "+icons.length+" "+keysOnly.length);
const L=[];
L.push("// Names and drawings the designer (public/designer.html) uses, for the server:");
L.push("// AI prompts and validators (design-elements.ts) and server-rendered previews");
L.push("// (design-preview.ts). Kept in step with public/designer/js/fonts.js,");
L.push("// public/designer/js/shapes.js and the designer's iconTypes by");
L.push("// design-assets.test.ts. Regenerate: node scripts/gen-design-assets.cjs.");
L.push("");
L.push("/** Google Font family → the weights it ships. */");
L.push("export const DESIGN_FONTS: Record<string, readonly number[]> = {");
const groups={};
for(const [g,list] of Object.entries(win.DN_FONT_GROUPS))for(const [n,w] of list){L.push(`  ${JSON.stringify(n)}: [${w.join(", ")}],`);groups[n]=g;}
L.push("};");L.push("");
L.push("/** Google Font family → its group in the designer's font browser. */");
L.push("export const FONT_GROUPS: Record<string, string> = {");
for(const [n,g] of Object.entries(groups))L.push(`  ${JSON.stringify(n)}: ${JSON.stringify(g)},`);
L.push("};");L.push("");
L.push("/** System fonts the designer also offers (no download). */");
L.push(`export const SYSTEM_FONTS: readonly string[] = ${JSON.stringify(win.DN_SYSTEM_FONTS).replace(/,/g,", ")};`);L.push("");
L.push("/** Named shapes (path.shape): an SVG path in a 100×100 box. */");
L.push("export const SHAPES: Record<string, { d: string; evenodd?: boolean }> = {");
for(const [k,v] of Object.entries(win.DN_SHAPES))L.push(`  ${k}: ${JSON.stringify(v.evenodd?{d:v.d,evenodd:true}:{d:v.d})},`);
L.push("};");L.push("export const SHAPE_KEYS: readonly string[] = Object.keys(SHAPES);");L.push("");
L.push("/** Icons (icon.key): a 24×24 line-icon path. */");
L.push("export const ICONS: Record<string, string> = {");
for(const [k,d] of icons)L.push(`  ${JSON.stringify(k)}: ${JSON.stringify(d)},`);
L.push("};");L.push("export const ICON_KEYS: readonly string[] = Object.keys(ICONS);");L.push("");
fs.writeFileSync("lib/designer/design-assets.ts",L.join("\n"));
console.log(Object.keys(groups).length,"fonts",Object.keys(win.DN_SHAPES).length,"shapes",icons.length,"icons");
