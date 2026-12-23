/**
 * The GitHub Actions workflows (DESIGN.md §7): the daily rebuild that keeps
 * the live numbers fresh, what it skips, how the numbers it checked reach the
 * build, and the monthly run that keeps GitHub from turning the schedule off.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

interface Step {
  readonly id?: string;
  readonly name?: string;
  readonly uses?: string;
  readonly run?: string;
  readonly if?: string;
  readonly env?: Readonly<Record<string, string>>;
}
interface Job {
  readonly if?: string;
  readonly needs?: string | readonly string[];
  readonly env?: Readonly<Record<string, string>>;
  readonly outputs?: Readonly<Record<string, string>>;
  readonly permissions?: Readonly<Record<string, string>>;
  readonly steps: readonly Step[];
}
interface Workflow {
  readonly on: Readonly<Record<string, unknown>> & { readonly schedule?: readonly { readonly cron: string }[] };
  readonly permissions?: Readonly<Record<string, string>>;
  readonly jobs: Readonly<Record<string, Job>>;
}

const read = (name: string): Workflow =>
  parse(readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8')) as Workflow;

function job(workflow: Workflow, name: string): Job {
  const found = workflow.jobs[name];
  if (found === undefined) throw new Error(`No ${name} job.`);
  return found;
}

/** The index of the one step whose command contains `command`. */
function stepRunning(steps: readonly Step[], command: string): number {
  const found = steps.flatMap((step, index) => (step.run?.includes(command) === true ? [index] : []));
  expect(found, command).toHaveLength(1);
  return found[0] ?? -1;
}

const DEPLOY = read('deploy.yml');
const KEEPALIVE = read('keepalive.yml');
const NOT_ON_SCHEDULE = "github.event_name != 'schedule'";
/** GitHub turns a public repository's schedules off after this many days with no activity in it. */
const GITHUB_IDLE_DAYS = 60;
/** The most days between two monthly runs. */
const LONGEST_MONTH = 31;

describe('the deploy workflow', () => {
  const test = job(DEPLOY, 'test');
  const build = job(DEPLOY, 'build');

  it('still runs on pushes to main, pull requests and by hand, and now every day at 06:00 in India', () => {
    expect(Object.keys(DEPLOY.on)).toEqual(expect.arrayContaining(['push', 'pull_request', 'workflow_dispatch', 'schedule']));
    expect(DEPLOY.on.schedule).toEqual([{ cron: '30 0 * * *' }]);
  });

  it('fetches the numbers, then holds them to the unit tests, before anything is built', () => {
    const fetch = stepRunning(test.steps, 'node scripts/fetch-live-numbers.mjs --out .cache/live-numbers.json');
    const unit = stepRunning(test.steps, 'npm run test:coverage');
    expect(fetch).toBeLessThan(unit);
    expect(test.steps[fetch]?.if).toBeUndefined();
    expect(test.steps[unit]?.if).toBeUndefined();
  });

  it('skips the browsers and the end-to-end suite on the daily run only: the code has not changed', () => {
    for (const command of ['npx playwright install', 'npm run test:e2e']) {
      expect(test.steps[stepRunning(test.steps, command)]?.if, command).toBe(NOT_ON_SCHEDULE);
    }
  });

  it('hands the build the numbers the unit tests passed, through the environment, never pasted into a command', () => {
    const handed = test.steps[stepRunning(test.steps, '.cache/live-numbers.json >> "$GITHUB_OUTPUT"')];
    expect(handed?.id).toBeDefined();
    expect(test.outputs?.numbers).toBe(`\${{ steps.${handed?.id ?? ''}.outputs.json }}`);
    const written = build.steps[stepRunning(build.steps, "printf '%s' \"$NUMBERS\" > .cache/live-numbers.json")];
    expect(written?.env?.NUMBERS).toBe('${{ needs.test.outputs.numbers }}');
    expect(build.env?.LIVE_NUMBERS_FILE).toBe('.cache/live-numbers.json');
  });

  it('deploys what the daily run built, as it does a push to main', () => {
    const deploy = job(DEPLOY, 'deploy');
    expect(deploy.if).toBe("github.event_name != 'pull_request' && github.ref == 'refs/heads/main'");
    expect(deploy.needs).toBe('build');
    expect(build.needs).toBe('test');
  });
});

describe('the keepalive workflow', () => {
  const keepalive = job(KEEPALIVE, 'keepalive');
  const push = keepalive.steps[stepRunning(keepalive.steps, 'git commit --allow-empty')];

  it('runs once a month, and by hand', () => {
    expect(KEEPALIVE.on.schedule).toHaveLength(1);
    expect(KEEPALIVE.on.schedule?.[0]?.cron).toMatch(/^\d{1,2} \d{1,2} \d{1,2} \* \*$/);
    expect(Object.keys(KEEPALIVE.on)).toContain('workflow_dispatch');
  });

  it('pushes an empty commit to main when it has been quiet long enough that the next run would be too late', () => {
    const quietDays = Number(push?.env?.QUIET_DAYS);
    expect(quietDays).toBeGreaterThan(0);
    expect(quietDays + LONGEST_MONTH).toBeLessThan(GITHUB_IDLE_DAYS);
    expect(push?.run).toContain('git push');
    expect(push?.run).toContain('41898282+github-actions[bot]@users.noreply.github.com');
  });

  it('may write to the repository, and runs only in this one, not in a fork', () => {
    expect(KEEPALIVE.permissions).toEqual({ contents: 'write' });
    expect(keepalive.if).toBe("github.repository == 'asishreddymallu/asishreddymallu.github.io'");
  });
});

describe('both workflows', () => {
  const steps = [DEPLOY, KEEPALIVE].flatMap(({ jobs }) => Object.values(jobs).flatMap((each) => each.steps));

  it('pin every action to a full commit', () => {
    for (const { uses } of steps) if (uses !== undefined) expect(uses).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
  });

  it('never paste an expression into a command, where a value could run as code', () => {
    for (const { run } of steps) if (run !== undefined) expect(run).not.toContain('${{');
  });
});
