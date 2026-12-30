import { describe, expect, it } from 'vitest';
import { columnWidthFrom, columnWidthPx } from '../src/graph/GraphSVG';
import { newSheet, sampleTable } from '../src/model/defaults';
import { fromMarkdown, newerVersion, releaseBlocks, since } from '../src/model/notes';
import fs from 'node:fs';

describe('column width as a size', () => {
  for (const kind of ['column', 'grouped', 'contingency'] as const) it(`${kind}: the typed width is the drawn width`, () => {
    const s = newSheet('T', sampleTable(kind), 'Y');
    const a = columnWidthPx(s, 0.3), b = columnWidthPx(s, 0.6);
    expect(a).toBeGreaterThan(1); expect(b).toBeGreaterThan(a);
    const want = (a + b) / 2;
    expect(columnWidthPx(s, columnWidthFrom(s, want))).toBeCloseTo(want, 1);
    expect(columnWidthFrom(s, b)).toBeCloseTo(0.6, 2);
  });
});

describe('release notes', () => {
  const log = '# C\n\n## [1.2.0]\n\n**Head**\n\n- one **two** three\n  goes on\n\n## [1.1.2]\n\ntext [x](http://y)\n\n## [1.1.1]\n\nold\n';
  it('reads headings, items and bold text', () => {
    expect(since(log, '1.2.0', '1.1.2')).toEqual([{ version: '1.2.0', blocks: [{ kind: 'h', text: ['Head'] }, { kind: 'li', text: ['one ', 'two', ' three goes on'] }] }]);
  });
  it('shows every version since the last one, or only this one when it is not known', () => {
    expect(since(log, '1.2.0', '1.1.1').map((v) => v.version)).toEqual(['1.2.0', '1.1.2']);
    expect(since(log, '1.2.0', null).map((v) => v.version)).toEqual(['1.2.0']);
    expect(since(log, '1.1.2', '1.2.0')).toEqual([]);
  });
  it('compares versions', () => { expect(newerVersion('1.10.0', '1.9.9')).toBe(true); expect(newerVersion('1.2.0', '1.2.0')).toBe(false); });
  it('leaves out how to install', () => { expect(releaseBlocks('**New**\n\n- a\n\n## Updating\n\n- b')).toHaveLength(2); expect(fromMarkdown('a `b` c')[0].text).toEqual(['a b c']); });
  it('the changelog has a section for this version', () => {
    const v = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
    expect(since(fs.readFileSync('CHANGELOG.md', 'utf8'), v, null)[0].blocks.length).toBeGreaterThan(2);
  });
});
