import { describe, expect, it } from 'vitest';

import { SNAPSHOT as FIXTURE } from '@/lib/commands/fixtures';
import { execute } from '@/lib/commands/run';
import type { CommandResult } from '@/lib/commands/types';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { parse, type ParsedCommand } from '@/lib/parser/parse';

import { arcAt, sceneLayout, type Vec3 } from './layout';
import {
  HOP_MS,
  heartbeats,
  kubectlPoint,
  packetAt,
  packetPlan,
  routeOf,
  schedulerAt,
  schedulerSpin,
  SPIN_MS,
  type Route,
  type SceneRequest,
} from './packets';

const [award] = FIXTURE.achievements;
if (!award) throw new Error('award');
/** The shared fixture, with awards and an update that belong to nodes, as the real content has. */
const SNAPSHOT: ClusterSnapshot = {
  ...FIXTURE,
  achievements: [
    { ...award, node: 'mastercontrol' },
    { ...award, id: 'second', node: 'northeastern' },
    { ...award, id: 'elsewhere', node: undefined },
  ],
  updates: FIXTURE.updates.map((update, i) => ({ ...update, node: i === 0 ? 'northeastern' : undefined })),
};
const layout = sceneLayout(SNAPSHOT);
const parsed = (input: string): ParsedCommand => {
  const result = parse(input);
  if (!result.ok) throw new Error(result.error);
  return result.command;
};
const run = async (input: string): Promise<SceneRequest> => {
  const command = parsed(input);
  const result = await execute(command, {
    snapshot: SNAPSHOT,
    build: { version: '0.4.0', commit: 'abc1234' },
    base: '/',
    now: new Date('2026-12-03'),
  });
  return { command, result };
};
const route = async (input: string): Promise<Route> => routeOf(await run(input), SNAPSHOT);
const stops = ({ dots }: Route) => dots.map((dot) => dot.stops.join(' '));

const READ = ['kubectl apiserver etcd apiserver kubectl'];
const APISERVER_ONLY = ['kubectl apiserver kubectl'];
const LOGS = ['kubectl apiserver kubelet/control-plane apiserver kubectl'];

