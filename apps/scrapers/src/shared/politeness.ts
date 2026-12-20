import type { Page } from 'playwright';

export interface ScraperPolicy {
  userAgent: string;
  delayMs: number;
  maxRetries: number;
  timeoutMs: number;
}

export interface RobotsRule {
  allow: boolean;
  path: string;
}

export interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
}

const defaultUserAgent =
  'KPFAS public-finance research scraper (+https://github.com/Clown-nerd/Kenya-Public-Finance-Accountability-System)';
const robotsCache = new Map<string, Promise<RobotsGroup[]>>();
const nextRequestAt = new Map<string, number>();

export function scraperPolicy(
  defaults: Pick<ScraperPolicy, 'delayMs' | 'maxRetries' | 'timeoutMs'>,
): ScraperPolicy {
  const delayMs = Number(process.env['SCRAPER_DELAY_MS'] ?? defaults.delayMs);
  const maxRetries = Number(
    process.env['SCRAPER_MAX_RETRIES'] ?? defaults.maxRetries,
  );
  const userAgent = process.env['SCRAPER_USER_AGENT'] ?? defaultUserAgent;

  if (!Number.isInteger(delayMs) || delayMs < 0) {
    throw new Error('SCRAPER_DELAY_MS must be a non-negative integer');
  }
  if (!Number.isInteger(maxRetries) || maxRetries < 0 || maxRetries > 10) {
    throw new Error('SCRAPER_MAX_RETRIES must be an integer from 0 to 10');
  }
  if (userAgent.trim().length === 0) {
    throw new Error('SCRAPER_USER_AGENT must not be empty');
  }

  return { ...defaults, delayMs, maxRetries, userAgent };
}

export function parseRobotsTxt(contents: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let agents: string[] = [];
  let rules: RobotsRule[] = [];

  const finishGroup = (): void => {
    if (agents.length > 0) groups.push({ agents, rules });
    agents = [];
    rules = [];
  };

  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.split('#', 1)[0]?.trim();
    if (!line) continue;

    const separator = line.indexOf(':');
    if (separator < 0) continue;
    const name = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();

    if (name === 'user-agent') {
      if (rules.length > 0) finishGroup();
      agents.push(value.toLowerCase());
    } else if ((name === 'allow' || name === 'disallow') && agents.length > 0) {
      if (value) rules.push({ allow: name === 'allow', path: value });
    }
  }

  finishGroup();
  return groups;
}

function ruleMatches(rule: RobotsRule, path: string): boolean {
  const endAnchored = rule.path.endsWith('$');
  const pattern = endAnchored ? rule.path.slice(0, -1) : rule.path;
  const expression = pattern
    .split('*')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  const anchored = `^${expression}${endAnchored ? '$' : ''}`;
  return new RegExp(anchored).test(path);
}

export function isAllowedByRobots(
  groups: readonly RobotsGroup[],
  userAgent: string,
  path: string,
): boolean {
  const product = userAgent.split(/[ /]/, 1)[0]?.toLowerCase() ?? '';
  const matchingGroups = groups
    .map((group) => ({
      group,
      specificity: Math.max(
        -1,
        ...group.agents.map((agent) =>
          agent === '*' ? 0 : product.includes(agent) ? agent.length : -1,
        ),
      ),
    }))
    .filter(({ specificity }) => specificity >= 0);

  const mostSpecific = Math.max(
    -1,
    ...matchingGroups.map(({ specificity }) => specificity),
  );
  if (mostSpecific < 0) return true;

  const applicableRules = matchingGroups
    .filter(({ specificity }) => specificity === mostSpecific)
    .flatMap(({ group }) => group.rules)
    .filter((rule) => ruleMatches(rule, path))
    .sort((a, b) => {
      const lengthDifference =
        b.path.replace(/[*$]/g, '').length - a.path.replace(/[*$]/g, '').length;
      return lengthDifference || Number(b.allow) - Number(a.allow);
    });

  return applicableRules[0]?.allow ?? true;
}

