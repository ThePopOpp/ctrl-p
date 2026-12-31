// Fonts and ready-made text styles for the product designer (public/designer.html).
// Every family here is a Google Font (checked to exist with these weights);
// the designer loads a family's stylesheet the first time a layer uses it.
// Weights are the ones each family actually ships: asking Google for a weight
// a family lacks fails the whole stylesheet.

window.DN_FONT_GROUPS = {
  "Sans serif": [
    ["Inter", [300, 400, 500, 600, 700, 800, 900]],
    ["Montserrat", [300, 400, 500, 600, 700, 800, 900]],
    ["Poppins", [300, 400, 500, 600, 700, 800, 900]],
    ["Roboto", [300, 400, 500, 700, 900]],
    ["Open Sans", [300, 400, 500, 600, 700, 800]],
    ["Lato", [300, 400, 700, 900]],
    ["Raleway", [300, 400, 500, 600, 700, 800, 900]],
    ["Work Sans", [300, 400, 500, 600, 700, 800, 900]],
    ["Nunito", [300, 400, 600, 700, 800, 900]],
    ["DM Sans", [400, 500, 700]],
    ["Outfit", [300, 400, 500, 600, 700, 800, 900]],
    ["Archivo", [400, 500, 600, 700, 800, 900]],
    ["Barlow", [300, 400, 500, 600, 700, 800, 900]],
    ["Josefin Sans", [300, 400, 600, 700]],
    ["Quicksand", [300, 400, 500, 600, 700]],
    ["Geist", [400, 500, 600, 700, 800]],
  ],
  "Serif": [
    ["Playfair Display", [400, 500, 600, 700, 800, 900]],
    ["Merriweather", [300, 400, 700, 900]],
    ["Lora", [400, 500, 600, 700]],
    ["Libre Baskerville", [400, 700]],
    ["Cormorant Garamond", [300, 400, 500, 600, 700]],
    ["EB Garamond", [400, 500, 600, 700, 800]],
    ["DM Serif Display", [400]],
    ["Crimson Text", [400, 600, 700]],
    ["Cinzel", [400, 500, 600, 700, 800, 900]],
    ["Prata", [400]],
    ["Bodoni Moda", [400, 500, 600, 700, 800, 900]],
  ],
  "Slab": [
    ["Roboto Slab", [300, 400, 500, 600, 700, 800, 900]],
    ["Arvo", [400, 700]],
    ["Zilla Slab", [300, 400, 500, 600, 700]],
    ["Bitter", [300, 400, 500, 600, 700, 800, 900]],
    ["Alfa Slab One", [400]],
  ],
  "Bold display": [
    ["Anton", [400]],
    ["Bebas Neue", [400]],
    ["Oswald", [300, 400, 500, 600, 700]],
    ["Archivo Black", [400]],
    ["Bungee", [400]],
    ["Righteous", [400]],
    ["Fredoka", [300, 400, 500, 600, 700]],
    ["Lilita One", [400]],
    ["Passion One", [400, 700, 900]],
    ["Titan One", [400]],
    ["Luckiest Guy", [400]],
    ["Russo One", [400]],
    ["Teko", [300, 400, 500, 600, 700]],
    ["Big Shoulders Display", [300, 400, 500, 600, 700, 800, 900]],
  ],
  "Script": [
    ["Pacifico", [400]],
    ["Great Vibes", [400]],
    ["Dancing Script", [400, 500, 600, 700]],
    ["Lobster", [400]],
    ["Sacramento", [400]],
    ["Satisfy", [400]],
    ["Allura", [400]],
    ["Parisienne", [400]],
    ["Yellowtail", [400]],
    ["Kaushan Script", [400]],
    ["Alex Brush", [400]],
    ["Pinyon Script", [400]],
    ["Cookie", [400]],
  ],
  "Handwritten": [
    ["Caveat", [400, 500, 600, 700]],
    ["Permanent Marker", [400]],
    ["Shadows Into Light", [400]],
    ["Indie Flower", [400]],
    ["Amatic SC", [400, 700]],
    ["Patrick Hand", [400]],
    ["Rock Salt", [400]],
    ["Gochi Hand", [400]],
    ["Kalam", [300, 400, 700]],
  ],
  "Retro & vintage": [
    ["Monoton", [400]],
    ["Shrikhand", [400]],
    ["Abril Fatface", [400]],
    ["Bowlby One SC", [400]],
    ["Racing Sans One", [400]],
    ["Ultra", [400]],
    ["Limelight", [400]],
    ["Bungee Shade", [400]],
    ["Graduate", [400]],
    ["Chicle", [400]],
    ["Lobster Two", [400, 700]],
    ["Poiret One", [400]],
  ],
  "Futuristic": [
    ["Orbitron", [400, 500, 600, 700, 800, 900]],
    ["Audiowide", [400]],
    ["Exo 2", [300, 400, 500, 600, 700, 800, 900]],
    ["Michroma", [400]],
    ["Rajdhani", [300, 400, 500, 600, 700]],
    ["Oxanium", [300, 400, 500, 600, 700, 800]],
    ["Syncopate", [400, 700]],
    ["Turret Road", [300, 400, 500, 700, 800]],
    ["Major Mono Display", [400]],
  ],
  "Gothic & rock": [
    ["UnifrakturMaguntia", [400]],
    ["UnifrakturCook", [700]],
    ["Pirata One", [400]],
    ["Grenze Gotisch", [400, 500, 600, 700, 800, 900]],
    ["New Rocker", [400]],
    ["Metal Mania", [400]],
    ["Creepster", [400]],
    ["Nosifer", [400]],
    ["Butcherman", [400]],
  ],
  "Western": [
    ["Rye", [400]],
    ["Smokum", [400]],
    ["Sancreek", [400]],
    ["Ewert", [400]],
    ["Holtwood One SC", [400]],
    ["Diplomata SC", [400]],
  ],
  "Urban & street": [
    ["Bangers", [400]],
    ["Rubik Mono One", [400]],
    ["Sedgwick Ave Display", [400]],
    ["Rubik Wet Paint", [400]],
    ["Bungee Inline", [400]],
    ["Faster One", [400]],
    ["Rubik Glitch", [400]],
  ],
  "Stencil": [
    ["Black Ops One", [400]],
    ["Stardos Stencil", [400, 700]],
    ["Allerta Stencil", [400]],
    ["Saira Stencil One", [400]],
    ["Big Shoulders Stencil Display", [400, 700, 900]],
  ],
  "Monospace": [
    ["Space Mono", [400, 700]],
    ["JetBrains Mono", [300, 400, 500, 600, 700, 800]],
    ["Courier Prime", [400, 700]],
    ["IBM Plex Mono", [300, 400, 500, 600, 700]],
  ],
};

