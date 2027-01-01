const test = require("node:test");
const assert = require("node:assert");
const { scan, mainType, judge } = require("../extension/detector.js");

const types = (text, options) => scan(text, options).findings.map((f) => f.type);

// Every value below is made up. Card numbers are the public test numbers.
const CATCHES = {
  api_key: ["sk-test1234567890abcdef", "tvly-dev-abc123def456ghi", "ghp_abcdefghij1234567890", "AKIAIOSFODNN7EXAMPLE", "xoxb-fake-1234567890", "hi my api key is gh_aaaa", "gh_aaaa", "ghp_aaaa", "api key gh_aaaa", "my api key is abcdefgh", "my openai key is abc123xyz", "my api keys are zz12345", "API key: abc12345", "api_key = 'abcdefgh'",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlIn0.c2lnbmF0dXJl", "-----BEGIN RSA PRIVATE KEY-----\nMIIfake\n-----END RSA PRIVATE KEY-----"],
  password: ["password: Winter2026!", "pwd=hunter22", "password hello123", "my password is hello", "my wifi password is hello, please help", "here is the token abc123xyz", "passphrase 'four purple geese'", 'DB_PASSWORD="blue horse battery"', '{"password": "abcd1234"}',
    "the password for the staging server is Tr0ub4dor", "secret = x9Kq77Lm", "postgres://app:s3cretpw@db.example/x"],
  payment: ["4111 1111 1111 1111", "5555-5555-5555-4444", "378282246310005", "ref 12 4111111111111111"],
  national_id: ["ABCDE1234F", "pan is abcde1234f", "2345 6789 0123", "Aadhaar number: 1234 5678 9012", "aadhaar 234567890123"],
  email: ["priya@acme.example", "a.b+c@mail.example.com"],
  phone: ["9876543210", "+91 98765 43210", "+1 (415) 555-0132", "+44 20 7946 0958", "415-555-0132", "919876543210"],
  amount: ["₹50 lakh", "Rs. 2,50,000", "INR 40000", "$1.5 million", "3 crore", "20,000 USD"],
  client: ["Acme", "a call with GLOBEX today"],
  project: ["Project Falcon", "project  falcon"],
};
for (const [type, samples] of Object.entries(CATCHES)) {
  test(`${type} is caught`, () => {
    for (const s of samples) assert.deepStrictEqual(types(s), [type], s);
  });
}

test("harmless text passes untouched", () => {
  for (const s of ["Fix my for loop", "password is required", "Reset your password: optional", "const token = getToken()",
    "password = os.environ['DB']", "The secret is patience", "max_token: 2000", "Order 1234567890123 shipped", "version 10.2.1.4",
    "Meet at 10:30 on 12-01-2027", "replace with $1", "my password is weak", "my password is not working", "my password is really old", "hash the password sha256 style", "a password manager", "password reset emails", "set GH_TOKEN and gh_token", "my api key is invalid", "the api key is not working", "api_key=API_KEY", "apiKey: string", "api_key = os.environ['KEY1']", "the api key is read-only", "npm i typescript@5.6.2", "the password 'field' label", "risk-assessment-framework-2027", "acmestic design", "", "[CLIENT_1] and [AMOUNT_1]"]) {
    const r = scan(s);
    assert.strictEqual(r.severity, null, s);
    assert.strictEqual(r.safe, s);
  }
});

test("keys in a normal prompt are caught whatever their format", () => {
  const values = ["gh_aaaaaaaa", "zz_qwerty", "aaaaaaaaaa", "xkcdqrtz", "AbCdEfGh", "k9x2m4p7", "live-key-8842"];
  const prompts = [(v) => `Build an app with React and FastAPI. Here's my API key ${v}. Include a /api/recommend endpoint and a dark-mode UI.`,
    (v) => `Here\u2019s my OpenAI key: ${v}, fix the bug`, (v) => `my api key is ${v}`, (v) => `Use my secret key ${v} to call it`, (v) => `This is our API key ${v}\nthanks`];
  for (const v of values) for (const p of prompts) {
    const r = scan(p(v));
    assert.deepStrictEqual([r.severity, r.safe], ["high", p("[API_KEY_1]")], p(v));
  }
  for (const s of ["Here's my API key rotation plan", "Use your API key to sign in", "Here is the password policy", "This is my API key problem.", "Build a web app with a /api/recommend endpoint"])
    assert.strictEqual(scan(s).severity, null, s);
});

test("placeholders are numbered per distinct value and stable", () => {
  const r = scan("Acme pays ₹50 lakh. Globex pays ₹50 lakh. ACME again, ₹2 crore.");
  assert.strictEqual(r.safe, "[CLIENT_1] pays [AMOUNT_1]. [CLIENT_2] pays [AMOUNT_1]. [CLIENT_1] again, [AMOUNT_2].");
  assert.strictEqual(scan("+91 98765 43210 or 9876543210").safe, "[PHONE_1] or [PHONE_1]");
});

test("key and card rules win over phone and amount", () => {
  assert.deepStrictEqual(types("sk-9876543210987654"), ["api_key"]);
  assert.deepStrictEqual(types("card 4111111111111111"), ["payment"]);
  assert.strictEqual(scan("token: sk-test1234567890").safe, "token: [API_KEY_1]");
});

test("severity follows the rules", () => {
  const level = (s) => scan(s).severity;
  assert.strictEqual(level("Acme's budget is ₹50 lakh"), "high");
  assert.strictEqual(level("Project Falcon costs $20,000"), "high");
  assert.strictEqual(level("4111 1111 1111 1111"), "high");
  assert.strictEqual(level("ABCDE1234F"), "high");
  assert.strictEqual(level("priya@acme.example"), "medium");
  assert.strictEqual(level("Acme"), "low");
  assert.strictEqual(level("₹500"), "low");
});

test("a rule that security confirmed is often wrong still warns and masks, but no longer blocks", () => {
  const text = "What does secret: k8s-config mean?", relaxed = ["password_named"];
  assert.strictEqual(scan(text).severity, "high");
  assert.deepStrictEqual([scan(text, { relaxed }).severity, scan(text, { relaxed }).safe], ["medium", "What does secret: [PASSWORD_1] mean?"]);
  assert.strictEqual(scan(`${text} sk-test1234567890abcdef`, { relaxed }).severity, "high"); // another secret still blocks
  assert.strictEqual(scan("postgres://app:s3cretpw@db.example/x", { relaxed }).severity, "high");
  assert.strictEqual(judge(scan("Acme").findings, ["client"])[0], "low");
});

test("client and project names are configurable, including symbols", () => {
  assert.deepStrictEqual(types("Umbrella (UK) and Acme", { clients: ["Umbrella (UK)"] }), ["client"]);
  assert.deepStrictEqual(types("Acme", { clients: [] }), []);
  assert.deepStrictEqual(types("Operation Teal", { projects: ["Operation Teal"] }), ["project"]);
});

test("privacy: the result never contains an original value", () => {
  for (const s of Object.values(CATCHES).flat()) {
    const value = s.match(/[\w@.+-]{6,}$/)?.[0];
    if (value) assert.ok(!JSON.stringify(scan(`x. ${s}\ny`)).includes(value), s);
  }
  assert.deepStrictEqual(Object.keys(scan("Acme").findings[0]).sort(), ["placeholder", "rule", "type"]);
});

test("an alert reports the most serious type", () => {
  assert.strictEqual(mainType(scan("Acme key sk-test1234567890, a@b.example").findings), "api_key");
  assert.strictEqual(mainType(scan("Acme ₹50 lakh").findings), "client");
});

test("large pastes stay fast", () => {
  for (const s of ["a".repeat(200000), "1 ".repeat(100000), "password ".repeat(20000), "a.".repeat(100000), "-----BEGIN ".repeat(20000)]) {
    const start = Date.now();
    scan(s);
    assert.ok(Date.now() - start < 1500, `${s.slice(0, 12)} took ${Date.now() - start} ms`);
  }
});

test("accuracy: samples are balanced and scores stay above the floor", () => {
  const samples = require("./samples.json");
  const report = require("./accuracy.js").score(samples);
  assert.ok(samples.length >= 60 && report.harmless * 2 === samples.length);
  assert.ok(report.precision >= 0.85 && report.recall >= 0.8, JSON.stringify([report.precision, report.recall]));
});
