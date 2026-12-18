import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const itemTools = await import(new URL('../dist/tools/itemTools.js', import.meta.url));
const skillTools = await import(new URL('../dist/tools/skillTools.js', import.meta.url));

/**
 * Minimal but realistic MZ project fixture, mirroring the array shapes the
 * RPG Maker editor writes (index 0 is a null placeholder).
 */
async function makeProject() {
  const root = await mkdtemp(join(tmpdir(), 'rpgmcp-cn-item-skill-'));
  await mkdir(join(root, 'data'), { recursive: true });
  await writeFile(join(root, 'game.rmmzproject'), '');
  await writeJson(join(root, 'data', 'System.json'), {
    gameTitle: 'CN Item Skill Test',
    startMapId: 1,
    startX: 0,
    startY: 0,
    variables: [''],
    switches: [''],
  });
  await writeJson(join(root, 'data', 'Items.json'), [
    null,
    { id: 1, name: 'Potion', description: 'Heals HP', iconIndex: 176, itypeId: 1, price: 50, consumable: true, effects: [], traits: [], note: '' },
  ]);
  await writeJson(join(root, 'data', 'Weapons.json'), [
    null,
    { id: 1, name: 'Sword', description: 'A sword', iconIndex: 1, wtypeId: 1, price: 100, params: [0, 0, 0, 0, 0, 0, 0, 0], traits: [], etypeId: 1, animationId: 1, note: '' },
  ]);
  await writeJson(join(root, 'data', 'Armors.json'), [
    null,
    { id: 1, name: 'Shield', description: 'A shield', iconIndex: 2, atypeId: 1, price: 80, params: [0, 0, 0, 0, 0, 0, 0, 0], traits: [], etypeId: 1, note: '' },
  ]);
  await writeJson(join(root, 'data', 'Skills.json'), [
    null,
    { id: 1, name: 'Attack', description: 'Basic attack' },
    { id: 2, name: 'Guard', description: 'Basic guard' },
  ]);
  return root;
}

async function writeJson(path, data) {
  await writeFile(path, JSON.stringify(data));
}

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf-8'));
}

test('createItem fills defaults, auto-increments id, ignores caller id, writes Items.json', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const item = await itemTools.createItem(root, { name: 'Ether', id: 500, price: 999 });
  assert.equal(item.id, 2);
  assert.equal(item.name, 'Ether');
  assert.equal(item.description, '');
  assert.equal(item.iconIndex, 0);
  assert.equal(item.itypeId, 1);
  assert.equal(item.price, 999, 'caller-supplied non-id fields must be preserved');
  assert.equal(item.consumable, true);
  assert.deepEqual(item.effects, []);
  assert.deepEqual(item.traits, []);
  assert.equal(item.note, '');

  const onDisk = await readJson(join(root, 'data', 'Items.json'));
  assert.equal(onDisk[2].id, 2);
  assert.equal(onDisk[2].name, 'Ether');
});