describe('routeOf (gap audit §8, one row each)', () => {
  it.each([
    'kubectl get nodes',
    'kubectl get pods -n projects',
    'kubectl get projects',
    'kubectl get pods -n projects -l skill=go',
    'kubectl get certificates',
    'kubectl get achievements',
    'kubectl get events',
    'kubectl get experience',
    'kubectl get all',
    'kubectl get nodes -o wide',
    'kubectl get nodes -o yaml',
    'kubectl get nodes -o name',
    'kubectl describe node mastercontrol',
    'kubectl describe pod asktrace',
    'kubectl describe certificate cka',
    'kubectl describe pod etcd -n kube-system',
    'about',
    'kubectl cluster-info',
  ])('%s is a read', async (input) => {
    expect(stops(await route(input))).toEqual(READ);
  });

  it('get cs asks the scheduler, the controller manager, and etcd at once', async () => {
    const { dots } = await route('kubectl get cs');
    expect(dots).toEqual([
      { stops: ['kubectl', 'apiserver'], after: 0 },
      { stops: ['apiserver', 'scheduler', 'apiserver'], after: HOP_MS },
      { stops: ['apiserver', 'controller-manager', 'apiserver'], after: HOP_MS },
      { stops: ['apiserver', 'etcd', 'apiserver'], after: HOP_MS },
      { stops: ['apiserver', 'kubectl'], after: 3 * HOP_MS },
    ]);
  });

  it.each(['kubectl version', 'kubectl top skills'])('%s stops at the apiserver', async (input) => {
    expect(stops(await route(input))).toEqual(APISERVER_ONLY);
  });

  it('logs goes through the control plane kubelet', async () => {
    expect(stops(await route('kubectl logs updates'))).toEqual(LOGS);
  });

  it('logs -f then sends a dot per streamed line', async () => {
    const { dots } = await route('kubectl logs updates -f');
    const [first, ...lines] = dots;
    expect(first?.stops.join(' ')).toBe(LOGS[0]);
    expect(lines).toHaveLength(SNAPSHOT.updates.length);
    for (const line of lines) {
      expect(line.stops).toEqual(['kubelet/control-plane', 'apiserver', 'kubectl']);
      expect(line.after).toBeGreaterThanOrEqual(4 * HOP_MS);
    }
  });

  describe('exec (the command itself comes with #106)', () => {
    const ok: CommandResult = { kind: 'lines', lines: [] };
    const exec = (pod: string, result: CommandResult = ok) =>
      stops(routeOf({ command: parsed(`kubectl exec -it ${pod} -- sh`), result }, SNAPSHOT));

    it("goes through the pod's kubelet", () => {
      const expected = ['kubectl apiserver kubelet/northeastern apiserver kubectl'];
      expect(exec('asktrace')).toEqual(expected);
      expect(exec('pod/asktrace')).toEqual(expected);
    });

    it('turns back at the apiserver for a pod with no node', () => {
      expect(exec('roarceus-github-io')).toEqual(APISERVER_ONLY);
      const refused: CommandResult = {
        kind: 'error',
        message: 'Error from server (BadRequest): pod roarceus-github-io does not have a host assigned',
      };
      expect(exec('roarceus-github-io', refused)).toEqual(APISERVER_ONLY);
    });

    it('looks up a pod that does not exist, and sends nothing for a usage mistake', () => {
      const missing = 'Error from server (NotFound): pods "nope" not found';
      expect(exec('nope', { kind: 'error', message: missing })).toEqual(READ);
      const usage = 'error: you must specify at least one command for the container';
      expect(exec('asktrace', { kind: 'error', message: usage })).toEqual([]);
    });
  });

  it('a contact message is a write, and a rejected one turns back at the apiserver', () => {
    expect(stops(routeOf({ apply: 'created' }, SNAPSHOT))).toEqual(READ);
    expect(stops(routeOf({ apply: 'rejected' }, SNAPSHOT))).toEqual(APISERVER_ONLY);
  });

  it.each([
    'help',
    'kubectl get --help',
    'clear',
    'kubectl config use-context plain',
    'kubectl port-forward github',
    'kubectl frobnicate',
    'kubectl get',
    'kubectl get nodes -o json',
    // Opening the manifest is local; submitting it is the write.
    'kubectl apply -f contact.yaml',
  ])('%s sends nothing', async (input) => {
    expect(await route(input)).toEqual({ dots: [], pulses: [] });
  });

  it('an object that does not exist is still looked up, and an unknown type is not', async () => {
    expect(stops(await route('kubectl describe pod nope'))).toEqual(READ);
    expect((await route('kubectl describe pod nope')).pulses).toEqual([]);
    expect(stops(await route('kubectl get sandwiches'))).toEqual(APISERVER_ONLY);
  });
});

describe('pulses', () => {
  it.each([
    ['kubectl describe pod asktrace', 'pod:asktrace'],
    ['kubectl describe node mastercontrol', 'node:mastercontrol'],
    ['kubectl describe pod etcd -n kube-system', 'component:etcd-control-plane'],
    ['kubectl get pod asktrace -n projects', 'pod:asktrace'],
    ['kubectl get node mastercontrol', 'node:mastercontrol'],
    ['kubectl get node control-plane', 'control-plane'],
    ['kubectl get pod etcd -n kube-system', 'component:etcd-control-plane'],
    ['kubectl get pod ETCD-control-plane -n kube-system', 'component:etcd-control-plane'],
  ])('%s pulses the object it names when the reply lands', async (input, key) => {
    expect((await route(input)).pulses).toEqual([{ key, after: 4 * HOP_MS }]);
  });

  it('a list names nothing, so nothing pulses', async () => {
    expect((await route('kubectl get nodes')).pulses).toEqual([]);
  });

  it('get achievements pulses each award 350 ms apart', async () => {
    const { pulses } = await route('kubectl get achievements');
    const earned = SNAPSHOT.achievements.filter(({ node }) => node !== undefined);
    expect(pulses.map((pulse) => pulse.key)).toEqual(earned.map(({ id }) => `achievement:${id}`));
    pulses.forEach((pulse, i) => {
      expect(pulse.after).toBe(4 * HOP_MS + i * 350);
    });
  });

  it.each(['kubectl logs updates', 'kubectl get events'])(
    "%s pulses each update's node 300 ms apart, or the control plane",
    async (input) => {
      const { pulses } = await route(input);
      expect(pulses).toHaveLength(SNAPSHOT.updates.length);
      pulses.forEach((pulse, i) => {
        expect(pulse.after).toBe(4 * HOP_MS + i * 300);
        expect(pulse.key).toMatch(/^(node:.+|control-plane)$/);
      });
    },
  );
});

