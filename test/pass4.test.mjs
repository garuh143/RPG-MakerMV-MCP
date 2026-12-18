import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');

const itemTools = await import(new URL('../dist/tools/itemTools.js', import.meta.url));
const mapTools = await import(new URL('../dist/tools/mapTools.js', import.meta.url));
const systemTools = await import(new URL('../dist/tools/systemTools.js', import.meta.url));
const projectTools = await import(new URL('../dist/tools/projectTools.js', import.meta.url));
const skillTools = await import(new URL('../dist/tools/skillTools.js', import.meta.url));
const { writeJsonFile } = await import(new URL('../dist/utils/fileHandler.js', import.meta.url));

async function writeJson(path, data) {
  await writeFile(path, JSON.stringify(data));
}

function emptyMap() {
  return {
    autoplayBgm: false, autoplayBgs: false, battleback1Name: '', battleback2Name: '',
    bgm: { name: '', pan: 0, pitch: 100, volume: 90 },
    bgs: { name: '', pan: 0, pitch: 100, volume: 90 },
    disableDashing: false, displayName: '', encounterList: [], encounterStep: 30,
    height: 2, width: 2, parallaxLoopX: false, parallaxLoopY: false,
    parallaxName: '', parallaxShow: true, parallaxSx: 0, parallaxSy: 0,
    scrollType: 0, specifyBattleback: false, tilesetId: 1,
    data: new Array(2 * 2 * 6).fill(0), events: [null],
  };
}

async function makeProject() {
  const root = await mkdtemp(join(tmpdir(), 'rpgmcp-pass4-'));
  await mkdir(join(root, 'data'), { recursive: true });
  await writeFile(join(root, 'game.rmmzproject'), '');
  await writeJson(join(root, 'data', 'System.json'), {
    gameTitle: 'Pass4 Test', startMapId: 1, startX: 0, startY: 0,
    variables: ['', 'Gold', '', '', ''], switches: ['', 'Door Opened', ''],
    partyMembers: [1], skillTypes: ['', 'Magic'],
    terms: { basic: ['Level', 'Lv', 'HP', 'HP'], commands: ['Fight', 'Escape', 'Attack'] },
  });
  await writeJson(join(root, 'data', 'Actors.json'), [null, { id: 1, name: 'Hero', nickname: '', classId: 1 }]);
  await writeJson(join(root, 'data', 'Classes.json'), [null, { id: 1, name: 'Fighter' }]);
  await writeJson(join(root, 'data', 'States.json'), [null, { id: 1, name: 'Poison' }]);
  await writeJson(join(root, 'data', 'Skills.json'), [
    null,
    { id: 1, name: 'Attack', stypeId: 1, effects: [] },
    { id: 2, name: 'Guard', stypeId: 1, effects: [] },
  ]);
  await writeJson(join(root, 'data', 'Items.json'), [null, { id: 1, name: 'Potion', description: '', effects: [], traits: [] }]);
  await writeJson(join(root, 'data', 'Weapons.json'), [null, { id: 1, name: 'Sword' }]);
  await writeJson(join(root, 'data', 'Armors.json'), [null, { id: 1, name: 'Shield' }]);
  await writeJson(join(root, 'data', 'Tilesets.json'), [null, { id: 1, name: 'World' }]);
  await writeJson(join(root, 'data', 'MapInfos.json'), [
    null,
    { id: 1, name: 'MAP001', parentId: 0, order: 1, expanded: false },
    { id: 2, name: 'MAP002', parentId: 0, order: 2, expanded: false },
  ]);
  await writeJson(join(root, 'data', 'Map001.json'), emptyMap());
  await writeJson(join(root, 'data', 'Map002.json'), emptyMap());
  return root;
}

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf-8'));
}

// ---------------------------------------------------------------------------
// Data-correctness fixes
// ---------------------------------------------------------------------------

test('update_map protects id, width, height, data and events; typos get suggestions', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  for (const updates of [{ id: 5 }, { width: 20 }, { height: 20 }, { data: [] }, { events: [] }]) {
    await assert.rejects(() => mapTools.updateMap(root, 1, updates), /cannot change/);
  }
  await assert.rejects(
    () => mapTools.updateMap(root, 1, { dispalyName: 'oops' }),
    /unknown field\(s\): dispalyName \(did you mean "displayName"\?\)/
  );
  const updated = await mapTools.updateMap(root, 1, { displayName: 'Town' });
  assert.equal(updated.displayName, 'Town');
});

