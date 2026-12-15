// Reference implementation of the amount display rules; the web app ports it.
// Values are decimal strings so the full stored precision survives formatting.

const MINUS = "−";
const NBSP = " ";

const DEFAULT_SCALE = { fiat: 2, crypto: 8 };

export function scaleFor(asset) {
  return asset.scale ?? DEFAULT_SCALE[asset.type] ?? 2;
}

function format(value, minDigits, maxDigits) {
  const negative = value.trim().startsWith("-");
  const abs = value.trim().replace(/^[-+]/, "");
  const digits = new Intl.NumberFormat("uk-UA", {
    minimumFractionDigits: minDigits,
    maximumFractionDigits: maxDigits,
  }).format(abs);
  return (negative && Number(abs) !== 0 ? MINUS : "") + digits;
}

function storedDigits(value) {
  const fraction = value.split(".")[1] ?? "";
  return fraction.replace(/0+$/, "").length;
}

// Fiat (and an asset of unknown type) shows exactly its scale; any other asset drops trailing zeros.
function fixedScale(asset) {
  return !asset.type || asset.type.toLowerCase() === "fiat";
}

// An amount per unit is a rate: every stored digit, never fewer than a fiat scale; nothing is hidden.
export function formatAmount(value, asset, { perUnit = false } = {}) {
  const scale = scaleFor(asset);
  const unit = asset.symbol ?? asset.ticker;
  const fixed = fixedScale(asset);
  if (perUnit) {
    const digits = fixed ? Math.max(scale, storedDigits(value)) : storedDigits(value);
    const text = `${format(value, fixed ? scale : 0, digits)}${NBSP}${unit}`;
    return { shown: text, full: text, negative: value.trim().startsWith("-") };
  }
  const min = fixed ? scale : 0;
  const shown = `${format(value, min, scale)}${NBSP}${unit}`;
  const digits = fixed ? Math.max(scale, storedDigits(value)) : storedDigits(value);
  const full = `${format(value, fixed ? digits : 0, Math.max(digits, 0))}${NBSP}${unit}`;
  return { shown, full, negative: value.trim().startsWith("-") };
}

export function renderAmounts(root = document) {
  for (const el of root.querySelectorAll("[data-amount]")) {
    const asset = JSON.parse(el.dataset.asset);
    const { shown, full, negative } = formatAmount(el.dataset.amount, asset, { perUnit: el.dataset.perUnit === "true" });
    el.textContent = shown;
    el.classList.add("amount");
    if (el.dataset.direction === "true") el.classList.add(negative ? "amount-neg" : "amount-pos");
    if (full !== shown) {
      el.dataset.full = full;
      el.tabIndex = 0;
    }
  }
}
