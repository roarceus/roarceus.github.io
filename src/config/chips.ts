import { isEnabled, type FeatureFlag } from './features';

/** The command chips under the prompt (concept behavior inventory §2), in the concept's order. */
export interface CommandChip {
  label: string;
  /** Without the leading `kubectl`. */
  command: string;
}

const CHIPS: readonly (CommandChip & { flag?: FeatureFlag })[] = [
  { label: 'About', command: 'cluster-info' },
  { label: 'Experience', command: 'get nodes' },
  { label: 'Projects', command: 'get pods -n projects' },
  { label: 'Skills', command: 'top skills' },
  { label: 'Certifications', command: 'get certificates' },
  { label: 'Achievements', command: 'get achievements' },
  { label: 'Updates', command: 'logs updates' },
  { label: 'Step inside a pod', command: 'exec -it asktrace -- sh', flag: 'podInterior' },
  { label: 'Break something', command: 'chaos start', flag: 'chaosMode' },
  { label: 'Self-heal', command: 'delete pod safehaven', flag: 'chaosMode' },
];

/** The chips whose feature is on. */
export const commandChips = (isOn: (flag: FeatureFlag) => boolean = isEnabled): CommandChip[] =>
  CHIPS.filter(({ flag }) => flag === undefined || isOn(flag)).map(({ label, command }) => ({
    label,
    command,
  }));
