import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');

const actorTools = await import(new URL('../dist/tools/actorTools.js', import.meta.url));
const mapTools = await import(new URL('../dist/tools/mapTools.js', import.meta.url));
const systemTools = await import(new URL('../dist/tools/systemTools.js', import.meta.url));

async function writeJson(path, data) {
  await writeFile(path, JSON.stringify(data));
}

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf-8'));
}

/**
 * Minimal MZ project fixture with index-0 placeholders, mirroring the editor.
 */
async function makeProject() {
  const root = await mkdtemp(join(tmpdir(), 'rpgmcp-phase3-'));
  await mkdir(join(root, 'data'), { recursive: true });
  await writeFile(join(root, 'game.rmmzproject'), '');
  await writeJson(join(root, 'data', 'System.json'), {
    gameTitle: 'Phase 3',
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
  await writeJson(join(root, 'data', 'Weapons.json'), [
    null,
    { id: 1, name: 'Sword', description: '', iconIndex: 0, wtypeId: 1, price: 0, params: [0, 0, 0, 0, 0, 0, 0, 0], traits: [], etypeId: 1, animationId: 1, note: '' },
  ]);
  await writeJson(join(root, 'data', 'Armors.json'), [
    null,
    { id: 1, name: 'Cloth', description: '', iconIndex: 0, atypeId: 1, price: 0, params: [0, 0, 0, 0, 0, 0, 0, 0], traits: [], etypeId: 1, note: '' },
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

// ---------------------------------------------------------------------------
// Direct module checks
// ---------------------------------------------------------------------------

test('create_actor places the new actor at index === id even when the array is short/sparse', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  // Actor 5 exists but the array only has length 2 (hole between 1 and 5)
  await writeJson(join(root, 'data', 'Actors.json'), [
    null,
    { id: 1, name: 'Hero', nickname: 'Hero' },
    null, null, null,
    { id: 5, name: 'Guest', nickname: 'Guest' },
  ]);
  const actor = await actorTools.createActor(root, { name: 'Mage' });
  assert.equal(actor.id, 6);

  const onDisk = await readJson(join(root, 'data', 'Actors.json'));
  assert.equal(onDisk.length, 7);
  assert.equal(onDisk[6].id, 6);
  assert.equal(onDisk[6].name, 'Mage');
  assert.equal(onDisk[5].name, 'Guest');
  assert.equal(onDisk[6].classId, 1);
});

test('search_actors tolerates actors with missing nickname', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  await writeJson(join(root, 'data', 'Actors.json'), [null, { id: 1, name: 'Hero' }]);
  const found = await actorTools.searchActors(root, 'hero');
  assert.equal(found.length, 1);
  assert.equal(found[0].id, 1);
});

test('create_map_event validates event coordinates against map bounds', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  await assert.rejects(() => mapTools.createMapEvent(root, 1, { name: 'Out', x: 2, y: 0 }), /outside map 1/);
  await assert.rejects(() => mapTools.createMapEvent(root, 1, { name: 'Neg', x: -1, y: 0 }), /outside map 1/);
  await assert.rejects(() => mapTools.createMapEvent(root, 1, { name: 'Frac', x: 0.5, y: 0 }), /outside map 1/);

  const ok = await mapTools.createMapEvent(root, 1, { name: 'Corner', x: 1, y: 1 });
  assert.equal(ok.id, 1);
});

test('set_map_tile and paint_map reject layers outside 0-5; add_event_command rejects bad positions', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  await assert.rejects(() => mapTools.setMapTile(root, 1, 0, 0, 6, 1), /Layer 6 is invalid/);
  await assert.rejects(() => mapTools.setMapTile(root, 1, 0, 0, -1, 1), /Layer -1 is invalid/);
  await assert.rejects(
    () => mapTools.paintMap(root, 1, [{ x1: 0, y1: 0, x2: 1, y2: 1, layer: 9, tileId: 1 }]),
    /Layer 9 is invalid/
  );

  await mapTools.setMapTile(root, 1, 0, 1, 2, 1536);
  const map = await readJson(join(root, 'data', 'Map001.json'));
  assert.equal(map.data[(2 * 2 + 1) * 2 + 0], 1536);

  const event = await mapTools.createMapEvent(root, 1, { name: 'Sign', x: 0, y: 0 });
  assert.equal(event.pages[0].list.length, 1);
  await assert.rejects(
    () => mapTools.addEventCommand(root, 1, 1, 0, { code: 101, indent: 0, parameters: [] }, 5),
    /out of range/
  );
  await assert.rejects(
    () => mapTools.addEventCommand(root, 1, 1, 0, { code: 101, indent: 0, parameters: [] }, -1),
    /out of range/
  );
  const updated = await mapTools.addEventCommand(root, 1, 1, 0, { code: 101, indent: 0, parameters: [] }, 0);
  assert.equal(updated.pages[0].list.length, 2);
  assert.equal(updated.pages[0].list[0].code, 101);
  assert.equal(updated.pages[0].list[1].code, 0);
});

test('set_variable_name / set_switch_name reject out-of-range ids instead of growing sparse arrays', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  await assert.rejects(() => systemTools.setVariableName(root, 5, 'Nope'), /out of range/);
  await assert.rejects(() => systemTools.setVariableName(root, -1, 'Nope'), /out of range/);
  await assert.rejects(() => systemTools.setSwitchName(root, 3, 'Nope'), /out of range/);

  await systemTools.setVariableName(root, 2, 'Keys');
  const system = await readJson(join(root, 'data', 'System.json'));
  assert.equal(system.variables.length, 5);
  assert.equal(system.variables[2], 'Keys');
});

