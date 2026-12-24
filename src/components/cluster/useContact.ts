import { useStore } from '@nanostores/react';
import { map } from 'nanostores';
import { useRef, useState, type SubmitEvent } from 'react';

import { site } from '@/config/site';
import type { Line } from '@/lib/commands/types';
import { contactPayload, sendContact, toSubmitResult, type SubmitResult } from '@/lib/contact/submit';
import { validateContact, type ContactField, type ContactMessage } from '@/lib/contact/validate';
import { printToTerminal } from '@/lib/state/run';

type Control = HTMLInputElement | HTMLTextAreaElement;

interface ContactOptions {
  /** The command its results print under in the terminal. */
  input: string;
  /** What a field's error says. `hint` is the plain form's sentence about it. */
  invalidLines: (field: ContactField, value: string, hint: string) => Line[];
  resultLines: (result: SubmitResult) => Line[];
  /** Where the message and its sending stay while the form is closed; without one they're gone. */
  kept?: ContactState;
}

export const CONTACT_FIELDS: ContactField[] = ['name', 'email', 'message'];
const EMPTY: ContactMessage = { name: '', email: '', message: '' };

/** A message on its way to me: its words, the field that's wrong, and what came of the last press of the button. */
export const contactState = () =>
  map<{
    values: ContactMessage;
    invalid: ContactField | undefined;
    sending: boolean;
    report: Line[];
  }>({ values: EMPTY, invalid: undefined, sending: false, report: [] });
type ContactState = ReturnType<typeof contactState>;

/**
 * Sending me a message from the dashboard, for the contact manifest and the booth's postcard (#344): the plain
 * form's rules, the same Web3Forms endpoint and spam trap, one error at a time, and the outcome in the terminal,
 * whose live region reads it out. A failed send keeps every word.
 */
export function useContact({ input, invalidLines, resultLines, kept }: ContactOptions) {
  const [$own] = useState(contactState);
  const $state = kept ?? $own;
  const { values, invalid, sending, report } = useStore($state);
  const botcheckRef = useRef<HTMLInputElement>(null);
  const controlsRef = useRef<Partial<Record<ContactField, Control | null>>>({});

  const print = (lines: Line[], apply?: 'created' | 'rejected') => {
    $state.setKey('report', lines);
    printToTerminal(input, lines, { apply });
  };
  const finish = (result: SubmitResult) => {
    const sent = result === 'sent';
    // What was written while it was on its way is another message.
    if (sent && $state.get().values === values) $state.setKey('values', EMPTY);
    print(resultLines(result), sent ? 'created' : undefined);
  };

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if ($state.get().sending) return;
    const result = validateContact({ ...values, botcheck: botcheckRef.current?.checked ? 'on' : '' });
    if (result.kind === 'invalid') {
      // One error at a time, as the concept.
      const first = CONTACT_FIELDS.find((name) => result.errors[name] !== undefined);
      $state.setKey('invalid', first);
      if (!first) return;
      print(invalidLines(first, values[first], result.errors[first] ?? ''), 'rejected');
      controlsRef.current[first]?.focus();
      return;
    }
    $state.setKey('invalid', undefined);
    if (result.kind === 'spam') {
      finish('sent');
      return;
    }
    $state.setKey('sending', true);
    $state.setKey('report', []);
    void sendContact(site.contact.endpoint, contactPayload(result.value, site.contact.accessKey)).then(
      (outcome) => {
        finish(toSubmitResult(outcome));
        $state.setKey('sending', false);
      },
    );
  };

  return {
    invalid,
    sending,
    report,
    onSubmit,
    botcheckRef,
    /** What a field's control needs, whatever it looks like. */
    control: (name: ContactField) => ({
      name,
      value: values[name],
      'aria-invalid': name === invalid ? true : undefined,
      ref: (element: Control | null) => {
        controlsRef.current[name] = element;
      },
      onChange: (event: { target: { value: string } }) => {
        $state.setKey('values', { ...$state.get().values, [name]: event.target.value });
      },
    }),
  };
}
