#!/usr/bin/env node
/**
 * KPFAS Service Connectivity Check
 *
 * Run this after `docker compose up -d` to confirm PostgreSQL, Redis, and the
 * API liveness endpoint are reachable.
 *
 * Usage:
 *   node scripts/check-connectivity.mjs
 *
 * Exit code 0 = all services up. Exit code 1 = one or more failed.
 */

import { execFileSync } from 'node:child_process';

const API_URL = `http://localhost:${process.env.PORT ?? 3001}`;

let allPassed = true;

function pass(label) {
  console.log(`  ✓ ${label}`);
}

function fail(label, reason) {
  console.error(`  ✗ ${label}: ${reason}`);
  allPassed = false;
}

async function checkHttp(label, url) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (res.ok) {
      pass(label);
    } else {
      fail(label, `HTTP ${res.status}`);
    }
  } catch (err) {
    fail(label, err.message);
  }
}

function checkDocker(label, args, expectedOutput) {
  try {
    const out = execFileSync('docker', args, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim();
    if (out.includes(expectedOutput)) {
      pass(label);
    } else {
      fail(label, `unexpected command output: ${out}`);
    }
  } catch {
    fail(label, 'service not ready — is docker compose up?');
  }
}

console.log('\nKPFAS Service Connectivity Check\n');

console.log('── Docker containers ──');
checkDocker(
  'PostgreSQL',
  [
    'compose',
    'exec',
    '-T',
    'postgres',
    'pg_isready',
    '-U',
    process.env.POSTGRES_USER ?? 'kpfas',
    '-d',
    process.env.POSTGRES_DB ?? 'kpfas_dev',
  ],
  'accepting connections',
);
checkDocker(
  'Redis',
  ['compose', 'exec', '-T', 'redis', 'redis-cli', 'ping'],
  'PONG',
);

console.log('\n── HTTP endpoints ──');
await checkHttp('API /api/health (liveness)', `${API_URL}/api/health`);

console.log('');
if (allPassed) {
  console.log('✅ All services reachable. Layer 1 is clear to start.\n');
  process.exit(0);
} else {
  console.error('❌ One or more services failed. Check docker compose logs.\n');
  console.error('Useful commands:');
  console.error('  docker compose logs postgres');
  console.error('  docker compose logs redis');
  console.error('  docker compose logs parser');
  console.error('  docker compose ps\n');
  process.exit(1);
}
