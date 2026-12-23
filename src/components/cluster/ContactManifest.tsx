import { useStore } from '@nanostores/react';
import { useId, useRef, useState, type SubmitEvent } from 'react';

import { button, focusRing, inputBorder } from '@/components/ui/recipes';
import { site } from '@/config/site';
import type { Line } from '@/lib/commands/types';
import { CONTACT_NOTICE } from '@/lib/contact/notice';
import { contactPayload, sendContact, toSubmitResult, type SubmitResult } from '@/lib/contact/submit';
import { validateContact, type ContactField, type ContactMessage } from '@/lib/contact/validate';
import { printToTerminal } from '@/lib/state/run';
import { $terminal } from '@/lib/state/terminal';
import { newTab, url } from '@/lib/utils/url';

/**
 * The contact manifest (`kubectl apply -f contact.yaml`, ADR 0005, inventory §3): the concept's YAML form.
 * It validates with the plain form's rules and sends to the same Web3Forms endpoint, so the dashboard
 * never leaves the page. Errors and results print in the terminal. Loaded on demand by the detail panel.
 */

interface Props {
  /** Printed when sending fails, so the visitor can still reach me. Missing until data loads. */
  email: string | undefined;
}

const INPUT = 'kubectl apply -f contact.yaml';
const FIELDS: ContactField[] = ['name', 'email', 'message'];
const EMPTY: ContactMessage = { name: '', email: '', message: '' };
const AUTOCOMPLETE: Record<ContactField, string> = { name: 'name', email: 'email', message: 'off' };
const PLACEHOLDER: Record<ContactField, string> = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  message: "Saw your cluster. Let's talk.",
};

// The concept's 12px field on the one-screen layout; 44px tall and 16px (no iOS zoom) below it. The focus
// ring sits inside the field there: the panel's paged box would clip its sides.
const inputClass = `min-h-11 w-full min-w-0 rounded-md ${inputBorder} bg-bg px-2 py-1 text-base leading-[normal] text-text placeholder:text-text-muted aria-invalid:border-status-failed desk:min-h-0 desk:text-panel desk:leading-[normal] ${focusRing} desk:focus-visible:-outline-offset-3`;

/** The concept's error for a field, plus the plain form's hint for the length rules the concept lacks. */
function errorLines(field: ContactField, value: string, hint: string): Line[] {
  const empty = value.trim() === '';
  const reason = empty && field !== 'email' ? 'required' : 'invalid';
  const error: Line = { text: `error: validation failed: spec.${field}: ${reason}`, tone: 'error' };
  return empty || field === 'email' ? [error] : [error, { text: hint, tone: 'muted' }];
}

function resultLines(result: SubmitResult, email: string | undefined): Line[] {
  switch (result) {
    case 'sent':
      return [{ text: 'contactmessage.v1/sohan created', tone: 'ok' }];
    case 'invalid':
      return [
        { text: 'Error from server (Invalid): the message was not accepted.', tone: 'error' },
        { text: 'Check spec and press kubectl apply again.', tone: 'muted' },
      ];
    case 'offline':
      return [
        { text: 'Unable to connect to the server: you seem to be offline.', tone: 'error' },
        {
          text: "Your message is still here. Press kubectl apply again when you're back online.",
          tone: 'muted',
        },
      ];
    case 'server-error':
      return [
        { text: 'Error from server (InternalError): something went wrong on my end.', tone: 'error' },
        ...(email === undefined
          ? [{ text: 'Please press kubectl apply again in a moment.', tone: 'muted' as const }]
          : [
              { text: 'Press kubectl apply again, or email me:', tone: 'muted' as const },
              { text: email, href: `mailto:${email}` },
            ]),
      ];
  }
}

/**
 * Phones have no terminal and the desk's may be folded, so what the form printed shows in it too: under the
 * field it's about, which may be on another page than the button, or else under the button. The live region
 * already announces it.
 */
function Printed({ id, sending }: { id: string; sending: boolean }) {
  const { entries } = useStore($terminal, { keys: ['entries'] });
  const last = entries.at(-1);
  const lines = !sending && last?.source === 'form' && last.result.kind === 'lines' ? last.result.lines : [];
  return (
    <div id={id} role="status" aria-live="off" className="text-sm not-empty:mt-2.5">
      {lines.map((line) => (
        <p
          key={line.text}
          className={`break-words ${line.tone === 'error' ? 'text-status-failed' : line.tone === 'ok' ? 'text-status-running' : 'text-text-muted'}`}
        >
          {line.href === undefined ? (
            line.text
          ) : (
            <a
              href={line.href}
              {...newTab(line.href)}
              className={`link inline-flex min-h-11 items-center ${focusRing}`}
            >
              {line.text}
            </a>
          )}
        </p>
      ))}
    </div>
  );
}