async function robotsGroups(
  url: URL,
  policy: ScraperPolicy,
): Promise<RobotsGroup[]> {
  const robotsUrl = `${url.origin}/robots.txt`;
  let pending = robotsCache.get(robotsUrl);
  if (!pending) {
    pending = (async () => {
      const response = await fetch(robotsUrl, {
        headers: { 'User-Agent': policy.userAgent },
        signal: AbortSignal.timeout(policy.timeoutMs),
      });
      if (response.status === 404) return [];
      if (!response.ok) {
        throw new Error(
          `Unable to verify robots.txt at ${robotsUrl}: HTTP ${response.status}`,
        );
      }
      return parseRobotsTxt(await response.text());
    })();
    robotsCache.set(robotsUrl, pending);
    pending.catch(() => robotsCache.delete(robotsUrl));
  }
  return pending;
}

export async function assertRobotsAllowed(
  rawUrl: string,
  policy: ScraperPolicy,
): Promise<void> {
  if (process.env['NODE_ENV'] === 'test') return;

  const url = new URL(rawUrl);
  const groups = await robotsGroups(url, policy);
  const path = `${url.pathname}${url.search}`;
  if (!isAllowedByRobots(groups, policy.userAgent, path)) {
    throw new Error(
      `robots.txt disallows ${url.origin}${path} for ${policy.userAgent}`,
    );
  }
}

async function waitForHostSlot(
  hostname: string,
  delayMs: number,
): Promise<void> {
  if (process.env['NODE_ENV'] === 'test') return;
  const scheduledAt = nextRequestAt.get(hostname) ?? 0;
  const startAt = Math.max(Date.now(), scheduledAt);
  nextRequestAt.set(hostname, startAt + delayMs);
  const waitMs = startAt - Date.now();
  if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
}

export async function fetchWithPoliteness(
  rawUrl: string,
  policy: ScraperPolicy,
  init: RequestInit = {},
): Promise<Response> {
  await assertRobotsAllowed(rawUrl, policy);
  const url = new URL(rawUrl);
  let lastError: unknown;

  for (let attempt = 0; attempt <= policy.maxRetries; attempt += 1) {
    await waitForHostSlot(url.hostname, policy.delayMs);
    try {
      const headers = new Headers(init.headers);
      if (!headers.has('User-Agent'))
        headers.set('User-Agent', policy.userAgent);
      const response = await fetch(rawUrl, {
        ...init,
        headers,
        signal: init.signal ?? AbortSignal.timeout(policy.timeoutMs),
      });
      if (response.ok) return response;
      lastError = new Error(`HTTP ${response.status} ${response.statusText}`);
      if (response.status < 500 && response.status !== 429) break;
    } catch (error) {
      lastError = error;
    }

    if (attempt < policy.maxRetries) {
      await new Promise((resolve) =>
        setTimeout(resolve, policy.delayMs * 2 ** attempt),
      );
    }
  }

  throw new Error(
    `Request failed for ${rawUrl} after ${policy.maxRetries + 1} attempts: ${String(lastError)}`,
  );
}

export async function gotoWithPoliteness(
  page: Page,
  rawUrl: string,
  policy: ScraperPolicy,
): Promise<void> {
  await assertRobotsAllowed(rawUrl, policy);
  const url = new URL(rawUrl);
  let lastError: unknown;

  for (let attempt = 0; attempt <= policy.maxRetries; attempt += 1) {
    await waitForHostSlot(url.hostname, policy.delayMs);
    try {
      await page.goto(rawUrl, {
        waitUntil: 'networkidle',
        timeout: policy.timeoutMs,
      });
      return;
    } catch (error) {
      lastError = error;
      if (attempt < policy.maxRetries) {
        await new Promise((resolve) =>
          setTimeout(resolve, policy.delayMs * 2 ** attempt),
        );
      }
    }
  }

  throw new Error(
    `Failed to load ${rawUrl} after ${policy.maxRetries + 1} attempts: ${String(lastError)}`,
  );
}
