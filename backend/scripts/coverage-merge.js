/**
 * One coverage figure for the server from its two suites: the unit tests (`npm run test:cov`, written to
 * ../coverage) and the use-case tests (`npm run test:uc -- --coverage`, written to coverage-uc), which drive the
 * whole application through HTTP and so reach the services and controllers the unit tests mock away.
 *
 * Each suite leaves istanbul's per-file JSON (coverage-final.json); the two are merged file by file and the totals
 * printed as a Markdown table, so CI can add it to the job summary. Measured and shown, not enforced (STATUS P2-17).
 *
 *   node scripts/coverage-merge.js [unit.json] [use-cases.json]
 */
const fs = require('fs');
const path = require('path');
const { createCoverageMap } = require('istanbul-lib-coverage');

const root = path.resolve(__dirname, '..');
const sources = [
  process.argv[2] || path.join(root, 'coverage', 'coverage-final.json'),
  process.argv[3] || path.join(root, 'coverage-uc', 'coverage-final.json'),
];

const map = createCoverageMap({});
const found = sources.filter((file) => fs.existsSync(file));
found.forEach((file) => map.merge(JSON.parse(fs.readFileSync(file, 'utf8'))));

if (!found.length) {
  console.log('No coverage was written: run the unit or use-case tests with --coverage first.');
  process.exit(0);
}

const summary = map.getCoverageSummary();
const row = (name) => {
  const metric = summary[name];
  return `| ${name[0].toUpperCase()}${name.slice(1)} | ${metric.pct}% | ${metric.covered} / ${metric.total} |`;
};

// The files the merged run still leaves least covered, by functions never called: where a next test pays most.
const weakest = map
  .files()
  .map((file) => {
    const functions = map.fileCoverageFor(file).toSummary().functions;
    return { file: path.relative(root, file).replace(/\\/g, '/'), missed: functions.total - functions.covered, ...functions };
  })
  .filter((entry) => entry.missed > 0)
  .sort((a, b) => b.missed - a.missed)
  .slice(0, 10);

console.log(
  [
    `### Server coverage (unit${found.length > 1 ? ' + use-case' : ''} tests)`,
    '',
    '| Metric | Covered | Of |',
    '| --- | --- | --- |',
    row('lines'),
    row('statements'),
    row('functions'),
    row('branches'),
    '',
    '<details><summary>Least covered files, by functions never called</summary>',
    '',
    '| File | Functions | Never called |',
    '| --- | --- | --- |',
    ...weakest.map((entry) => `| ${entry.file} | ${entry.pct}% | ${entry.missed} |`),
    '',
    '</details>',
  ].join('\n'),
);
