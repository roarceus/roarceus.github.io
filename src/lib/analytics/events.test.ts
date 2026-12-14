import { describe, expect, it } from 'vitest';

import { parse, type ParsedCommand } from '@/lib/parser/parse';

import { eventPath } from './events';

const cmd = (input: string): ParsedCommand => {
  const parsed = parse(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.command;
};

describe('eventPath', () => {
  it('gives the verb and the resource type', () => {
    expect(eventPath(cmd('get pods'), true)).toBe('cmd/get-pods');
    expect(eventPath(cmd('kubectl get po'), true)).toBe('cmd/get-pods');
    expect(eventPath(cmd('k get nodes -o wide'), true)).toBe('cmd/get-nodes');
    expect(eventPath(cmd('describe pod asktrace'), true)).toBe('cmd/describe-pod');
    expect(eventPath(cmd('delete pod asktrace'), true)).toBe('cmd/delete-pod');
    expect(eventPath(cmd('top skills'), true)).toBe('cmd/top-skills');
    expect(eventPath(cmd('describe nodes neu'), true)).toBe('cmd/describe-node');
    expect(eventPath(cmd('get certs'), true)).toBe('cmd/get-certificates');
    expect(eventPath(cmd('rollout restart deploy/asktrace'), true)).toBe('cmd/rollout-restart');
    expect(eventPath(cmd('chaos start'), true)).toBe('cmd/chaos-start');
    expect(eventPath(cmd('scale deploy/asktrace --replicas=3'), true)).toBe('cmd/scale-deploy');
  });

  it('counts namespaces and deployments by resource (#260, #261)', () => {
    expect(eventPath(cmd('get ns'), true)).toBe('cmd/get-namespaces');
    expect(eventPath(cmd('get namespace'), true)).toBe('cmd/get-namespaces');
    expect(eventPath(cmd('get namespaces'), true)).toBe('cmd/get-namespaces');
    expect(eventPath(cmd('describe ns projects'), true)).toBe('cmd/describe-namespace');
    expect(eventPath(cmd('describe namespace/projects'), true)).toBe('cmd/describe-namespace');
    expect(eventPath(cmd('get deployments'), true)).toBe('cmd/get-deploy');
    expect(eventPath(cmd('describe deploy/asktrace'), true)).toBe('cmd/describe-deploy');
  });

  it('keeps only the verb when the first argument is a name or anything else typed', () => {
    expect(eventPath(cmd('logs updates'), true)).toBe('cmd/logs');
    expect(eventPath(cmd('exec -it asktrace -- sh'), true)).toBe('cmd/exec');
    expect(eventPath(cmd('describe asktrace'), true)).toBe('cmd/describe');
    expect(eventPath(cmd('get my-secret-name'), true)).toBe('cmd/get');
    expect(eventPath(cmd('help'), true)).toBe('cmd/help');
    expect(eventPath(cmd('clear'), true)).toBe('cmd/clear');
    expect(eventPath(cmd('kubectl'), true)).toBe('cmd/kubectl');
    // Any verb with --help runs help, so a typed word there is never sent.
    expect(eventPath(cmd('my-name --help'), true)).toBe('cmd/help');
    expect(eventPath(cmd('get pods --help'), true)).toBe('cmd/help');
  });

  it('never carries a name, flag, flag value, or argument', () => {
    const typed = [
      'describe pod asktrace -n projects',
      'get pods --selector=app=asktrace -o yaml',
      'scale deploy/neu-grade-calculator --replicas=4',
      'logs -f asktrace --tail=20',
      'get pods asktrace',
    ];
    for (const input of typed) {
      const path = eventPath(cmd(input), true);
      expect(path).toMatch(/^cmd\/[a-z]+(-[a-z]+)?$/);
      for (const word of ['asktrace', 'neu', 'projects', 'yaml', 'selector', 'replicas', 'tail', '20', '4'])
        expect(path).not.toContain(word);
    }
  });

  it('sends unknown commands and parse errors as cmd/unknown', () => {
    expect(eventPath(cmd('sudo rm -rf /'), false)).toBe('cmd/unknown');
    expect(eventPath(cmd('getpods'), false)).toBe('cmd/unknown');
    expect(eventPath(undefined, false)).toBe('cmd/unknown');
  });
});
