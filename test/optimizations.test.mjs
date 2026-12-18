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

const actorTools = await import(new URL('../dist/tools/actorTools.js', import.meta.url));
const itemTools = await import(new URL('../dist/tools/itemTools.js', import.meta.url));
const mapTools = await import(new URL('../dist/tools/mapTools.js', import.meta.url));
const skillTools = await import(new URL('../dist/tools/skillTools.js', import.meta.url));
const systemTools = await import(new URL('../dist/tools/systemTools.js', import.meta.url));

/**
 * Build a minimal but realistic MZ project fixture. The data files mirror the
 * shapes the RPG Maker editor writes, including the index-0 placeholders.
 */
async function makeProject() {
  const root = await mkdtemp(join(tmpdir(), 'rpgmcp-fixes-'));
  await mkdir(join(root, 'data'), { recursive: true });
  await writeFile(join(root, 'game.rmmzproject'), '');
  await writeJson(join(root, 'data', 'System.json'), {
    gameTitle: 'Fix Test',
    startMapId: 1,
    startX: 0,
    startY: 0,
    variables: ['', 'Gold', '', '', ''],
    switches: ['', 'Door Opened', ''],
  });
  await writeJson(join(root, 'data', 'Actors.json'), [
    null,
    { id: 1, name: 'Hero', nickname: 'Hero' },
  ]);
  await writeJson(join(root, 'data', 'Items.json'), [
    null,
    { id: 1, name: 'Potion', description: 'Heals', iconIndex: 176, itypeId: 1, price: 50, consumable: true, effects: [], traits: [], note: '' },
  ]);
  await writeJson(join(root, 'data', 'Skills.json'), [
    null,
    { id: 1, name: 'Attack', description: 'Basic attack' },
    { id: 2, name: 'Guard', description: 'Basic guard' },
  ]);
  await writeJson(join(root, 'data', 'MapInfos.json'), [null, { id: 1, expanded: false, name: 'MAP001', order: 1, parentId: 0, scrollX: 0, scrollY: 0 }]);
  await writeJson(join(root, 'data', 'Map001.json'), {
    autoplayBgm: false,
    autoplayBgs: false,
    battleback1Name: '',
    battleback2Name: '',
    bgm: { name: '', pan: 0, pitch: 100, volume: 90 },
    bgs: { name: '', pan: 0, pitch: 100, volume: 90 },
    disableDashing: false,
    displayName: '',
    encounterList: [],
    encounterStep: 30,
    height: 2,
    width: 2,
    parallaxLoopX: false,
    parallaxLoopY: false,
    parallaxName: '',
    parallaxShow: true,
    parallaxSx: 0,
    parallaxSy: 0,
    scrollType: 0,
    specifyBattleback: false,
    tilesetId: 1,
    data: new Array(2 * 2 * 6).fill(0),
    events: [null],
  });
  return root;
}

async function writeJson(path, data) {
  await writeFile(path, JSON.stringify(data));
}

test('create_state_skill stores chance as a 0-100 percentage', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const skill = await skillTools.createStateSkill(root, 'Poison Cloud', 4, 50, 8, 2);
  const effect = skill.effects.find((e) => e.code === 21);
  assert.equal(effect.dataId, 4);
  assert.equal(effect.value1, 50);

  const onDisk = JSON.parse(await readFile(join(root, 'data', 'Skills.json'), 'utf-8'));
  const stored = onDisk.find((s) => s && s.id === skill.id);
  assert.equal(stored.effects[0].value1, 50);
});

test('state skill helper does not emit Japanese default text for non-Japanese projects', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const damage = await skillTools.createDamageSkill(root, 'Fireball', 'a.mat * 2', 10, 1);
  assert.ok(!/[\u3040-\u30ff]/.test(damage.message1));
  assert.equal(damage.description, '');

  const heal = await skillTools.createHealingSkill(root, 'Cure', 'a.mat * 2', 5, 7);
  assert.ok(!/[\u3040-\u30ff]/.test(heal.message1));
  assert.equal(heal.description, '');

  const buff = await skillTools.createBuffSkill(root, 'Brave', 2, 3, 5, 7);
  assert.ok(!/[\u3040-\u30ff]/.test(buff.message1));
  assert.equal(buff.description, '');

  const debuff = await skillTools.createDebuffSkill(root, 'Weaken', 2, 3, 5, 1);
  assert.ok(!/[\u3040-\u30ff]/.test(debuff.message1));
  assert.equal(debuff.description, '');

  const state = await skillTools.createStateSkill(root, 'Silence', 6, 30, 5, 1);
  assert.ok(!/[\u3040-\u30ff]/.test(state.message1));
  assert.equal(state.description, '');
});