test('update_starting_position validates map existence, bounds and coordinates', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  await assert.rejects(() => systemTools.updateStartingPosition(root, 99, 0, 0), /Failed to read JSON file/);
  await assert.rejects(() => systemTools.updateStartingPosition(root, 1, 2, 0), /outside map 1/);
  await assert.rejects(() => systemTools.updateStartingPosition(root, 0, 0, 0), /positive integer/);
  await assert.rejects(() => systemTools.updateStartingPosition(root, 1, -1, 0), /non-negative integers/);

  await systemTools.updateStartingPosition(root, 1, 1, 1);
  const system = await readJson(join(root, 'data', 'System.json'));
  assert.equal(system.startMapId, 1);
  assert.equal(system.startX, 1);
  assert.equal(system.startY, 1);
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

const NEW_TOOLS = [
  'create_item', 'create_weapon', 'create_armor', 'update_weapon', 'update_armor',
  'create_debuff_skill', 'delete_actor', 'delete_skill',
  'update_map', 'set_map_tile', 'delete_map_event',
];

test('MCP: previously unwired CRUD functions are now advertised as tools', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = startServer(root);
  t.after(() => server.child.kill());

  await server.request('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'test', version: '1.0.0' },
  });
  const list = await server.request('tools/list', {});
  const names = new Set(list.result.tools.map((tool) => tool.name));
  for (const name of NEW_TOOLS) {
    assert.ok(names.has(name), `expected tool ${name} to be advertised`);
  }
  // No duplicate tool names
  assert.equal(names.size, list.result.tools.length);
});

test('MCP: create/update item, weapon, armor through stdio', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = await connect(root);
  t.after(() => server.child.kill());

  const itemRes = await server.callTool('create_item', { name: 'Ether', description: 'Restores MP', price: 120, effects: [{ code: 12, dataId: 0, value1: 100, value2: 0 }] });
  assert.equal(itemRes.isError, undefined);
  const item = JSON.parse(itemRes.content[0].text);
  assert.equal(item.id, 2);
  assert.equal(item.consumable, true);
  assert.equal(item.itypeId, 1);
  assert.equal(item.traits.length, 0);

  const weaponRes = await server.callTool('create_weapon', { name: 'Iron Axe', wtypeId: 2, price: 300 });
  assert.equal(weaponRes.isError, undefined);
  const weapon = JSON.parse(weaponRes.content[0].text);
  assert.equal(weapon.id, 2);
  assert.equal(weapon.wtypeId, 2);
  assert.equal(weapon.animationId, 1);
  assert.deepEqual(weapon.params, [0, 0, 0, 0, 0, 0, 0, 0]);

  const armorRes = await server.callTool('create_armor', { name: 'Leather Vest', price: 200 });
  assert.equal(armorRes.isError, undefined);
  const armor = JSON.parse(armorRes.content[0].text);
  assert.equal(armor.id, 2);
  assert.equal(armor.atypeId, 1);
  assert.equal(armor.etypeId, 1);

  const updW = await server.callTool('update_weapon', { weaponId: 2, updates: { price: 250 } });
  assert.equal(updW.isError, undefined);
  assert.equal(JSON.parse(updW.content[0].text).price, 250);

  const updA = await server.callTool('update_armor', { armorId: 2, updates: { price: 180 } });
  assert.equal(updA.isError, undefined);
  assert.equal(JSON.parse(updA.content[0].text).price, 180);

  // id protection + empty updates still enforced
  const badW = await server.callTool('update_weapon', { weaponId: 2, updates: { id: 9 } });
  assert.equal(badW.isError, true);
  const emptyA = await server.callTool('update_armor', { armorId: 2, updates: {} });
  assert.equal(emptyA.isError, true);

  const weaponsOnDisk = await readJson(join(root, 'data', 'Weapons.json'));
  assert.equal(weaponsOnDisk[2].name, 'Iron Axe');
  const armorsOnDisk = await readJson(join(root, 'data', 'Armors.json'));
  assert.equal(armorsOnDisk[2].name, 'Leather Vest');
});

