import { Fragment } from 'react';

import type { CommandResult } from '@/lib/commands/types';
import { echoOf } from '@/lib/parser/parse';
import { newTab } from '@/lib/utils/url';

import { RunLink } from './RunLink';
import { TONE } from './tones';

type Table = Extract<CommandResult, { kind: 'table' }>;

/** A comma list (`Go,Python,GKE`) may break after each comma and nowhere else. */
function breakable(text: string) {
  const parts = text.split(',');
  return parts.map((part, i) => (
    // Parts of one immutable string; their order never changes.
    // eslint-disable-next-line @eslint-react/no-array-index-key
    <Fragment key={i}>
      {part}
      {i < parts.length - 1 && (
        <>
          ,<wbr />
        </>
      )}
    </Fragment>
  ));
}

/**
 * kubectl table output: uppercase headers, columns sized to their content with kubectl's spacing, no
 * truncation. Wide tables scroll inside the terminal output, never the page. On the one-screen layout,
 * where nothing scrolls (ADR 0005), cells wrap only when the table doesn't fit (the last column after
 * commas, others anywhere), since the terminal sits beside the panel there (stage-4 4b, #115).
 */
export function ResultTable({ result, base }: { result: Table; base: string }) {
  return (
    <table className="w-auto border-collapse self-start font-mono text-sm [overflow-wrap:normal] tabular-nums">
      <caption className="sr-only">{echoOf(result.caption)}</caption>
      <thead className="text-text-muted">
        <tr>
          {result.columns.map(({ key, label }) => (
            <th key={key} scope="col" className="pr-[3ch] text-left font-normal whitespace-nowrap last:pr-0">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="text-text">
        {result.rows.map((row, i) => (
          <tr key={i}>
            {result.columns.map(({ key }) => {
              const cell = row[key] ?? '';
              return (
                <td
                  key={key}
                  className="pr-[3ch] align-top whitespace-nowrap last:pr-0 desk:whitespace-normal desk:not-last:[overflow-wrap:anywhere]"
                >
                  {typeof cell === 'string' ? (
                    breakable(cell)
                  ) : cell.run !== undefined ? (
                    <RunLink run={cell.run} base={base} source="link">
                      {cell.text}
                    </RunLink>
                  ) : cell.href !== undefined ? (
                    <a href={cell.href} {...newTab(cell.href)} className="link">
                      {cell.text}
                    </a>
                  ) : cell.tone === undefined ? (
                    cell.text
                  ) : (
                    <span className={TONE[cell.tone]}>{cell.text}</span>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
