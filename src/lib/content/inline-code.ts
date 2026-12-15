export interface TextPart {
  text: string;
  code: boolean;
}

/** Splits a plain content field on its `backticked` spans, so a page can show them as code. */
export function splitCode(text: string): TextPart[] {
  return text
    .split(/(`[^`]+`)/)
    .filter((part) => part !== '')
    .map((part) =>
      /^`[^`]+`$/.test(part) ? { text: part.slice(1, -1), code: true } : { text: part, code: false },
    );
}
