import { readJsonFile, writeJsonFile, getDataPath, getMapPath } from '../utils/fileHandler.js';
import { validateUpdates } from '../utils/validate.js';
import { SystemData } from '../utils/types.js';

/**
 * Get system data
 */
export async function getSystem(projectPath: string): Promise<SystemData> {
  const systemPath = getDataPath(projectPath, 'System.json');
  return await readJsonFile<SystemData>(systemPath);
}

/**
 * Update system data
 */
export async function updateSystem(
  projectPath: string,
  updates: Partial<SystemData>
): Promise<SystemData> {
  const system = await getSystem(projectPath);
  const safeUpdates = validateUpdates(updates, { allowUnknown: true });
  const updatedSystem = { ...system, ...safeUpdates };

  const systemPath = getDataPath(projectPath, 'System.json');
  await writeJsonFile(systemPath, updatedSystem);

  return updatedSystem;
}

/**
 * Get game variables
 */
export async function getVariables(
  projectPath: string,
  options: { nonEmptyOnly?: boolean } = {}
): Promise<string[]> {
  const system = await getSystem(projectPath);
  const variables = system.variables ?? [];
  if (options.nonEmptyOnly) {
    return variables.filter(name => typeof name === 'string' && name.trim() !== '');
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
  const system = await getSystem(projectPath);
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
 * Get game switches
 */
export async function getSwitches(
  projectPath: string,
  options: { nonEmptyOnly?: boolean } = {}
): Promise<string[]> {
  const system = await getSystem(projectPath);
  const switches = system.switches ?? [];
  if (options.nonEmptyOnly) {
    return switches.filter(name => typeof name === 'string' && name.trim() !== '');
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
  const system = await getSystem(projectPath);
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
  const system = await getSystem(projectPath);
  return system.partyMembers;
}

/**
 * Update party members
 */
export async function updatePartyMembers(
  projectPath: string,
  partyMembers: number[]
): Promise<void> {
  const system = await getSystem(projectPath);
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
  const system = await getSystem(projectPath);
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
  const map = await readJsonFile<{ width?: number; height?: number }>(getMapPath(projectPath, mapId));
  if (typeof map.width === 'number' && typeof map.height === 'number' &&
      (x >= map.width || y >= map.height)) {
    throw new Error(`Start position (${x}, ${y}) is outside map ${mapId} (${map.width}x${map.height}, 0-based)`);
  }

  const system = await getSystem(projectPath);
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
  const system = await getSystem(projectPath);
  return system.gameTitle;
}

/**
 * Update game title
 */
export async function updateGameTitle(projectPath: string, title: string): Promise<void> {
  const system = await getSystem(projectPath);
  system.gameTitle = title;

  const systemPath = getDataPath(projectPath, 'System.json');
  await writeJsonFile(systemPath, system);
}

/**
 * Get all terms (vocabulary)
 */
export async function getTerms(projectPath: string): Promise<any> {
  const system = await getSystem(projectPath);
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
  const system = await getSystem(projectPath);
  system.terms.basic[index] = value;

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
  const system = await getSystem(projectPath);
  system.terms.commands[index] = value;

  const systemPath = getDataPath(projectPath, 'System.json');
  await writeJsonFile(systemPath, system);
}
