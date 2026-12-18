import { readJsonFile, writeJsonFile, getDataPath, getMapPath } from '../utils/fileHandler.js';
import { validateUpdates } from '../utils/validate.js';
import { SystemData } from '../utils/types.js';

/**
 * Get system data.
 *
 * With `compact: true` the huge variables / switches / terms arrays are
 * replaced by counts so the response does not flood the model context.
 */
async function loadSystem(projectPath: string): Promise<SystemData> {
  const systemPath = getDataPath(projectPath, 'System.json');
  return await readJsonFile<SystemData>(systemPath);
}

export async function getSystem(
  projectPath: string,
  options: { compact?: boolean } = {}
): Promise<SystemData | Record<string, unknown>> {
  const system = await loadSystem(projectPath);
  if (!options.compact) return system;
  const { variables, switches, terms, ...rest } = system as any;
  return {
    ...rest,
    variablesCount: Array.isArray(variables) ? variables.length : 0,
    switchesCount: Array.isArray(switches) ? switches.length : 0,
    hasTerms: terms !== undefined,
  };
}

/**
 * Update system data
 */
export async function updateSystem(
  projectPath: string,
  updates: Partial<SystemData>
): Promise<SystemData> {
  const system = await loadSystem(projectPath);
  const safeUpdates = validateUpdates(updates, {
    protectedKeys: ['startMapId', 'startX', 'startY', 'partyMembers', 'variables', 'switches', 'terms', 'gameTitle'],
  });
  const updatedSystem: SystemData = { ...system, ...safeUpdates };

  const systemPath = getDataPath(projectPath, 'System.json');
  await writeJsonFile(systemPath, updatedSystem);

  return updatedSystem;
}

/**
 * Get game variables.
 * With `nonEmptyOnly: true` returns `{ id, name }` entries so the variable ID
 * is not lost (the index in System.json IS the variable ID).
 */
export async function getVariables(
  projectPath: string,
  options: { nonEmptyOnly?: boolean } = {}
): Promise<string[] | Array<{ id: number; name: string }>> {
  const system = await loadSystem(projectPath);
  const variables = system.variables ?? [];
  if (options.nonEmptyOnly) {
    return variables
      .map((name, id) => ({ id, name }))
      .filter(entry => typeof entry.name === 'string' && entry.name.trim() !== '');
  }
  return variables;
}

/**
 * Set a variable name
 */
export async function setVariableName(
  projectPath: string,
  variableId: number,
  name: string
): Promise<void> {
  const system = await loadSystem(projectPath);
  if (!Array.isArray(system.variables)) {
    throw new Error('System.json has no variables array');
  }
  if (!Number.isInteger(variableId) || variableId < 0 || variableId >= system.variables.length) {
    throw new Error(`Variable ID ${variableId} is out of range (0-${system.variables.length - 1})`);
  }
  system.variables[variableId] = name;

  const systemPath = getDataPath(projectPath, 'System.json');
  await writeJsonFile(systemPath, system);
}

/**
 * Get game switches.
 * With `nonEmptyOnly: true` returns `{ id, name }` entries so the switch ID is
 * not lost (the index in System.json IS the switch ID).
 */
export async function getSwitches(
  projectPath: string,
  options: { nonEmptyOnly?: boolean } = {}
): Promise<string[] | Array<{ id: number; name: string }>> {
  const system = await loadSystem(projectPath);
  const switches = system.switches ?? [];
  if (options.nonEmptyOnly) {
    return switches
      .map((name, id) => ({ id, name }))
      .filter(entry => typeof entry.name === 'string' && entry.name.trim() !== '');
  }
  return switches;
}

/**
 * Set a switch name
 */
export async function setSwitchName(
  projectPath: string,
  switchId: number,
  name: string
): Promise<void> {
  const system = await loadSystem(projectPath);
  if (!Array.isArray(system.switches)) {
    throw new Error('System.json has no switches array');
  }
  if (!Number.isInteger(switchId) || switchId < 0 || switchId >= system.switches.length) {
    throw new Error(`Switch ID ${switchId} is out of range (0-${system.switches.length - 1})`);
  }
  system.switches[switchId] = name;

  const systemPath = getDataPath(projectPath, 'System.json');
  await writeJsonFile(systemPath, system);
}

/**
 * Get party members
 */
export async function getPartyMembers(projectPath: string): Promise<number[]> {
  const system = await loadSystem(projectPath);
  return system.partyMembers;
}

/**
 * Update party members
 */
