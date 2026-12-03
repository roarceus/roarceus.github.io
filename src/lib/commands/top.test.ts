import { describe, expect, it } from 'vitest';

import { SNAPSHOT } from './fixtures';
import { as, exec } from './test-utils';

describe('top skills', () => {
  it('shows the rated skills, highest first, as the concept bar', async () => {
    const table = as(await exec('kubectl top skills'), 'table');
    expect(table.caption).toBe('kubectl top skills');
    expect(table.columns.map((column) => column.label)).toEqual(['SKILL', 'LEVEL']);
    expect(table.rows).toEqual([
      { skill: { text: 'AWS', run: 'kubectl get pods -l skill=aws' }, level: '########.. 4/5' },
      { skill: { text: 'GCP', run: 'kubectl get pods -l skill=gcp' }, level: '######.... 3/5' },
    ]);
  });

  it('keeps the 12 highest, ties in content order, and quotes names with spaces', async () => {
    const items = Array.from({ length: 14 }, (_, i) => ({ name: `S${String(i)}`, level: i < 2 ? 5 : 3 }));
    const snapshot = {
      ...SNAPSHOT,
      skills: [
        { category: 'A', items: [...items.slice(2), { name: 'Claude Code', level: 5 }] },
        { category: 'B', items: items.slice(0, 2) },
      ],
    };
    const { rows } = as(await exec('kubectl top skills', { snapshot }), 'table');
    expect(rows).toHaveLength(12);
    expect(rows.slice(0, 4)).toEqual([
      {
        skill: { text: 'Claude Code', run: 'kubectl get pods -l "skill=claude code"' },
        level: '########## 5/5',
      },
      { skill: { text: 'S0', run: 'kubectl get pods -l skill=s0' }, level: '########## 5/5' },
      { skill: { text: 'S1', run: 'kubectl get pods -l skill=s1' }, level: '########## 5/5' },
      { skill: { text: 'S2', run: 'kubectl get pods -l skill=s2' }, level: '######.... 3/5' },
    ]);
  });

  it('runs a quoted selector that finds the pods using a two-word skill', async () => {
    const [first] = SNAPSHOT.projects;
    if (!first) throw new Error('fixture');
    const snapshot = {
      ...SNAPSHOT,
      projects: [{ ...first, tech: ['Claude Code'] }],
      skills: [{ category: 'AI', items: [{ name: 'Claude Code', level: 4 }] }],
    };
    const [row] = as(await exec('kubectl top skills', { snapshot }), 'table').rows;
    const skill = row?.skill;
    if (typeof skill !== 'object' || skill.run === undefined) throw new Error('no run');
    const result = as(await exec(skill.run, { snapshot }), 'table');
    expect(result.rows).toHaveLength(1);
    expect(result.filter).toEqual({ skill: 'claude code' });
  });

  it('says the metrics API is missing for nodes and pods', async () => {
    expect(await exec('kubectl top nodes')).toEqual({
      kind: 'error',
      message: 'error: Metrics API not available',
      suggestion: 'kubectl top skills',
    });
  });

  it('rejects anything else', async () => {
    expect(await exec('kubectl top')).toEqual({
      kind: 'error',
      message: 'error: you must specify a resource: skills',
      suggestion: 'kubectl top skills',
    });
    expect(await exec('kubectl top skils')).toEqual({
      kind: 'error',
      message: 'error: unknown command "skils" for "kubectl top"',
      suggestion: 'kubectl top skills',
    });
  });
});
