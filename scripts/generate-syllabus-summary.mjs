import { readFileSync, writeFileSync } from 'node:fs';
import { PLUS_ONE_CHAPTERS } from '../src/data/syllabus-plus-one.js';
import { PLUS_TWO_CHAPTERS } from '../src/data/syllabus-plus-two.js';

function summarize(syllabus) {
  return Object.fromEntries(
    Object.entries(syllabus).map(([subject, chapters]) => [
      subject,
      chapters.map(({ num, name, term, parts, rationalized }) => ({
        num,
        name,
        term,
        mins: parts.reduce((total, part) => total + part.minutes, 0),
        ...(rationalized ? { rationalized: true } : {}),
      })),
    ]),
  );
}

const summary = {
  plusOne: summarize(PLUS_ONE_CHAPTERS),
  plusTwo: summarize(PLUS_TWO_CHAPTERS),
};
const serialized = JSON.stringify(summary).replaceAll('<', '\\u003c');
const outputs = [
  [new URL('../src/data/all-syllabus-summary.json', import.meta.url),
    JSON.stringify(summary, null, 2) + '\n'],
];

for (const grade of ['one', 'two']) {
  const page = new URL(`../pages/syllabus-plus-${grade}.html`, import.meta.url);
  const html = readFileSync(page, 'utf8');
  const marker = /^([ \t]*const SYLLABUS_DATA = ).*;$/gm;
  if ([...html.matchAll(marker)].length !== 1) {
    throw new Error(`Expected exactly one syllabus data block in ${page.pathname}`);
  }
  outputs.push([page, html.replace(marker, (_, prefix) => `${prefix}${serialized};`)]);
}

for (const [output, contents] of outputs) {
  if (process.argv.includes('--check')) {
    if (readFileSync(output, 'utf8') !== contents) {
      console.error(`Outdated: ${output.pathname}. Run npm run generate:syllabus-summary.`);
      process.exitCode = 1;
    }
  } else {
    writeFileSync(output, contents);
  }
}
