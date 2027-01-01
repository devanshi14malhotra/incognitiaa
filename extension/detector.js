// Finds likely secrets in text. Pure: no network, no storage, and the original
// values are never part of the result.
(function (root) {
  const DEFAULTS = { clients: ["Acme", "Globex", "Initech"], projects: ["Project Falcon"] }; // made-up names

  const LABELS = {
    api_key: "API_KEY", password: "PASSWORD", payment: "CARD", national_id: "ID", client: "CLIENT",
    project: "PROJECT", email: "EMAIL", phone: "PHONE", amount: "AMOUNT",
  };
  // Most serious first. Also used to pick the one type an alert reports.
  const ORDER = Object.keys(LABELS);
  const USED = "\uE000"; // stands in for text an earlier rule already claimed

  const KEY_RULES = [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
    /\beyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]*/g,
    /\b(?:sk-|tvly-)(?=[\w-]*\d)[\w-]{12,}/g,
    /\b(?:gh[pousr]?_(?!token|repo|user|cli|pages|actions|api|pat\b)|github_pat_)\w{4,}/g,
    /\b(?:AKIA|ASIA)[0-9A-Z]{12,}/g,
    /\bxox[a-z]-[\w-]{10,}/g,
  ];
  const PASSWORD = new RegExp(
    "(?<![A-Za-z])(password|passwd|passcode|passphrase|pwd|secret|token)" +
    "(?:\\s+(?:for|to|of)(?:\\s+[\\w.-]{1,40}){1,4}?)?" +   // "password for the server is ..."
    "[\"']?\\s{0,5}(is\\s|[:=]|(?=[\"']))\\s{0,5}" +
    "(\"[^\"\\n]{1,200}\"|'[^'\\n]{1,200}'|\\S{1,200})", "gi");
  const NOT_A_VALUE = /^(?:required|optional|string|str|text|null|none|undefined|true|false|reset|expired|invalid|incorrect|wrong|missing|hidden|changed|needed|correct|str\w*|the|a|an|not|too|\*+|x+|\.+|\[.*|<.*|\$\{.*)$/i;
  const CODE_LOOKUP = /^(?:process\.env|os\.|getenv|input\(|getpass|prompt\(|config[.[]|request\.|req\.|self\.|this\.)|\($/i;

  const PHONES = [
    /(?<![\w.+])(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?![\w-]*\d)/g,
    /(?<![\w.])\+\d{1,3}[\s.-]?(?:\(\d{1,4}\)[\s.-]?)?\d{1,5}(?:[\s.-]?\d{2,5}){1,4}(?!\d)/g,
    /(?<![\w.-])(?:\(\d{3}\)\s?|\d{3}[-.])\d{3}[-.]\d{4}(?![\w-]*\d)/g,
  ];
  const SCALE = "(?:lakhs?|lacs?|crores?|cr|million|mn|billion|bn|k|m)";
  const AMOUNTS = [
    new RegExp(`(?:₹|(?<![A-Za-z])(?:Rs\\.?|INR|USD)|(?:US)?\\$)\\s?\\d[\\d,]*(?:\\.\\d+)?(?:\\s?${SCALE}\\b)?`, "gi"),
    /(?<![\w.,])\d[\d,]*(?:\.\d+)?\s?(?:lakhs?|lacs?|crores?|million)\b(?:\s(?:rupees|dollars))?/gi,
    /(?<![\w.,])\d[\d,]*(?:\.\d+)?\s?(?:INR|USD|rupees|dollars)\b/gi,
  ];

  function luhn(digits) {
    let sum = 0;
    for (let i = 0; i < digits.length; i++) {
      let d = Number(digits[digits.length - 1 - i]);
      if (i % 2) d = d > 4 ? d * 2 - 9 : d * 2;
      sum += d;
    }
    return sum % 10 === 0;
  }

  // A card may sit next to other digits, so try each run of whole digit groups.
  function cards(text) {
    const spans = [];
    for (const m of text.matchAll(/(?<!\d)\d(?:[ -]?\d){12,}/g)) {
      const groups = [...m[0].matchAll(/\d+/g)];
      for (let i = 0; i < groups.length; i++) {
        let digits = "";
        for (let j = i; j < groups.length && digits.length < 19; j++) {
          digits += groups[j][0];
          if (digits.length >= 13 && digits.length <= 19 && !/^(\d)\1+$/.test(digits) && luhn(digits)) {
            spans.push([m.index + groups[i].index, m.index + groups[j].index + groups[j][0].length]);
            i = j;
            break;
          }
        }
      }
    }
    return spans;
  }

  // "my api key is ..." catches keys whose format we do not know.
  const NAMED_KEY = /(?<![A-Za-z])(?:api|access|secret|private)[\s_-]?key["']?\s{0,5}(is\s|[:=])\s{0,5}("[^"\n]{4,200}"|'[^'\n]{4,200}'|\S{4,200})/gi;
  function namedKeys(text) {
    const spans = [];
    for (const [whole, joiner, raw, index] of [...text.matchAll(NAMED_KEY)].map((m) => [...m, m.index])) {
      const quoted = /^["']/.test(raw) && raw.endsWith(raw[0]);
      const value = quoted ? raw.slice(1, -1) : raw.replace(/["',;.)\]}]+$/, "");
      if (value.length < 4 || value.includes(USED) || NOT_A_VALUE.test(value) || (!quoted && CODE_LOOKUP.test(value))) continue;
      if (!/\d/.test(value) && !(quoted && !/\s/.test(value)) && !(/\s/.test(joiner) && value.includes("_"))) continue; // "api key is invalid"
      const start = index + whole.length - raw.length + (quoted ? 1 : 0);
      spans.push([start, start + value.length]);
    }
    return spans;
  }

  // Everyday wording: "password hello123", "my password is hello", "api key gh_12345".
  const KEY_WORD = "(?:api|access|secret|private|openai|github|aws|google|gemini|stripe|slack|azure|tavily|nebius)[\\s_-]?keys?";
  const PASSWORD_WORD = "passwords?|passwd|passcode|passphrase|pwd|token|secret";
  const JOIN = "(\\s{1,5}(?:is|are|was)\\s{1,5}|\\s{0,5}[:=]\\s{0,5}|\\s{1,5}[-\u2013\u2014>]{1,2}\\s{1,5}|\\s{1,5})";
  const spoken = (words) => new RegExp(`(?<![A-Za-z])((?:my|our|your|his|her|their|here[\u2019']?s|here is|this is|use|using)\\s(?:[\\w-]{1,20}\\s){0,2})?(?:${words})${JOIN}(\\S{4,200})`, "gi");
  const SPOKEN_KEY = spoken(KEY_WORD), SPOKEN_PASSWORD = spoken(PASSWORD_WORD);
  const TECH_WORD = /^(?:sha|md|base|utf|oauth|aes|rsa|http|bcrypt|argon|web|ipv|es)-?\d/i;
  const ORDINARY = new Set(("weak strong broken lost stolen gone safe secure being still always never already also rejected denied leaked visible exposed " +
    "working blocked stored saved public private hardcoded short long empty blank different same here there what this that very really only just about " +
    "going getting asking compromised unknown forgotten revoked active inactive disabled enabled valid fine read-only rate-limited shown used sent " +
    "encrypted hashed simple complex easy hard good okay similar shared required optional expired invalid incorrect wrong missing hidden changed needed correct " +
    "reset null none true false undefined string").split(" "));
  // Made-up strings rather than words: underscores, tripled letters, mixed case or a long run of consonants.
  const looksRandom = (v) => /_/.test(v) || /([a-z])\1\1/i.test(v) || /[a-z][A-Z]/.test(v) || /[bcdfghjklmnpqrstvwxz]{5}/i.test(v);
  function spokenSecrets(text, pattern) {
    const spans = [];
    for (const m of text.matchAll(pattern)) {
      const raw = m[3], value = raw.replace(/^["'`]|["'`,;.!?)\]}]+$/g, "");
      if (value.length < 4 || value.includes(USED) || NOT_A_VALUE.test(value) || CODE_LOOKUP.test(value) || TECH_WORD.test(value) || /[([]|^https?:/.test(value)) continue;
      const mixed = value.length >= 6 && /\d/.test(value) && /[a-z]/i.test(value);
      const told = m[1] && /is|are|was/i.test(m[2]) && !ORDINARY.has(value.toLowerCase()) && (value.length < raw.length || /^\s*(?:$|\n|(?:and|can|please|why|but|so)\b)/i.test(text.slice(m.index + m[0].length, m.index + m[0].length + 20)));
      if (!mixed && !told && !(m[1] && looksRandom(value))) continue;
      const start = m.index + m[0].length - raw.length + raw.indexOf(value);
      spans.push([start, start + value.length]);
    }
    return spans;
  }

  function passwords(text) {
    const spans = [];
    for (const m of text.matchAll(PASSWORD)) {
      const [whole, word, joiner, raw] = m;
      const quoted = /^["']/.test(raw) && raw.length > 1 && raw.endsWith(raw[0]);
      const value = quoted ? raw.slice(1, -1) : raw.replace(/["',;.)\]}]+$/, "");
      if (value.length < 4 || value.includes(USED) || NOT_A_VALUE.test(value) || (!quoted && CODE_LOOKUP.test(value))) continue;
      // Prose such as "the secret is patience" or "token: next" needs a stronger hint.
      const strong = (quoted && /\s/.test(value)) || /\d/.test(value) || /[^\w\s]/.test(value.slice(0, -1));
      const vague = !/[:=]/.test(joiner) || /^(?:secret|token)$/i.test(word);
      if (vague && !strong) continue;
      if (/^(?:secret|token)$/i.test(word) && /^\d{1,5}$/.test(value)) continue; // max_token: 2000
      const start = m.index + whole.length - raw.length + (quoted ? 1 : 0);
      spans.push([start, start + value.length]);
    }
    return spans;
  }

  function loginLinks(text) { // https://name:password@site
    const spans = [];
    for (const m of text.matchAll(/:\/\/[^\s:/@]{1,100}:([^\s/@]{1,100})@/g)) {
      const end = m.index + m[0].length - 1;
      spans.push([end - m[1].length, end]);
    }
    return spans;
  }

  function ids(text) {
    const spans = every(text, [/\b[A-Z]{5}\d{4}[A-Z]\b/g, /(?<=\bpan\W{1,3}(?:(?:card|number|no|is)\W{1,3}){0,2})[a-z]{5}\d{4}[a-z]\b/gi]); // PAN
    for (const m of text.matchAll(/(?<![\d+-])\d{4}([ -]?)\d{4}\1\d{4}(?![ -]?\d)/g)) { // Aadhaar
      const named = /(?:aadhaar|aadhar|uidai)\W{0,3}(?:(?:card|number|no|is)\W{0,3}){0,3}$/i.test(text.slice(Math.max(0, m.index - 40), m.index));
      if (named || (/^[2-9]/.test(m[0]) && !/^91[6-9]\d{9}$/.test(m[0]))) spans.push([m.index, m.index + m[0].length]);
    }
    return spans;
  }

  function every(text, patterns) {
    return patterns.flatMap((p) => [...text.matchAll(p)].map((m) => [m.index, m.index + m[0].length]));
  }

  function names(text, list) {
    const words = (list || []).map((n) => String(n).trim()).filter(Boolean).sort((a, b) => b.length - a.length)
      .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"));
    return words.length ? every(text, [new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.join("|")})(?![\\p{L}\\p{N}])`, "giu")]) : [];
  }

  function phones(text) {
    return every(text, PHONES).filter(([a, b]) => {
      const n = text.slice(a, b).replace(/\D/g, "").length;
      return n >= 8 && n <= 15;
    });
  }

  // The same value always gets the same number, however it is spaced or cased.
  function sameValue(type, value) {
    if (type === "payment" || type === "phone") return value.replace(/\D/g, "").replace(type === "phone" ? /^(?:91|0)(?=\d{10}$)/ : /^$/, "");
    if (type === "national_id") return value.replace(/[ -]/g, "");
    if (["client", "project", "email", "amount"].includes(type)) return value.toLowerCase().replace(/\s+/g, " ");
    return value;
  }

  // Rules that security confirmed are often wrong still warn and mask, but no longer block.
  function judgeAll(findings, relaxed = []) {
    const level = (list) => judge(new Set(list.map((f) => f.type)));
    const all = level(findings);
    if (all[0] !== "high" || level(findings.filter((f) => !relaxed.includes(f.rule)))[0] === "high") return all;
    return ["medium", "Your security team confirmed that this kind of warning is often wrong, so you can choose."];
  }

  function judge(types) {
    const has = (...t) => t.some((x) => types.has(x));
    if (has("api_key", "password")) return ["high", "A login secret can give someone direct access."];
    if (has("payment")) return ["high", "A card number can be used to take money."];
    if (has("national_id")) return ["high", "A government ID can be used to impersonate someone."];
    if (has("client", "project") && has("amount")) return ["high", "A client or project is linked to a figure."];
    if (has("email", "phone")) return ["medium", "Contact details identify a person."];
    if (types.size) return ["low", "This is sensitive only alongside other details."];
    return [null, ""];
  }

  function scan(text, options = {}) {
    text = String(text);
    const { clients, projects, relaxed } = { ...DEFAULTS, ...options };
    const rules = [
      ["api_key", "key_format", (t) => every(t, KEY_RULES)],
      ["api_key", "key_named", namedKeys],
      ["api_key", "key_spoken", (t) => spokenSecrets(t, SPOKEN_KEY)],
      ["password", "password_named", passwords],
      ["password", "login_link", loginLinks],
      ["password", "password_spoken", (t) => spokenSecrets(t, SPOKEN_PASSWORD)],
      ["payment", "card", cards],
      ["national_id", "national_id", ids],
      ["email", "email", (t) => every(t, [/(?<![\w.+%-])[\w.+%-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){0,8}\.[A-Za-z][\w-]{1,62}/g])],
      ["project", "project", (t) => names(t, projects)],
      ["client", "client", (t) => names(t, clients)],
      ["phone", "phone", phones],
      // A lone "$1" is usually code, not money.
      ["amount", "amount", (t) => every(t, AMOUNTS).filter(([a, b]) => !/^\$\d$/.test(t.slice(a, b)))],
    ];
    let left = text;
    const spans = [];
    for (const [type, rule, find] of rules) {
      for (const [start, end] of find(left).sort((a, b) => a[0] - b[0] || b[1] - a[1])) {
        if (left.slice(start, end).includes(USED)) continue;
        spans.push({ type, rule, start, end });
        left = left.slice(0, start) + USED.repeat(end - start) + left.slice(end);
      }
    }
    spans.sort((a, b) => a.start - b.start);

    const seen = new Map(), count = {}, findings = [];
    let safe = "", at = 0;
    for (const { type, rule, start, end } of spans) {
      const id = `${type}:${sameValue(type, text.slice(start, end))}`;
      if (!seen.has(id)) {
        count[type] = (count[type] || 0) + 1;
        seen.set(id, `[${LABELS[type]}_${count[type]}]`);
        findings.push({ type, rule, placeholder: seen.get(id) });
      }
      safe += text.slice(at, start) + seen.get(id);
      at = end;
    }
    safe += text.slice(at);
    const [severity, reason] = judgeAll(findings, relaxed);
    return { safe, findings, severity, reason };
  }

  const mainType = (findings) => ORDER.find((t) => findings.some((f) => f.type === t));

  const api = { scan, judge: judgeAll, mainType, DEFAULTS };
  if (typeof module !== "undefined") module.exports = api;
  else root.incognitiaaDetector = api;
})(globalThis);
