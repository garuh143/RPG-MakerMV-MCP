import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');

const {
  validateProjectPath,
  detectProject,
  describeProjectProblem,
  getDataPath,
  getMapPath,
} = await import(new URL('../dist/utils/fileHandler.js', import.meta.url));
const actorTools = await import(new URL('../dist/tools/actorTools.js', import.meta.url));

async function makeMZProject() {
  const root = await mkdtemp(join(tmpdir(), 'rpgmcp-mz-'));
  await mkdir(join(root, 'data'), { recursive: true });
  await writeFile(join(root, 'game.rmmzproject'), '');
  await writeFile(join(root, 'data', 'System.json'), JSON.stringify({ gameTitle: 'MZ Test' }));
  await writeFile(
    join(root, 'data', 'Actors.json'),
    JSON.stringify([null, { id: 1, name: 'Hero', nickname: 'Hero' }])
  );
  return root;
}

async function makeMVProject() {
  const root = await mkdtemp(join(tmpdir(), 'rpgmcp-mv-'));
  await mkdir(join(root, 'www', 'data'), { recursive: true });
  await writeFile(join(root, 'Game.rpgproject'), '');
  await writeFile(join(root, 'www', 'data', 'System.json'), JSON.stringify({ gameTitle: 'MV Test' }));
  await writeFile(
    join(root, 'www', 'data', 'Actors.json'),
    JSON.stringify([null, { id: 1, name: 'Hero', nickname: 'Hero' }])
  );
  return root;
}

test('MZ project root (<root>/data) is detected', async (t) => {
  const root = await makeMZProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  assert.equal(await validateProjectPath(root), true);
  const info = await detectProject(root);
  assert.equal(info?.kind, 'mz');
  assert.equal(info?.dataDir, join(root, 'data'));
  assert.equal(await describeProjectProblem(root), null);
  assert.equal(getDataPath(root, 'System.json'), join(root, 'data', 'System.json'));
  assert.equal(getMapPath(root, 1), join(root, 'data', 'Map001.json'));
});

test('MV project root (<root>/www/data) is detected', async (t) => {
  const root = await makeMVProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  assert.equal(await validateProjectPath(root), true);
  const info = await detectProject(root);
  assert.equal(info?.kind, 'mv');
  assert.equal(info?.dataDir, join(root, 'www', 'data'));
  assert.equal(await describeProjectProblem(root), null);
  assert.equal(getDataPath(root, 'System.json'), join(root, 'www', 'data', 'System.json'));
  assert.equal(getMapPath(root, 1), join(root, 'www', 'data', 'Map001.json'));
});

test('rejects non-project paths and explains why', async () => {
  assert.equal(await validateProjectPath(''), false);
  assert.equal(await validateProjectPath(join(tmpdir(), 'definitely-not-a-project-xyz')), false);

  const empty = await mkdtemp(join(tmpdir(), 'rpgmcp-empty-'));
  try {
    assert.equal(await validateProjectPath(empty), false);
    assert.match(await describeProjectProblem(empty), /Not an RPG Maker project root/);
  } finally {
    await rm(empty, { recursive: true, force: true });
  }
});

test('MV: pointing at the www subfolder is rejected with a clear message', async (t) => {
  const root = await makeMVProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const www = join(root, 'www');
  assert.equal(await validateProjectPath(www), false);
  assert.match(await describeProjectProblem(www), /Not an RPG Maker project root/);
});

test('MV: actor tools read and write under www/data', async (t) => {
  const root = await makeMVProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const actors = await actorTools.getActors(root);
  assert.equal(actors[1].name, 'Hero');

  const updated = await actorTools.updateActor(root, 1, { name: 'Heroine' });
  assert.equal(updated.name, 'Heroine');

  const onDisk = JSON.parse(await readFile(join(root, 'www', 'data', 'Actors.json'), 'utf-8'));
  assert.equal(onDisk[1].name, 'Heroine');
  // The MZ-style data folder must not be created as a side effect.
  assert.equal(existsSync(join(root, 'data')), false);
});

test('MCP server starts on stdio for an MV project and serves tools/call', async (t) => {
  const root = await makeMVProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const child = spawn(process.execPath, [join(DIST, 'index.js')], {
    env: { ...process.env, RPGMAKER_PROJECT_PATH: root },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  t.after(() => child.kill());

  const pending = new Map();
  const rl = createInterface({ input: child.stdout });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    const msg = JSON.parse(line);
    const resolve = pending.get(msg.id);
    if (resolve) {
      pending.delete(msg.id);
      resolve(msg);
    }
  });

  let nextId = 1;
  const request = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, resolve);
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      setTimeout(() => reject(new Error(`timeout waiting for ${method}`)), 5000).unref();
    });

  const init = await request('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'test', version: '1.0.0' },
  });
  assert.equal(init.result.serverInfo.name, 'rpgmaker-mz-mv-server');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

  const list = await request('tools/list', {});
  const names = list.result.tools.map((tool) => tool.name);
  assert.ok(names.includes('get_actors'));
  assert.ok(names.includes('create_map'));
  assert.ok(names.includes('paint_map'));

  const call = await request('tools/call', { name: 'get_actors', arguments: {} });
  assert.equal(call.result.isError, undefined);
  const actors = JSON.parse(call.result.content[0].text);
  assert.equal(actors[1].name, 'Hero');
});

test('MCP server exits with an actionable error when the project path is invalid', async () => {
  const child = spawn(process.execPath, [join(DIST, 'index.js')], {
    env: { ...process.env, RPGMAKER_PROJECT_PATH: join(tmpdir(), 'nope-not-a-project') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => (stderr += chunk.toString()));
  const code = await new Promise((resolve) => child.on('exit', resolve));
  assert.equal(code, 1);
  assert.match(stderr, /Not an RPG Maker project root/);
  assert.match(stderr, /RPGMAKER_PROJECT_PATH/);
});
