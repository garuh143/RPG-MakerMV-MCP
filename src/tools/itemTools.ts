import { readJsonFile, writeJsonFile, getDataPath } from '../utils/fileHandler.js';
import { validateUpdates } from '../utils/validate.js';
import { Item, Weapon, Armor } from '../utils/types.js';

/** Fields that update_item / update_weapon / update_armor are allowed to change. */
export const ITEM_UPDATE_KEYS = ['name', 'description', 'iconIndex', 'itypeId', 'price', 'consumable', 'scope', 'occasion', 'speed', 'successRate', 'repeats', 'tpGain', 'hitType', 'animationId', 'damage', 'effects', 'traits', 'note'] as const;
export const WEAPON_UPDATE_KEYS = ['name', 'description', 'iconIndex', 'wtypeId', 'price', 'params', 'traits', 'etypeId', 'animationId', 'note'] as const;
export const ARMOR_UPDATE_KEYS = ['name', 'description', 'iconIndex', 'atypeId', 'price', 'params', 'traits', 'etypeId', 'note'] as const;

/**
 * Get all items from the project
 */
export async function getItems(projectPath: string): Promise<Item[]> {
  const itemsPath = getDataPath(projectPath, 'Items.json');
  return await readJsonFile<Item[]>(itemsPath);
}

/**
 * Get all weapons from the project
 */
export async function getWeapons(projectPath: string): Promise<Weapon[]> {
  const weaponsPath = getDataPath(projectPath, 'Weapons.json');
  return await readJsonFile<Weapon[]>(weaponsPath);
}

/**
 * Get all armors from the project
 */
export async function getArmors(projectPath: string): Promise<Armor[]> {
  const armorsPath = getDataPath(projectPath, 'Armors.json');
  return await readJsonFile<Armor[]>(armorsPath);
}

/**
 * Get all skills from the project.
 * @deprecated Use skillTools.getSkills - kept as a thin re-export for callers
 * that imported it from this module before the duplication was removed.
 */
export { getSkills } from './skillTools.js';

/**
 * Get a specific item by ID
 */
export async function getItem(projectPath: string, itemId: number): Promise<Item | null> {
  const items = await getItems(projectPath);
  return items.find(item => item && item.id === itemId) || null;
}

/** Get a single weapon by ID (null when not found). */
export async function getWeapon(projectPath: string, weaponId: number): Promise<Weapon | null> {
  const weapons = await getWeapons(projectPath);
  return weapons.find(weapon => weapon && weapon.id === weaponId) || null;
}

/** Get a single armor by ID (null when not found). */
export async function getArmor(projectPath: string, armorId: number): Promise<Armor | null> {
  const armors = await getArmors(projectPath);
  return armors.find(armor => armor && armor.id === armorId) || null;
}

/**
 * Update an item's data
 */
export async function updateItem(
  projectPath: string,
  itemId: number,
  updates: Partial<Item>
): Promise<Item> {
  const safeUpdates = validateUpdates(updates, {
    protectedKeys: ['id'],
    allowedKeys: ITEM_UPDATE_KEYS,
  });

  const items = await getItems(projectPath);
  const itemIndex = items.findIndex(item => item && item.id === itemId);

  if (itemIndex === -1) {
    throw new Error(`Item with ID ${itemId} not found`);
  }

  items[itemIndex] = { ...items[itemIndex], ...safeUpdates, id: itemId };

  const itemsPath = getDataPath(projectPath, 'Items.json');
  await writeJsonFile(itemsPath, items);

  return items[itemIndex];
}

/**
 * Default field values for a newly created item (mirrors the RPG Maker editor).
 */
const DEFAULT_ITEM: Omit<Item, 'id' | 'name'> = {
  description: '',
  iconIndex: 0,
  itypeId: 1,
  price: 0,
  consumable: true,
  effects: [],
  traits: [],
  note: ''
};

/**
 * Create a new item
 */
export async function createItem(
  projectPath: string,
  itemData: Partial<Omit<Item, 'name'>> & Pick<Item, 'name'>
): Promise<Item> {
  const items = await getItems(projectPath);

  const maxId = items.reduce((max, item) => {
    return item && item.id > max ? item.id : max;
  }, 0);

  const newId = maxId + 1;

  // Spread first so the auto-generated ID cannot be overridden by caller data.
  const newItem: Item = {
    ...DEFAULT_ITEM,
    ...itemData,
    id: newId
  };

  // RPG Maker data arrays are indexed by id (data[id].id === id). Pad with
  // nulls so a sparse/short array still places the new item at index === id.
  while (items.length <= newId) items.push(null as any);
  items[newId] = newItem;

  const itemsPath = getDataPath(projectPath, 'Items.json');
  await writeJsonFile(itemsPath, items);

  return newItem;
}

/** Default field values for a newly created weapon (mirrors the RPG Maker editor). */
const DEFAULT_WEAPON: Omit<Weapon, 'id' | 'name'> = {
  description: '',
  iconIndex: 0,
  wtypeId: 1,
  price: 0,
  params: [0, 0, 0, 0, 0, 0, 0, 0],
  traits: [],
  etypeId: 1,
  animationId: 1,
  note: ''
};

/**
 * Create a new weapon
 */