test('create_map: encounterStep 0 disables encounters, tileset defaults to 1', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const noEncounter = await mapTools.createMap(root, { encounterStep: 0 });
  assert.equal(noEncounter.map.encounterStep, 0);
  assert.equal(noEncounter.map.tilesetId, 1);

  const fromDisk = JSON.parse(await readFile(join(root, 'data', 'Map002.json'), 'utf-8'));
  assert.equal(fromDisk.encounterStep, 0);
  assert.equal(fromDisk.tilesetId, 1);

  const defaultMap = await mapTools.createMap(root);
  assert.equal(defaultMap.map.encounterStep, 30);
  assert.equal(defaultMap.map.tilesetId, 1);
});

test('getNextMapId understands map IDs with more than three digits', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  await writeJson(join(root, 'data', 'Map1000.json'), { width: 1, height: 1 });
  assert.equal(await mapTools.getNextMapId(root), 1001);
});

test('get_map compact mode omits the tile array and returns a summary', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const compact = await mapTools.getMap(root, 1, { compact: true });
  assert.equal(compact.data, undefined);
  assert.deepEqual(compact.dataSummary, { length: 24, width: 2, height: 2, layers: 6 });

  const full = await mapTools.getMap(root, 1);
  assert.equal(full.data.length, 24);
});

test('create_map_event: pages are optional and default page is complete', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const event = await mapTools.createMapEvent(root, 1, { name: 'Sign', x: 1, y: 1 });
  assert.equal(event.id, 1);
  assert.equal(event.pages.length, 1);
  const page = event.pages[0];
  assert.deepEqual(page.list, [{ code: 0, indent: 0, parameters: [] }]);
  assert.equal(page.trigger, 0);
  assert.equal(page.image.characterName, '');
  assert.equal(page.conditions.switch1Valid, false);
  assert.deepEqual(page.moveRoute.list, [{ code: 0, parameters: [] }]);

  const onDisk = JSON.parse(await readFile(join(root, 'data', 'Map001.json'), 'utf-8'));
  assert.ok(onDisk.events[1]);
  assert.equal(onDisk.events[1].name, 'Sign');
});

test('create_actor fills editor defaults and ignores caller-supplied id', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const actor = await actorTools.createActor(root, { name: 'Mage', id: 999 });
  assert.equal(actor.id, 2);
  assert.equal(actor.classId, 1);
  assert.equal(actor.initialLevel, 1);
  assert.equal(actor.maxLevel, 99);
  assert.equal(actor.characterName, '');
  assert.deepEqual(actor.equips, []);
  assert.deepEqual(actor.traits, []);
  assert.equal(actor.nickname, '');

  const onDisk = JSON.parse(await readFile(join(root, 'data', 'Actors.json'), 'utf-8'));
  assert.equal(onDisk.length, 3);
  assert.equal(onDisk[2].id, 2);
  assert.equal(onDisk[2].classId, 1);
});

test('create_item preserves auto-generated id and fills defaults', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const item = await itemTools.createItem(root, { name: 'Ether', id: 500 });
  assert.equal(item.id, 2);
  assert.equal(item.price, 0);
  assert.equal(item.itypeId, 1);
  assert.equal(item.consumable, true);
  assert.deepEqual(item.effects, []);
});

test('update tools reject id changes and empty updates, and keep data intact', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  await assert.rejects(
    () => actorTools.updateActor(root, 1, { id: 99, name: 'Hacked' }),
    /cannot change "id"/
  );
  await assert.rejects(() => actorTools.updateActor(root, 1, {}), /at least one property/);
  await assert.rejects(() => skillTools.updateSkill(root, 1, { id: 2 }), /cannot change "id"/);
  await assert.rejects(() => itemTools.updateItem(root, 1, { id: 2 }), /cannot change "id"/);

  // After a rejected update nothing changed on disk.
  const actors = JSON.parse(await readFile(join(root, 'data', 'Actors.json'), 'utf-8'));
  assert.equal(actors[1].id, 1);
  assert.equal(actors[1].nickname, 'Hero');

  const ok = await actorTools.updateActor(root, 1, { nickname: 'Hero of Light' });
  assert.equal(ok.id, 1);
  assert.equal(ok.nickname, 'Hero of Light');
});

test('update_map_event cannot change event id; events keep array position', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const event = await mapTools.createMapEvent(root, 1, { name: 'Chest', x: 0, y: 0 });
  await assert.rejects(() => mapTools.updateMapEvent(root, 1, event.id, { id: 42 }), /cannot change "id"/);
  const updated = await mapTools.updateMapEvent(root, 1, event.id, { name: 'Golden Chest' });
  assert.equal(updated.id, event.id);
  assert.equal(updated.name, 'Golden Chest');
});

