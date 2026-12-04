import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  normalizeGrade,
  normalizeStream,
  getStreamSubjects,
  getStreamMeta,
} from '../src/data/stream-profiles.js';
import { PLUS_ONE_CHAPTERS, PLUS_ONE_SYLLABUS } from '../src/data/syllabus-plus-one.js';
import { PLUS_TWO_CHAPTERS, PLUS_TWO_SYLLABUS } from '../src/data/syllabus-plus-two.js';
import { getHandbookStatus, RATIONALIZED_CHAPTER_IDS, PENDING_PDF_CHAPTER_IDS } from '../src/utils/handbook-lookup.js';
import { getSubjectExamTip } from '../src/utils/ai_tutor.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

describe('Canonical Stream Profiles, Data Parity & Course Personalization (M1)', () => {
  describe('Grade & Stream Normalizers', () => {
    it('normalizes grade and stream aliases cleanly', () => {
      expect(normalizeGrade('+1')).toBe('+1');
      expect(normalizeGrade(11)).toBe('+1');
      expect(normalizeGrade('plus_one')).toBe('+1');
      expect(normalizeGrade('+2')).toBe('+2');
      expect(normalizeGrade(12)).toBe('+2');
      expect(normalizeGrade(undefined)).toBe('+2');

      expect(normalizeStream('cs')).toBe('cs');
      expect(normalizeStream('Biology_Science')).toBe('bio');
      expect(normalizeStream('commerce')).toBe('commerce');
      expect(normalizeStream('humanities')).toBe('humanities');
      expect(normalizeStream('imp_only')).toBe('imp_only');
      expect(normalizeStream('unknown')).toBe('cs');
    });

    it('supports both 1-arg and 2-arg getStreamSubjects calls without returning stale labels', () => {
      expect(getStreamSubjects('cs')).toEqual(['Physics', 'Chemistry', 'Mathematics', 'Computer Science']);
      expect(getStreamSubjects('+1', 'cs')).toEqual(['Physics', 'Chemistry', 'Mathematics', 'Computer Science']);
      expect(getStreamSubjects('bio')).toEqual(['Physics', 'Chemistry', 'Mathematics', 'Botany', 'Zoology']);
      expect(getStreamSubjects('+2', 'commerce')).toEqual([
        'Accountancy',
        'Business Studies',
        'Economics',
        'Computer Applications',
      ]);
      expect(getStreamSubjects('commerce')).not.toContain('Computer Applications (Commerce)');
      expect(getStreamSubjects('humanities')).toEqual([
        'History',
        'Political Science',
        'Sociology',
        'Economics',
      ]);
      expect(getStreamSubjects('+1', 'imp_only').length).toBe(13);

      // Returns fresh array copy on each call
      const arr = getStreamSubjects('cs');
      arr.push('Mutated');
      expect(getStreamSubjects('cs').length).toBe(4);
    });
  });

  describe('All 10 (grade, stream) getStreamMeta Profiles', () => {
    const expectedMatrix = [
      { grade: '+1', stream: 'cs', activeChap: 50, ratChap: 0, totalChap: 50, activeTasks: 97, term1: 16, term2: 37, practicals: false },
      { grade: '+1', stream: 'bio', activeChap: 56, ratChap: 0, totalChap: 56, activeTasks: 111, term1: 17, term2: 41, practicals: false },
      { grade: '+1', stream: 'commerce', activeChap: 42, ratChap: 0, totalChap: 42, activeTasks: 92, term1: 14, term2: 31, practicals: false },
      { grade: '+1', stream: 'humanities', activeChap: 43, ratChap: 4, totalChap: 47, activeTasks: 87, term1: 15, term2: 34, practicals: false },
      { grade: '+1', stream: 'imp_only', activeChap: 139, ratChap: 4, totalChap: 143, activeTasks: 284, term1: 46, term2: 105, practicals: false },
      { grade: '+2', stream: 'cs', activeChap: 49, ratChap: 0, totalChap: 49, activeTasks: 105, term1: 17, term2: 39, practicals: true },
      { grade: '+2', stream: 'bio', activeChap: 50, ratChap: 0, totalChap: 50, activeTasks: 111, term1: 18, term2: 39, practicals: true },
      { grade: '+2', stream: 'commerce', activeChap: 43, ratChap: 1, totalChap: 44, activeTasks: 76, term1: 14, term2: 30, practicals: true },
      { grade: '+2', stream: 'humanities', activeChap: 48, ratChap: 4, totalChap: 52, activeTasks: 92, term1: 15, term2: 34, practicals: false },
      { grade: '+2', stream: 'imp_only', activeChap: 142, ratChap: 4, totalChap: 146, activeTasks: 281, term1: 48, term2: 106, practicals: false },
    ];

    it.each(expectedMatrix)(
      'computes accurate dynamic counts & milestones for $grade $stream',
      ({ grade, stream, activeChap, ratChap, totalChap, activeTasks, term1, term2, practicals }) => {
        const meta = getStreamMeta(grade, stream);
        expect(meta.grade).toBe(grade);
        expect(meta.stream).toBe(stream);
        expect(meta.label.length).toBeGreaterThan(5);
        expect(meta.shortLabel.length).toBeGreaterThan(2);
        expect(meta.mlLabel.length).toBeGreaterThan(2);
        expect(meta.subjects).toEqual(getStreamSubjects(grade, stream));
        expect(meta.activeChapterCount).toBe(activeChap);
        expect(meta.rationalizedChapterCount).toBe(ratChap);
        expect(meta.totalChapterCount).toBe(totalChap);
        expect(meta.activeTaskCount).toBe(activeTasks);
        expect(meta.termCounts).toEqual({ full: activeChap, term1, term2 });
        expect(meta.totalHours).toBeGreaterThan(50);
        expect(meta.practicals.hasBoardPracticals).toBe(practicals);
        expect(meta.examMilestones.practicals.applicable).toBe(practicals);
        expect(meta.examMilestones.christmas.startDate).toBe('2026-12-08');
        expect(meta.examMilestones.model.startDate).toBe('2027-02-11');
        expect(meta.examMilestones.public.startDate).toBe('2027-03-02');
        expect(meta.highlightFocus.length).toBeGreaterThan(20);
        expect(meta.languageNote).toContain('Part I English');
      }
    );

    it('tailors +1 vs +2 Computer Science framing accurately', () => {
      const p1Cs = getStreamMeta('+1', 'cs');
      const p2Cs = getStreamMeta('+2', 'cs');
      expect(p1Cs.highlightFocus).toContain('Python');
      expect(p1Cs.highlightFocus).not.toContain('C++');
      expect(p2Cs.highlightFocus).toContain('C++');
      expect(p2Cs.highlightFocus).toContain('SQL');
      expect(p2Cs.practicals.subjects).toEqual(['Physics', 'Chemistry', 'Computer Science']);
    });
  });

  describe('Rationalized Tasks & Handbook Status Contracts', () => {
    it('flags all 8 rationalized chapters in canonical syllabi and propagates to tasks', () => {
      const allTasks = [...PLUS_ONE_SYLLABUS, ...PLUS_TWO_SYLLABUS];
      const ratChapIds = new Set(allTasks.filter((t) => t.rationalized).map((t) => t.chapId));
      expect(ratChapIds).toEqual(RATIONALIZED_CHAPTER_IDS);
    });

    it('returns structured getHandbookStatus across available, rationalized, and pending-PDF chapters', () => {
      const availableStatus = getHandbookStatus('+1_Computer_Science_3');
      expect(availableStatus.available).toBe(true);
      expect(availableStatus.reason).toBe('available');
      expect(availableStatus.url).toBe(
        '/handbooks/+1/Computer_Science/Computer_Science/Chapter_03_Components_of_the_Computer_System.pdf'
      );

      const ratStatus = getHandbookStatus('+2_Economics_6');
      expect(ratStatus.available).toBe(false);
      expect(ratStatus.url).toBeNull();
      expect(ratStatus.reason).toBe('rationalized');

      for (const pendingId of PENDING_PDF_CHAPTER_IDS) {
        const pendingStatus = getHandbookStatus(pendingId);
        expect(pendingStatus.available).toBe(false);
        expect(pendingStatus.url).toBeNull();
        expect(pendingStatus.reason).toBe('syllabus_updated_pending_pdf');
        expect(pendingStatus.label.length).toBeGreaterThan(10);
      }

      // Cross-check AI tutor tip parity for pending Python chapters
      expect(getSubjectExamTip('Computer Science', '+1')).toContain('Python 3');
      expect(getSubjectExamTip('Computer Science', '+2')).toContain('C++');
    });
  });

  describe('Derived JSON Data Parity (all-syllabus-summary.json & data/kerala-dhse/*.json)', () => {
    it('keeps src/data/all-syllabus-summary.json mins equal to full chapter minutes', () => {
      const summary = JSON.parse(
        fs.readFileSync(path.resolve(rootDir, 'src/data/all-syllabus-summary.json'), 'utf8')
      );

      const checkGrade = (canonicalObj, summaryObj) => {
        expect(Object.keys(summaryObj)).toEqual(Object.keys(canonicalObj));
        for (const [subject, chaps] of Object.entries(canonicalObj)) {
          expect(summaryObj[subject].length).toBe(chaps.length);
          chaps.forEach((ch, idx) => {
            const expectedMins = ch.parts.reduce((s, p) => s + p.minutes, 0);
            expect(summaryObj[subject][idx].num).toBe(ch.num);
            expect(summaryObj[subject][idx].name).toBe(ch.name);
            expect(summaryObj[subject][idx].term).toBe(ch.term);
            expect(summaryObj[subject][idx].mins).toBe(expectedMins);
            expect(Boolean(summaryObj[subject][idx].rationalized)).toBe(Boolean(ch.rationalized));
          });
        }
      };

      checkGrade(PLUS_ONE_CHAPTERS, summary.plusOne);
      checkGrade(PLUS_TWO_CHAPTERS, summary.plusTwo);
    });

    it('keeps data/kerala-dhse/{science,commerce,humanities}.json in 100% parity with canonical syllabi', () => {
      const files = ['science.json', 'commerce.json', 'humanities.json'];
      for (const file of files) {
        const data = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'data/kerala-dhse', file), 'utf8'));
        for (const subj of data.subjects) {
          const sourceObj = subj.grade === 11 ? PLUS_ONE_CHAPTERS : PLUS_TWO_CHAPTERS;
          const canonicalChaps = sourceObj[subj.subjectName];
          expect(canonicalChaps, `Missing canonical subject for ${file}:${subj.subjectName}`).toBeDefined();
          expect(subj.chapters.length).toBe(canonicalChaps.length);

          canonicalChaps.forEach((ch, idx) => {
            const jsonCh = subj.chapters[idx];
            const totalMins = ch.parts.reduce((s, p) => s + p.minutes, 0);
            expect(jsonCh.chapterNumber).toBe(ch.num);
            expect(jsonCh.title).toBe(ch.name);
            expect(jsonCh.term).toBe(ch.term);
            expect(jsonCh.effort).toBe(ch.effort);
            expect(jsonCh.parts).toEqual(ch.parts);
            expect(jsonCh.recommendedRevisionHours).toBe(Number((totalMins / 60).toFixed(1)));
          });
        }
      }
    });
  });
});