test('create_map validates dimensions, tileset, scrollType, encounterStep and parentId', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  await assert.rejects(() => mapTools.createMap(root, { width: -3 }), /width must be an integer/);
  await assert.rejects(() => mapTools.createMap(root, { width: 2.5 }), /width must be an integer/);
  await assert.rejects(() => mapTools.createMap(root, { height: 0 }), /height must be an integer/);
  await assert.rejects(() => mapTools.createMap(root, { tilesetId: 0 }), /tilesetId must be a positive integer/);
  await assert.rejects(() => mapTools.createMap(root, { scrollType: 9 }), /scrollType/);
  await assert.rejects(() => mapTools.createMap(root, { encounterStep: -1 }), /encounterStep/);
  await assert.rejects(() => mapTools.createMap(root, { parentId: 99 }), /Parent map 99 not found/);

  const created = await mapTools.createMap(root, { width: 3, height: 4, encounterStep: 0, parentId: 1 });
  assert.equal(created.map.data.length, 3 * 4 * 6);
  assert.equal(created.map.encounterStep, 0);
  assert.equal(created.mapId, 3);
});

test('event commands are validated and command lists always end with code 0', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const event = await mapTools.createMapEvent(root, 1, {
    name: 'Chest', x: 1, y: 1,
    pages: [{ list: [{ code: 101, indent: 0, parameters: ['Hi'] }] }],
  });
  assert.deepEqual(event.pages[0].list[1], { code: 0, indent: 0, parameters: [] });

  await assert.rejects(
    () => mapTools.addEventCommand(root, 1, event.id, 0, {}),
    /command\.code/
  );
  await assert.rejects(
    () => mapTools.addEventCommand(root, 1, event.id, 0, { code: 0, indent: 0, parameters: [] }),
    /end-of-list marker/
  );
  await assert.rejects(
    () => mapTools.updateMapEvent(root, 1, event.id, { x: 99 }),
    /outside map 1/
  );
  await assert.rejects(
    () => mapTools.updateMapEvent(root, 1, event.id, { pages: [] }),
    /non-empty array/
  );

  const afterAdd = await mapTools.addEventCommand(root, 1, event.id, 0, { code: 101, indent: 0, parameters: ['Hello'] });
  assert.equal(afterAdd.pages[0].list.length, 3);
  const afterUpdate = await mapTools.updateEventCommand(root, 1, event.id, 0, 0, { code: 101, indent: 0, parameters: ['Bye'] });
  assert.deepEqual(afterUpdate.pages[0].list[0].parameters, ['Bye']);
  await assert.rejects(
    () => mapTools.updateEventCommand(root, 1, event.id, 0, 2, { code: 101, indent: 0, parameters: [] }),
    /end-of-list marker/
  );
  const afterRemove = await mapTools.removeEventCommand(root, 1, event.id, 0, 0);
  assert.equal(afterRemove.pages[0].list.length, 2);
  await assert.rejects(() => mapTools.removeEventCommand(root, 1, event.id, 0, 1), /end-of-list marker/);
});

test('writeJsonFile writes atomically (no temp files left behind)', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const target = join(root, 'data', 'Atoms.json');
  await writeJsonFile(target, [{ id: 1, name: 'A' }]);
  await writeJsonFile(target, [{ id: 1, name: 'B' }]);
  const files = await readdir(join(root, 'data'));
  assert.ok(!files.some(f => f.endsWith('.tmp')), `temp files left: ${files.filter(f => f.endsWith('.tmp'))}`);
  assert.equal((await readJson(target))[0].name, 'B');
});

// ---------------------------------------------------------------------------
// New tools
// ---------------------------------------------------------------------------

