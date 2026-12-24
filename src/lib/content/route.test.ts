import { describe, expect, it } from 'vitest';

import { boothOf, stopsOf, type BoothInput } from './route';

const role = (org: string, start: string, end: string, booth?: { what: string; points: string[] }) => ({
  id: org.toLowerCase(),
  data: { org, start, end, booth },
});
const school = (name: string, start: string, end: string, booth?: { what: string; points: string[] }) => ({
  id: name.toLowerCase(),
  data: { school: name, start, end, booth },
});

const input = (): BoothInput => ({
  booth: {
    hello: { title: 'Hi!', text: 'Look around.' },
    now: [
      { text: 'Looking for a role', openToWork: true },
      { text: 'studying for the {studying}', openToWork: false },
    ],
    board: [
      { label: 'Looking for', text: 'a role', openToWork: true },
      { label: 'Studying for', text: 'the {studying}. I have my {certified}.', openToWork: false },
      { label: 'Building', text: 'this harbor', openToWork: false },
      { label: 'Based in', text: 'the {location}', openToWork: false },
    ],
    skills: ['Kubernetes', 'React'],
  },
  profile: { location: 'Bay Area', openToWork: true },
  experience: [
    role('Capgemini', '2021-05', '2023-10', { what: 'Engineer', points: ['APIs'] }),
    role('MasterControl', '2025-06', '2025-12', { what: 'DevOps', points: [] }),
    role('Sparks', '2020-08', '2020-09'),
  ],
  education: [school('Northeastern', '2024-01', '2026-04', { what: 'MS', points: [] })],
  skills: [{ id: 'all', data: { items: [{ name: 'Kubernetes' }, { name: 'React' }, { name: 'PHP' }] } }],
  certifications: [
    { id: 'cka', data: { name: 'Certified Kubernetes Administrator (CKA)', status: 'issued' } },
    {
      id: 'ckad',
      data: { name: 'Certified Kubernetes Application Developer (CKAD)', status: 'in-progress' },
    },
  ],
});

describe('stopsOf', () => {
  it('has only the roles and schools that say something for the booth, by when I started, newest first', () => {
    const { experience, education } = input();
    expect(stopsOf(experience, education)).toEqual([
      { when: 'Jun to Dec 2025', where: 'MasterControl', what: 'DevOps', points: [] },
      { when: 'Jan 2024 to Apr 2026', where: 'Northeastern', what: 'MS', points: [] },
      { when: 'May 2021 to Oct 2023', where: 'Capgemini', what: 'Engineer', points: ['APIs'] },
    ]);
  });

  it('says since when for what I still do, and one month once', () => {
    const says = { what: 'x', points: [] };
    const stops = stopsOf([role('A', '2026-01', 'present', says), role('B', '2025-03', '2025-03', says)], []);
    expect(stops.map(({ when }) => when)).toEqual(['Since Jan 2026', 'Mar 2025']);
  });
});

describe('boothOf', () => {
  it('starts the route where I am now', () => {
    expect(boothOf(input()).stops[0]).toEqual({
      when: 'Now',
      where: 'Bay Area',
      what: 'Looking for a role, studying for the CKAD',
      points: [],
    });
  });

  it('fills the board in from the profile and the certifications', () => {
    expect(boothOf(input()).board).toEqual([
      { label: 'Looking for', text: 'a role' },
      { label: 'Studying for', text: 'the CKAD. I have my CKA.' },
      { label: 'Building', text: 'this harbor' },
      { label: 'Based in', text: 'the Bay Area' },
    ]);
  });

  it('stops looking for a role with the profile, on the board and the route', () => {
    const content = input();
    content.profile.openToWork = false;
    const { board, stops } = boothOf(content);
    expect(board.map(({ label }) => label)).not.toContain('Looking for');
    expect(stops[0]?.what).toBe('Studying for the CKAD');
  });

  it('leaves out what has nothing to fill it, such as a study with no exam ahead', () => {
    const content = input();
    content.certifications = content.certifications.slice(0, 1);
    const { board, stops, certified } = boothOf(content);
    expect(board.map(({ label }) => label)).not.toContain('Studying for');
    expect(stops[0]?.what).toBe('Looking for a role');
    expect(certified).toEqual(['CKA']);
  });

  it('has no stop for now when there is nothing to say about it', () => {
    const content = input();
    content.profile.openToWork = false;
    content.certifications = [];
    expect(boothOf(content).stops[0]?.where).toBe('MasterControl');
  });

  it('fails on a skill that skills.yaml does not have', () => {
    const content = input();
    content.booth.skills.push('Kubernets');
    expect(() => boothOf(content)).toThrow('booth: skill "Kubernets" is not in skills.yaml');
  });
});
