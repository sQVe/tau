import type { ExtensionAPI, ToolDefinition } from '@earendil-works/pi-coding-agent';
import type { TSchema } from 'typebox';

import { strictToolParameters } from './schema.js';

// A registration call whose declared signature returns void, viewed so the wrapper can keep the
// value an installed function returns at runtime.
type RegisterToolReturningValue = <ToolSchema extends TSchema, ToolDetails = unknown>(
  tool: ToolDefinition<ToolSchema, ToolDetails>,
) => unknown;

// The API shape read at installation. `registerTool` may be absent, an accessor, or a proxy trap.
interface RegisterToolHost {
  registerTool?: RegisterToolReturningValue | undefined;
}

// The marker a probe tool carries, so the wrapper recognizes the probe of this install.
interface ProbeTool {
  readonly [probeMarker]: true;
}

// The reached flag lives beside the probe rather than on it, so a host that freezes the probe it
// receives cannot make the wrapper fail.
interface InstallProbe {
  readonly tool: ProbeTool;
  reached: boolean;
}

// A host that reads the probe's fields before it delegates still reaches the wrapper. A host that
// validates the definition refuses the probe, because the probe has no parameter schema, so such a
// host cannot be confirmed and the install reports the refusal. The probe stays invalid so a
// readback that stores it without delegating cannot register it. Only the probe of this install is
// evidence: another install's probe is refused without being registered.
type ProbeOutcome = 'reached' | 'refused' | 'unconfirmed';

interface InstalledWrapper {
  wrapper: RegisterToolReturningValue;
  // Whether a read of registerTool returned the wrapper itself. An accessor or proxy host can return
  // a new function on every read, so a differing read does not prove the host replaced the wrapper.
  // A false value means only that a probe reached the wrapper, so a later call probes again and
  // reinstalls when the read no longer reaches it.
  stable: boolean;
  probe: InstallProbe;
}

const installedApis = new WeakMap<ExtensionAPI, InstalledWrapper>();

const notWritableMessage =
  'Cannot install strict tool parameters: registerTool is not writable on this API.';

const notReadableMessage =
  'Cannot install strict tool parameters: registerTool is not readable on this API.';

const notCallableMessage =
  'Cannot install strict tool parameters: registerTool is not callable on this API.';

const probeRefusedMessage =
  'Cannot install strict tool parameters: the host refused the registration probe.';

const descriptorOf = (target: ExtensionAPI, key: string): PropertyDescriptor | undefined => {
  const visited = new Set<object>();
  let current: object | null = target;

  // An extensible proxy may return itself from `getPrototypeOf`, so a chain that does not advance
  // must stop instead of looping.
  while (current !== null && !visited.has(current)) {
    visited.add(current);

    const descriptor = Object.getOwnPropertyDescriptor(current, key);

    if (descriptor !== undefined) {
      return descriptor;
    }

    const prototype: unknown = Object.getPrototypeOf(current);
    const isObjectPrototype = typeof prototype === 'object' || typeof prototype === 'function';
    const isPrototype = prototype !== null && isObjectPrototype;

    current = isPrototype ? prototype : null;
  }

  return undefined;
};

const restoreRegisterTool = (pi: ExtensionAPI, original: RegisterToolReturningValue): void => {
  try {
    pi.registerTool = original;
  } catch {
    // The install failure still reports why the wrapper did not stay installed.
  }
};

const failInstall = (
  pi: ExtensionAPI,
  original: RegisterToolReturningValue,
  message: string,
  cause?: unknown,
): never => {
  restoreRegisterTool(pi, original);

  throw cause === undefined ? new Error(message) : new Error(message, { cause });
};

// An accessor or proxy trap may throw or return a different function on each read, so read the
// property once and bind the value that was checked.
const readRegisterTool = (pi: ExtensionAPI): RegisterToolReturningValue => {
  const host: RegisterToolHost = pi;
  let current: RegisterToolReturningValue | undefined;

  try {
    current = host.registerTool;
  } catch (error) {
    throw new Error(notReadableMessage, { cause: error });
  }

  if (typeof current !== 'function') {
    throw new TypeError('Cannot install strict tool parameters: registerTool is not a function.');
  }

  return current;
};

const probeError = new Error('the strict registration probe reached the wrapper');

const probeMarker: unique symbol = Symbol('strict tool parameters probe');

// The probe carries the fields a host may read before it delegates, but no parameter schema: the
// host's own registration refuses such a tool, so a readback that bypasses the wrapper cannot
// register the probe.
const probeFields = {
  name: 'tau-strict-tool-parameters-probe',
  label: 'strict tool parameters probe',
  description: 'A tool used once to confirm that the strict registration wrapper is installed.',
  execute: () => Promise.resolve(undefined),
};

const createProbe = (): InstallProbe => ({
  reached: false,
  tool: { [probeMarker]: true, ...probeFields },
});

const isProbeTool = (value: unknown): value is ProbeTool => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  return probeMarker in value && value[probeMarker] === true;
};

