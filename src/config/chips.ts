/** The command chips under the prompt (concept behavior inventory §2), in the concept's order. */
export interface CommandChip {
  label: string;
  /** Without the leading `kubectl`. */
  command: string;
}

const CHIPS: readonly CommandChip[] = [
  { label: 'About', command: 'cluster-info' },
  { label: 'Experience', command: 'get nodes' },
  { label: 'Projects', command: 'get pods -n projects' },
  { label: 'Skills', command: 'top skills' },
  { label: 'Certifications', command: 'get certificates' },
  { label: 'Achievements', command: 'get achievements' },
  { label: 'Updates', command: 'logs updates' },
  { label: 'Step inside a pod', command: 'exec -it asktrace -- sh' },
  { label: 'Break something', command: 'chaos start' },
  { label: 'Self-heal', command: 'delete pod safehaven' },
];

/** The chips, as fresh objects. */
export const commandChips = (): CommandChip[] => CHIPS.map((chip) => ({ ...chip }));