test('getMap compact omits events by default, includeEvents keeps them; missing map has clear error', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  await mapTools.createMapEvent(root, 1, { name: 'NPC', x: 0, y: 0 });

  const compact = await mapTools.getMap(root, 1, { compact: true });
  assert.equal(compact.events, undefined);
  assert.equal(compact.eventsSummary.length, 1);
  assert.equal(compact.eventsSummary[0].name, 'NPC');
  const full = await mapTools.getMap(root, 1, { compact: true, includeEvents: true });
  assert.equal(full.events.length, 2);
  const events = await mapTools.getMapEvents(root, 1, { compact: true });
  assert.equal(events[0].name, 'NPC');
  assert.equal(events[0].pages, 1);

  await assert.rejects(() => mapTools.getMap(root, 999), /Map 999 not found/);
  await assert.rejects(() => systemTools.updateStartingPosition(root, 999, 0, 0), /Map 999 not found/);
});

test('get_variables/get_switches with nonEmptyOnly keep IDs; get_system compact returns counts', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  assert.deepEqual(await systemTools.getVariables(root, { nonEmptyOnly: true }), [{ id: 1, name: 'Gold' }]);
  assert.deepEqual(await systemTools.getSwitches(root, { nonEmptyOnly: true }), [{ id: 1, name: 'Door Opened' }]);
  const compact = await systemTools.getSystem(root, { compact: true });
  assert.equal(compact.variables, undefined);
  assert.equal(compact.switches, undefined);
  assert.equal(compact.terms, undefined);
  assert.equal(compact.variablesCount, 5);
  assert.equal(compact.switchesCount, 3);
  assert.equal(compact.gameTitle, 'Pass4 Test');
});

test('update_map_info renames a map; delete_map removes the file and slot with safety checks', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  await assert.rejects(() => mapTools.updateMapInfo(root, 1, { name: '' }), /non-empty string/);
  await assert.rejects(() => mapTools.updateMapInfo(root, 1, { parentId: 1 }), /its own parent/);
  await assert.rejects(() => mapTools.updateMapInfo(root, 1, { parentId: 99 }), /not found/);
  const info = await mapTools.updateMapInfo(root, 1, { name: 'Town', expanded: true });
  assert.equal(info.name, 'Town');
  assert.equal((await readJson(join(root, 'data', 'MapInfos.json')))[1].name, 'Town');

  await assert.rejects(() => mapTools.deleteMap(root, 1), /starting map/);
  assert.equal(await mapTools.deleteMap(root, 2), true);
  assert.equal(existsSync(join(root, 'data', 'Map002.json')), false);
  assert.equal((await readJson(join(root, 'data', 'MapInfos.json')))[2], null);
  assert.equal(await mapTools.deleteMap(root, 2), false);
});

test('validate_project reports a clean project as ok and catches structural problems', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const clean = await projectTools.validateProject(root);
  assert.equal(clean.ok, true, JSON.stringify(clean.issues, null, 2));
  assert.deepEqual(clean.summary, { maps: 2, events: 0, actors: 1, skills: 2, items: 1, weapons: 1, armors: 1 });

  // Break several things
  const actorsPath = join(root, 'data', 'Actors.json');
  const actors = await readJson(actorsPath);
  actors[1].classId = 99;
  await writeJson(actorsPath, actors);
  const mapPath = join(root, 'data', 'Map001.json');
  await mapTools.createMapEvent(root, 1, { name: 'Broken', x: 0, y: 0 });
  const map = await readJson(mapPath);
  map.data.pop();
  map.events[1].pages[0].list = [{ code: 101, indent: 0, parameters: [] }];
  await writeJson(mapPath, map);

  const report = await projectTools.validateProject(root);
  assert.equal(report.ok, false);
  const messages = report.issues.map(i => i.message).join('\n');
  assert.match(messages, /classId 99/);
  assert.match(messages, /Tile data length/);
  assert.match(messages, /does not end with code 0/);
});

test('item/skill updates reject unknown fields and simplified skills use %2 in battle messages', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  await assert.rejects(() => itemTools.updateItem(root, 1, { nmae: 'Ether' }), /unknown field\(s\): nmae \(did you mean "name"\?\)/);
  await assert.rejects(() => skillTools.updateSkill(root, 1, { nmae: 'Fire' }), /unknown field\(s\): nmae/);
  await assert.rejects(() => itemTools.updateWeapon(root, 1, { prcie: 100 }), /unknown field\(s\): prcie/);
  await assert.rejects(() => itemTools.updateArmor(root, 1, { prcie: 100 }), /unknown field\(s\): prcie/);

  for (const skill of [
    await skillTools.createDamageSkill(root, 'Fireball', 'a.mat * 2', 10, 1),
    await skillTools.createHealingSkill(root, 'Cure', 'a.mat * 2', 5, 7),
    await skillTools.createBuffSkill(root, 'Brave', 2, 3, 5, 7),
    await skillTools.createDebuffSkill(root, 'Fear', 3, 3, 5, 1),
    await skillTools.createStateSkill(root, 'Poison Cloud', 1, 50, 8, 2),
  ]) {
    assert.equal(skill.message1, '%1 uses %2!');
  }
});

