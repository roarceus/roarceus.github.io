// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { site } from '@/config/site';
import { $lastRun, runCommand } from '@/lib/state/run';
import { $terminal } from '@/lib/state/terminal';
import { url } from '@/lib/utils/url';

import { ContactManifest } from './ContactManifest';

beforeEach(() => {
  $terminal.set({ entries: [], history: [], announcement: '' });
  $lastRun.set(undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const field = (name: string) => screen.getByLabelText(`${name}:`, { exact: false });

function fill({ name = 'Ada', email = 'ada@example.com', message = 'Hello there, nice cluster!' } = {}) {
  fireEvent.change(field('name'), { target: { value: name } });
  fireEvent.change(field('email'), { target: { value: email } });
  fireEvent.change(field('message'), { target: { value: message } });
}

async function apply() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'kubectl apply' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** Stubs `fetch` with one response (or a network failure) and returns the mock. */
function respond(outcome: { status: number; body: unknown } | 'offline') {
  const fetcher = vi.fn(() =>
    outcome === 'offline'
      ? Promise.reject(new TypeError('Failed to fetch'))
      : Promise.resolve(new Response(JSON.stringify(outcome.body), { status: outcome.status })),
  );
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

/** What the form last printed in the terminal, as text. */
function printed(): string[] {
  const last = $terminal.get().entries.at(-1);
  if (last?.result.kind !== 'lines') return [];
  return [`$ ${last.input}`, ...last.result.lines.map((line) => line.text)];
}
const ECHO = '$ kubectl apply -f contact.yaml';

describe('ContactManifest', () => {
  it("shows the concept's manifest: labels, placeholders, and the kubectl apply button", () => {
    render(<ContactManifest email="hello@example.com" />);
    const form = screen.getByRole('form', { name: 'Contact manifest' });
    expect(form.textContent).toMatch(
      /^apiVersion: v1kind: ContactMessagespec:name:email:message:kubectl apply/,
    );
    expect(field('name').getAttribute('placeholder')).toBe('Ada Lovelace');
    expect(field('email').getAttribute('placeholder')).toBe('ada@example.com');
    expect(field('message').getAttribute('placeholder')).toBe("Saw your cluster. Let's talk.");
    expect(field('email').getAttribute('type')).toBe('email');
    expect(field('message').tagName).toBe('TEXTAREA');
    expect(field('message').getAttribute('rows')).toBe('3');
  });

  it('says where the message goes and links the privacy page in a new tab, which keeps a draft', () => {
    render(<ContactManifest email="hello@example.com" />);
    expect(screen.getByText('Your message goes to Web3Forms, which emails it to me.')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Privacy (opens in a new tab)' });
    expect(link.getAttribute('href')).toBe(url('privacy/'));
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it.each([
    ['name', { name: ' ', email: 'nope', message: '' }, ['spec.name: required']],
    ['email', { email: '', message: '' }, ['spec.email: invalid']],
    ['email', { email: 'not-an-email', message: '' }, ['spec.email: invalid']],
    ['message', { message: '' }, ['spec.message: required']],
    // Our own length rules, which the concept doesn't have, say what to change.
    ['message', { message: 'Hi' }, ['spec.message: invalid', 'Please write at least 10 characters.']],
    [
      'name',
      { name: 'a'.repeat(101) },
      ['spec.name: invalid', 'Please keep your name under 100 characters.'],
    ],
  ])('prints the first error and marks only its field: %s %o', async (name, values, [error, ...hint]) => {
    const fetcher = respond({ status: 200, body: { success: true } });
    render(<ContactManifest email="hello@example.com" />);
    fill(values);
    await apply();

    expect(printed()).toEqual([ECHO, `error: validation failed: ${String(error)}`, ...hint]);
    for (const each of ['name', 'email', 'message'])
      expect(field(each).getAttribute('aria-invalid')).toBe(each === name ? 'true' : null);
    expect(document.activeElement).toBe(field(name));
    expect(fetcher).not.toHaveBeenCalled();
    // The packet turns back at the apiserver.
    expect($lastRun.get()?.request).toEqual({ apply: 'rejected' });
  });

  it('sends the Web3Forms payload, prints the created message, and sends a packet', async () => {
    const fetcher = respond({ status: 200, body: { success: true } });
    render(<ContactManifest email="hello@example.com" />);
    fill();
    await apply();

    expect(fetcher).toHaveBeenCalledTimes(1);
    const [endpoint, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(endpoint).toBe(site.contact.endpoint);
    expect(JSON.parse(init.body as string)).toMatchObject({
      access_key: site.contact.accessKey,
      name: 'Ada',
      email: 'ada@example.com',
      message: 'Hello there, nice cluster!',
    });
    expect(printed()).toEqual([ECHO, 'contactmessage.v1/sohan created']);
    expect($lastRun.get()).toEqual({
      id: $terminal.get().entries.at(-1)?.id,
      request: { apply: 'created' },
    });
    expect((field('name') as HTMLInputElement).value).toBe('');
  });

  it('clears the error once the message is valid', async () => {
    respond({ status: 200, body: { success: true } });
    render(<ContactManifest email="hello@example.com" />);
    fill({ name: '' });
    await apply();
    fill();
    await apply();
    expect(field('name').hasAttribute('aria-invalid')).toBe(false);
  });

  it('keeps the message and offers a retry when offline', async () => {
    respond('offline');
    render(<ContactManifest email="hello@example.com" />);
    fill();
    await apply();

    expect(printed()[1]).toBe('Unable to connect to the server: you seem to be offline.');
    expect((field('message') as HTMLTextAreaElement).value).toBe('Hello there, nice cluster!');
    expect(screen.getByRole('button', { name: 'kubectl apply' }).hasAttribute('disabled')).toBe(false);
    expect($lastRun.get()).toBeUndefined();
  });

  it('points to email when the server fails', async () => {
    respond({ status: 500, body: null });
    render(<ContactManifest email="hello@example.com" />);
    fill();
    await apply();

    expect(printed()[1]).toContain('Error from server (InternalError)');
    const result = $terminal.get().entries.at(-1)?.result;
    expect(result?.kind === 'lines' && result.lines.at(-1)).toMatchObject({
      text: 'hello@example.com',
      href: 'mailto:hello@example.com',
    });
  });

  it('only suggests a retry when the server fails before the data loads', async () => {
    respond({ status: 500, body: null });
    render(<ContactManifest email={undefined} />);
    fill();
    await apply();
    expect(printed().at(-1)).toBe('Please press kubectl apply again in a moment.');
  });

  it('says when the server rejects the message', async () => {
    respond({ status: 422, body: { success: false } });
    render(<ContactManifest email="hello@example.com" />);
    fill();
    await apply();
    expect(printed()[1]).toContain('Error from server (Invalid)');
  });

  it('drops a filled honeypot quietly, without sending', async () => {
    const fetcher = respond({ status: 200, body: { success: true } });
    const { container } = render(<ContactManifest email="hello@example.com" />);
    fill();
    const honeypot = container.querySelector<HTMLInputElement>('input[name="botcheck"]');
    if (!honeypot) throw new Error('no honeypot');
    fireEvent.click(honeypot);
    await apply();

    expect(fetcher).not.toHaveBeenCalled();
    expect(printed()).toEqual([ECHO, 'contactmessage.v1/sohan created']);
  });

  it('repeats what it printed: an error under its field, the rest under the button', async () => {
    render(<ContactManifest email="hello@example.com" />);
    const status = () => screen.getByRole('status');
    expect(status().textContent).toBe('');
    fill({ name: '' });
    await apply();
    expect(status().textContent).toBe('error: validation failed: spec.name: required');
    expect(field('name').getAttribute('aria-describedby')).toBe(status().id);
    expect(field('name').nextElementSibling).toBe(status());
    await act(() => runCommand('help', 'input'));
    expect(status().textContent).toBe('');
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('{"success":true}')));
    fill();
    await apply();
    expect(status().textContent).toBe('contactmessage.v1/sohan created');
    expect(status().previousElementSibling).toBe(screen.getByRole('button'));
  });

  it('ignores a second apply while sending, keeps focus on the button, and hides the old error', async () => {
    let finish: (response: Response) => void = () => undefined;
    const fetcher = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetcher);
    render(<ContactManifest email="hello@example.com" />);
    fill({ name: '' });
    await apply();
    expect(screen.getByRole('status').textContent).toContain('spec.name: required');
    fill();
    screen.getByRole('button', { name: 'kubectl apply' }).focus();
    await apply();

    const sending = screen.getByRole('button', { name: 'Applying...' });
    expect(sending.getAttribute('aria-disabled')).toBe('true');
    // A disabled button would drop keyboard focus.
    expect(sending.hasAttribute('disabled')).toBe(false);
    expect(document.activeElement).toBe(sending);
    expect(screen.getByRole('status').textContent).toBe('');
    fireEvent.click(sending);
    expect(fetcher).toHaveBeenCalledTimes(1);

    await act(async () => {
      finish(new Response('{"success":true}', { status: 200 }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.getByRole('button', { name: 'kubectl apply' }).hasAttribute('aria-disabled')).toBe(false);
  });
});
