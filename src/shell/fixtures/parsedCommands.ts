import { parseShellCommands } from '../shell.js';
import type { ShellInput } from '../shell.js';

export const wordsOf = (source: string): string[][] | undefined =>
  parseShellCommands(source)
    ?.map(({ words }) => words)
    .filter((words) => words.length > 0);

export const argumentsOf = (source: string): string[][] | undefined =>
  parseShellCommands(source)
    ?.map(({ arguments: commandArguments }) => commandArguments)
    .filter((commandArguments) => commandArguments.length > 0);

export const inputsOf = (source: string): ShellInput[][] | undefined =>
  parseShellCommands(source)
    ?.filter(({ words }) => words.length > 0)
    .map(({ inputs }) => inputs);

export const backgroundsOf = (source: string): boolean[] | undefined =>
  parseShellCommands(source)
    ?.filter(({ arguments: commandArguments }) => commandArguments.length > 0)
    .map(({ background }) => background);

export const groupsOf = (source: string): (number | undefined)[] | undefined =>
  parseShellCommands(source)?.map(({ group }) => group);

export const pipeTargetsOf = (source: string): (number | undefined)[] | undefined =>
  parseShellCommands(source)?.map(({ pipeTarget }) => pipeTarget);

export const shellIdsOf = (source: string): string[] | undefined =>
  parseShellCommands(source)
    ?.filter(({ arguments: commandArguments }) => commandArguments.length > 0)
    .map(({ shellId }) => shellId);
