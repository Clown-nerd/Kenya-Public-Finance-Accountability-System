#!/usr/bin/env node
/**
 * KPFAS Service Connectivity Check
 *
 * Run this after `docker compose up -d` to confirm every service is reachable
 * before starting Layer 1 development.
 *
 * Usage:
 *   node scripts/check-connectivity.mjs
 *
 * Exit code 0 = all services up. Exit code 1 = one or more failed.
 */

import { execSync } from 'child_process';

const POSTGRES_URL = process.env.DATABASE_URL ?? 'postgresql://kpfas:kpfas_dev@localhost:5432/kpfas_dev';
const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
const PARSER_URL = process.env.PARSER_SERVICE_URL ?? 'http://localhost:8001';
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

function checkDocker(label, containerName) {
  try {
    const out = execSync(`docker inspect --format='{{.State.Health.Status}}' ${containerName} 2>/dev/null`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim().replace(/'/g, '');
    if (out === 'healthy') {
      pass(`${label} (Docker: healthy)`);
    } else {
      fail(`${label} (Docker)`, `container state is '${out}' — expected 'healthy'`);
    }
  } catch {
    fail(`${label} (Docker)`, 'container not found — is docker compose up?');
  }
}

console.log('\nKPFAS Service Connectivity Check\n');

console.log('── Docker containers ──');
checkDocker('PostgreSQL', 'kpfas-postgres-1');
checkDocker('Redis', 'kpfas-redis-1');
checkDocker('Parser', 'kpfas-parser-1');

console.log('\n── HTTP endpoints ──');
await checkHttp('Parser /health', `${PARSER_URL}/health`);
await checkHttp('API /api/health (liveness)', `${API_URL}/api/health`);
await checkHttp('API /api/health/ready (readiness)', `${API_URL}/api/health/ready`);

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
