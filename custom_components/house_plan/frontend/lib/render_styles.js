// Styles for everything the renderers and symbols draw. Theme variables
// only. A light's own colour is the one value set on elements directly.
//
// Classes a view sets on the <svg> or anything above it:
//   hp-still   animation off, with a still mark on what would move
//   hp-paused  animation held while the drawing is out of sight

// How each catalogue category looks: its colour and its fill pattern. The
// pattern is a path on an 8 by 8 tile. Home Assistant's palette names the
// colours, and a semantic variable stands in where a theme lacks one.

export const CATEGORY_LOOKS = {
  lighting: { color: "var(--amber-color, var(--warning-color))", pattern: "M2 2h.01M6 6h.01" },
  control: { color: "var(--indigo-color, var(--primary-color))", pattern: "M0 4h8M4 0v8" },
  sensor: { color: "var(--green-color, var(--success-color))", pattern: "M4 2v4M2 4h4" },
  climate: { color: "var(--deep-orange-color, var(--error-color))", pattern: "M0 4Q2 1 4 4Q6 7 8 4" },
  media: { color: "var(--purple-color, var(--accent-color))", pattern: "M2 0v8M6 0v8" },
  appliance: { color: "var(--blue-grey-color, var(--secondary-text-color))", pattern: "M0 0L8 8M8 0L0 8" },
  furniture: { color: "var(--brown-color, var(--secondary-text-color))", pattern: "M-2 2L2 -2M0 8L8 0M6 10L10 6" },
  fixture: { color: "var(--cyan-color, var(--info-color))", pattern: "M0 2h8M0 6h8" },
  structure: { color: "var(--grey-color, var(--secondary-text-color))", pattern: "M0 2h8M0 6h8M2 2v4M6 6v4M6 -2v4" },
};

// The classes that give a drawing its category's colours.

export const categoryClass = (category) => (CATEGORY_LOOKS[category] ? `hp-cat hp-cat-${category}` : "");

const CATEGORY_STYLES = Object.entries(CATEGORY_LOOKS)
  .map(([name, look]) => `.hp-cat-${name} { --hp-cat: ${look.color}; }`)
  .join("\n");

