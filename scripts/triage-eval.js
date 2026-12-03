// scripts/triage-eval.js: score the triage helper on the 30 labeled inquiries in tests/fixtures/triage-inquiries.json.
//   node scripts/triage-eval.js            the keyword rules only (needs nothing)
//   ANTHROPIC_API_KEY=<key> node scripts/triage-eval.js --ai          the real model on the Anthropic API (costs under a cent)
//   TRIAGE_MODEL_ID=<bedrock id> node scripts/triage-eval.js --ai     or on Bedrock, using your AWS credentials
// Prints accuracy for the inquiry type, the pillar and the priority, and every miss, so a person can read what went wrong.
const fixtures = require('../tests/fixtures/triage-inquiries.json');
const { triageInquiry, rulesTriage, pickEngine } = require('../src/lib/triage');

async function main() {
  const useAi = process.argv.includes('--ai');
  const engine = pickEngine(process.env);
  if (useAi && !engine) { console.error('Set ANTHROPIC_API_KEY (or TRIAGE_MODEL_ID for Bedrock) first.'); process.exit(2); }
  const score = { inquiry_type: 0, pillar: 0, priority: 0, all3: 0 };
  const misses = [];
  let fellBack = 0;
  for (const f of fixtures) {
    const input = { message: f.message, involvement: f.involvement, giving_range: f.giving_range };
    const got = useAi ? await triageInquiry(input) : rulesTriage(input);
    if (got.source !== (useAi ? 'ai' : 'rules')) fellBack += 1;
    const ok = { inquiry_type: got.inquiry_type === f.expected.inquiry_type, pillar: (got.pillar ?? null) === (f.expected.pillar ?? null), priority: got.priority === f.expected.priority };
    for (const k of Object.keys(ok)) if (ok[k]) score[k] += 1;
    if (ok.inquiry_type && ok.pillar && ok.priority) score.all3 += 1;
    else misses.push(`#${f.id} ${Object.entries(ok).filter(([, v]) => !v).map(([k]) => `${k}: expected ${f.expected[k]}, got ${got[k]}`).join('; ')}`);
  }
  const n = fixtures.length;
  const pct = (x) => `${x}/${n} (${Math.round((100 * x) / n)}%)`;
  if (useAi && fellBack === fixtures.length) {
    console.log(`The model never answered: all ${fellBack} messages fell back to the keyword rules (see the [triage] lines above for why).`);
    console.log('The scores below are the KEYWORD RULES, not the AI. Do not report them as AI accuracy.\n');
  }
  console.log(`Engine: ${useAi && fellBack < fixtures.length ? `AI (${engine.kind}, ${engine.modelId})` : 'keyword rules'}${fellBack ? `, ${fellBack} of ${fixtures.length} fell back` : ''}`);
  console.log(`Inquiry type: ${pct(score.inquiry_type)}\nPillar:       ${pct(score.pillar)}\nPriority:     ${pct(score.priority)}\nAll three:    ${pct(score.all3)}`);
  if (misses.length) console.log(`\nMisses:\n${misses.join('\n')}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
