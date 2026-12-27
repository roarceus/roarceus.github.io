import { createHash } from 'node:crypto';

import { plainParagraphs } from '@/lib/markdown/plain-text';

import {
  clusterNodes,
  podPhase,
  unscheduledPods,
  type ClusterNode,
  type Pod,
  type PodPhase,
} from './cluster';
import { boothOf, type Booth } from './route';
import { sortByDateDesc, sortByOrder, sortByRecency, type Entry } from './sort';

import type {
  achievementSchema,
  boothSchema,
  bottleSchema,
  certificationSchema,
  educationSchema,
  experienceSchema,
  introSchema,
  profileSchema,
  projectSchema,
  skillCategorySchema,
  updateSchema,
} from './schemas/collections';
import type { z } from 'astro/zod';

/**
 * The compact copy of the content the terminal loads in the browser (design doc stage-3 §5.1): only
 * the fields commands and the scene need. Project write-ups ship as plain-text lines (the Secret's story,
 * stage-4 §7); no other body ships. Built at build time and served as
 * `cluster.<hash>.json`, so new HTML never pairs with stale data. Nothing here depends on the clock,
 * so equal content always gives the same hash; ages are computed in the browser.
 */

export const SNAPSHOT_VERSION = 6;
const UPDATES = 10;

export interface SnapshotInput {
  build: { version: string; commit: string };
  profile: z.output<typeof profileSchema>;
  booth: z.output<typeof boothSchema>;
  bottle: z.output<typeof bottleSchema>;
  intro: z.output<typeof introSchema>;
  experience: Entry<z.output<typeof experienceSchema>>[];
  education: Entry<z.output<typeof educationSchema>>[];
  projects: Entry<z.output<typeof projectSchema>>[];
  skills: Entry<z.output<typeof skillCategorySchema>>[];
  certifications: Entry<z.output<typeof certificationSchema>>[];
  achievements: Entry<z.output<typeof achievementSchema>>[];
  updates: Entry<z.output<typeof updateSchema>>[];
}

interface SnapshotRole {
  name: string;
  org: string;
  role: string;
  type: 'work' | 'education' | 'teaching';
  node: string;
  start: string;
  end: string;
  summary: string;
  tech: string[];
  highlights: string[];
}

interface SnapshotProject {
  slug: string;
  name: string;
  summary: string;
  phase: PodPhase;
  /** A replica the game added (ADR 0011); the snapshot itself has none. */
  cloneOf?: string;
  node: string | undefined;
  tech: string[];
  start: string | undefined;
  end: string | undefined;
  repo: string | undefined;
  demo: string | undefined;
  /** The write-up as plain-text lines (a `- ` line per list item). */
  story: string[];
}

interface SnapshotSchool {
  name: string;
  school: string;
  degree: string;
  field: string;
  node: string;
  start: string;
  end: string;
  highlights: string[];
}

export interface ClusterSnapshot {
  version: typeof SNAPSHOT_VERSION;
  build: { version: string; commit: string };
  profile: {
    name: string;
    title: string;
    location: string;
    tagline: string;
    links: { github: string; linkedin: string; email: string };
    resume: string;
    /** The about panel's status line. */
    openToWork: boolean;
  };
  nodes: ClusterNode[];
  unscheduled: Pod[];
  /** What I hand out at the booth (#344). */
  booth: Booth;
  /** The message in the bottle (#341). */
  bottle: { title: string; text: string[]; signed: string };
  /** The arrival card, and every island's name and line for the turn of the light (#362). */
  intro: { title: string; text: string; islands: Record<string, { name: string; line: string }> };
  /** Roles on the map (cordoned eras included), newest first. */
  experience: SnapshotRole[];
  /** Degrees on the map (cordoned eras included), newest first. */
  education: SnapshotSchool[];
  /** Projects on the map or unscheduled, by `order`. */
  projects: SnapshotProject[];
  skills: { category: string; items: { name: string; level?: number | undefined }[] }[];
  certifications: {
    id: string;
    name: string;
    issuer: string;
    status: 'issued' | 'in-progress';
    date: string | undefined;
    /** Where the credential can be verified, once issued. */
    link?: string | undefined;
  }[];
  achievements: {
    id: string;
    title: string;
    org: string | undefined;
    /** Where it was earned: the `node` field, else the node whose org or school matches `org`. */
    node: string | undefined;
    date: string;
    summary: string;
    link: string | undefined;
  }[];
  /** The newest published updates; `node` falls back to the related project's node. */
  updates: {
    slug: string;
    title: string;
    date: string;
    summary: string;
    node: string | undefined;
    project: string | undefined;
  }[];
}

