const CLIENTS = ["Acme", "Globex", "Initech"]; // made-up client names
const RULES = [
  ["api_key", "KEY", /\b(?:sk-|tvly-|ghp_|AKIA)[A-Za-z0-9_-]{12,}/g],
  ["password", "PASSWORD", /\b(?:password|passwd|pwd)\s*(?:is\s|[:=])\s*\S+/gi],
  ["email", "EMAIL", /[\w.+-]+@[\w-]+\.[\w.-]*\w/g],
  ["phone", "PHONE", /(?:\+91[\s-]?)?\b[6-9]\d{9}\b/g],
  ["amount", "AMOUNT", /(?:₹|\bRs\.?|\bINR|\$)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:lakh|crore|million|k)\b)?|\b\d[\d,.]*\s?(?:lakh|crore)\b/gi],
  ["client", "CLIENT", new RegExp(`\\b(?:${CLIENTS.join("|")})\\b`, "gi")],
];

function scan(text) {
  let safe = text;
  const types = [];
  for (const [type, label, pattern] of RULES) {
    const next = safe.replace(pattern, `[${label}]`);
    if (next !== safe) types.push(type);
    safe = next;
  }
  const has = (t) => types.includes(t);
  let severity = null, reason = "";
  if (has("api_key") || has("password")) [severity, reason] = ["high", "A login secret can give direct access."];
  else if (has("client") && has("amount")) [severity, reason] = ["high", "A client is linked to a figure."];
  else if (has("email") || has("phone")) [severity, reason] = ["medium", "Contact details identify a person."];
  else if (types.length) [severity, reason] = ["low", "Sensitive only with more context."];
  return { safe, types, severity, reason };
}

if (typeof module !== "undefined") module.exports = { scan };
