import { describe, expect, it } from 'vitest';

import { commandChips } from './chips';

describe('commandChips', () => {
  it("has the concept's ten chips in order, Self-heal's command aside (ADR 0012)", () => {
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
      ['Self-heal', 'delete po --field-selector=status.phase=Failed'],
    ]);
  });

  it('says which are sections, and what the others do (#359)', () => {
    const groups = commandChips().map(({ group }) => group);
    expect(groups).toEqual([...Array.from({ length: 7 }, () => 'section'), 'pod', 'break', 'heal']);
  });
});