/** The build fails for an island with no words, and for words about one that isn't on the map. */
function introOf(intro: SnapshotInput['intro'], onMap: ReadonlySet<string>): SnapshotInput['intro'] {
  const told = new Set(Object.keys(intro.islands));
  const missing = [...onMap].filter((name) => !told.has(name));
  const extra = [...told].filter((name) => !onMap.has(name));
  if (missing.length > 0) throw new Error(`intro.yaml has nothing about the islands: ${missing.join(', ')}`);
  if (extra.length > 0) throw new Error(`intro.yaml has islands that aren't on the map: ${extra.join(', ')}`);
  return intro;
}

export function buildSnapshot(input: SnapshotInput): ClusterSnapshot {
  const nodes = clusterNodes(input.experience, input.education, input.projects);
  const onMap = new Set(nodes.map((node) => node.name));
  const { name, title, location, tagline, links, resume, openToWork } = input.profile;
  const nodeOfOrg = new Map<string, string>();
  for (const { data } of input.experience) nodeOfOrg.set(data.org, data.node);
  for (const { data } of input.education) if (data.node !== undefined) nodeOfOrg.set(data.school, data.node);
  const nodeOfProject = new Map(input.projects.map(({ id, data }) => [id, data.node]));

  return {
    version: SNAPSHOT_VERSION,
    build: input.build,
    profile: { name, title, location, tagline, links, resume, openToWork },
    nodes,
    unscheduled: unscheduledPods(input.projects),
    booth: boothOf(input),
    bottle: input.bottle,
    intro: introOf(input.intro, onMap),
    experience: sortByRecency(input.experience)
      .filter(({ data }) => onMap.has(data.node))
      .map(({ id, data }) => ({
        name: id,
        org: data.org,
        role: data.role,
        type: data.type,
        node: data.node,
        start: data.start,
        end: data.end,
        summary: data.summary,
        tech: data.tech,
        highlights: data.highlights.map((highlight) => highlight.text),
      })),
    education: sortByRecency(input.education).flatMap(({ id, data }) =>
      data.node !== undefined && onMap.has(data.node)
        ? [
            {
              name: id,
              school: data.school,
              degree: data.degree,
              field: data.field,
              node: data.node,
              start: data.start,
              end: data.end,
              highlights: data.highlights,
            },
          ]
        : [],
    ),
    projects: sortByOrder(input.projects)
      .filter(({ data }) => data.node === undefined || onMap.has(data.node))
      .map(({ id, data, body }) => ({
        slug: id,
        name: data.name,
        summary: data.tagline,
        phase: podPhase(data.status),
        node: data.node,
        tech: data.tech,
        start: data.start,
        end: data.end,
        repo: data.links.repo,
        demo: data.links.demo,
        story: plainParagraphs(body),
      })),
    skills: sortByOrder(input.skills).map(({ data }) => ({ category: data.category, items: data.items })),
    certifications: sortByDateDesc(input.certifications).map(({ id, data }) => ({
      id,
      name: data.name,
      issuer: data.issuer,
      status: data.status,
      date: data.date,
      link: data.credentialUrl,
    })),
    achievements: sortByDateDesc(input.achievements).map(({ id, data }) => ({
      id,
      title: data.title,
      org: data.org,
      node: data.node ?? (data.org === undefined ? undefined : nodeOfOrg.get(data.org)),
      date: data.date,
      summary: data.description,
      link: data.link,
    })),
    updates: sortByDateDesc(input.updates.filter(({ data }) => !data.draft))
      .slice(0, UPDATES)
      .map(({ id, data }) => ({
        slug: id,
        title: data.title,
        date: data.date.toISOString().slice(0, 10),
        summary: data.summary,
        node: data.node ?? (data.project === undefined ? undefined : nodeOfProject.get(data.project)),
        project: data.project,
      })),
  };
}

/** First 10 hex characters of the SHA-256 of the serialized snapshot: the JSON file's name. */
export function snapshotHash(snapshot: ClusterSnapshot): string {
  return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex').slice(0, 10);
}
