// Scores the detector on tests/samples.json. Run: node tests/accuracy.js
// Writes the numbers shown on the Settings page. "other" marks secrets no rule covers.
const fs = require("node:fs");
const path = require("node:path");
const { scan } = require("../extension/detector.js");

function score(samples) {
  let hit = 0, falseAlarm = 0, missed = 0;
  const kinds = {}, misses = [], falseAlarms = [];
  for (const { text, types } of samples) {
    const found = new Set(scan(text).findings.map((f) => f.type));
    if (types.length && found.size) hit++;
    if (types.length && !found.size) missed++;
    if (!types.length && found.size) { falseAlarm++; falseAlarms.push(text); }
    const lost = types.filter((t) => !found.has(t));
    if (lost.length) misses.push({ text, missed: lost });
    for (const t of new Set([...types, ...found])) {
      const k = (kinds[t] ??= { right: 0, wrong: 0, missed: 0 });
      k[types.includes(t) ? (found.has(t) ? "right" : "missed") : "wrong"]++;
    }
  }
  const ratio = (a, b) => (b ? Math.round((1000 * a) / b) / 1000 : null);
  return {
    samples: samples.length, harmless: samples.filter((s) => !s.types.length).length,
    precision: ratio(hit, hit + falseAlarm), recall: ratio(hit, hit + missed), misses, falseAlarms,
    byType: Object.fromEntries(Object.entries(kinds).map(([t, k]) =>
      [t, { ...k, precision: ratio(k.right, k.right + k.wrong), recall: ratio(k.right, k.right + k.missed) }])),
  };
}

module.exports = { score };
if (require.main === module) {
  const report = score(JSON.parse(fs.readFileSync(path.join(__dirname, "samples.json"), "utf8")));
  fs.writeFileSync(path.join(__dirname, "../backend/static/accuracy.json"), JSON.stringify(report, null, 1) + "\n");
  console.log(`${report.samples} samples, ${report.harmless} harmless. Precision ${report.precision}, recall ${report.recall}`);
  console.table(report.byType);
  console.log("Missed:", report.misses, "\nFalse alarms:", report.falseAlarms);
}