export const RENDER_STYLES = `
.hp-root {
  --hp-ink: var(--primary-text-color);
  --hp-card: var(--card-background-color);
  --hp-line: color-mix(in srgb, var(--primary-text-color) 66%, var(--card-background-color));
  --hp-t1: color-mix(in srgb, var(--primary-text-color) 4%, var(--card-background-color));
  --hp-t2: color-mix(in srgb, var(--primary-text-color) 10%, var(--card-background-color));
  --hp-t3: color-mix(in srgb, var(--primary-text-color) 24%, var(--card-background-color));
  --hp-floor: color-mix(in srgb, var(--primary-text-color) 3%, var(--card-background-color));
  --hp-accent: color-mix(in srgb, var(--primary-color) 82%, var(--primary-text-color));
  --hp-warm: color-mix(in srgb, var(--state-climate-heat-color, var(--warning-color)) 84%, var(--primary-text-color));
  --hp-cool: color-mix(in srgb, var(--state-climate-cool-color, var(--primary-color)) 84%, var(--primary-text-color));
  --hp-warn: color-mix(in srgb, var(--warning-color) 80%, var(--primary-text-color));
  --hp-alert: var(--error-color);
}
.hp-root.hp-live { --hp-floor: color-mix(in srgb, var(--primary-text-color) 9%, var(--card-background-color)); }
.hp-root.hp-live.hp-dark { --hp-floor: color-mix(in srgb, var(--primary-text-color) 5%, var(--card-background-color)); }

/* Categories */
${CATEGORY_STYLES}
.hp-cat {
  --hp-line: color-mix(in srgb, var(--hp-cat) 45%, var(--primary-text-color));
  --hp-t1: color-mix(in srgb, var(--hp-cat) 10%, var(--card-background-color));
  --hp-t2: color-mix(in srgb, var(--hp-cat) 24%, var(--card-background-color));
  --hp-t3: color-mix(in srgb, var(--hp-cat) 46%, var(--card-background-color));
}
.hp-tex { stroke: none; pointer-events: none; }
.hp-tex-ink { fill: none; stroke: color-mix(in srgb, var(--hp-cat) 70%, var(--primary-text-color)); stroke-width: 1px; stroke-linecap: round; opacity: 0.4; }
.hp-cat-lighting .hp-tex-ink { stroke-width: 1.8px; opacity: 0.6; }

/* Scope */
.hp-other-room { fill: none; stroke: var(--secondary-text-color); stroke-width: 1px; stroke-dasharray: 2 4; opacity: 0.6; vector-effect: non-scaling-stroke; }
.hp-context, .hp-faded { pointer-events: none; }
.hp-faded { opacity: 0.28; }
.hp-tile { cursor: pointer; }
.hp-tile * { cursor: pointer; }
.hp-tile-area { fill: none; stroke: none; pointer-events: all; }
.hp-tile:hover .hp-tile-area { stroke: var(--primary-color); stroke-width: 2px; vector-effect: non-scaling-stroke; }
.hp-tile-name { font-weight: 500; }

/* Plan */
.hp-room { fill: var(--hp-floor); stroke: none; }
.hp-room.hp-picked { fill: color-mix(in srgb, var(--primary-color) 14%, var(--hp-floor)); }
.hp-zone { fill: color-mix(in srgb, var(--primary-color) 9%, transparent); stroke: var(--hp-accent); stroke-width: 1px; stroke-dasharray: 5 4; vector-effect: non-scaling-stroke; }
.hp-zone.hp-picked { fill: color-mix(in srgb, var(--primary-color) 22%, transparent); }
.hp-wall { fill: color-mix(in srgb, var(--primary-text-color) 78%, var(--card-background-color)); stroke: none; }
.hp-gap { fill: var(--hp-floor); stroke: none; }
.hp-open * { vector-effect: non-scaling-stroke; stroke-linecap: round; }
.hp-jamb { fill: none; stroke: var(--hp-line); stroke-width: 1px; }
.hp-leaf { fill: none; stroke: var(--hp-ink); stroke-width: 2px; }
.hp-leaf-open { stroke: var(--hp-warn); }
.hp-swing { fill: none; stroke: var(--hp-line); stroke-width: 0.8px; stroke-dasharray: 3 3; opacity: 0.7; }
.hp-glazing { fill: none; stroke: var(--hp-cool); stroke-width: 1px; }
.hp-open.hp-picked .hp-gap { fill: color-mix(in srgb, var(--primary-color) 30%, var(--hp-floor)); }
.hp-dim { fill: none; stroke: var(--secondary-text-color); stroke-width: 0.8px; vector-effect: non-scaling-stroke; }

/* Text */
.hp-t {
  fill: var(--hp-ink); stroke: var(--hp-floor); stroke-width: 4px; stroke-opacity: 0.85; paint-order: stroke; vector-effect: non-scaling-stroke;
  stroke-linejoin: round; text-anchor: middle; dominant-baseline: central; pointer-events: none; font-family: inherit;
}
.hp-room-name { font-weight: 500; }
.hp-quiet, .hp-zone-name { fill: var(--secondary-text-color); }

/* Symbols */
.hp-sym *, .hp-solid * { vector-effect: non-scaling-stroke; stroke-linejoin: round; stroke-linecap: round; }
.hp-b, .hp-b1, .hp-b3, .hp-w, .hp-glass, .hp-lit, .hp-over, .hp-rug, .hp-l { stroke: var(--hp-line); stroke-width: 1.1px; }
.hp-b { fill: var(--hp-t2); }
.hp-b1 { fill: var(--hp-t1); }
.hp-b3 { fill: var(--hp-t3); }
.hp-pk-white, .hp-pk-front, .hp-pk-cushion { fill: var(--hp-t1); }
.hp-pk-fabric { fill: color-mix(in srgb, var(--hp-cool) 18%, var(--hp-t2)); }
.hp-pk-wood { fill: color-mix(in srgb, var(--hp-warm) 30%, var(--hp-t2)); }
.hp-pk-pot { fill: color-mix(in srgb, var(--hp-warm) 46%, var(--hp-t3)); }
.hp-pk-metal { fill: var(--hp-t3); }
.hp-pk-dark { fill: color-mix(in srgb, var(--hp-ink) 62%, var(--hp-card)); }
.hp-pk-glass { fill: color-mix(in srgb, var(--hp-cool) 16%, var(--hp-card)); }
.hp-pk-plant { fill: color-mix(in srgb, var(--success-color) 52%, var(--hp-card)); }
.hp-pk-accent, .hp-pk-paint { fill: color-mix(in srgb, var(--hp-accent) 52%, var(--hp-card)); }
.hp-w { fill: var(--hp-card); }
.hp-glass { fill: color-mix(in srgb, var(--hp-cool) 16%, var(--hp-card)); }
.hp-rug { fill: var(--hp-t1); fill-opacity: 0.45; stroke-width: 0.8px; }
.hp-over { fill: color-mix(in srgb, var(--hp-t2) 45%, transparent); stroke-dasharray: 5 3; }
.hp-l { fill: none; }
.hp-d { fill: none; stroke: var(--hp-line); stroke-width: 0.8px; opacity: 0.62; }
.hp-k { fill: var(--hp-line); stroke: none; }
.hp-ray { fill: none; stroke: var(--hp-ink); stroke-width: 1.3px; }
.hp-none { fill: none; stroke: none; }
.hp-lit:not(.hp-lit-on) { fill: var(--hp-card); }
.hp-lit-on { stroke: var(--hp-ink); }
.hp-thick { stroke-width: 2px; }
.hp-dash { stroke-dasharray: 4 3; }
.hp-acc { stroke: var(--hp-accent); }
.hp-warm { stroke: var(--hp-warm); }
.hp-cool { stroke: var(--hp-cool); }
.hp-warn { stroke: var(--hp-warn); }
.hp-alert { stroke: var(--hp-alert); }
.hp-acc, .hp-warm, .hp-cool, .hp-warn, .hp-alert { stroke-width: 1.4px; }
.hp-acc:not(.hp-w):not(.hp-b), .hp-warm:not(.hp-w):not(.hp-b), .hp-cool:not(.hp-w), .hp-warn:not(.hp-w), .hp-alert:not(.hp-w) { fill: none; }
.hp-thick.hp-acc, .hp-thick.hp-warm, .hp-thick.hp-cool, .hp-thick.hp-warn { stroke-width: 2.2px; }
.hp-acc-f { fill: var(--hp-accent); stroke: none; }
.hp-warm-f { fill: var(--hp-warm); stroke: none; }
.hp-cool-f { fill: var(--hp-cool); stroke: none; }
.hp-alert-f { fill: var(--hp-alert); stroke: none; }
.hp-field { fill: color-mix(in srgb, var(--hp-accent) 15%, transparent); stroke: var(--hp-accent); stroke-width: 0.8px; stroke-dasharray: 3 3; }
.hp-faint { opacity: 0.4; }
.hp-screen-glow { fill: color-mix(in srgb, var(--hp-accent) 20%, transparent); stroke: none; }
.hp-screen-on { fill: color-mix(in srgb, var(--hp-accent) 60%, var(--hp-card)); stroke: var(--hp-line); stroke-width: 1px; }
.hp-fx { fill: none; stroke: var(--hp-ink); stroke-width: 1px; stroke-dasharray: 2 5; }
.hp-shade { fill: var(--hp-ink); opacity: 0.1; stroke: none; }
.hp-sel { fill: none; stroke: var(--primary-color); stroke-width: 2px; vector-effect: non-scaling-stroke; }
.hp-item { cursor: pointer; }
.hp-root [role="button"]:focus { outline: none; }
.hp-root [role="button"]:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
.hp-root [role="button"]:focus-visible .hp-b, .hp-root [role="button"]:focus-visible .hp-leaf, .hp-root [role="button"]:focus-visible .hp-leaf3 { stroke: var(--primary-color); stroke-width: 2px; }
.hp-unavail { opacity: 0.5; }
.hp-unavail * { stroke-dasharray: 3 2.5; }

/* Strips */
.hp-strip-base { fill: none; stroke: var(--hp-line); stroke-width: 4px; stroke-dasharray: 1 5; }
.hp-strip-lit { fill: none; stroke-width: 4px; }
.hp-strip-base.hp-cover-diffuser { stroke-dasharray: none; stroke-width: 5px; stroke-opacity: 0.4; stroke-linecap: round; stroke-linejoin: round; }
.hp-strip-lit.hp-cover-diffuser { stroke-width: 5px; stroke-linecap: round; stroke-linejoin: round; }
.hp-strip-base.hp-cover-recessed { stroke-dasharray: 6 4; stroke-width: 1.5px; stroke-opacity: 0.6; }
.hp-strip-lit.hp-cover-recessed { stroke-width: 12px; stroke-linecap: round; stroke-linejoin: round; opacity: 0.45; }
.hp-ceil { fill: var(--primary-color); fill-opacity: 0.12; stroke: var(--primary-color); stroke-width: 1.5px; vector-effect: non-scaling-stroke; pointer-events: none; }
.hp-strip-riser { fill: var(--hp-card); stroke: var(--hp-line); stroke-width: 1.2px; vector-effect: non-scaling-stroke; }
.hp-item.hp-picked .hp-strip-base { stroke: var(--primary-color); }

/* Light */
.hp-pools, .hp-lights { pointer-events: none; }
.hp-dark .hp-pools, .hp-dark .hp-lights { mix-blend-mode: screen; }
.hp-dark .hp-pools { opacity: 0.6; }
.hp-coverage { fill: none; stroke: var(--hp-accent); stroke-width: 1px; stroke-dasharray: 5 4; opacity: 0.8; vector-effect: non-scaling-stroke; }
.hp-cone { fill: none; stroke: var(--hp-line); stroke-width: 0.7px; stroke-dasharray: 2 4; opacity: 0.6; vector-effect: non-scaling-stroke; }
.hp-beam, .hp-glow:not(.hp-strip-glow) { stroke: none; }
.hp-strip-glow { fill: none; stroke-width: 14px; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }

/* 3D */
.hp-slab { fill: var(--hp-t3); stroke: none; }
.hp-wall3 { fill: color-mix(in srgb, var(--primary-text-color) 26%, var(--card-background-color)); fill-opacity: 0.86; stroke: var(--hp-line); stroke-width: 0.6px; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.hp-space:not(.hp-cut) .hp-wall3 { fill-opacity: 0.5; }
.hp-solid.hp-picked * { stroke: var(--primary-color); }
.hp-wall3-dark { fill: color-mix(in srgb, var(--primary-text-color) 38%, var(--card-background-color)); }
.hp-wall3-top { fill: color-mix(in srgb, var(--primary-text-color) 62%, var(--card-background-color)); fill-opacity: 1; }
.hp-glass3 { fill: color-mix(in srgb, var(--hp-cool) 40%, transparent); stroke: var(--hp-cool); stroke-width: 0.8px; vector-effect: non-scaling-stroke; }
.hp-leaf3 { fill: var(--hp-t1); stroke: var(--hp-line); stroke-width: 0.8px; vector-effect: non-scaling-stroke; }
.hp-leaf3-dark { fill: color-mix(in srgb, var(--hp-t1) 82%, var(--hp-ink)); }
.hp-leaf3-top { fill: color-mix(in srgb, var(--hp-t1) 90%, var(--hp-ink)); }
.hp-panel3 { fill: none; stroke: var(--hp-line); stroke-width: 0.7px; vector-effect: non-scaling-stroke; }
.hp-handle3 { fill: var(--hp-ink); stroke: none; }
.hp-door3-ghost { opacity: 0.35; }

/* Motion */
.hp-spin { animation: hp-spin 2.4s linear infinite; }
.hp-spin.hp-slow { animation-duration: 9s; }
.hp-pulse { animation: hp-pulse 1.8s ease-in-out infinite; }
.hp-ring { animation: hp-ring 1.8s ease-out infinite; }
.hp-flicker { animation: hp-flicker 0.9s ease-in-out infinite alternate; }
.hp-n1 { animation-delay: -0.6s; }
.hp-n2 { animation-delay: -1.2s; }
@keyframes hp-spin { to { transform: rotate(360deg); } }
@keyframes hp-pulse { 0%, 100% { opacity: 0.25; } 50% { opacity: 1; } }
@keyframes hp-ring { 0% { transform: scale(0.55); opacity: 1; } 100% { transform: scale(1.25); opacity: 0; } }
@keyframes hp-flicker { 0% { transform: scale(1, 1); } 100% { transform: scale(0.88, 1.12); } }
.hp-motion { display: none; }
@media (prefers-reduced-motion: reduce) {
  .hp-spin, .hp-pulse, .hp-ring, .hp-flicker { animation: none; }
  .hp-motion { display: inline; }
}
.hp-still .hp-spin, .hp-still .hp-pulse, .hp-still .hp-ring, .hp-still .hp-flicker { animation: none; }
.hp-still .hp-motion { display: inline; }
.hp-fast .hp-spin, .hp-fast .hp-pulse, .hp-fast .hp-ring, .hp-fast .hp-flicker { animation: none; }
.hp-paused .hp-spin, .hp-paused .hp-pulse, .hp-paused .hp-ring, .hp-paused .hp-flicker { animation-play-state: paused; }
`;
