/* global process, console, fetch */
// Used by .github/workflows/compare-models.yml: same sample texts through several models.
const key = (process.env.OPENROUTER_API_KEY ?? '').replace(/\s/g, '');
if (!key) {
  console.log('::error::OPENROUTER_API_KEY is not set');
  process.exit(1);
}
const models = (process.env.MODELS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const languages = (process.env.LANGUAGES ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const samples = [
  'Unified Health Record Database System',
  'Team Lead Name: Priya Sharma, Pune Institute of Technology',
  'Accessing old health records is difficult because of fragmented systems, which leads to repeated tests and delayed treatment.',
  'Nearly 25% of patients report problems accessing their records; up to 50% of records are incomplete.',
  'Key Features: real-time updates, interoperability with existing systems, user-friendly interface',
  '1. Unified Record Database using Blockchain',
  'Revenue model: subscription for hospitals, from Rs 2,500 a month (www.example.org)',
  'Thank you. Questions?',
];

const system =
  'You translate slide text. Keep numbers, currency, percentages, URLs and personal names exactly. ' +
  'Translate every other word, including headings and numbered items. Keep the meaning and a short slide style. ' +
  'Answer with a JSON array of strings, one per input item, in the same order, and nothing else.';

for (const language of languages) {
  for (const model of models) {
    const started = Date.now();
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0,
        usage: { include: true },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: `Translate into ${language}:\n` + JSON.stringify(samples) },
        ],
      }),
    });
    const body = await res.json().catch(() => ({}));
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`\n===== ${language} | ${model} | HTTP ${res.status} | ${secs} s`);
    if (!res.ok) {
      console.log(JSON.stringify(body.error ?? body).slice(0, 300));
      continue;
    }
    const text = body.choices?.[0]?.message?.content ?? '';
    let list = null;
    try {
      list = JSON.parse(text.replace(/^```(?:json)?|```$/gm, '').trim());
    } catch {
      // printed as plain text below
    }
    if (Array.isArray(list))
      samples.forEach((s, i) => console.log(`- ${s}\n  -> ${list[i] ?? '(missing)'}`));
    else console.log(text.slice(0, 1500));
    const u = body.usage ?? {};
    console.log(`tokens in ${u.prompt_tokens} out ${u.completion_tokens} cost $${u.cost ?? '?'}`);
  }
}