// ---------------------------------------------------------------------------
// MCP surface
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
  const request = (method, params) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    setTimeout(() => reject(new Error(`timeout waiting for ${method}`)), 5000).unref();
  });
  const callTool = async (name, args) => (await request('tools/call', { name, arguments: args })).result;
  return { child, request, callTool };
}

async function connect(projectRoot) {
  const server = startServer(projectRoot);
  await server.request('initialize', {
    protocolVersion: '2024-11-05', capabilities: {},
    clientInfo: { name: 'test', version: '1.0.0' },
  });
  server.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  return server;
}

test('MCP: all fourth-pass tools are exposed and unknown top-level args are rejected', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = await connect(root);
  t.after(() => server.child.kill());

  const list = await server.request('tools/list', {});
  const names = new Set(list.result.tools.map(tool => tool.name));
  for (const name of [
    'get_item', 'get_weapon', 'get_armor', 'delete_item', 'delete_weapon', 'delete_armor',
    'delete_map', 'update_map_info', 'update_event_command', 'remove_event_command',
    'get_party_members', 'update_party_members', 'get_starting_position',
    'get_terms', 'update_basic_term', 'update_command_term', 'validate_project',
  ]) {
    assert.ok(names.has(name), `missing tool: ${name}`);
  }
  assert.equal(list.result.tools.length, 65);

  const typo = await server.callTool('get_actor', { actorId: 1, actorID: 2 });
  assert.equal(typo.isError, true);
  assert.match(typo.content[0].text, /Unknown argument "actorID"/);

  const report = await server.callTool('validate_project', {});
  assert.equal(report.isError, undefined);
  const parsed = JSON.parse(report.content[0].text);
  assert.equal(parsed.ok, true);

  const vars = await server.callTool('get_variables', { nonEmptyOnly: true });
  assert.deepEqual(JSON.parse(vars.content[0].text), [{ id: 1, name: 'Gold' }]);

  const compact = await server.callTool('get_map', { mapId: 1, compact: true });
  const parsedMap = JSON.parse(compact.content[0].text);
  assert.equal(parsedMap.data, undefined);
  assert.equal(parsedMap.events, undefined);
  assert.ok(Array.isArray(parsedMap.eventsSummary));
});

test('CN: created items/weapons/armors can be deleted through MCP', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = await connect(root);
  t.after(() => server.child.kill());

  const item = await itemTools.createItem(root, { name: 'Ether' });
  const weapon = await itemTools.createWeapon(root, { name: 'Axe' });
  const armor = await itemTools.createArmor(root, { name: 'Mail' });

  for (const [name, args, id] of [
    ['get_item', { itemId: item.id }, item.id],
    ['get_weapon', { weaponId: weapon.id }, weapon.id],
    ['get_armor', { armorId: armor.id }, armor.id],
  ]) {
    const res = await server.callTool(name, args);
    assert.equal(res.isError, undefined, `${name}: ${res.content[0].text}`);
    assert.equal(JSON.parse(res.content[0].text).id, id);
  }
  for (const [name, args] of [
    ['delete_item', { itemId: item.id }],
    ['delete_weapon', { weaponId: weapon.id }],
    ['delete_armor', { armorId: armor.id }],
  ]) {
    const res = await server.callTool(name, args);
    assert.equal(res.isError, undefined, `${name}: ${res.content[0].text}`);
  }
  assert.equal((await readJson(join(root, 'data', 'Items.json')))[item.id], null);
  assert.equal((await readJson(join(root, 'data', 'Weapons.json')))[weapon.id], null);
  assert.equal((await readJson(join(root, 'data', 'Armors.json')))[armor.id], null);
});
