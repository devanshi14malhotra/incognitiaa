const test = require("node:test");
const assert = require("node:assert");
const { scan } = require("../extension/detector.js");

test("harmless text passes", () => assert.strictEqual(scan("Fix my for loop").severity, null));
test("client and amount are masked", () => {
  const r = scan("Acme's budget is ₹50 lakh");
  assert.strictEqual(r.safe, "[CLIENT]'s budget is [AMOUNT]");
  assert.strictEqual(r.severity, "high");
});
test("api key is high", () => assert.strictEqual(scan("sk-test1234567890abcdef").severity, "high"));
