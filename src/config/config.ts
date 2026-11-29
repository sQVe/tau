import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CONFIG_DIR_NAME, getAgentDir } from '@earendil-works/pi-coding-agent';
import type { ExtensionUIContext, ExtensionToolContext } from '@earendil-works/pi-coding-agent';

import { isMissingFile } from '../errors.ts';
import { findUnknownKeys, isRecord, reportedId, unreportedKeys } from '../schema/schema.ts';
import type { KnownKeys } from '../schema/schema.ts';

export type ConfigWarnings = Pick<ExtensionUIContext, 'notify'>;

export interface ConfigLocation {
  cwd: string;
  agentDirectory: string;
  projectTrusted: boolean;
}

// Each consumer validates its own top-level key in `value`.
export interface ConfigFile {
  source: string;
  value: unknown;
}

export interface TauConfigFiles {
  // The user file first, then the repository file.
  files: ConfigFile[];
  // A repository config file that was skipped because the project is not trusted.
  ignored: string | undefined;
}

export const readConfigLocation = (
  root: string,
  options: { agentDirectory?: string },
  context: Pick<ExtensionToolContext, 'isProjectTrusted'>,
): ConfigLocation => ({
  cwd: root,
  agentDirectory: options.agentDirectory ?? getAgentDir(),
  projectTrusted: context.isProjectTrusted(),
});

export const configFileName = 'tau.json';

export const userConfigPath = (agentDirectory: string): string =>
  join(agentDirectory, configFileName);

const jsonKind = (value: unknown): string => {
  if (value === null) {
    return 'null';
  }

  return Array.isArray(value) ? 'array' : typeof value;
};

const readConfigFile = (source: string): ConfigFile | undefined => {
  let text: string;

  try {
    text = readFileSync(source, 'utf8');
  } catch (error) {
    if (isMissingFile(error)) {
      return undefined;
    }

    throw new Error(`Could not read Tau config ${source}: ${String(error)}`, { cause: error });
  }

  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid Tau config ${source}: not valid JSON (${String(error)})`, {
      cause: error,
    });
  }

  if (!isRecord(value)) {
    throw new Error(`Invalid Tau config ${source}: not a JSON object (found ${jsonKind(value)}).`);
  }

  return { source, value };
};

// Pi's project trust gates the repository file, as it gates `.pi/settings.json`.
export const readTauConfig = ({
  cwd,
  agentDirectory,
  projectTrusted,
}: ConfigLocation): TauConfigFiles => {
  const projectPath = join(cwd, CONFIG_DIR_NAME, configFileName);
  const user = readConfigFile(userConfigPath(agentDirectory));
  const project = projectTrusted ? readConfigFile(projectPath) : undefined;
  const ignored = !projectTrusted && existsSync(projectPath) ? projectPath : undefined;

  return { files: [user, project].filter((file) => file !== undefined), ignored };
};

// Every top-level key of tau.json, with the feature that owns it. `slice` is removed but listed so
// it is not reported as unknown; its reader fails on it with its own error.
const topLevelKeys: Readonly<Record<string, string>> = {
  allowedModels: 'models',
  browser: 'browser',
  fallbackModels: 'modelFallback',
  fullCheck: 'fullCheck',
  mutation: 'fullCheck',
  profiles: 'subagents',
  qa: 'subagents',
  questionGate: 'questionGate',
  reviews: 'pr',
  roles: 'architect',
  subagents: 'subagents',
  tdd: 'tdd',
  tracker: 'tracker',
  verification: 'verification',
  slice: 'subagents',
};

// Guards each top-level read, so a reader cannot read a key that warnUnknownTopLevelKeys reports.
export const requireKnownKey = (key: string): void => {
  if (!Object.hasOwn(topLevelKeys, key)) {
    throw new Error(
      `Tau reads tau.json key ${key}, which is missing from topLevelKeys in src/config/config.ts.`,
    );
  }
};

export const setsKey = ({ value }: ConfigFile, key: string): boolean =>
  isRecord(value) && Object.hasOwn(value, key);

// The user owns which models they pay for and trust, so a repository file cannot set a model key.
export const readUserOnlyKey = (location: ConfigLocation, key: string): ConfigFile | undefined => {
  requireKnownKey(key);

  const { files } = readTauConfig(location);
  const userPath = userConfigPath(location.agentDirectory);
  const repository = files.find((file) => file.source !== userPath && setsKey(file, key));

  if (repository !== undefined) {
    throw new Error(
      `Invalid Tau config ${repository.source}: ${key} may be set only in the user file ${userPath}. Remove ${key} from ${repository.source}.`,
    );
  }

  const user = files.find((file) => file.source === userPath)?.value;

  if (!isRecord(user) || !Object.hasOwn(user, key)) {
    return undefined;
  }

  return { source: userPath, value: user[key] };
};

const reportedBySession = new WeakMap<object, Set<string>>();

const reportedFor = (ui: ConfigWarnings): Set<string> => {
  const reported = reportedBySession.get(ui) ?? new Set<string>();

  reportedBySession.set(ui, reported);

  return reported;
};

// Forgets what was reported for `ui`, so a new session reports its config problems again.
export const forgetReportedWarnings = (ui: ConfigWarnings): void => {
  reportedBySession.delete(ui);
};

// Notifies once per session for each file and `key`, after the notice shows. A failed notice is
// tried again. A changed message under the same key is not reported again, so put what makes a
// problem new into the key.
export const notifyOnce = (
  ui: ConfigWarnings,
  source: string,
  key: string,
  message: string,
  level: 'warning' | 'error',
): void => {
  const reported = reportedFor(ui);
  const [fresh] = unreportedKeys(reported, source, [key]);

  if (fresh === undefined) {
    return;
  }

  ui.notify(message, level);
  reported.add(reportedId(source, fresh));
};

// Warns once per session for each file and unknown key path in `value`. `known` lists the keys the
// reader understands and `path` names where `value` sits in the file, such as `profiles.worker`.
export const warnUnknownKeys = (
  ui: ConfigWarnings,
  source: string,
  value: unknown,
  known: KnownKeys,
  path: string,
): void => {
  const reported = reportedFor(ui);
  const fresh = unreportedKeys(reported, source, findUnknownKeys(value, known, path));

  for (const keyPath of fresh) {
    ui.notify(`Tau config ${source}: ${keyPath} is not a known key and was ignored.`, 'warning');
    reported.add(reportedId(source, keyPath));
  }
};

// Each feature checks the keys inside its own section, so the top level knows only the section names.
const topLevelEntries = Object.keys(topLevelKeys).map((key) => [key, true] as const);
const knownTopLevelKeys: KnownKeys = Object.fromEntries(topLevelEntries);

export const warnUnknownTopLevelKeys = (ui: ConfigWarnings, files: ConfigFile[]): void => {
  for (const { source, value } of files) {
    warnUnknownKeys(ui, source, value, knownTopLevelKeys, '');
  }
};