export async function createWeapon(
  projectPath: string,
  weaponData: Partial<Omit<Weapon, 'name'>> & Pick<Weapon, 'name'>
): Promise<Weapon> {
  const weapons = await getWeapons(projectPath);

  const maxId = weapons.reduce((max, weapon) => {
    return weapon && weapon.id > max ? weapon.id : max;
  }, 0);

  const newId = maxId + 1;

  // Spread first so the auto-generated ID cannot be overridden by caller data.
  const newWeapon: Weapon = {
    ...DEFAULT_WEAPON,
    ...weaponData,
    id: newId
  };

  // Weapons.json is indexed by id (data[id].id === id).
  while (weapons.length <= newId) weapons.push(null as any);
  weapons[newId] = newWeapon;

  const weaponsPath = getDataPath(projectPath, 'Weapons.json');
  await writeJsonFile(weaponsPath, weapons);

  return newWeapon;
}

/** Default field values for a newly created armor (mirrors the RPG Maker editor). */
const DEFAULT_ARMOR: Omit<Armor, 'id' | 'name'> = {
  description: '',
  iconIndex: 0,
  atypeId: 1,
  price: 0,
  params: [0, 0, 0, 0, 0, 0, 0, 0],
  traits: [],
  etypeId: 1,
  note: ''
};

/**
 * Create a new armor
 */
export async function createArmor(
  projectPath: string,
  armorData: Partial<Omit<Armor, 'name'>> & Pick<Armor, 'name'>
): Promise<Armor> {
  const armors = await getArmors(projectPath);

  const maxId = armors.reduce((max, armor) => {
    return armor && armor.id > max ? armor.id : max;
  }, 0);

  const newId = maxId + 1;

  // Spread first so the auto-generated ID cannot be overridden by caller data.
  const newArmor: Armor = {
    ...DEFAULT_ARMOR,
    ...armorData,
    id: newId
  };

  // Armors.json is indexed by id (data[id].id === id).
  while (armors.length <= newId) armors.push(null as any);
  armors[newId] = newArmor;

  const armorsPath = getDataPath(projectPath, 'Armors.json');
  await writeJsonFile(armorsPath, armors);

  return newArmor;
}

/**
 * Update a weapon's data
 */
export async function updateWeapon(
  projectPath: string,
  weaponId: number,
  updates: Partial<Weapon>
): Promise<Weapon> {
  const safeUpdates = validateUpdates(updates, { protectedKeys: ['id'], allowedKeys: WEAPON_UPDATE_KEYS });

  const weapons = await getWeapons(projectPath);
  const weaponIndex = weapons.findIndex(weapon => weapon && weapon.id === weaponId);

  if (weaponIndex === -1) {
    throw new Error(`Weapon with ID ${weaponId} not found`);
  }

  weapons[weaponIndex] = { ...weapons[weaponIndex], ...safeUpdates, id: weaponId };

  const weaponsPath = getDataPath(projectPath, 'Weapons.json');
  await writeJsonFile(weaponsPath, weapons);

  return weapons[weaponIndex];
}

/**
 * Update an armor's data
 */
export async function updateArmor(
  projectPath: string,
  armorId: number,
  updates: Partial<Armor>
): Promise<Armor> {
  const safeUpdates = validateUpdates(updates, { protectedKeys: ['id'], allowedKeys: ARMOR_UPDATE_KEYS });

  const armors = await getArmors(projectPath);
  const armorIndex = armors.findIndex(armor => armor && armor.id === armorId);

  if (armorIndex === -1) {
    throw new Error(`Armor with ID ${armorId} not found`);
  }

  armors[armorIndex] = { ...armors[armorIndex], ...safeUpdates, id: armorId };

  const armorsPath = getDataPath(projectPath, 'Armors.json');
  await writeJsonFile(armorsPath, armors);

  return armors[armorIndex];
}

/**
 * Update a skill's data.
 * @deprecated Use skillTools.updateSkill - kept as a thin re-export for callers
 * that imported it from this module before the duplication was removed.
 */
export { updateSkill } from './skillTools.js';

/**
 * Search items by name or description
 */
export async function searchItems(projectPath: string, searchTerm: string): Promise<Item[]> {
  const items = await getItems(projectPath);
  const lowerSearchTerm = searchTerm.toLowerCase();

  return items.filter(item =>
    item && (
      (item.name ?? '').toLowerCase().includes(lowerSearchTerm) ||
      (item.description ?? '').toLowerCase().includes(lowerSearchTerm)
    )
  );
}

/** Delete an item by ID (slot set to null; ID is not reused). */
export async function deleteItem(projectPath: string, itemId: number): Promise<boolean> {
  const items = await getItems(projectPath);
  const index = items.findIndex(item => item && item.id === itemId);
  if (index === -1) return false;
  items[index] = null as any;
  await writeJsonFile(getDataPath(projectPath, 'Items.json'), items);
  return true;
}

/** Delete a weapon by ID (slot set to null; ID is not reused). */
export async function deleteWeapon(projectPath: string, weaponId: number): Promise<boolean> {
  const weapons = await getWeapons(projectPath);
  const index = weapons.findIndex(weapon => weapon && weapon.id === weaponId);
  if (index === -1) return false;
  weapons[index] = null as any;
  await writeJsonFile(getDataPath(projectPath, 'Weapons.json'), weapons);
  return true;
}

/** Delete an armor by ID (slot set to null; ID is not reused). */
export async function deleteArmor(projectPath: string, armorId: number): Promise<boolean> {
  const armors = await getArmors(projectPath);
  const index = armors.findIndex(armor => armor && armor.id === armorId);
  if (index === -1) return false;
  armors[index] = null as any;
  await writeJsonFile(getDataPath(projectPath, 'Armors.json'), armors);
  return true;
}