describe('packetPlan', () => {
  const kubectl: Vec3 = [3, 0.6, 14];

  it('starts and ends at kubectl, with 420 ms a hop', async () => {
    const { flights } = packetPlan(layout, await route('kubectl get nodes'), kubectl);
    expect(flights).toHaveLength(1);
    const hops = flights[0]?.hops ?? [];
    expect(hops[0]?.from).toEqual(kubectl);
    expect(hops.at(-1)?.to).toEqual(kubectl);
    expect(hops.map((hop) => hop.ms)).toEqual([420, 420, 420, 420]);
  });

  it('marks the hops that end at the ship, streamed lines too, and no other (#310)', async () => {
    const home = async (input: string) =>
      packetPlan(layout, await route(input), kubectl).flights.map(({ hops }) =>
        hops.map((hop) => !!hop.home),
      );
    expect(await home('kubectl get nodes')).toEqual([[false, false, false, true]]);
    const [, line] = await home('kubectl logs updates -f');
    expect(line).toEqual([false, true]);
  });

  it("stops above each component, where the concept's packets do", async () => {
    const { flights } = packetPlan(layout, await route('kubectl get cs'), kubectl);
    // The lighthouse's lamp room, the top of the mast, over the ring, and over the tanks (#309).
    expect(flights.map((flight) => flight.hops[0]?.to)).toEqual([
      [0, 18, -7.6],
      [6, 7.8, -4.8],
      [0, 5, 0],
      [-6, 7.6, -4.8],
      kubectl,
    ]);
  });

  it('reaches the kubelets, the control plane one included', async () => {
    const { flights } = packetPlan(layout, await route('kubectl logs updates'), kubectl);
    // The light on its hut's roof, as on every island (#309).
    expect(flights[0]?.hops[1]?.to).toEqual(layout.controlPlane.kubelet);
  });

  it('puts a pulse on the ground under its object, and an award on its node', async () => {
    const pod = layout.pods.find((p) => p.slug === 'asktrace');
    const named = packetPlan(layout, await route('kubectl describe pod asktrace'), kubectl);
    expect(named.pulses.map((pulse) => pulse.at)).toEqual([[pod?.position[0], 2.5, pod?.position[2]]]);
    const awards = packetPlan(layout, await route('kubectl get achievements'), kubectl);
    const nodes = SNAPSHOT.achievements.flatMap(
      (item) => layout.nodes.find((node) => node.name === item.node)?.position ?? [],
    );
    expect(awards.pulses.flatMap(({ at }) => [at[0], 0, at[2]])).toEqual(nodes);
  });

  it('pulses gold, and the packet color for an update that belongs to no node', async () => {
    const { pulses } = packetPlan(layout, await route('kubectl logs updates'), kubectl);
    expect(pulses.map(({ tone }) => tone)).toEqual(['gold', ...pulses.slice(1).map(() => 'packet')]);
  });

  it('drops a pulse on something the scene does not draw', () => {
    const plan = packetPlan(layout, { dots: [], pulses: [{ key: 'pod:nope', after: 0 }] }, kubectl);
    expect(plan.pulses).toEqual([]);
  });
});

