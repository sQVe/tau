import { basename, dirname } from 'node:path';

import { isRecord, text } from '../schema/schema.ts';
import type { CallResult, ToolCall } from './transcript.ts';

interface FactPlace {
  entryId: string;
  callId: string;
  timestamp: string;
}

export type TaskFact =
  | (FactPlace & { kind: 'publication'; repository: string; pr: number })
  | (FactPlace & { kind: 'reviewCapture' | 'fixCapture' | 'checkFailure' })
  | (FactPlace & { kind: 'feedbackRound'; pr: number })
  | (FactPlace & { kind: 'launch'; profile: string | undefined; workerId: string | undefined });

type EvidenceKind =
  | 'publication'
  | 'reviewCapture'
  | 'fixCapture'
  | 'feedbackRound'
  | 'checkFailure'
  | 'qaLaunch'
  | 'workerId';

export interface MissingEvidence extends FactPlace {
  tool: string;
  reason: string;
  affects: EvidenceKind[];
}

export interface TaskEvidence {
  facts: TaskFact[];
  missing: MissingEvidence[];
}

export type Count = number | 'unknown';

export interface TaskCounts {
  publications: Count;
  reviewCaptures: Count;
  fixCaptures: Count;
  feedbackRounds: Count;
  checkFailures: Count;
  qaLaunches: Count;
  launches: Count;
}

type CallEvidence = { fact: TaskFact } | { missing: MissingEvidence } | undefined;

const qaProfile = 'qa';

const actions: Readonly<Record<string, ReadonlySet<string>>> = {
  pr: new Set([
    'prepare',
    'target',
    'evidence',
    'checkHeader',
    'reuse',
    'verify',
    'reviewBots',
    'coverage',
    'dryRun',
    'publish',
  ]),
  pr_feedback: new Set(['read', 'checks', 'post', 'status']),
  code_review: new Set(['prepare', 'capture', 'freshness', 'evidence']),
};

const factActions: Readonly<Record<string, string>> = {
  pr: 'verify',
  pr_feedback: 'read',
  code_review: 'capture',
};

const noResult = 'The call has no result.';

const bothCaptures: EvidenceKind[] = ['reviewCapture', 'fixCapture'];

const captureKinds: ReadonlyMap<string, 'reviewCapture' | 'fixCapture'> = new Map([
  ['workingTree', 'reviewCapture'],
  ['range', 'reviewCapture'],
  ['rootCommit', 'reviewCapture'],
  ['files', 'reviewCapture'],
  ['fix', 'fixCapture'],
]);

const affectedByTool: Readonly<Record<string, EvidenceKind[]>> = {
  pr: ['publication'],
  pr_feedback: ['feedbackRound'],
  code_review: bothCaptures,
};

const placeOf = (call: ToolCall): FactPlace => ({
  entryId: call.entryId,
  callId: call.callId,
  timestamp: call.timestamp,
});

const missing = (call: ToolCall, reason: string, affects: EvidenceKind[]): CallEvidence => ({
  missing: { ...placeOf(call), tool: call.tool, reason, affects },
});

const succeeded = (call: ToolCall) => call.result !== undefined && call.result.error === undefined;

const returnedError = (call: ToolCall) => call.result?.error !== undefined;