test('get_variables / get_switches nonEmptyOnly filters unnamed entries', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  assert.equal((await systemTools.getVariables(root)).length, 5);
  assert.deepEqual(await systemTools.getVariables(root, { nonEmptyOnly: true }), [{ id: 1, name: 'Gold' }]);

  assert.equal((await systemTools.getSwitches(root)).length, 3);
  assert.deepEqual(await systemTools.getSwitches(root, { nonEmptyOnly: true }), [{ id: 1, name: 'Door Opened' }]);
});

// ---------------------------------------------------------------------------
// End-to-end checks through the real MCP stdio server
// ---------------------------------------------------------------------------

function startServer(projectRoot) {
  const child = spawn(process.execPath, [join(DIST, 'index.js')], {
    env: { ...process.env, RPGMAKER_PROJECT_PATH: projectRoot },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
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

  const callTool = async (name, args) => {
    const response = await request('tools/call', { name, arguments: args });
    return response.result;
  };

  return { child, request, callTool };
}

async function connect(projectRoot) {
  const server = startServer(projectRoot);
  await server.request('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'test', version: '1.0.0' },
  });
  server.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  return server;
}

test('MCP: schema validation rejects wrong scalar types with isError', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = await connect(root);
  t.after(() => server.child.kill());

  const res = await server.callTool('get_actor', { actorId: '1' });
  assert.equal(res.isError, true);
  assert.match(res.content[0].text, /actorId/);
  assert.match(res.content[0].text, /number/);

  const missing = await server.callTool('get_actor', {});
  assert.equal(missing.isError, true);
  assert.match(missing.content[0].text, /Missing required argument "actorId"/);
});

test('MCP: runtime errors are flagged with isError and unknown tools too', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = await connect(root);
  t.after(() => server.child.kill());

  // Non-existent map -> readJsonFile error must be flagged.
  const missingMap = await server.callTool('get_map', { mapId: 999 });
  assert.equal(missingMap.isError, true);
  assert.match(missingMap.content[0].text, /Error:/);

  // Protected field update -> ToolArgumentError must be flagged.
  const badUpdate = await server.callTool('update_actor', { actorId: 1, updates: { id: 5 } });
  assert.equal(badUpdate.isError, true);
  assert.match(badUpdate.content[0].text, /cannot change "id"/);

  // Successful call must NOT carry isError.
  const ok = await server.callTool('get_game_title', {});
  assert.equal(ok.isError, undefined);
});

test('MCP: server version comes from package.json and the updated schemas are advertised', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf-8'));
  const server = startServer(root);
  t.after(() => server.child.kill());

  const init = await server.request('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'test', version: '1.0.0' },
  });
  assert.equal(init.result.serverInfo.version, pkg.version);

  const list = await server.request('tools/list', {});
  const byName = new Map(list.result.tools.map((tool) => [tool.name, tool]));

  const stateSkill = byName.get('create_state_skill');
  assert.match(stateSkill.inputSchema.properties.chance.description, /0-100|percent/i);

  const createMap = byName.get('create_map');
  assert.match(createMap.inputSchema.properties.encounterStep.description, /default: 30/);

  const createEvent = byName.get('create_map_event');
  assert.ok(!createEvent.inputSchema.required.includes('pages'));

  const getMap = byName.get('get_map');
  assert.equal(getMap.inputSchema.properties.compact.type, 'boolean');

  const getVars = byName.get('get_variables');
  assert.equal(getVars.inputSchema.properties.nonEmptyOnly.type, 'boolean');
});

test('MCP: end-to-end fix behaviors via stdio (encounterStep 0, compact map, default event page)', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = await connect(root);
  t.after(() => server.child.kill());

  const mapResult = await server.callTool('create_map', { name: 'Peaceful', encounterStep: 0 });
  assert.equal(mapResult.isError, undefined);
  const created = JSON.parse(mapResult.content[0].text);
  assert.equal(created.map.encounterStep, 0);
  assert.equal(created.map.tilesetId, 1);

  const eventResult = await server.callTool('create_map_event', { mapId: 1, name: 'NPC', x: 1, y: 1 });
  assert.equal(eventResult.isError, undefined);
  const event = JSON.parse(eventResult.content[0].text);
  assert.equal(event.pages.length, 1);
  assert.deepEqual(event.pages[0].list, [{ code: 0, indent: 0, parameters: [] }]);

  const compactResult = await server.callTool('get_map', { mapId: 1, compact: true });
  const compact = JSON.parse(compactResult.content[0].text);
  assert.equal(compact.data, undefined);
  assert.equal(compact.dataSummary.length, 24);

  const varsResult = await server.callTool('get_variables', { nonEmptyOnly: true });
  assert.deepEqual(JSON.parse(varsResult.content[0].text), [{ id: 1, name: 'Gold' }]);

  // quick sanity: the event survived on disk
  assert.equal(existsSync(join(root, 'data', 'Map001.json')), true);
});
