// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { site } from '@/config/site';
import { SNAPSHOT } from '@/lib/commands/fixtures';
import { $booth, visitBooth } from '@/lib/state/booth';
import { $lastRun } from '@/lib/state/run';
import { $selection } from '@/lib/state/selection';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminal } from '@/lib/state/terminal';
import { url } from '@/lib/utils/url';

import { startSceneKeys } from '../scene-keys';
import { BoothCard } from './BoothCard';

beforeEach(() => {
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  $terminal.set({ entries: [], history: [], announcement: '' });
  $lastRun.set(undefined);
  $selection.set({ kind: 'node', name: 'personal' });
  $booth.set('hello');
});
afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => {
  act(() => {
    fireEvent.click(button(name));
  });
};
const card = () => document.querySelector<HTMLElement>('[data-booth]');

describe('the hello', () => {
  it('says hello in my words, over a signpost with what I hand out', () => {
    render(<BoothCard />);
    expect(screen.getByRole('region', { name: "Sohan's booth" })).toBe(card());
    expect(screen.getByRole('heading', { name: "Hi, I'm Sohan!" })).toBeTruthy();
    expect(screen.getByText('Look around.')).toBeTruthy();
    expect(screen.getAllByRole('button').map(({ textContent }) => textContent)).toEqual([
      'Send a postcard',
      'Short resume',
      "What I'm up to",
      'Leave the booth',
    ]);
  });

  it.each([
    ['GitHub', SNAPSHOT.profile.links.github],
    ['LinkedIn', SNAPSHOT.profile.links.linkedin],
  ])('opens %s in a new tab', (name, href) => {
    render(<BoothCard />);
    const link = screen.getByRole('link', { name: `${name} (opens in a new tab)` });
    expect(link.getAttribute('href')).toBe(href);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('is over with Leave the booth, which leaves personal selected', () => {
    render(<BoothCard />);
    press('Leave the booth');
    expect($booth.get()).toBeUndefined();
    expect($selection.get()).toEqual({ kind: 'node', name: 'personal' });
  });
});

describe('the short resume', () => {
  it('has the stops from the content, my skills, and the full one in a new tab', () => {
    $booth.set('resume');
    render(<BoothCard />);
    expect(screen.getByRole('region', { name: 'Short resume' })).toBe(card());
    expect(screen.getAllByRole('heading', { level: 3 }).map(({ textContent }) => textContent)).toEqual(
      SNAPSHOT.booth.stops.map(({ where }) => where),
    );
    expect(screen.getByText('Jun to Dec 2025')).toBeTruthy();
    expect(screen.getByText('A bot')).toBeTruthy();
    expect(card()?.textContent).toContain('On board: Kubernetes, React.');
    expect(card()?.textContent).toContain('Certified: CKA.');
    const link = screen.getByRole('link', { name: 'Full resume (PDF) (opens in a new tab)' });
    expect(link.getAttribute('href')).toBe(url('resume.pdf'));
    expect(link.getAttribute('target')).toBe('_blank');
  });
});

describe('the notice board', () => {
  it('has a note for each line', () => {
    $booth.set('now');
    render(<BoothCard />);
    expect(screen.getByRole('region', { name: "What I'm up to" })).toBe(card());
    expect(screen.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
      'Looking for: my next role',
      'Building: this harbor',
    ]);
  });
});

describe('focus', () => {
  it('goes to the card, on to each thing, and back to its plank', () => {
    render(<BoothCard />);
    expect(document.activeElement).toBe(card());
    for (const [plank, back] of [
      ['Send a postcard', 'Back'],
      ['Short resume', 'Roll it up'],
      ["What I'm up to", 'Back to the counter'],
    ] as const) {
      press(plank);
      expect(document.activeElement).toBe(card());
      press(back);
      expect($booth.get()).toBe('hello');
      expect(document.activeElement).toBe(button(plank));
    }
  });

  it('goes back to what opened the booth', () => {
    const opener = document.body.appendChild(document.createElement('button'));
    opener.focus();
    visitBooth();
    const { unmount } = render(<BoothCard />);
    expect(document.activeElement).toBe(card());
    unmount();
    expect(document.activeElement).toBe(opener);
  });

  it('stays where the visitor took it: the prompt a command was typed in', () => {
    const opener = document.body.appendChild(document.createElement('button'));
    opener.focus();
    visitBooth();
    const { unmount } = render(<BoothCard />);
    const prompt = document.body.appendChild(document.createElement('input'));
    prompt.focus();
    unmount();
    expect(document.activeElement).toBe(prompt);
  });
});

describe('the postcard', () => {
  /** Stubs `fetch` with one response, or a network failure. */
  const respond = (outcome: { status: number; body: unknown } | 'offline') => {
    const fetcher = vi.fn(() =>
      outcome === 'offline'
        ? Promise.reject(new TypeError('Failed to fetch'))
        : Promise.resolve(new Response(JSON.stringify(outcome.body), { status: outcome.status })),
    );
    vi.stubGlobal('fetch', fetcher);
    return fetcher;
  };
  const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
  const write = ({ name = 'Ada', email = 'ada@example.com', message = 'Hello there, nice harbor!' } = {}) => {
    for (const [label, value] of [
      ['Your name', name],
      ['Your email', email],
      ['Message', message],
    ] as const)
      fireEvent.change(field(label), { target: { value } });
  };
  const send = () =>
    act(async () => {
      fireEvent.click(button('Stamp and send'));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  const said = () => screen.getByRole('status').textContent;

  beforeEach(() => {
    $booth.set('postcard');
    render(<BoothCard />);
    write({ name: '', email: '', message: '' });
  });

  it('sends through the same endpoint, says so on the card, and starts a new one', async () => {
    const fetcher = respond({ status: 200, body: { success: true } });
    write();
    await send();
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [endpoint, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(endpoint).toBe(site.contact.endpoint);
    expect(JSON.parse(init.body as string)).toMatchObject({
      access_key: site.contact.accessKey,
      name: 'Ada',
      email: 'ada@example.com',
      message: 'Hello there, nice harbor!',
    });
    expect(said()).toBe('Sent! Your postcard is on its way to me.');
    expect(field('Message').value).toBe('');
    expect($lastRun.get()?.request).toEqual({ apply: 'created' });
    // The terminal's live region reads it out, so the card's own says nothing twice.
    expect($terminal.get().announcement).toBe('Sent! Your postcard is on its way to me.');
    expect(screen.getByRole('status').getAttribute('aria-live')).toBe('off');
  });

  it.each([
    ['Your name', { name: ' ' }, 'Please enter your name.'],
    ['Your email', { email: 'nope' }, 'Please enter a valid email address, like name@example.com.'],
    ['Message', { message: 'Hi' }, 'Please write at least 10 characters.'],
  ])('says what is wrong with %s, and goes there', async (label, values, error) => {
    const fetcher = respond({ status: 200, body: { success: true } });
    write(values);
    await send();
    expect(fetcher).not.toHaveBeenCalled();
    expect(said()).toBe(error);
    expect(field(label).getAttribute('aria-invalid')).toBe('true');
    expect(field(label).getAttribute('aria-describedby')).toBe(screen.getByRole('status').id);
    expect(document.activeElement).toBe(field(label));
  });

  it.each([
    ['offline', 'offline' as const, 'Not sent: you seem to be offline.'],
    ['refused', { status: 422, body: { success: false } }, 'Not sent: it was turned down.'],
    ['failed on my end', { status: 500, body: null }, 'Not sent: something went wrong on my end.'],
  ])('keeps every word when it is %s', async (_, outcome, start) => {
    respond(outcome);
    write();
    await send();
    expect(said()).toContain(start);
    expect(field('Your name').value).toBe('Ada');
    expect(field('Message').value).toBe('Hello there, nice harbor!');
  });

  it('is still on its way when the visitor looks away, and says what came of it', async () => {
    let answer = (_: Response) => undefined as unknown;
    const fetcher = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)));
    vi.stubGlobal('fetch', fetcher);
    write();
    await send();
    press('Back');
    press('Send a postcard');
    fireEvent.click(button('Sending...'));
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => {
      answer(new Response('{"success":true}', { status: 200 }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(said()).toBe('Sent! Your postcard is on its way to me.');
    expect(field('Message').value).toBe('');
  });

  it('keeps what is written while the last one is on its way', async () => {
    let answer = (_: Response) => undefined as unknown;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    );
    write();
    await send();
    write({ message: 'And one more thing' });
    await act(async () => {
      answer(new Response('{"success":true}', { status: 200 }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(field('Message').value).toBe('And one more thing');
  });

  it('gives my address when it failed on my end', async () => {
    respond({ status: 500, body: null });
    write();
    await send();
    const link = screen.getByRole('link', { name: SNAPSHOT.profile.links.email });
    expect(link.getAttribute('href')).toBe(`mailto:${SNAPSHOT.profile.links.email}`);
  });

  it('keeps a half-written one while the visitor is away, and Esc ends the booth from it', () => {
    write({ message: 'Hello th' });
    const stop = startSceneKeys();
    fireEvent.keyDown(field('Message'), { key: 'Escape' });
    stop();
    expect($booth.get()).toBeUndefined();
    cleanup();
    $booth.set('postcard');
    render(<BoothCard />);
    expect(field('Message').value).toBe('Hello th');
  });

  it('has the same privacy notice and spam trap as the other form', async () => {
    const fetcher = respond({ status: 200, body: { success: true } });
    expect(screen.getByText('Your message goes to Web3Forms, which emails it to me.')).toBeTruthy();
    const privacy = screen.getByRole('link', { name: 'Privacy (opens in a new tab)' });
    expect(privacy.getAttribute('href')).toBe(url('privacy/'));
    write();
    const trap = card()?.querySelector<HTMLInputElement>('input[name="botcheck"]');
    if (!trap) throw new Error('no spam trap');
    fireEvent.click(trap);
    await send();
    expect(fetcher).not.toHaveBeenCalled();
    expect(said()).toBe('Sent! Your postcard is on its way to me.');
  });
});
