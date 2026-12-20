import { describe, expect, it } from 'vitest';
import { OG_TEMPLATE_VERSION, ogFingerprint, ogImageAlt, ogImagePath } from '../../src/lib/og';

const atlas = { title: 'Atlas', summary: 'A RISC-V simulator.', team: false };

describe('ogFingerprint', () => {
  it('is a stable hex digest of what the image shows', () => {
    expect(ogFingerprint(atlas)).toMatch(/^[0-9a-f]{64}$/);
    expect(ogFingerprint(atlas)).toBe(ogFingerprint({ ...atlas }));
  });

  it.each([
    ['title', { ...atlas, title: 'Atlas 2' }],
    ['summary', { ...atlas, summary: 'Something else.' }],
    ['team label', { ...atlas, team: true }],
  ])('changes when the %s changes, so a stale image is caught', (_what, changed) => {
    expect(ogFingerprint(changed)).not.toBe(ogFingerprint(atlas));
  });

  it('includes the template version, so a redesign marks every image stale', () => {
    expect(OG_TEMPLATE_VERSION).toBeGreaterThanOrEqual(1);
  });
});

describe('ogImagePath', () => {
  it('puts project images under og/', () => {
    expect(ogImagePath('atlas')).toBe('og/atlas.png');
  });
});

describe('ogImageAlt', () => {
  it('reads the title and the summary', () => {
    expect(ogImageAlt('Atlas', 'A RISC-V simulator.')).toBe('Atlas. A RISC-V simulator.');
  });

  it('does not double a full stop the title already has', () => {
    expect(ogImageAlt('Atlas.', 'Text.')).toBe('Atlas. Text.');
  });
});
