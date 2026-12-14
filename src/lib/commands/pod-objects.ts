import type { CommandContext } from './types';

/**
 * What lives inside a pod (#106): its ConfigMap, Secret, and Service, by the words kubectl takes (`cm`
 * and `svc`; a secret has no short name) and the name each pod gives it. The interior chunk answers
 * them; this list is all the island needs for Tab and for routing them there from outside a pod (#275).
 */
const POD_OBJECTS = [
  { plural: 'configmaps', words: ['configmap', 'configmaps', 'cm'], suffix: '-config' },
  { plural: 'secrets', words: ['secret', 'secrets'], suffix: '-story' },
  { plural: 'services', words: ['service', 'services', 'svc'], suffix: '' },
] as const;

export type PodObject = (typeof POD_OBJECTS)[number];

/** For Tab: the plurals after `get`, the singulars after `describe`, as the other resources do. */
export const POD_OBJECT_PLURALS: readonly string[] = POD_OBJECTS.map(({ plural }) => plural);
export const POD_OBJECT_WORDS: readonly string[] = POD_OBJECTS.map(({ words }) => words[0]);

/** The pod object a type word names (`cm`, `secrets`, `service/<name>`'s `service`), if any. */
export const podObject = (word: string): PodObject | undefined =>
  POD_OBJECTS.find((object) => (object.words as readonly string[]).includes(word.toLowerCase()));

/** Pods you can step inside: originals on a node. */
export const enterable = (ctx: CommandContext): string[] =>
  ctx.snapshot?.projects
    .filter(({ node, cloneOf }) => node !== undefined && cloneOf === undefined)
    .map(({ slug }) => slug) ?? [];

/** Names to complete after a pod object's word: the pod's own inside one, else every enterable pod's. */
export const podObjectNames = (object: PodObject, ctx: CommandContext): string[] =>
  (ctx.pod === undefined ? enterable(ctx) : [ctx.pod]).map((slug) => `${slug}${object.suffix}`);
