/** The command buttons at the bottom of the harbor (concept behavior inventory §2, #359), in the concept's order. */
export interface CommandChip {
  label: string;
  /** Without the leading `kubectl`. */
  command: string;
  /**
   * Where it shows: a section under `Explore`, or one that acts on the cluster. `break` shows only while a pod can still
   * break, and `heal` only while one fails.
   */
  group: 'section' | 'pod' | 'break' | 'heal';
}

const CHIPS: readonly CommandChip[] = [
  { label: 'About', command: 'cluster-info', group: 'section' },
  { label: 'Experience', command: 'get nodes', group: 'section' },
  { label: 'Projects', command: 'get pods -n projects', group: 'section' },
  { label: 'Skills', command: 'top skills', group: 'section' },
  { label: 'Certifications', command: 'get certificates', group: 'section' },
  { label: 'Achievements', command: 'get achievements', group: 'section' },
  { label: 'Updates', command: 'logs updates', group: 'section' },
  { label: 'Step inside a pod', command: 'exec -it asktrace -- sh', group: 'pod' },
  { label: 'Break something', command: 'chaos start', group: 'break' },
  // Heals what Break something broke (#256): one real command, so it never goes stale (ADR 0012).
  { label: 'Self-heal', command: 'delete po --field-selector=status.phase=Failed', group: 'heal' },
];

/** The chips, as fresh objects. */
export const commandChips = (): CommandChip[] => CHIPS.map((chip) => ({ ...chip }));