describe('schedulerAt (#309)', () => {
  it('says when a dot first reaches the scheduler', () => {
    const route: Route = {
      dots: [
        { stops: ['kubectl', 'apiserver', 'kubectl'], after: 0 },
        { stops: ['apiserver', 'scheduler', 'apiserver'], after: HOP_MS },
        { stops: ['apiserver', 'controller-manager', 'apiserver', 'scheduler'], after: 0 },
      ],
      pulses: [],
    };
    expect(schedulerAt(route)).toBe(2 * HOP_MS);
  });

  it('is undefined for a route that never passes it', async () => {
    expect(schedulerAt(await route('kubectl get nodes'))).toBeUndefined();
    expect(schedulerAt({ dots: [], pulses: [] })).toBeUndefined();
  });

  it('is when the scale packet reaches the mast', () => {
    expect(
      schedulerAt({ dots: [{ stops: ['apiserver', 'scheduler', 'apiserver'], after: 0 }], pulses: [] }),
    ).toBe(HOP_MS);
  });
});

describe('schedulerSpin (#309)', () => {
  it("waits for the packet, then turns the arrow once, slowing to a stop as the concept's does", () => {
    const spin = schedulerSpin(HOP_MS);
    expect(spin.duration).toBe(HOP_MS + SPIN_MS);
    const share = (ms: number) => spin.share(ms / spin.duration);
    expect(share(0)).toBe(0);
    expect(share(HOP_MS)).toBe(0);
    // Quicker at first.
    expect(share(HOP_MS + SPIN_MS / 2)).toBeGreaterThan(0.6);
    expect(share(HOP_MS + SPIN_MS)).toBe(1);
  });
});

describe('kubectlPoint (#310)', () => {
  it('is just over the ship, wherever that is', () => {
    expect(kubectlPoint([7, 0, 25])).toEqual([7, 5, 25]);
  });
});

describe('packetAt', () => {
  const a: Vec3 = [0, 0, 0];
  const b: Vec3 = [4, 0, 0];
  const hops = [
    { from: a, to: b, ms: 420 },
    { from: b, to: a, ms: 420 },
  ];

  it('passes each stop on time and stays at the last one', () => {
    expect(packetAt(hops, 0)).toEqual(a);
    expect(packetAt(hops, 420)).toEqual(b);
    expect(packetAt(hops, 900)).toEqual(a);
  });

  it('comes home to where the ship is now, not to where it was when the command ran (#310)', () => {
    const back = [
      { from: a, to: b, ms: 420 },
      { from: b, to: a, ms: 420, home: true },
    ];
    const ship: Vec3 = [0, 5, 30];
    // On its way out it doesn't follow the ship.
    expect(packetAt(back, 210, ship)).toEqual(arcAt(a, b, 0.5));
    expect(packetAt(back, 630, ship)).toEqual(arcAt(b, ship, 0.5));
    expect(packetAt(back, 900, ship)).toEqual(ship);
    expect(packetAt(back, 900)).toEqual(a);
  });

  it('rises mid-hop, higher on longer hops', () => {
    expect(arcAt(a, b, 0.5)[1]).toBeCloseTo((4.5 + 4 * 0.12) / 2);
    expect(arcAt(a, [20, 0, 0], 0.5)[1]).toBeGreaterThan(arcAt(a, b, 0.5)[1]);
  });
});

describe('heartbeats', () => {
  it('comes from every kubelet, the control plane first, and fainter from cordoned nodes', () => {
    const cordoned = sceneLayout({
      ...SNAPSHOT,
      nodes: SNAPSHOT.nodes.map((node, i) => ({ ...node, cordoned: i === 1 })),
    });
    const beats = heartbeats(cordoned);
    expect(beats.map(({ faint }) => faint)).toEqual([false, false, true]);
    expect(beats.map(({ node }) => node)).toEqual([undefined, ...cordoned.nodes.map(({ name }) => name)]);
    // From the light of each hut, or of a past island's post (#307).
    expect(beats.slice(1).map(({ hop }) => hop.from)).toEqual(cordoned.nodes.map(({ kubelet }) => kubelet));
    expect(beats[0]?.hop.from).toEqual(cordoned.controlPlane.kubelet);
    for (const { hop } of beats) expect(hop).toMatchObject({ to: [0, 18, -7.6], ms: 4500 });
  });
});
