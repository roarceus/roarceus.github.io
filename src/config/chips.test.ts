import { describe, expect, it } from 'vitest';

import { commandChips } from './chips';

describe('commandChips', () => {
  it("has the concept's ten chips in order", () => {
    expect(commandChips().map(({ label, command }) => [label, command])).toEqual([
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
});