test('MCP: create_debuff_skill, delete_skill, delete_actor, delete_map_event, update_map, set_map_tile', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = await connect(root);
  t.after(() => server.child.kill());

  // create_debuff_skill
  const debuffRes = await server.callTool('create_debuff_skill', { name: 'Weaken', debuffType: 2, turns: 3, mpCost: 6, scope: 1 });
  assert.equal(debuffRes.isError, undefined);
  const debuff = JSON.parse(debuffRes.content[0].text);
  assert.equal(debuff.id, 3);
  assert.equal(debuff.effects[0].code, 32);
  assert.equal(debuff.effects[0].dataId, 2);
  assert.equal(debuff.effects[0].value1, 3);

  // delete_skill: core skills protected, created skill deletable, unknown id errors
  const delCore = await server.callTool('delete_skill', { skillId: 1 });
  assert.equal(delCore.isError, true);
  assert.match(delCore.content[0].text, /core skills/i);
  const delSkill = await server.callTool('delete_skill', { skillId: 3 });
  assert.equal(delSkill.isError, undefined);
  assert.equal(JSON.parse(delSkill.content[0].text).success, true);
  const skillsOnDisk = await readJson(join(root, 'data', 'Skills.json'));
  assert.equal(skillsOnDisk[3], null);
  const delMissing = await server.callTool('delete_skill', { skillId: 3 });
  assert.equal(delMissing.isError, true);

  // delete_actor
  const delActor = await server.callTool('delete_actor', { actorId: 1 });
  assert.equal(delActor.isError, undefined);
  const actorsOnDisk = await readJson(join(root, 'data', 'Actors.json'));
  assert.equal(actorsOnDisk[1], null);
  const delActorAgain = await server.callTool('delete_actor', { actorId: 1 });
  assert.equal(delActorAgain.isError, true);

  // delete_map_event
  const evRes = await server.callTool('create_map_event', { mapId: 1, name: 'Chest', x: 1, y: 1 });
  const ev = JSON.parse(evRes.content[0].text);
  const delEv = await server.callTool('delete_map_event', { mapId: 1, eventId: ev.id });
  assert.equal(delEv.isError, undefined);
  const mapAfterDel = await readJson(join(root, 'data', 'Map001.json'));
  assert.equal(mapAfterDel.events[ev.id], null);
  const delEvAgain = await server.callTool('delete_map_event', { mapId: 1, eventId: ev.id });
  assert.equal(delEvAgain.isError, true);

  // update_map
  const updMap = await server.callTool('update_map', { mapId: 1, updates: { displayName: 'Town', encounterStep: 0 } });
  assert.equal(updMap.isError, undefined);
  const updMapData = JSON.parse(updMap.content[0].text);
  assert.equal(updMapData.displayName, 'Town');
  assert.equal(updMapData.encounterStep, 0);
  const updMapProtected = await server.callTool('update_map', { mapId: 1, updates: { data: [] } });
  assert.equal(updMapProtected.isError, true);

  // set_map_tile
  const setTile = await server.callTool('set_map_tile', { mapId: 1, x: 1, y: 0, layer: 0, tileId: 2048 });
  assert.equal(setTile.isError, undefined);
  const mapAfterTile = await readJson(join(root, 'data', 'Map001.json'));
  assert.equal(mapAfterTile.data[(0 * 2 + 0) * 2 + 1], 2048);
  const badTile = await server.callTool('set_map_tile', { mapId: 1, x: 1, y: 0, layer: 7, tileId: 2048 });
  assert.equal(badTile.isError, true);
});
