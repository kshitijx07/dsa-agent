// Shared helpers for real-Docker sandbox tests (`npm run test:sandbox`).
// These tests start real containers, so they force SANDBOX_MODE=docker before the
// app config is loaded and skip cleanly when Docker or an image is missing.
import { spawnSync } from 'node:child_process';

process.env.SANDBOX_MODE = 'docker';

export const IMAGES = {
  python: 'python:3.12-alpine',
  javascript: 'node:22-alpine',
  cpp: 'gcc:13-bookworm',
  java: 'eclipse-temurin:21-jdk-alpine',
};

function docker(args) {
  return spawnSync('docker', args, { encoding: 'utf8' });
}

export function dockerAvailable() {
  const r = docker(['version', '--format', '{{.Server.Version}}']);
  return r.status === 0;
}

export function imageAvailable(image) {
  const r = docker(['image', 'inspect', image, '--format', '{{.Id}}']);
  return r.status === 0;
}

/** Why a language's tests must be skipped, or null when they can run. */
export function skipReason(language) {
  if (!dockerAvailable()) return 'Docker is not running';
  if (!imageAvailable(IMAGES[language])) return `image ${IMAGES[language]} not downloaded (docker pull ${IMAGES[language]})`;
  return null;
}

/** IDs of RUNNING containers created from an image. */
export function runningContainerIds(image) {
  const r = docker(['ps', '-q', '--no-trunc', '--filter', `ancestor=${image}`]);
  return new Set(r.stdout.split(/\s+/).filter(Boolean));
}

/** True when a container with this exact name still exists (running or stopped). */
export function containerExists(name) {
  const r = docker(['ps', '-a', '-q', '--filter', `name=^/${name}$`]);
  return r.stdout.trim().length > 0;
}

export function forceRemove(ids) {
  for (const id of ids) docker(['rm', '-f', id]);
}

export async function loadSandbox() {
  return import('../../execution/sandboxRunner.js');
}
