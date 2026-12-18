/** The command buttons under the prompt (concept behavior inventory §2), in the concept's order. */
export interface CommandChip {
  label: string;
  /** Without the leading `kubectl`. */
  command: string;
  /** Acts on the cluster rather than showing a part of it: drawn outlined (#305). */
  acts?: true;
}

const CHIPS: readonly CommandChip[] = [
  { label: 'About', command: 'cluster-info' },
  { label: 'Experience', command: 'get nodes' },
  { label: 'Projects', command: 'get pods -n projects' },
  { label: 'Skills', command: 'top skills' },
  { label: 'Certifications', command: 'get certificates' },
  { label: 'Achievements', command: 'get achievements' },
  { label: 'Updates', command: 'logs updates' },
  { label: 'Step inside a pod', command: 'exec -it asktrace -- sh', acts: true },
  { label: 'Break something', command: 'chaos start', acts: true },
  // Heals what Break something broke (#256): one real command, so the chip never goes stale (ADR 0012).
  { label: 'Self-heal', command: 'delete po --field-selector=status.phase=Failed', acts: true },
];

/** The chips, as fresh objects. */
export const commandChips = (): CommandChip[] => CHIPS.map((chip) => ({ ...chip }));
