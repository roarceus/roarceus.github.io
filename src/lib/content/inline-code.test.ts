import { describe, expect, it } from 'vitest';

import { splitCode } from './inline-code';

describe('splitCode', () => {
  it('marks backticked spans as code and keeps the text around them', () => {
    expect(splitCode('like `get pods`: names')).toEqual([
      { text: 'like ', code: false },
      { text: 'get pods', code: true },
      { text: ': names', code: false },
    ]);
  });

  it('handles code at the start, two spans, and text with none', () => {
    expect(splitCode('`a` or `b`')).toEqual([
      { text: 'a', code: true },
      { text: ' or ', code: false },
      { text: 'b', code: true },
    ]);
    expect(splitCode('plain')).toEqual([{ text: 'plain', code: false }]);
  });

  it('leaves an unpaired backtick as text', () => {
    expect(splitCode('one ` left')).toEqual([{ text: 'one ` left', code: false }]);
  });
});
