import { useEffect, useState } from 'react';

import type { CommandResult, Line } from '@/lib/commands/types';

import { ResultTable } from './ResultTable';
import { RunLink } from './RunLink';
import { TONE } from './tones';

/**
 * Renders a command result as React elements (design doc stage-3 §5.2): text stays text, so nothing a
 * visitor types or links can become markup. Shared by the terminal and, in Task 7, the phone sheet.
 */

/** Delay between streamed lines (`logs -f`). */
const STREAM_STEP_MS = 120;

function LineView({ line, base }: { line: Line; base: string }) {
  const content =
    line.parts !== undefined ? (
      line.parts.map((part, i) =>
        typeof part === 'string' ? (
          part
        ) : (
          // Parts of one immutable line; their order never changes.
          // eslint-disable-next-line @eslint-react/no-array-index-key
          <RunLink key={i} run={part.run} base={base} source="link">
            {part.text}
          </RunLink>
        ),
      )
    ) : line.run !== undefined ? (
      <RunLink run={line.run} base={base} source="link">
        {line.text}
      </RunLink>
    ) : line.href !== undefined ? (
      <a
        href={line.href}
        className="link"
        {...(/^https?:/i.test(line.href) && { target: '_blank', rel: 'noopener noreferrer' })}
      >
        {line.text}
      </a>
    ) : (
      line.text
    );
  return (
    <p className={`whitespace-pre desk:whitespace-pre-wrap ${line.tone ? TONE[line.tone] : 'text-text'}`}>
      {content}
    </p>
  );
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function Lines({
  lines,
  stream = false,
  base,
}: {
  lines: Line[];
  stream?: boolean | undefined;
  base: string;
}) {
  const [shown, setShown] = useState(() => (stream && !prefersReducedMotion() ? 1 : lines.length));
  useEffect(() => {
    if (shown >= lines.length) return;
    const timer = setTimeout(() => {
      setShown((count) => count + 1);
    }, STREAM_STEP_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [shown, lines.length]);
  return (
    <div className="font-mono text-sm">
      {lines.slice(0, shown).map((line, i) => (
        <LineView key={i} line={line} base={base} />
      ))}
    </div>
  );
}

/** The output, then the lines printed under it (`after`: a badge unlock, `get badges`' footer). */
export function ResultView({ result, base }: { result: CommandResult; base: string }) {
  return result.after === undefined ? (
    <Output result={result} base={base} />
  ) : (
    <>
      <Output result={result} base={base} />
      <Lines lines={result.after} base={base} />
    </>
  );
}

function Output({ result, base }: { result: CommandResult; base: string }) {
  switch (result.kind) {
    case 'table':
      return result.warning === undefined ? (
        <ResultTable result={result} base={base} />
      ) : (
        <>
          <p className="font-mono text-sm text-text-muted">{result.warning}</p>
          <ResultTable result={result} base={base} />
        </>
      );
    case 'yaml':
      return <pre className="font-mono text-sm text-text desk:whitespace-pre-wrap">{result.text}</pre>;
    case 'lines':
      return <Lines lines={result.lines} stream={result.stream} base={base} />;
    case 'detail':
      return <Lines lines={result.lines} base={base} />;
    case 'action':
      return <Lines lines={result.lines ?? []} base={base} />;
    case 'error':
      return (
        <div className="font-mono text-sm">
          <p className="whitespace-pre-wrap text-status-failed">{result.message}</p>
          {result.suggestion !== undefined && (
            <p className={TONE.warn}>
              Did you mean this?{' '}
              <RunLink run={result.suggestion} base={base} source="link">
                {result.suggestion}
              </RunLink>
            </p>
          )}
        </div>
      );
  }
}
