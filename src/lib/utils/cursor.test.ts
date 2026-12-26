import { describe, expect, it } from 'vitest';

import { commandChips } from '@/config/chips';

import { cursorForRun } from './cursor';

describe('cursorForRun (#338)', () => {
  it.each([
    ['kubectl exec -it asktrace -- sh', 'doors'],
    ['kubectl chaos start', 'storm'],
    ['kubectl delete pod asktrace', 'storm'],
    ['kubectl delete po --field-selector=status.phase=Failed', 'ring'],
    ['kubectl rollout restart deploy/asktrace', 'ring'],
    ['kubectl scale deploy/asktrace --replicas=3', 'steam'],
    ['kubectl apply -f contact.yaml', 'bottle'],
    ['kubectl describe pod asktrace', 'hook'],
    ['kubectl get pods -l skill=go', 'hook'],
    // A name is no verb.
    ['kubectl describe pod delete-me', 'hook'],
    ['help', 'hook'],
  ])('%s: %s', (run, cursor) => {
    expect(cursorForRun(run)).toBe(cursor);
  });

  it('tells the command buttons apart that act on the cluster', () => {
    const acting = commandChips().filter(({ group }) => group !== 'section');
    expect(acting.map(({ label, command }) => [label, cursorForRun(`kubectl ${command}`)])).toEqual([
      ['Step inside a pod', 'doors'],
      ['Break something', 'storm'],
      ['Self-heal', 'ring'],
    ]);
  });
});
