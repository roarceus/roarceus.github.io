import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { Window } from 'happy-dom';
import { beforeAll, describe, expect, it } from 'vitest';

import { plainHref } from '@/lib/commands/fallback';
import { SNAPSHOT } from '@/lib/commands/fixtures';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { flatHarbor } from '@/lib/scene/flat';
import { sceneLayout } from '@/lib/scene/layout';
import { sceneObjects } from '@/lib/scene/objects';
import { PLUNGER_ROW } from '@/lib/scene/plunger-object';
import { url } from '@/lib/utils/url';

import ClusterMap from './ClusterMap.astro';

type Component = Parameters<AstroContainer['renderToString']>[0];

/** The commands' snapshot with a past place, awards, and nothing waiting. */
const snapshot = {
  ...SNAPSHOT,
  nodes: [
    ...SNAPSHOT.nodes,
    {
      name: 'mumbai',
      label: 'University of Mumbai',
      role: 'education',
      cordoned: true,
      pods: [{ slug: 'analog-clock', name: 'Analog Clock', phase: 'Completed' }],
    },
  ],
  achievements: [
    { ...SNAPSHOT.achievements[0], id: 'labs-award', node: 'mastercontrol' },
    { ...SNAPSHOT.achievements[0], id: 'elsewhere', node: undefined },
  ],
  unscheduled: [],
} as unknown as ClusterSnapshot;

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

async function draw(arrangement: 'wide' | 'upright', data = snapshot) {
  const html = await container.renderToString(ClusterMap as Component, {
    props: { snapshot: data, arrangement },
  });
  const document = new new Window().DOMParser().parseFromString(html, 'text/html');
  const all = (selector: string) =>
    [...document.querySelectorAll(selector)] as unknown as (SVGElement | HTMLElement)[];
  const one = (selector: string) => {
    const [found] = all(selector);
    if (!found) throw new Error(selector);
    return found;
  };
  return { html, all, one };
}

describe.each(['wide', 'upright'] as const)('ClusterMap (%s)', (arrangement) => {
  it('makes every node, pod, part, and flag a real link with its command and name', async () => {
    const { all } = await draw(arrangement);
    const links = all('a[data-object]');
    const objects = [...sceneObjects(sceneLayout(snapshot)), PLUNGER_ROW];
    expect(links.map((link) => link.dataset.object).sort()).toEqual(objects.map(({ key }) => key).sort());
    for (const link of links) {
      const object = objects.find(({ key }) => key === link.dataset.object);
      expect(link.getAttribute('href'), object?.key).toBe(plainHref(object?.command ?? '', url('')));
      expect(link.dataset.run).toBe(object?.command);
      // The plunger's goes on with the words on its bubble (#367).
      if (object === PLUNGER_ROW) {
        expect(link.hasAttribute('aria-label')).toBe(false);
        const start = link.querySelector('[role="img"]')?.getAttribute('aria-label') ?? '';
        expect(`${start} ${link.querySelector('.warns')?.textContent.trim() ?? ''}`).toBe(object.label);
        continue;
      }
      expect(link.getAttribute('aria-label')).toContain(
        object?.key.split(':')[1]?.replace(/-control-plane$/, '') ?? object?.name,
      );
    }
  });

  it('says what an island shows in its name too (WCAG 2.5.3)', async () => {
    const { one } = await draw(arrangement);
    const says = (name: string) => {
      const link = one(`[data-object="node:${name}"]`);
      return [
        link.querySelector('.name')?.textContent.trim(),
        link.querySelector('.count')?.textContent.trim(),
        link.getAttribute('aria-label'),
      ];
    };
    expect(says('northeastern')).toEqual([
      'northeastern',
      'Ready, 1 pods',
      'node northeastern, Ready, 1 pods',
    ]);
    expect(says('mumbai')).toEqual(['mumbai', 'cordoned', 'node mumbai, cordoned, 1 pods']);
    expect(says('control-plane')).toEqual(['control-plane', undefined, 'node control-plane, 4 pods']);
  });

  it('lets map-sync count the live islands only, so a past one stays cordoned', async () => {
    const { all } = await draw(arrangement);
    const counted = all('.node:has([data-pods])').map((link) => link.dataset.object);
    expect(counted).toEqual(['node:northeastern', 'node:mastercontrol']);
  });

  it('gives an island its places, its barge, and its barge’s places', async () => {
    const { one, all } = await draw(arrangement);
    const flat = flatHarbor(snapshot, arrangement);
    const spots = (list?: { x: number; y: number }[]) =>
      list?.map(({ x, y }) => `${String(x)},${String(y)}`).join(' ');
    for (const { name, slots, barge } of flat.islands) {
      const link = one(`[data-object="node:${name}"]`);
      expect(link.dataset.slots, name).toBe(spots(slots));
      expect(link.dataset.waiting, name).toBe(spots(barge?.slots));
    }
    expect(all('[data-barge]').map((barge) => barge.dataset.barge)).toEqual([
      'northeastern',
      'mastercontrol',
    ]);
    expect(all('[data-barge][data-open]')).toHaveLength(0);
    // What a barge says isn't in its island's name (WCAG 2.5.3).
    expect(all('a .barge')).toHaveLength(0);
    expect(all('[data-barge] [data-waiting-label]')).toHaveLength(2);
  });

  it('knows where the ship goes for an island, its pods, and its awards, and lies at home without them', async () => {
    const { one } = await draw(arrangement);
    const { islands, ship } = flatHarbor(snapshot, arrangement);
    const home = islands.find(({ name }) => name === 'mastercontrol');
    if (!home) throw new Error('no island');
    const r2 = (n: number) => String(Math.round(n * 100) / 100 + 0);
    const trip = `${r2(home.dock.x - ship.x)}px ${r2(home.dock.y - ship.y)}px`;
    for (const key of ['node:mastercontrol', 'pod:deployment-gating-bot', 'achievement:labs-award'])
      expect(one(`[data-object="${key}"]`).dataset.berth, key).toBe(trip);
    expect(one('[data-object="node:control-plane"]').dataset.berth).toBeUndefined();
    expect(one('[data-object^="component:"]').dataset.berth).toBeUndefined();
    expect(one('[data-ship]').getAttribute('transform')).toBe(
      `translate(${String(ship.x)} ${String(ship.y)})`,
    );
    expect(one('[data-ship]').textContent.trim()).toBe('you');
  });

  it('strings lights to the live islands only', async () => {
    const { all } = await draw(arrangement);
    expect(all('.lights')).toHaveLength(2);
  });

  it('shows projects with no node on a raft that is open from the start', async () => {
    const { one } = await draw(arrangement, { ...snapshot, unscheduled: SNAPSHOT.unscheduled });
    const raft = one('.barge[data-open]');
    expect(raft.textContent.trim()).toBe('unscheduled');
    const pod = one('[data-object="pod:roarceus-github-io"]');
    expect(pod.dataset.at).toBe(
      (() => {
        const slot = flatHarbor({ ...snapshot, unscheduled: SNAPSHOT.unscheduled }, arrangement).raft
          ?.slots[0];
        return `${String(slot?.x)},${String(slot?.y)}`;
      })(),
    );
  });

  it('has no inline styles, which the CSP blocks', async () => {
    expect((await draw(arrangement)).html).not.toMatch(/\sstyle=/);
  });
});
