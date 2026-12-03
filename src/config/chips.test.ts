import { describe, expect, it } from 'vitest';

import { commandChips } from './chips';

describe('commandChips', () => {
  it("has the concept's ten chips in order once every feature is on", () => {
    expect(commandChips(() => true).map(({ label, command }) => [label, command])).toEqual([
      ['About', 'cluster-info'],
      ['Experience', 'get nodes'],
      ['Projects', 'get pods -n projects'],
      ['Skills', 'top skills'],
      ['Certifications', 'get certificates'],
      ['Achievements', 'get achievements'],
      ['Updates', 'logs updates'],
      ['Step inside a pod', 'exec -it asktrace -- sh'],
      ['Break something', 'chaos start'],
      ['Self-heal', 'delete pod safehaven'],
    ]);
  });

  it('hides the unbuilt ones behind their flags', () => {
    const labels = (on: string[]) => commandChips((flag) => on.includes(flag)).map(({ label }) => label);
    expect(labels([])).toHaveLength(7);
    expect(labels(['podInterior']).slice(7)).toEqual(['Step inside a pod']);
    expect(labels(['chaosMode']).slice(7)).toEqual(['Break something', 'Self-heal']);
  });
});
