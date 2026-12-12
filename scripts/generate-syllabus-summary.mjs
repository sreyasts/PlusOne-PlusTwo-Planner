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

const output = new URL('../src/data/all-syllabus-summary.json', import.meta.url);
const summary = JSON.stringify({
  plusOne: summarize(PLUS_ONE_CHAPTERS),
  plusTwo: summarize(PLUS_TWO_CHAPTERS),
}, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== summary) {
    console.error('Syllabus summary is out of date. Run npm run generate:syllabus-summary.');
    process.exitCode = 1;
  }
} else {
  writeFileSync(output, summary);
}