const isProbeCall = (value: unknown): value is (tool: unknown) => unknown =>
  typeof value === 'function';

// Assigning probe.reached in probeOutcome makes the linter treat later reads as always false.
const resetProbe = (probe: InstallProbe): void => {
  probe.reached = false;
};

const probeOutcome = (readBack: unknown, probe: InstallProbe): ProbeOutcome => {
  if (!isProbeCall(readBack)) {
    return 'unconfirmed';
  }

  resetProbe(probe);

  let result: unknown;

  try {
    result = readBack(probe.tool);
  } catch (error) {
    if (probe.reached) {
      return 'reached';
    }

    // Another install's wrapper throws the same error, so it refused the probe without confirming
    // this install's wrapper.
    return error === probeError ? 'unconfirmed' : 'refused';
  }

  // A host that defers the call cannot confirm the wrapper, and its rejection must not escape.
  void Promise.resolve(result).catch(() => undefined);

  return probe.reached ? 'reached' : 'unconfirmed';
};

// An inherited accessor accepts the value through its setter and creates no own property, and a
// proxy trap may throw while it reports one, so read the descriptor through the chain. A proxy read
// trap can also return another function while the descriptor reports the stored wrapper, so the
// property read decides whether the install is stable.
const verifyInstalled = (
  pi: ExtensionAPI,
  wrapper: RegisterToolReturningValue,
  original: RegisterToolReturningValue,
  probe: InstallProbe,
): boolean => {
  let descriptor: PropertyDescriptor | undefined;

  try {
    descriptor = descriptorOf(pi, 'registerTool');
  } catch (error) {
    failInstall(pi, original, notReadableMessage, error);
  }

  const host: RegisterToolHost = pi;
  let readBack: unknown;

  try {
    readBack = descriptor?.get === undefined ? host.registerTool : descriptor.get.call(pi);
  } catch (error) {
    failInstall(pi, original, notReadableMessage, error);
  }

  if (typeof readBack !== 'function') {
    failInstall(pi, original, notCallableMessage);
  }

  if (readBack === original) {
    failInstall(pi, original, notWritableMessage);
  }

  if (readBack === wrapper) {
    return true;
  }

  const outcome = probeOutcome(readBack, probe);

  if (outcome === 'refused') {
    failInstall(pi, original, probeRefusedMessage);
  }

  if (outcome === 'unconfirmed') {
    failInstall(pi, original, notWritableMessage);
  }

  return false;
};

const installWrapper = (pi: ExtensionAPI): InstalledWrapper => {
  const original = readRegisterTool(pi);
  const registered = original.bind(pi);
  const probe = createProbe();

  const wrapper: RegisterToolReturningValue = (tool) => {
    if (isProbeTool(tool)) {
      // A host may copy the definition before it delegates, so the marker, not the object, proves
      // the call reached this install's wrapper.
      probe.reached = true;

      throw probeError;
    }

    const strictTool: typeof tool = { ...tool, parameters: strictToolParameters(tool.parameters) };

    // A tool may inherit a member such as `execute`, so keep the prototype the caller supplied.
    Reflect.setPrototypeOf(strictTool, Reflect.getPrototypeOf(tool));

    return registered(strictTool);
  };

  try {
    pi.registerTool = wrapper;
  } catch (error) {
    throw new Error(notWritableMessage, { cause: error });
  }

  return { wrapper, stable: verifyInstalled(pi, wrapper, original, probe), probe };
};

// The host may replace `registerTool` after the install, so read it again before trusting the
// recorded wrapper. A read that throws or is not a function cannot be the installed wrapper.
const currentRegisterTool = (pi: ExtensionAPI): RegisterToolReturningValue | undefined => {
  const host: RegisterToolHost = pi;
  let current: RegisterToolReturningValue | undefined;

  try {
    current = host.registerTool;
  } catch {
    return undefined;
  }

  return typeof current === 'function' ? current : undefined;
};

// The host may replace `registerTool` after the install, so a readable value that differs from the
// recorded wrapper means the host replaced it. A read that throws or yields no function cannot prove
// a replacement, so it keeps the install. An unstable install cannot be compared by identity, so
// probe the read for this install's wrapper before trusting it.
const stillInstalled = (installed: InstalledWrapper | undefined, pi: ExtensionAPI): boolean => {
  if (installed === undefined) {
    return false;
  }

  const current = currentRegisterTool(pi);

  if (current === undefined) {
    return true;
  }

  if (installed.stable) {
    return current === installed.wrapper;
  }

  return probeOutcome(current, installed.probe) === 'reached';
};

// Wraps `registerTool` once per API. Every tool registered through that API after this call has
// strict parameters, including tools that another extension registers.
export const strictToolRegistration = (pi: ExtensionAPI): void => {
  if (stillInstalled(installedApis.get(pi), pi)) {
    return;
  }

  installedApis.set(pi, installWrapper(pi));
};
