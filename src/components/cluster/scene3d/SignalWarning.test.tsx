// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { CLEAR, SignalWarning, type Warning } from './SignalWarning';

afterEach(cleanup);
const ERROR = 'Unable to connect to the server: net/http: TLS handshake timeout';

function setup() {
  const view = render(<SignalWarning {...CLEAR} />);
  const text = (selector: string) => view.container.querySelector(selector)?.textContent;
  return {
    show: (next: Partial<Warning>) => {
      view.rerender(<SignalWarning {...CLEAR} {...next} />);
    },
    text,
    alert: () => text('[role="alert"]'),
    status: () => text('[role="status"]'),
  };
}

describe('SignalWarning', () => {
  it('shows nothing while all is clear', () => {
    const { text, alert, status } = setup();
    expect([alert(), status()]).toEqual(['', '']);
    expect([text('[data-warning]'), text('[data-lost]'), text('[data-signal-note]')]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('counts down for the eyes, and says it once', () => {
    const { show, text, alert } = setup();
    show({ losing: true, left: 9 });
    expect(text('[data-warning]')).toBe('9Losing connection to sohan-clusterTurn back toward the lighthouse');
    const said = alert();
    expect(said).toBe('Losing connection to sohan-cluster. Turn back toward the lighthouse.');
    show({ losing: true, left: 8, homeward: true });
    expect(text('[data-warning]')).toContain('Signal coming back, keep going');
    expect(alert()).toBe(said);
  });

  it('types the error in the words of kubectl, line by line', () => {
    const { show, text, alert } = setup();
    show({ dark: true });
    expect(text('[data-lost]')).toBe('');
    show({ dark: true, error: 1 });
    expect(text('[data-lost]')).toBe('$ kubectl get nodes\n');
    expect(alert()).toBe('');
    show({ dark: true, error: 2 });
    expect(text('[data-lost]')).toBe(`$ kubectl get nodes\n${ERROR}`);
    expect(alert()).toBe(ERROR);
    show({ dark: true, error: 3 });
    expect(text('[data-lost]')).toContain('Looking for you...');
  });

  it('says how it ended', () => {
    const { show, text, status } = setup();
    show({ note: 'Reconnected to sohan-cluster' });
    expect(status()).toBe('Reconnected to sohan-cluster');
    expect(text('[data-signal-note]')).toBe('Reconnected to sohan-cluster');
  });
});