const positiveInteger = (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined;

export const namedPullRequest = (call: ToolCall): number | undefined =>
  positiveInteger(call.arguments?.pr);

const factTools = new Set(['pr', 'pr_feedback', 'code_review', 'full_check', 'subagent']);

const keptArgumentKeys = ['action', 'pr', 'repository', 'profile'] as const;

const keptDetailKeys = ['passed', 'taskId'] as const;

const keptLabelKeys = ['tau.assignment', 'tau.profile'] as const;

const errorLimit = 200;

const pickKeys = (source: Record<string, unknown>, keys: readonly string[]) => {
  const picked: Record<string, unknown> = {};

  for (const key of keys) {
    if (Object.hasOwn(source, key)) {
      picked[key] = source[key];
    }
  }

  return picked;
};

const keptArguments = (call: ToolCall): Record<string, unknown> | undefined => {
  const source = call.arguments;

  if (source === undefined) {
    return undefined;
  }

  const kept = pickKeys(source, keptArgumentKeys);
  const target = source.target;

  if (isRecord(target) && Object.hasOwn(target, 'kind')) {
    kept.target = { kind: target.kind };
  }

  return kept;
};

const keptLabels = (labels: unknown): Record<string, unknown> | undefined =>
  isRecord(labels) ? pickKeys(labels, keptLabelKeys) : undefined;

const keptDetails = (details: Record<string, unknown> | undefined) => {
  if (details === undefined) {
    return undefined;
  }

  const kept = pickKeys(details, keptDetailKeys);
  const labels = keptLabels(details.labels);

  if (labels !== undefined) {
    kept.labels = labels;
  }

  return kept;
};

const keptResult = (result: CallResult | undefined): CallResult | undefined => {
  if (result === undefined) {
    return undefined;
  }

  const error = result.error === undefined ? undefined : result.error.slice(0, errorLimit);
  const details = keptDetails(result.details);

  return {
    ...(error === undefined ? {} : { error }),
    ...(details === undefined ? {} : { details }),
  };
};

const keptCall = (call: ToolCall): ToolCall => {
  const parameters = keptArguments(call);
  const result = keptResult(call.result);

  return {
    entryId: call.entryId,
    callId: call.callId,
    timestamp: call.timestamp,
    tool: call.tool,
    viaCodemode: call.viaCodemode,
    ...(parameters === undefined ? {} : { arguments: parameters }),
    ...(result === undefined ? {} : { result }),
  };
};

const keptCodemodeCall = (call: ToolCall): ToolCall => {
  let result: CallResult | undefined;

  if (call.result !== undefined) {
    result =
      call.result.error === undefined ? {} : { error: call.result.error.slice(0, errorLimit) };
  }

  return {
    entryId: call.entryId,
    callId: call.callId,
    timestamp: call.timestamp,
    tool: call.tool,
    viaCodemode: call.viaCodemode,
    ...(result === undefined ? {} : { result }),
  };
};

export const keepFactCalls = (calls: readonly ToolCall[]): ToolCall[] =>
  calls.flatMap((call) => {
    if (call.tool === 'codemode') {
      return [keptCodemodeCall(call)];
    }

    const isFact = factTools.has(call.tool) || namedPullRequest(call) !== undefined;

    return isFact ? [keptCall(call)] : [];
  });

export const publicationOf = (call: ToolCall): { repository: string; pr: number } | undefined => {
  const repository = text(call.arguments?.repository);
  const pr = namedPullRequest(call);
  const isVerify = call.tool === 'pr' && call.arguments?.action === 'verify';
  const namesPullRequest = repository !== undefined && pr !== undefined;

  if (!isVerify || !succeeded(call) || !namesPullRequest) {
    return undefined;
  }

  return { repository, pr };
};

const actionOf = (call: ToolCall): { action: string } | { reason: string } => {
  if (call.arguments === undefined) {
    return { reason: 'The arguments are not an object.' };
  }

  const action = text(call.arguments.action);

  if (action === undefined || actions[call.tool]?.has(action) !== true) {
    return { reason: `The action ${JSON.stringify(call.arguments.action)} is unknown.` };
  }

  return { action };
};

const prEvidence = (call: ToolCall): CallEvidence => {
  const publication = publicationOf(call);

  if (publication === undefined) {
    return missing(call, 'verify has no repository or numeric pr.', ['publication']);
  }

  return { fact: { ...placeOf(call), kind: 'publication', ...publication } };
};

const feedbackEvidence = (call: ToolCall): CallEvidence => {
  const pr = namedPullRequest(call);

  if (pr === undefined) {
    return missing(call, 'read has no numeric pr.', ['feedbackRound']);
  }

  return { fact: { ...placeOf(call), kind: 'feedbackRound', pr } };
};

const targetKindOf = (call: ToolCall) => {
  const target = call.arguments?.target;

  return isRecord(target) ? text(target.kind) : undefined;
};

const captureKindOf = (call: ToolCall) => {
  const targetKind = targetKindOf(call);

  return targetKind === undefined ? undefined : captureKinds.get(targetKind);
};

const reviewEvidence = (call: ToolCall): CallEvidence => {
  const targetKind = targetKindOf(call);

  if (targetKind === undefined) {
    return missing(call, 'capture has no target kind.', bothCaptures);
  }

  const kind = captureKinds.get(targetKind);

  if (kind === undefined) {
    return missing(call, `The target kind ${JSON.stringify(targetKind)} is unknown.`, bothCaptures);
  }

  return { fact: { ...placeOf(call), kind } };
};

const withoutResultEvidence = (call: ToolCall, affects: EvidenceKind[]): CallEvidence => {
  const captureKind = call.tool === 'code_review' ? captureKindOf(call) : undefined;

  const affectedEvidenceKinds = captureKind === undefined ? affects : [captureKind];

  return missing(call, noResult, affectedEvidenceKinds);
};

const actionEvidence = (call: ToolCall): CallEvidence => {
  const shape = actionOf(call);
  const affects = affectedByTool[call.tool] ?? [];

  if ('reason' in shape) {
    return missing(call, shape.reason, affects);
  }

  if (shape.action !== factActions[call.tool]) {
    return undefined;
  }

  if (call.result === undefined) {
    return withoutResultEvidence(call, affects);
  }

  if (call.tool === 'pr') {
    return prEvidence(call);
  }

  return call.tool === 'pr_feedback' ? feedbackEvidence(call) : reviewEvidence(call);
};

const checkEvidence = (call: ToolCall): CallEvidence => {
  const passed = call.result?.details?.passed;

  if (passed === false) {
    return { fact: { ...placeOf(call), kind: 'checkFailure' } };
  }

  if (passed === true || returnedError(call)) {
    return undefined;
  }

  if (call.result === undefined) {
    return missing(call, noResult, ['checkFailure']);
  }

  return call.viaCodemode
    ? missing(call, 'A nested call has no result details.', ['checkFailure'])
    : missing(call, 'The result has no passed flag.', ['checkFailure']);
};

const labelsOf = (call: ToolCall) => {
  const labels = call.result?.details?.labels;

  return isRecord(labels) ? labels : {};
};

const assignmentIdOf = (path: string | undefined) =>
  path === undefined ? undefined : basename(dirname(path));

const workerIdOf = (call: ToolCall): { workerId: string } | { reason: string } => {
  if (call.viaCodemode) {
    return { reason: 'A nested call has no result details.' };
  }

  if (call.result === undefined) {
    return { reason: noResult };
  }

  const workerId =
    text(call.result.details?.taskId) ?? assignmentIdOf(text(labelsOf(call)['tau.assignment']));

  return workerId === undefined || workerId === ''
    ? { reason: 'The result names no task ID or assignment.' }
    : { workerId };
};

const launchEvidence = (call: ToolCall): CallEvidence[] => {
  if (returnedError(call)) {
    return [];
  }

  const profile = text(call.arguments?.profile) ?? text(labelsOf(call)['tau.profile']);
  const worker = workerIdOf(call);
  const workerId = 'workerId' in worker ? worker.workerId : undefined;

  const evidence: CallEvidence[] = [
    { fact: { ...placeOf(call), kind: 'launch', profile, workerId } },
  ];

  if (profile === undefined) {
    evidence.push(missing(call, 'The launch names no profile.', ['qaLaunch']));
  }

  if ('reason' in worker) {
    evidence.push(missing(call, worker.reason, ['workerId']));
  }

  return evidence;
};

const callEvidence = (call: ToolCall): CallEvidence[] => {
  if (call.tool === 'subagent') {
    return launchEvidence(call);
  }

  if (call.tool === 'full_check') {
    return [checkEvidence(call)];
  }

  return actions[call.tool] !== undefined && !returnedError(call) ? [actionEvidence(call)] : [];
};

export const extractTaskEvidence = (calls: readonly ToolCall[]): TaskEvidence => {
  const evidence: TaskEvidence = { facts: [], missing: [] };

  for (const item of calls.flatMap(callEvidence)) {
    if (item !== undefined && 'fact' in item) {
      evidence.facts.push(item.fact);
    }

    if (item !== undefined && 'missing' in item) {
      evidence.missing.push(item.missing);
    }
  }

  return evidence;
};

const countOf = (
  evidence: TaskEvidence,
  kind: EvidenceKind,
  matches: (fact: TaskFact) => boolean,
): Count =>
  evidence.missing.some((item) => item.affects.includes(kind))
    ? 'unknown'
    : evidence.facts.filter(matches).length;

export const countTaskFacts = (evidence: TaskEvidence): TaskCounts => ({
  publications: countOf(evidence, 'publication', (fact) => fact.kind === 'publication'),
  reviewCaptures: countOf(evidence, 'reviewCapture', (fact) => fact.kind === 'reviewCapture'),
  fixCaptures: countOf(evidence, 'fixCapture', (fact) => fact.kind === 'fixCapture'),
  feedbackRounds: countOf(evidence, 'feedbackRound', (fact) => fact.kind === 'feedbackRound'),
  checkFailures: countOf(evidence, 'checkFailure', (fact) => fact.kind === 'checkFailure'),
  qaLaunches: countOf(
    evidence,
    'qaLaunch',
    (fact) => fact.kind === 'launch' && fact.profile === qaProfile,
  ),
  launches: evidence.facts.filter((fact) => fact.kind === 'launch').length,
});
