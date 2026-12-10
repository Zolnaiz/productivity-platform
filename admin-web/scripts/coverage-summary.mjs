/**
 * Prints the web test coverage (STATUS P2-17) as a Markdown table, for CI's job summary: reads the json summary
 * vitest writes with `--coverage` (vite.config.ts test.coverage) and states lines, statements, functions and
 * branches. Measured only; nothing fails on a low number.
 *
 *   node scripts/coverage-summary.mjs [coverage/coverage-summary.json] >> "$GITHUB_STEP_SUMMARY"
 */
import { readFileSync } from 'node:fs';

const file = process.argv[2] ?? 'coverage/coverage-summary.json';
const { total } = JSON.parse(readFileSync(file, 'utf8'));
const row = (name, key) => `| ${name} | ${total[key].pct}% | ${total[key].covered} / ${total[key].total} |`;

console.log(
  [
    '### Web test coverage',
    '',
    '| Measure | Covered | Count |',
    '|---|---|---|',
    row('Lines', 'lines'),
    row('Statements', 'statements'),
    row('Functions', 'functions'),
    row('Branches', 'branches'),
  ].join('\n'),
);
