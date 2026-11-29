// Each wrapper runs the command after its own options and fixed arguments. The set lists the
// options that take the next word as their value.
export const wrapperValueOptions: Readonly<Record<string, ReadonlySet<string>>> = {
  chroot: new Set(['--groups', '--userspec']),
  chrt: new Set(['-D', '-P', '-T', '--sched-deadline', '--sched-period', '--sched-runtime']),
  command: new Set(),
  doas: new Set(['-C', '-a', '-u']),
  env: new Set(['-C', '-P', '-S', '-u', '--chdir', '--path', '--split-string', '--unset']),
  exec: new Set(['-a']),
  flock: new Set(['-E', '-c', '-w', '--command', '--conflict-exit-code', '--timeout']),
  ionice: new Set([
    '-P',
    '-c',
    '-n',
    '-p',
    '-u',
    '--class',
    '--classdata',
    '--pgid',
    '--pid',
    '--uid',
  ]),
  nice: new Set(['-n', '--adjustment']),
  nohup: new Set(),
  setsid: new Set(),
  stdbuf: new Set(['-e', '-i', '-o', '--error', '--input', '--output']),
  taskset: new Set(['-c', '--cpu-list']),
  sudo: new Set([
    '-C',
    '-D',
    '-R',
    '-T',
    '-U',
    '-a',
    '-c',
    '-g',
    '-h',
    '-p',
    '-r',
    '-t',
    '-u',
    '--auth-type',
    '--chdir',
    '--chroot',
    '--close-from',
    '--command-timeout',
    '--group',
    '--host',
    '--login-class',
    '--other-user',
    '--prompt',
    '--role',
    '--type',
    '--user',
  ]),
  timeout: new Set(['-k', '-s', '--kill-after', '--signal']),
  unbuffer: new Set(),
  watch: new Set(['-n', '-q', '--equexit', '--interval']),
  xargs: new Set([
    '-E',
    '-I',
    '-J',
    '-L',
    '-P',
    '-R',
    '-S',
    '-a',
    '-d',
    '-n',
    '-s',
    '--arg-file',
    '--delimiter',
    '--eof',
    '--max-args',
    '--max-chars',
    '--max-lines',
    '--max-procs',
    '--process-slot-var',
    '--replace',
  ]),
};

// The fixed arguments a wrapper takes before the command it runs.
const wrapperArguments: Readonly<Record<string, number>> = {
  chroot: 1,
  chrt: 1,
  flock: 1,
  taskset: 1,
  timeout: 1,
};

// `taskset -c`/`--cpu-list` supplies the CPU list as the option value, so no mask operand follows.
// The option may carry its value attached (`-c0-3`, `--cpu-list=0-3`) or sit in a short cluster.
const hasTasksetCpuList = (option: string): boolean => {
  if (option === '--cpu-list' || option.startsWith('--cpu-list=')) {
    return true;
  }

  return option.startsWith('-') && !option.startsWith('--') && option.includes('c');
};

export const fixedArgumentsOf = (name: string, options: readonly string[]): number => {
  if (name === 'taskset' && options.some(hasTasksetCpuList)) {
    return 0;
  }

  return wrapperArguments[name] ?? 0;
};

// The external `time` binary takes these value options. A bare `time` is the bash reserved word,
// which takes only `-p`, so the two forms need different option tables.
export const externalTimeValueOptions: ReadonlySet<string> = new Set([
  '-f',
  '-o',
  '--format',
  '--output',
]);

export const emptyOptionValues: ReadonlySet<string> = new Set();