// Fonts every computer has (no download).
window.DN_SYSTEM_FONTS = ["Arial", "Georgia", "Times New Roman", "Courier New"];

// Text styles: font pairings added as editable text layers. Same element
// format as templates: xr/yr = centre as a fraction of the print area,
// sizer = font size as a fraction of its width, tracking = letter spacing in em.
window.DN_TEXT_STYLES = [
  { id: "bold-headline", name: "Bold headline", elements: [
    { type: "text", text: "BIG HEADLINE", xr: .5, yr: .44, sizer: .12, font: "Anton", color: "#18181b" },
    { type: "text", text: "Your supporting line goes here", xr: .5, yr: .58, sizer: .036, font: "Inter", weight: 500, color: "#52525b" } ] },
  { id: "elegant-serif", name: "Elegant serif", elements: [
    { type: "text", text: "Elegant Title", xr: .5, yr: .45, sizer: .09, font: "Playfair Display", weight: 700, italic: true, color: "#18181b" },
    { type: "text", text: "EST. 2026", xr: .5, yr: .58, sizer: .03, font: "Montserrat", weight: 500, tracking: .3, color: "#71717a" } ] },
  { id: "script-signature", name: "Script signature", elements: [
    { type: "text", text: "Signature", xr: .5, yr: .44, sizer: .12, font: "Great Vibes", color: "#18181b" },
    { type: "text", text: "SINCE 1998", xr: .5, yr: .6, sizer: .03, font: "Cinzel", weight: 600, tracking: .25, color: "#18181b" } ] },
  { id: "retro-arch", name: "Retro arch", elements: [
    { type: "text", text: "Retro Vibes", xr: .5, yr: .42, sizer: .1, font: "Shrikhand", color: "#e4572e", arch: "over", bend: 1.1, shadow: true, shadowColor: "#f2a541", shadowBlur: 0, shadowOffset: 3 },
    { type: "text", text: "GOOD TIMES ONLY", xr: .5, yr: .62, sizer: .045, font: "Bebas Neue", tracking: .12, color: "#2b2d42" } ] },
  { id: "varsity", name: "Varsity", elements: [
    { type: "text", text: "VARSITY", xr: .5, yr: .44, sizer: .12, font: "Graduate", color: "#b91c1c", outline: .08, outlineColor: "#fef3c7", arch: "over", bend: .8 },
    { type: "text", text: "EST. 2026", xr: .5, yr: .62, sizer: .045, font: "Graduate", color: "#1e3a8a" } ] },
  { id: "neon-glow", name: "Neon glow", elements: [
    { type: "text", text: "Neon Nights", xr: .5, yr: .46, sizer: .1, font: "Righteous", color: "#ff2bd6", shadow: true, shadowColor: "#ff2bd6", shadowBlur: 10, shadowOffset: 0 },
    { type: "text", text: "OPEN LATE", xr: .5, yr: .6, sizer: .04, font: "Orbitron", weight: 700, tracking: .3, color: "#22d3ee", shadow: true, shadowColor: "#22d3ee", shadowBlur: 8, shadowOffset: 0 } ] },
  { id: "modern-minimal", name: "Modern minimal", elements: [
    { type: "text", text: "MINIMAL", xr: .5, yr: .46, sizer: .07, font: "Montserrat", weight: 300, tracking: .45, color: "#18181b" },
    { type: "text", text: "Studio · Shop · Online", xr: .5, yr: .57, sizer: .03, font: "Inter", weight: 400, color: "#71717a" } ] },
  { id: "western", name: "Western", elements: [
    { type: "text", text: "WILD WEST", xr: .5, yr: .45, sizer: .1, font: "Rye", color: "#7c2d12" },
    { type: "text", text: "SALOON & GRILL", xr: .5, yr: .59, sizer: .05, font: "Smokum", tracking: .1, color: "#a16207" } ] },
  { id: "gothic", name: "Gothic blackletter", elements: [
    { type: "text", text: "Blackletter", xr: .5, yr: .45, sizer: .11, font: "UnifrakturMaguntia", color: "#18181b" },
    { type: "text", text: "TATTOO & ART CO.", xr: .5, yr: .6, sizer: .032, font: "Cinzel", weight: 700, tracking: .25, color: "#18181b" } ] },
  { id: "futuristic", name: "Futuristic", elements: [
    { type: "text", text: "FUTURE", xr: .5, yr: .45, sizer: .1, font: "Orbitron", weight: 800, tracking: .15, color: "#0f172a" },
    { type: "text", text: "NEXT GEN SYSTEMS", xr: .5, yr: .58, sizer: .036, font: "Rajdhani", weight: 600, tracking: .35, color: "#2563eb" } ] },
  { id: "street", name: "Street marker", elements: [
    { type: "text", text: "Street Style", xr: .5, yr: .45, sizer: .1, font: "Permanent Marker", color: "#18181b", rot: -4 },
    { type: "text", text: "URBAN CREW", xr: .5, yr: .6, sizer: .035, font: "Rubik Mono One", color: "#dc2626" } ] },
  { id: "handwritten", name: "Handwritten note", elements: [
    { type: "text", text: "made with love", xr: .5, yr: .48, sizer: .1, font: "Caveat", weight: 700, color: "#be185d" } ] },
  { id: "stencil", name: "Stencil", elements: [
    { type: "text", text: "OPERATION", xr: .5, yr: .45, sizer: .1, font: "Black Ops One", color: "#3f6212" },
    { type: "text", text: "TACTICAL GEAR", xr: .5, yr: .59, sizer: .045, font: "Saira Stencil One", tracking: .2, color: "#18181b" } ] },
  { id: "vintage", name: "Vintage", elements: [
    { type: "text", text: "Vintage", xr: .5, yr: .45, sizer: .12, font: "Abril Fatface", color: "#7f1d1d" },
    { type: "text", text: "· QUALITY GOODS ·", xr: .5, yr: .6, sizer: .036, font: "Oswald", weight: 500, tracking: .25, color: "#44403c" } ] },
  { id: "outlined", name: "Outlined", elements: [
    { type: "text", text: "OUTLINE", xr: .5, yr: .48, sizer: .15, font: "Bebas Neue", color: "#ffffff", outline: .05, outlineColor: "#18181b", tracking: .05 } ] },
  { id: "playful", name: "Playful", elements: [
    { type: "text", text: "Playful Fun!", xr: .5, yr: .45, sizer: .1, font: "Fredoka", weight: 700, color: "#7c3aed" },
    { type: "text", text: "KIDS CLUB", xr: .5, yr: .59, sizer: .05, font: "Luckiest Guy", tracking: .05, color: "#f59e0b" } ] },
  { id: "luxury", name: "Luxury", elements: [
    { type: "text", text: "LUXURY", xr: .5, yr: .44, sizer: .075, font: "Cormorant Garamond", weight: 500, tracking: .35, color: "#18181b" },
    { type: "text", text: "Collection", xr: .5, yr: .57, sizer: .075, font: "Pinyon Script", color: "#b8912f" } ] },
  { id: "promo", name: "Sale promo", elements: [
    { type: "text", text: "50% OFF", xr: .5, yr: .45, sizer: .15, font: "Archivo Black", color: "#dc2626" },
    { type: "text", text: "THIS WEEKEND ONLY", xr: .5, yr: .6, sizer: .042, font: "Oswald", weight: 600, tracking: .15, color: "#18181b" } ] },
];
