import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { defineCollection } from 'astro:content';

import {
  achievementSchema,
  boothSchema,
  bottleSchema,
  certificationSchema,
  educationSchema,
  experienceSchema,
  introSchema,
  privacySchema,
  profileSchema,
  projectSchema,
  skillCategorySchema,
  updateSchema,
} from '@/lib/content/schemas/collections';

// Content "CRDs" (SPEC §6). Schemas live in src/lib/content/schemas so they're unit-tested;
// how to add content: docs/content-guide.md.
const dir = (name: string) => `./src/content/${name}`;

export const collections = {
  profile: defineCollection({
    loader: glob({ pattern: '*.md', base: dir('profile') }),
    schema: profileSchema,
  }),
  experience: defineCollection({
    loader: glob({ pattern: '*.yaml', base: dir('experience') }),
    schema: experienceSchema,
  }),
  education: defineCollection({
    loader: glob({ pattern: '*.yaml', base: dir('education') }),
    schema: educationSchema,
  }),
  projects: defineCollection({
    loader: glob({ pattern: '*.md', base: dir('projects') }),
    schema: projectSchema,
  }),
  updates: defineCollection({
    loader: glob({ pattern: '*.md', base: dir('updates') }),
    schema: updateSchema,
  }),
  skills: defineCollection({ loader: file(dir('skills.yaml')), schema: skillCategorySchema }),
  certifications: defineCollection({
    loader: file(dir('certifications.yaml')),
    schema: certificationSchema,
  }),
  achievements: defineCollection({
    loader: file(dir('achievements.yaml')),
    schema: achievementSchema,
  }),
  /** One entry: the privacy page. */
  privacy: defineCollection({
    loader: glob({ pattern: 'privacy.yaml', base: './src/content' }),
    schema: privacySchema,
  }),
  /** One entry: what I say at the booth in the 3D harbor. */
  booth: defineCollection({
    loader: glob({ pattern: 'booth.yaml', base: './src/content' }),
    schema: boothSchema,
  }),
  /** One entry: the message in the bottle, in the 3D harbor's bay. */
  bottle: defineCollection({
    loader: glob({ pattern: 'bottle.yaml', base: './src/content' }),
    schema: bottleSchema,
  }),
  /** One entry: the arrival card and the turn of the lighthouse. */
  intro: defineCollection({
    loader: glob({ pattern: 'intro.yaml', base: './src/content' }),
    schema: introSchema,
  }),
  /** Test pages built only with the `fixtures` flag (src/pages/fixtures/). Not portfolio content. */
  fixtures: defineCollection({
    loader: glob({ pattern: '*.md', base: './tests/fixtures/content' }),
    schema: z.object({ title: z.string() }),
  }),
};
