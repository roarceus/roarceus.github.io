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
  /** Where an unsent message stays when the form closes; without one it's gone. */
  draft?: { current: ContactMessage };
}

export const CONTACT_FIELDS: ContactField[] = ['name', 'email', 'message'];
export const EMPTY_MESSAGE: ContactMessage = { name: '', email: '', message: '' };

/**
 * Sending me a message from the dashboard, for the contact manifest and the booth's postcard (#344): the plain
 * form's rules, the same Web3Forms endpoint and spam trap, one error at a time, and the outcome in the terminal,
 * whose live region reads it out. A failed send keeps every word.
 */
export function useContact({ input, invalidLines, resultLines, draft }: ContactOptions) {
  const [values, setValues] = useState<ContactMessage>(draft?.current ?? EMPTY_MESSAGE);
  const [invalid, setInvalid] = useState<ContactField | undefined>(undefined);
  const [sending, setSending] = useState(false);
  /** What the last press of the button came to, until the next one. */
  const [report, setReport] = useState<Line[]>([]);
  const botcheckRef = useRef<HTMLInputElement>(null);
  const controlsRef = useRef<Partial<Record<ContactField, Control | null>>>({});

  const update = (next: ContactMessage) => {
    if (draft) draft.current = next;
    setValues(next);
  };
  const print = (lines: Line[], apply?: 'created' | 'rejected') => {
    setReport(lines);
    printToTerminal(input, lines, { apply });
  };
  const finish = (result: SubmitResult) => {
    const sent = result === 'sent';
    if (sent) update(EMPTY_MESSAGE);
    print(resultLines(result), sent ? 'created' : undefined);
  };

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    const result = validateContact({ ...values, botcheck: botcheckRef.current?.checked ? 'on' : '' });
    if (result.kind === 'invalid') {
      // One error at a time, as the concept.
      const first = CONTACT_FIELDS.find((name) => result.errors[name] !== undefined);
      setInvalid(first);
      if (!first) return;
      print(invalidLines(first, values[first], result.errors[first] ?? ''), 'rejected');
      controlsRef.current[first]?.focus();
      return;
    }
    setInvalid(undefined);
    if (result.kind === 'spam') {
      finish('sent');
      return;
    }
    setSending(true);
    setReport([]);
    void sendContact(site.contact.endpoint, contactPayload(result.value, site.contact.accessKey)).then(
      (outcome) => {
        finish(toSubmitResult(outcome));
        setSending(false);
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
        update({ ...values, [name]: event.target.value });
      },
    }),
  };
}