test('createWeapon fills editor defaults, auto id, ignores caller id, writes Weapons.json', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const weapon = await itemTools.createWeapon(root, { name: 'Axe', id: 777 });
  assert.equal(weapon.id, 2);
  assert.equal(weapon.name, 'Axe');
  assert.equal(weapon.description, '');
  assert.equal(weapon.iconIndex, 0);
  assert.equal(weapon.wtypeId, 1);
  assert.equal(weapon.price, 0);
  assert.deepEqual(weapon.params, [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(weapon.traits, []);
  assert.equal(weapon.etypeId, 1);
  assert.equal(weapon.animationId, 1);
  assert.equal(weapon.note, '');

  const onDisk = await readJson(join(root, 'data', 'Weapons.json'));
  assert.equal(onDisk[2].id, 2);
  assert.equal(onDisk[2].name, 'Axe');
});

test('createArmor fills editor defaults, auto id, ignores caller id, writes Armors.json', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const armor = await itemTools.createArmor(root, { name: 'Cuirass', id: 888 });
  assert.equal(armor.id, 2);
  assert.equal(armor.name, 'Cuirass');
  assert.equal(armor.description, '');
  assert.equal(armor.iconIndex, 0);
  assert.equal(armor.atypeId, 1);
  assert.equal(armor.price, 0);
  assert.deepEqual(armor.params, [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(armor.traits, []);
  assert.equal(armor.etypeId, 1);
  assert.equal(armor.note, '');

  const onDisk = await readJson(join(root, 'data', 'Armors.json'));
  assert.equal(onDisk[2].id, 2);
  assert.equal(onDisk[2].name, 'Cuirass');
});

test('create* place new records at index === id even in sparse arrays', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  // Trailing empty slots: length > maxId + 1. A plain push() would place the
  // new record past the holes (index !== id); id-based placement must win.
  await writeJson(join(root, 'data', 'Items.json'), [null, { id: 1, name: 'Potion' }, null, null]);
  await writeJson(join(root, 'data', 'Weapons.json'), [null, { id: 1, name: 'Sword' }, null]);
  await writeJson(join(root, 'data', 'Armors.json'), [null, { id: 1, name: 'Shield' }, null, null]);
  await writeJson(join(root, 'data', 'Skills.json'), [null, { id: 1, name: 'Attack' }, null, null]);

  const item = await itemTools.createItem(root, { name: 'Ether' });
  assert.equal(item.id, 2);
  let items = await readJson(join(root, 'data', 'Items.json'));
  assert.equal(items.length, 4);
  assert.equal(items[2].id, 2);
  assert.equal(items[2].name, 'Ether');
  assert.equal(items[3], null);

  const weapon = await itemTools.createWeapon(root, { name: 'Axe' });
  assert.equal(weapon.id, 2);
  const weapons = await readJson(join(root, 'data', 'Weapons.json'));
  assert.equal(weapons[2].id, 2);
  assert.equal(weapons[2].name, 'Axe');

  const armor = await itemTools.createArmor(root, { name: 'Cuirass' });
  assert.equal(armor.id, 2);
  const armors = await readJson(join(root, 'data', 'Armors.json'));
  assert.equal(armors[2].id, 2);
  assert.equal(armors[2].name, 'Cuirass');

  const skill = await skillTools.createSkill(root, { name: 'Fire' });
  assert.equal(skill.id, 2);
  const skills = await readJson(join(root, 'data', 'Skills.json'));
  assert.equal(skills.length, 4);
  assert.equal(skills[2].id, 2);
  assert.equal(skills[2].name, 'Fire');
  assert.equal(skills[3], null);
});

test('searchItems / searchSkills tolerate a missing description', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  await writeJson(join(root, 'data', 'Items.json'), [null, { id: 1, name: 'Potion' }]);
  await writeJson(join(root, 'data', 'Skills.json'), [
    null,
    { id: 1, name: 'Attack' },
    { id: 2, name: 'Guard', description: 'guard self' },
  ]);

  const items = await itemTools.searchItems(root, 'potion');
  assert.deepEqual(items.map((i) => i.id), [1]);
  assert.deepEqual((await itemTools.searchItems(root, 'heal')).map((i) => i.id), []);

  assert.deepEqual((await skillTools.searchSkills(root, 'attack')).map((s) => s.id), [1]);
  assert.deepEqual((await skillTools.searchSkills(root, 'guard')).map((s) => s.id), [2]);
  assert.deepEqual((await skillTools.searchSkills(root, 'nothing')).map((s) => s.id), []);
});

test('createSkill preserves an explicit iconIndex of 0 and defaults when omitted', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  const zero = await skillTools.createSkill(root, { name: 'Zero Icon', iconIndex: 0 });
  assert.equal(zero.iconIndex, 0);
  const onDisk = await readJson(join(root, 'data', 'Skills.json'));
  const storedZero = onDisk.find((s) => s && s.id === zero.id);
  assert.equal(storedZero.iconIndex, 0);

  const fallback = await skillTools.createSkill(root, { name: 'Default Icon' });
  assert.equal(fallback.iconIndex, 64);
});

test('updateItem / updateWeapon / updateArmor reject empty updates and id changes', async (t) => {
  const root = await makeProject();
  t.after(() => rm(root, { recursive: true, force: true }));

  await assert.rejects(() => itemTools.updateItem(root, 1, {}), /at least one property/);
  await assert.rejects(() => itemTools.updateItem(root, 1, { id: 2 }), /cannot change "id"/);
  await assert.rejects(() => itemTools.updateWeapon(root, 1, {}), /at least one property/);
  await assert.rejects(() => itemTools.updateWeapon(root, 1, { id: 2 }), /cannot change "id"/);
  await assert.rejects(() => itemTools.updateArmor(root, 1, {}), /at least one property/);
  await assert.rejects(() => itemTools.updateArmor(root, 1, { id: 2 }), /cannot change "id"/);

  // A rejected update must leave on-disk data untouched.
  const items = await readJson(join(root, 'data', 'Items.json'));
  assert.equal(items[1].id, 1);
  assert.equal(items[1].name, 'Potion');

  const updated = await itemTools.updateWeapon(root, 1, { price: 150 });
  assert.equal(updated.id, 1);
  assert.equal(updated.price, 150);
});
