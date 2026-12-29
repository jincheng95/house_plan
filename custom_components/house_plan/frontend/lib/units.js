// Lengths as text. The plan stores integer millimetres; people read and
// type them in one of three systems: `metric` (metres), `imperial` (feet
// and inches) or `inches`.
//
// A form field has a unit, `mm` for small sizes or `m` for room sizes. It
// matters in imperial only, where an `mm` field shows inches and an `m`
// field shows feet and inches.

const MM_PER_INCH = 25.4;
const MM_PER_FOOT = 304.8;
const LABEL_FRACTION = 8;
const FIELD_FRACTION = 32;

const FACTORS = { mm: 1, cm: 10, m: 1000, in: MM_PER_INCH, inch: MM_PER_INCH, inches: MM_PER_INCH, ft: MM_PER_FOOT, foot: MM_PER_FOOT, feet: MM_PER_FOOT };

export const SYSTEMS = ["metric", "imperial", "inches"];
export const SYSTEM_NAMES = { metric: "Metres", imperial: "Feet and inches", inches: "Inches" };

// The system lengths are shown in: `choice` when it names one, else the one
// that fits `hass.config.unit_system.length`.

export function unitSystem(hass, choice = "auto") {
  if (SYSTEMS.includes(choice)) return choice;
  const unit = hass?.config?.unit_system?.length;
  return unit === "mi" || unit === "ft" || unit === "in" || unit === "yd" ? "imperial" : "metric";
}

// Whole inches plus a reduced fraction, such as `9 1/2`. `parts` counts
// fractions of `den` of an inch.

function inchText(parts, den) {
  const whole = Math.floor(parts / den);
  let rest = parts - whole * den;
  if (!rest) return String(whole);
  while (rest % 2 === 0) {
    rest /= 2;
    den /= 2;
  }
  return whole ? `${whole} ${rest}/${den}` : `${rest}/${den}`;
}

function imperialText(abs, den, feet = true) {
  const parts = Math.round((abs / MM_PER_INCH) * den);
  const ft = feet ? Math.floor(parts / (12 * den)) : 0;
  const inches = inchText(parts - ft * 12 * den, den);
  return ft ? `${ft}' ${inches}"` : `${inches}"`;
}

// Metres with two decimals, or three when the millimetres need them.

const metres = (abs) => (Math.round(abs) % 10 ? (abs / 1000).toFixed(3) : (abs / 1000).toFixed(2));

// A length for a label on the plan. Imperial and inches round to the
// nearest eighth of an inch.

export function formatLength(mm, system = "metric") {
  if (mm === null || mm === undefined || Number.isNaN(Number(mm))) return "";
  const value = Number(mm);
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (system === "metric") return `${sign}${metres(abs)} m`;
  return sign + imperialText(abs, LABEL_FRACTION, system === "imperial");
}

// A length for a form field of the given unit: `{ text, suffix }`. The text
// reads back through `parseLength` to the same whole millimetre.

export function formatField(mm, system = "metric", unit = "mm") {
  if (mm === null || mm === undefined || Number.isNaN(Number(mm))) return { text: "", suffix: fieldSuffix(system, unit) };
  const value = Number(mm);
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  let text;
  if (system === "metric") text = metres(abs);
  else text = imperialText(abs, FIELD_FRACTION, system === "imperial" && unit === "m");
  return { text: sign + text, suffix: fieldSuffix(system, unit) };
}

// The unit named beside a field.

export function fieldSuffix(system = "metric", unit = "mm") {
  if (system === "metric") return "m";
  return system === "imperial" && unit === "m" ? "ft in" : "in";
}

export function formatArea(mm2, system = "metric") {
  const m2 = Number(mm2) / 1e6;
  return system !== "metric" ? `${(m2 * 10.7639).toFixed(1)} ft²` : `${m2.toFixed(1)} m²`;
}

// A number, or a whole number and a fraction: `9`, `9.5`, `9 1/2`, `1/2`.

function mixed(text) {
  const t = text.trim();
  let m = /^(\d+(?:\.\d+)?)$/.exec(t);
  if (m) return Number(m[1]);
  m = /^(?:(\d+)[\s-]+)?(\d+)\s*\/\s*(\d+)$/.exec(t);
  if (m && Number(m[3]) !== 0) return Number(m[1] || 0) + Number(m[2]) / Number(m[3]);
  return null;
}

// Feet and inches with their marks: `5'`, `6"`, `5' 6"`, `5'-6 1/2"`, `8 ft 6 in`.

function feetAndInches(t) {
  if (!/['"]|ft|feet|foot|in/.test(t)) return null;
  const marks = /^(?:(\d+(?:\.\d+)?)\s*(?:'|ft|feet|foot)[\s-]*)?(?:([\d\s./-]+?)\s*(?:"|''|in|inch|inches)?)?$/.exec(t);
  if (!marks || (marks[1] === undefined && marks[2] === undefined)) return null;
  const feet = marks[1] === undefined ? 0 : Number(marks[1]);
  const inches = marks[2] === undefined ? 0 : mixed(marks[2]);
  return inches === null ? null : feet * MM_PER_FOOT + inches * MM_PER_INCH;
}

// Text to millimetres, or null when it reads as no length. A written unit
// always wins. A bare number is metres in metric and inches in inches. In
// imperial it takes the field's unit, inches or feet, and two bare numbers
// in a feet field are feet then inches.

export function parseLength(text, system = "metric", unit = "m") {
  if (typeof text === "number") return Number.isFinite(text) ? Math.round(text) : null;
  let t = String(text ?? "").trim().toLowerCase().replace(/[’′]/g, "'").replace(/[”″]/g, '"').replace(/,/g, ".");
  if (!t) return null;
  let sign = 1;
  if (t.startsWith("-")) [sign, t] = [-1, t.slice(1).trim()];
  let mm = null;
  const written = /^(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in|feet|foot|ft)$/.exec(t);
  if (written) mm = Number(written[1]) * FACTORS[written[2]];
  if (mm === null) mm = feetAndInches(t);
  const bare = /^\d+(?:\.\d+)?$/.test(t);
  if (mm === null && system !== "metric") {
    const pair = /^(\d+(?:\.\d+)?)[\s-]+([\d\s./]+)$/.exec(t);
    const inches = pair ? mixed(pair[2]) : null;
    if ((unit === "mm" || system === "inches") && mixed(t) !== null) mm = mixed(t) * MM_PER_INCH;
    else if (pair && inches !== null) mm = Number(pair[1]) * MM_PER_FOOT + inches * MM_PER_INCH;
    else if (bare) mm = Number(t) * MM_PER_FOOT;
  }
  if (mm === null && system === "metric" && bare) mm = Number(t) * 1000;
  return mm === null || !Number.isFinite(mm) ? null : sign * Math.round(mm);
}
