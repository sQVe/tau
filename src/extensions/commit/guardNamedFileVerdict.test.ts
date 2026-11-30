import { describe, expect, it } from 'vitest';

import { namedFileVerdict } from './guard.js';
import type { NamedFileFacts, NamedFileVerdict } from './guard.js';

describe('namedFileVerdict', () => {
  it.each<[NamedFileFacts, boolean, NamedFileVerdict]>([
    [{ kind: 'missing' }, true, 'allow'],
    [{ kind: 'missing' }, false, 'allow'],
    [{ kind: 'unreadable' }, true, 'block'],
    [{ kind: 'unreadable' }, false, 'block'],
    [{ kind: 'nativeBinary' }, true, 'allow'],
    [{ kind: 'nativeBinary' }, false, 'block'],
    [{ kind: 'oversize', head: '#!/usr/bin/env node\n' }, true, 'allow'],
    [{ kind: 'oversize', head: '#!/bin/sh\n' }, true, 'block'],
    [{ kind: 'oversize', head: 'git status\n' }, true, 'block'],
    [{ kind: 'oversize', head: '#!/usr/bin/env node\n' }, false, 'block'],
    [{ kind: 'text', text: '#!/usr/bin/env node\ngit commit -m x\n' }, true, 'allow'],
    [{ kind: 'text', text: '#!/usr/bin/env node\ngit commit -m x\n' }, false, 'inspect'],
    [{ kind: 'text', text: '#!/usr/bin/env node\ngit commit\u0000\n' }, true, 'allow'],
    [{ kind: 'text', text: '#!/bin/sh\ngit commit -m x\n' }, true, 'inspect'],
    [{ kind: 'text', text: 'git commit -m x\n' }, true, 'inspect'],
    [{ kind: 'text', text: 'git commit -m x\n' }, false, 'inspect'],
    [{ kind: 'text', text: '#!/bin/sh\ngit commit -m x\u0000\n' }, true, 'block'],
    [{ kind: 'text', text: '#!/bin/sh\ngit commit -m x\u0000\n' }, false, 'block'],
  ])('decides %o with checksShebang %s as %s', (facts, checksShebang, expected) => {
    expect(namedFileVerdict(facts, checksShebang)).toBe(expected);
  });
});
