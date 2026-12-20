import { describe, expect, it } from 'vitest';
import { withBase } from '../../src/lib/url';

describe('withBase', () => {
  it('joins a relative path to the root base', () => {
    expect(withBase('asish_resume.pdf', '/')).toBe('/asish_resume.pdf');
  });

  it('joins a path to a sub-folder base without doubling slashes', () => {
    expect(withBase('/quick', '/site/')).toBe('/site/quick');
    expect(withBase('quick', '/site')).toBe('/site/quick');
  });

  it('returns the base itself for an empty path', () => {
    expect(withBase('', '/site/')).toBe('/site/');
  });

  it('leaves absolute URLs, mailto links and fragments alone', () => {
    expect(withBase('https://github.com', '/site/')).toBe('https://github.com');
    expect(withBase('mailto:a@b.c', '/site/')).toBe('mailto:a@b.c');
    expect(withBase('#contact', '/site/')).toBe('#contact');
  });

  it('defaults to the configured base URL', () => {
    expect(withBase('quick')).toBe('/quick');
  });
});