export function ContactManifest({ email }: Props) {
  const [values, setValues] = useState<ContactMessage>(EMPTY);
  const [invalid, setInvalid] = useState<ContactField | undefined>(undefined);
  const [sending, setSending] = useState(false);
  const formId = useId();
  const printedId = `${formId}-printed`;
  const botcheckRef = useRef<HTMLInputElement>(null);
  const controlsRef = useRef<Partial<Record<ContactField, HTMLInputElement | HTMLTextAreaElement | null>>>(
    {},
  );

  const finish = (result: SubmitResult) => {
    const sent = result === 'sent';
    if (sent) setValues(EMPTY);
    printToTerminal(INPUT, resultLines(result, email), { apply: sent ? 'created' : undefined });
  };

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    const result = validateContact({ ...values, botcheck: botcheckRef.current?.checked ? 'on' : '' });
    if (result.kind === 'invalid') {
      // One error at a time, as the concept.
      const first = FIELDS.find((name) => result.errors[name] !== undefined);
      setInvalid(first);
      if (!first) return;
      printToTerminal(INPUT, errorLines(first, values[first], result.errors[first] ?? ''), {
        apply: 'rejected',
      });
      controlsRef.current[first]?.focus();
      return;
    }
    setInvalid(undefined);
    if (result.kind === 'spam') {
      finish('sent');
      return;
    }
    setSending(true);
    void sendContact(site.contact.endpoint, contactPayload(result.value, site.contact.accessKey)).then(
      (outcome) => {
        finish(toSubmitResult(outcome));
        setSending(false);
      },
    );
  };

  return (
    <form
      aria-label="Contact manifest"
      noValidate
      onSubmit={onSubmit}
      className="flex flex-col font-mono text-panel leading-[1.9] text-text"
    >
      {/* Dropped on a phone on its side, where they would push every field off the first page. */}
      <div className="flex flex-col text-text-muted phone:landscape:hidden">
        <span>apiVersion: v1</span>
        <span>kind: ContactMessage</span>
        <span>spec:</span>
      </div>
      {FIELDS.map((name) => {
        const id = `${formId}-${name}`;
        const props = {
          id,
          name,
          value: values[name],
          placeholder: PLACEHOLDER[name],
          autoComplete: AUTOCOMPLETE[name],
          'aria-invalid': name === invalid ? true : undefined,
          'aria-describedby': name === invalid ? printedId : undefined,
          ref: (element: HTMLInputElement | HTMLTextAreaElement | null) => {
            controlsRef.current[name] = element;
          },
          onChange: (event: { target: { value: string } }) => {
            setValues((current) => ({ ...current, [name]: event.target.value }));
          },
        };
        return (
          <div key={name} className="flex flex-col">
            <label htmlFor={id} className="pl-[2ch]">{`${name}:`}</label>
            {name === 'message' ? (
              <textarea {...props} rows={3} className={`${inputClass} resize-none`} />
            ) : (
              <input {...props} type={name === 'email' ? 'email' : 'text'} className={inputClass} />
            )}
            {name === invalid && <Printed id={printedId} sending={sending} />}
          </div>
        );
      })}
      {/* Honeypot: people never see it, bots fill it in. */}
      <input
        ref={botcheckRef}
        type="checkbox"
        name="botcheck"
        className="hidden"
        tabIndex={-1}
        autoComplete="off"
      />
      {/* One block for the pager with what it printed, so a page break never parts them: pressing the button
          shows its page, which then holds the error too (#305: the taller phone window broke between). */}
      <div className="flex flex-col">
        {/* The concept's button takes the form's mono type, which makes it 39px tall. */}
        <button
          type="submit"
          // Not `disabled`, which would drop keyboard focus; onSubmit ignores a second press.
          aria-disabled={sending || undefined}
          data-cursor={sending ? 'glass' : 'bottle'}
          className={`${button('primary', 'concept')} mt-2.5 self-start py-1.75 font-mono! aria-disabled:opacity-70`}
        >
          {sending ? 'Applying...' : 'kubectl apply'}
        </button>
        {invalid === undefined && <Printed id={printedId} sending={sending} />}
      </div>
      {/* A new tab, so a half-written message isn't lost. Inline, so it stays off the panel's left edge,
          which would clip its focus ring; the padding makes it 44px tall on phones. */}
      <p className="mt-2.5 font-sans leading-normal text-text-muted">
        {CONTACT_NOTICE}{' '}
        <a
          href={url('privacy/')}
          target="_blank"
          rel="noopener"
          data-cursor="hook"
          className={`link phone:py-4 ${focusRing}`}
        >
          Privacy<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </form>
  );
}