export async function updatePartyMembers(
  projectPath: string,
  partyMembers: number[]
): Promise<void> {
  if (!Array.isArray(partyMembers) || partyMembers.length === 0) {
    throw new Error('partyMembers must be a non-empty array of actor IDs');
  }
  if (!partyMembers.every(id => Number.isInteger(id) && id >= 1)) {
    throw new Error('partyMembers must contain positive integer actor IDs');
  }
  const actors = await readJsonFile<any[]>(getDataPath(projectPath, 'Actors.json'));
  const missing = partyMembers.filter(id => !actors.some(actor => actor && actor.id === id));
  if (missing.length > 0) {
    throw new Error(`Actor ID(s) not found in Actors.json: ${missing.join(', ')}`);
  }
  const system = await loadSystem(projectPath);
  system.partyMembers = partyMembers;

  const systemPath = getDataPath(projectPath, 'System.json');
  await writeJsonFile(systemPath, system);
}

/**
 * Get starting position
 */
export async function getStartingPosition(
  projectPath: string
): Promise<{ mapId: number; x: number; y: number }> {
  const system = await loadSystem(projectPath);
  return {
    mapId: system.startMapId,
    x: system.startX,
    y: system.startY
  };
}

/**
 * Update starting position
 */
export async function updateStartingPosition(
  projectPath: string,
  mapId: number,
  x: number,
  y: number
): Promise<void> {
  if (!Number.isInteger(mapId) || mapId < 1) {
    throw new Error(`Start map ID must be a positive integer, got ${mapId}`);
  }
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) {
    throw new Error(`Start position must be non-negative integers, got (${x}, ${y})`);
  }
  // Make sure the target map actually exists and the position is inside it
  const mapPath = getMapPath(projectPath, mapId);
  let map: { width?: number; height?: number };
  try {
    map = await readJsonFile<{ width?: number; height?: number }>(mapPath);
  } catch (error) {
    if (error instanceof Error && /ENOENT/.test(error.message)) {
      throw new Error(`Map ${mapId} not found (expected ${mapPath})`);
    }
    throw error;
  }
  if (typeof map.width === 'number' && typeof map.height === 'number' &&
      (x >= map.width || y >= map.height)) {
    throw new Error(`Start position (${x}, ${y}) is outside map ${mapId} (${map.width}x${map.height}, 0-based)`);
  }

  const system = await loadSystem(projectPath);
  system.startMapId = mapId;
  system.startX = x;
  system.startY = y;

  const systemPath = getDataPath(projectPath, 'System.json');
  await writeJsonFile(systemPath, system);
}

/**
 * Get game title
 */
export async function getGameTitle(projectPath: string): Promise<string> {
  const system = await loadSystem(projectPath);
  return system.gameTitle;
}

/**
 * Update game title
 */
export async function updateGameTitle(projectPath: string, title: string): Promise<void> {
  const system = await loadSystem(projectPath);
  system.gameTitle = title;

  const systemPath = getDataPath(projectPath, 'System.json');
  await writeJsonFile(systemPath, system);
}

/**
 * Get all terms (vocabulary)
 */
export async function getTerms(projectPath: string): Promise<any> {
  const system = await loadSystem(projectPath);
  return system.terms;
}

/**
 * Update a basic term
 */
export async function updateBasicTerm(
  projectPath: string,
  index: number,
  value: string
): Promise<void> {
  const system = await loadSystem(projectPath);
  const terms = system.terms?.basic;
  if (!Array.isArray(terms)) {
    throw new Error('System.json has no terms.basic array');
  }
  if (!Number.isInteger(index) || index < 0 || index >= terms.length) {
    throw new Error(`terms.basic index ${index} is out of range (0-${terms.length - 1})`);
  }
  if (typeof value !== 'string') {
    throw new Error('Term value must be a string');
  }
  terms[index] = value;

  const systemPath = getDataPath(projectPath, 'System.json');
  await writeJsonFile(systemPath, system);
}

/**
 * Update a command term
 */
export async function updateCommandTerm(
  projectPath: string,
  index: number,
  value: string
): Promise<void> {
  const system = await loadSystem(projectPath);
  const terms = system.terms?.commands;
  if (!Array.isArray(terms)) {
    throw new Error('System.json has no terms.commands array');
  }
  if (!Number.isInteger(index) || index < 0 || index >= terms.length) {
    throw new Error(`terms.commands index ${index} is out of range (0-${terms.length - 1})`);
  }
  if (typeof value !== 'string') {
    throw new Error('Term value must be a string');
  }
  terms[index] = value;

  const systemPath = getDataPath(projectPath, 'System.json');
  await writeJsonFile(systemPath, system);
}
