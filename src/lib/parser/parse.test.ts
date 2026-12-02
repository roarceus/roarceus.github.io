import { describe, expect, it } from 'vitest';

import { echoOf, MAX_INPUT, parse, type ParsedCommand, wordsOf } from './parse';

function ok(input: string): ParsedCommand {
  const result = parse(input);
  if (!result.ok) throw new Error(`expected ok for "${input}", got ${result.error}`);
  return result.command;
}

function fail(input: string): string {
  const result = parse(input);
  if (result.ok) throw new Error(`expected an error for "${input}"`);
  return result.error;
}

describe('parse', () => {
  it('resolves the k alias and splits verb, args, and flags', () => {
    expect(ok('k get pods -n projects')).toEqual({
      program: 'kubectl',
      verb: 'get',
      args: ['pods'],
      flags: { n: 'projects' },
      raw: 'k get pods -n projects',
    });
  });

  it('normalizes long flags and = forms', () => {
    expect(ok('kubectl get pods --namespace=projects').flags).toEqual({ n: 'projects' });
    expect(ok('kubectl get pods --namespace projects').flags).toEqual({ n: 'projects' });
    expect(ok('kubectl get pods -o wide').flags).toEqual({ o: 'wide' });
    expect(ok('kubectl get pods --output=yaml').flags).toEqual({ o: 'yaml' });
    expect(ok('kubectl --help').flags).toEqual({ help: true });
    expect(ok('kubectl get pods -n=projects').flags).toEqual({ n: 'projects' });
  });

  it('keeps unknown flags under their own name and collapses repeated spaces', () => {
    expect(ok('kubectl  get   pods --all-namespaces')).toMatchObject({
      args: ['pods'],
      flags: { 'all-namespaces': true },
    });
    expect(ok('kubectl get pods --sort-by name').flags).toEqual({ 'sort-by': 'name' });
    expect(ok('kubectl get pods --selector app=web').flags).toEqual({ l: 'app=web' });
  });

  it('gives -f a value only when one follows', () => {
    expect(ok('kubectl logs updates -f').flags).toEqual({ f: true });
    expect(ok('kubectl apply -f contact.yaml')).toMatchObject({ args: [], flags: { f: 'contact.yaml' } });
    expect(ok('kubectl logs -f -n updates').flags).toEqual({ f: true, n: 'updates' });
    expect(ok('kubectl logs updates --follow').flags).toEqual({ f: true });
  });

  it('keeps quoted arguments together', () => {
    expect(ok('kubectl describe pod "ask trace"').args).toEqual(['pod', 'ask trace']);
    expect(ok("kubectl describe pod 'ask trace'").args).toEqual(['pod', 'ask trace']);
  });

  it('rejects an unclosed quote', () => {
    expect(fail('kubectl describe pod "ask')).toBe('error: unterminated quoted string');
  });

  it('returns an empty error for blank input', () => {
    expect(fail('')).toBe('');
    expect(fail('   ')).toBe('');
  });

  it('caps input length', () => {
    expect(MAX_INPUT).toBe(200);
    expect(fail(`kubectl get ${'a'.repeat(200)}`)).toBe('error: input is too long (max 200 characters)');
    expect(ok('x'.repeat(200)).verb).toBe('x'.repeat(200)); // 200 is allowed; the verb is unknown
  });

  it('accepts kubectl alone', () => {
    expect(ok('kubectl')).toMatchObject({ program: 'kubectl', verb: undefined, args: [], flags: {} });
  });

  it('recognizes clear and help in any case', () => {
    expect(ok('clear').program).toBe('clear');
    expect(ok('HELP ')).toMatchObject({ program: 'help', raw: 'HELP' });
  });

  it('makes kubectl optional, so any other first word is the verb (concept L458)', () => {
    expect(ok('get nodes')).toEqual({
      program: 'kubectl',
      verb: 'get',
      args: ['nodes'],
      flags: {},
      raw: 'get nodes',
    });
    expect(ok('ls -la')).toMatchObject({ program: 'kubectl', verb: 'ls', args: [] });
    expect(ok('<script>alert(1)</script>').verb).toBe('<script>alert(1)</script>');
  });

  it('lowercases the program and verb but keeps argument case', () => {
    expect(ok('KUBECTL Describe pod AskTrace')).toMatchObject({
      verb: 'describe',
      args: ['pod', 'AskTrace'],
    });
  });

  it('never throws on unusual input', () => {
    for (const input of [
      'k',
      'k get',
      '--',
      '-',
      'kubectl -n',
      'kubectl get -o',
      'éè \u{1f680}',
      'k\tget\tnodes',
    ]) {
      expect(() => parse(input)).not.toThrow();
    }
    expect(ok('k\tget\tnodes')).toMatchObject({ verb: 'get', args: ['nodes'] });
    expect(ok('kubectl get -o').flags).toEqual({ o: true });
  });

  it('keeps flag names as plain data, never touching object prototypes', () => {
    // ?run= deep links feed the URL to the parser, so flag names are untrusted.
    const proto = ok('kubectl get pods --__proto__=polluted');
    expect(Object.getPrototypeOf(proto.flags)).toBeNull();
    expect(Object.entries(proto.flags)).toEqual([['__proto__', 'polluted']]);
    expect('polluted' in {}).toBe(false);
    const ctor = ok('kubectl get pods --constructor x --toString');
    expect(Object.entries(ctor.flags)).toEqual([
      ['constructor', 'x'],
      ['toString', true],
    ]);
  });

  it('words drop a leading kubectl or k and join on single spaces', () => {
    expect(wordsOf('kubectl get  nodes')).toBe('get nodes');
    expect(wordsOf('K get nodes')).toBe('get nodes');
    expect(wordsOf(' get nodes ')).toBe('get nodes');
    expect(wordsOf('kubectl')).toBe('');
    expect(wordsOf('kubectlx get')).toBe('kubectlx get');
  });

  it('echoes every line as kubectl <words> (concept L458)', () => {
    expect(echoOf('get nodes')).toBe('kubectl get nodes');
    expect(echoOf('k get nodes')).toBe('kubectl get nodes');
    expect(echoOf('kubectl get nodes')).toBe('kubectl get nodes');
    expect(echoOf('help')).toBe('kubectl help');
    expect(echoOf('kubectl')).toBe('kubectl');
  });
});
