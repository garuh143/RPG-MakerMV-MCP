import { readJsonFile, writeJsonFile, getMapPath, getDataPath } from '../utils/fileHandler.js';
import { readdir, unlink } from 'fs/promises';
import { validateUpdates } from '../utils/validate.js';
import { MapData, MapEvent, EventCommand, EventPage } from '../utils/types.js';

/**
 * Find the next available map ID by checking existing map files and MapInfos
 */
export async function getNextMapId(projectPath: string): Promise<number> {
  const dataDir = getDataPath(projectPath, '');
  const files = await readdir(dataDir);
  const mapFilePattern = /^Map(\d+)\.json$/;
  const mapIds = files
    .filter(f => mapFilePattern.test(f))
    .map(f => parseInt(f.match(mapFilePattern)![1], 10));

  if (mapIds.length === 0) return 1;
  return Math.max(...mapIds) + 1;
}

/**
 * Create a new map
 */
export async function createMap(
  projectPath: string,
  options: {
    displayName?: string;
    width?: number;
    height?: number;
    tilesetId?: number;
    scrollType?: number;
    disableDashing?: boolean;
    encounterStep?: number;
    note?: string;
    parentId?: number;
    name?: string;
  } = {}
): Promise<{ mapId: number; map: MapData }> {
  const width = options.width ?? 17;
  const height = options.height ?? 13;
  const tilesetId = options.tilesetId ?? 1;
  const displayName = options.displayName || '';
  const scrollType = options.scrollType ?? 0;
  const disableDashing = options.disableDashing || false;
  // `??` so encounterStep: 0 (documented as "disable random encounters") is respected
  const encounterStep = options.encounterStep ?? 30;
  const note = options.note || '';
  const parentId = options.parentId !== undefined ? options.parentId : 0;
  const mapName = options.name || '';

  if (!Number.isInteger(width) || width < 1 || width > 256) {
    throw new Error(`Map width must be an integer between 1 and 256, got ${width}`);
  }
  if (!Number.isInteger(height) || height < 1 || height > 256) {
    throw new Error(`Map height must be an integer between 1 and 256, got ${height}`);
  }
  if (!Number.isInteger(tilesetId) || tilesetId < 1) {
    throw new Error(`tilesetId must be a positive integer, got ${tilesetId}`);
  }
  if (!Number.isInteger(scrollType) || scrollType < 0 || scrollType > 3) {
    throw new Error(`scrollType must be an integer 0-3, got ${scrollType}`);
  }
  if (!Number.isInteger(encounterStep) || encounterStep < 0) {
    throw new Error(`encounterStep must be a non-negative integer, got ${encounterStep}`);
  }
  if (!Number.isInteger(parentId) || parentId < 0) {
    throw new Error(`parentId must be a non-negative integer, got ${parentId}`);
  }

  // Find next available map ID
  const mapId = await getNextMapId(projectPath);

  // Create the data array (width * height * 6 layers, all zeros)
  const data = new Array(width * height * 6).fill(0);

  // Build the map object
  const map: MapData = {
    autoplayBgm: false,
    autoplayBgs: false,
    battleback1Name: '',
    battleback2Name: '',
    bgm: { name: '', pan: 0, pitch: 100, volume: 90 },
    bgs: { name: '', pan: 0, pitch: 100, volume: 90 },
    disableDashing,
    displayName,
    encounterList: [],
    encounterStep,
    height,
    width,
    parallaxLoopX: false,
    parallaxLoopY: false,
    parallaxName: '',
    parallaxShow: true,
    parallaxSx: 0,
    parallaxSy: 0,
    scrollType,
    specifyBattleback: false,
    tilesetId,
    data,
    events: [null],
    ...(note ? { note } : {}),
  };

  // Read and validate MapInfos before writing anything, so a failed call
  // never leaves an orphaned MapXXX.json behind.
  const mapInfosPath = getDataPath(projectPath, 'MapInfos.json');
  const mapInfos = await readJsonFile<any[]>(mapInfosPath);
  if (parentId > 0 && !mapInfos[parentId]) {
    throw new Error(`Parent map ${parentId} not found in MapInfos.json`);
  }

  // Write the map file
  const mapPath = getMapPath(projectPath, mapId);
  await writeJsonFile(mapPath, map);

  // Ensure the array is large enough (index 0 is null)
  while (mapInfos.length <= mapId) {
    mapInfos.push(null);
  }

  // Find the next order number
  const maxOrder = mapInfos.reduce((max, info) => {
    return info && info.order && info.order > max ? info.order : max;
  }, 0);

  mapInfos[mapId] = {
    id: mapId,
    expanded: false,
    name: mapName || `MAP${String(mapId).padStart(3, '0')}`,
    order: maxOrder + 1,
    parentId,
    scrollX: width * 32 * 0.8,
    scrollY: height * 32 * 0.8,
  };

  await writeJsonFile(mapInfosPath, mapInfos);

  return { mapId, map };
}

export interface CompactMapData extends Omit<MapData, 'data' | 'events'> {
  dataSummary: { length: number; width: number; height: number; layers: number };
  events?: (MapEvent | null)[];
  eventsSummary?: Array<{ id: number; name: string; x: number; y: number; pages: number }>;
}

/**
 * Get map data by ID.
 *
 * With `compact: true` the large 1D tile array is omitted and replaced by a
 * short summary. Events are also reduced to a one-line summary unless
 * `includeEvents: true` is passed.
 */
export async function getMap(
  projectPath: string,
  mapId: number,
  options: { compact?: boolean; includeEvents?: boolean }
): Promise<CompactMapData>;
export async function getMap(projectPath: string, mapId: number): Promise<MapData>;
export async function getMap(
  projectPath: string,
  mapId: number,
  options: { compact?: boolean; includeEvents?: boolean } = {}
): Promise<MapData | CompactMapData> {
  const mapPath = getMapPath(projectPath, mapId);
  let map: MapData;
  try {
    map = await readJsonFile<MapData>(mapPath);
  } catch (error) {
    if (error instanceof Error && /ENOENT/.test(error.message)) {
      throw new Error(`Map ${mapId} not found (expected ${mapPath})`);
    }
    throw error;
  }
  if (options.compact) {
    const { data, events, ...rest } = map;
    const compact: CompactMapData = {
      ...rest,
      dataSummary: {
        length: data.length,
        width: map.width,
        height: map.height,
        layers: data.length / (map.width * map.height || 1),
      },
    };
    if (options.includeEvents) {
      compact.events = events;
    } else {
      compact.eventsSummary = (events ?? [])
        .map((event, id) => event ? {
          id: event.id ?? id,
          name: event.name,
          x: event.x,
          y: event.y,
          pages: Array.isArray(event.pages) ? event.pages.length : 0,
        } : null)
        .filter((entry): entry is { id: number; name: string; x: number; y: number; pages: number } => entry !== null);
    }
    return compact;
  }
  return map;
}

/**
 * Get all map info
 */
export async function getMapInfos(projectPath: string): Promise<any[]> {
  const mapInfosPath = getDataPath(projectPath, 'MapInfos.json');
  return await readJsonFile<any[]>(mapInfosPath);
}

/** Fields that update_map is allowed to change (id/width/height/data/events are never updatable). */
export const MAP_UPDATE_KEYS = ['autoplayBgm', 'autoplayBgs', 'battleback1Name', 'battleback2Name', 'bgm', 'bgs', 'disableDashing', 'displayName', 'encounterList', 'encounterStep', 'note', 'parallaxLoopX', 'parallaxLoopY', 'parallaxName', 'parallaxShow', 'parallaxSx', 'parallaxSy', 'scrollType', 'specifyBattleback', 'tilesetId'] as const;

/**
 * Update map properties
 */
export async function updateMap(
  projectPath: string,
  mapId: number,
  updates: Partial<MapData>
): Promise<MapData> {
  const map = await getMap(projectPath, mapId);
  // width/height cannot change here: the tile data array length is derived
  // from them, so changing them without re-laying out `data` corrupts the map.
  const safeUpdates = validateUpdates(updates, {
    protectedKeys: ['id', 'data', 'events', 'width', 'height'],
    allowedKeys: MAP_UPDATE_KEYS,
  });
  const updatedMap = { ...map, ...safeUpdates };

  const mapPath = getMapPath(projectPath, mapId);
  await writeJsonFile(mapPath, updatedMap);

  return updatedMap;
}

/**
 * Get events from a specific map.
 * With `compact: true` returns one-line summaries instead of full event pages.
 */
export async function getMapEvents(
  projectPath: string,
  mapId: number,
  options: { compact?: boolean } = {}
): Promise<any[]> {
  const map = await getMap(projectPath, mapId);
  if (!options.compact) return map.events;
  return (map.events ?? [])
    .map((event, id) => event ? {
      id: event.id ?? id,
      name: event.name,
      x: event.x,
      y: event.y,
      pages: Array.isArray(event.pages) ? event.pages.length : 0,
    } : null)
    .filter(Boolean);
}

/**
 * Get a specific event from a map
 */
export async function getMapEvent(
  projectPath: string,
  mapId: number,
  eventId: number
): Promise<MapEvent | null> {
  const events = await getMapEvents(projectPath, mapId);
  return events[eventId] || null;
}

/**
 * Update a map event
 */
export async function updateMapEvent(
  projectPath: string,
  mapId: number,
  eventId: number,
  updates: Partial<MapEvent>
): Promise<MapEvent> {
  const map = await getMap(projectPath, mapId);

  if (!map.events[eventId]) {
    throw new Error(`Event ${eventId} not found on map ${mapId}`);
  }

  const safeUpdates = validateUpdates(updates, { protectedKeys: ['id'], allowedKeys: ['name', 'note', 'x', 'y', 'pages'] });

  for (const key of ['x', 'y'] as const) {
    if (key in safeUpdates) {
      const value = safeUpdates[key] as unknown;
      const limit = key === 'x' ? map.width : map.height;
      if (!Number.isInteger(value) || (value as number) < 0 || (value as number) >= limit) {
        throw new Error(`Event ${key}=${String(value)} is outside map ${mapId} (0-${limit - 1})`);
      }
    }
  }
  if ('pages' in safeUpdates) {
    if (!Array.isArray(safeUpdates.pages) || safeUpdates.pages.length === 0) {
      throw new Error('Event pages must be a non-empty array');
    }
    safeUpdates.pages = (safeUpdates.pages as Partial<EventPage>[]).map(p => createDefaultEventPage(p));
  }

  map.events[eventId] = { ...map.events[eventId]!, ...safeUpdates, id: eventId };

  const mapPath = getMapPath(projectPath, mapId);
  await writeJsonFile(mapPath, map);

  return map.events[eventId]!;
}

/**
 * Build a complete, editor-valid event page. RPG Maker expects every field,
 * and the command list must end with the "end of list" command (code 0).
 */
export function createDefaultEventPage(overrides: Partial<EventPage> = {}): EventPage {
  const { list: listOverride, moveRoute: routeOverride, ...rest } = overrides;
  // The interpreter expects the command list to end with the "end of list"
  // marker (code 0); append it when a caller-supplied list forgot it.
  let list: EventCommand[];
  if (Array.isArray(listOverride) && listOverride.length > 0) {
    const last = listOverride[listOverride.length - 1];
    list = last && last.code === 0 ? listOverride : [...listOverride, { code: 0, indent: 0, parameters: [] }];
  } else {
    list = [{ code: 0, indent: 0, parameters: [] }];
  }
  return {
    conditions: {
      actorId: 1,
      actorValid: false,
      itemId: 1,
      itemValid: false,
      selfSwitchCh: 'A',
      selfSwitchValid: false,
      switch1Id: 1,
      switch1Valid: false,
      switch2Id: 1,
      switch2Valid: false,
      variableId: 1,
      variableValid: false,
      variableValue: 0,
      ...(overrides.conditions ?? {}),
    },
    directionFix: false,
    image: {
      characterIndex: 0,
      characterName: '',
      direction: 2,
      pattern: 0,
      tileId: 0,
      ...(overrides.image ?? {}),
    },
    list,
    moveFrequency: 3,
    moveRoute: {
      list: [{ code: 0, parameters: [] }],
      repeat: true,
      skippable: false,
      wait: false,
      ...(routeOverride ?? {}),
    },
    moveSpeed: 3,
    moveType: 0,
    priorityType: 1,
    stepAnime: false,
    through: false,
    trigger: 0,
    walkAnime: true,
    ...rest,
  };
}

/** Validate the shape of an event command before writing it into a page. */
export function validateEventCommand(command: unknown): EventCommand {
  if (typeof command !== 'object' || command === null || Array.isArray(command)) {
    throw new Error('command must be an object with code, indent and parameters');
  }
  const { code, indent, parameters } = command as Record<string, unknown>;
  if (!Number.isInteger(code) || (code as number) < 0) {
    throw new Error(`command.code must be a non-negative integer, got ${String(code)}`);
  }
  if (!Number.isInteger(indent) || (indent as number) < 0) {
    throw new Error(`command.indent must be a non-negative integer, got ${String(indent)}`);
  }
  if (!Array.isArray(parameters)) {
    throw new Error('command.parameters must be an array');
  }
  return { code: code as number, indent: indent as number, parameters };
}

/**
 * Create a new event on a map.
 *
 * `pages` is optional: when omitted a single default page (with an empty,
 * properly terminated command list) is generated so the model does not have
 * to hand-write the full EventPage structure.
 */
export async function createMapEvent(
  projectPath: string,
  mapId: number,
  eventData: { name: string; x: number; y: number; note?: string; pages?: Partial<EventPage>[] }
): Promise<MapEvent> {
  const map = await getMap(projectPath, mapId);

  if (!Number.isInteger(eventData.x) || !Number.isInteger(eventData.y) ||
      eventData.x < 0 || eventData.x >= map.width ||
      eventData.y < 0 || eventData.y >= map.height) {
    throw new Error(
      `Position (${eventData.x}, ${eventData.y}) is outside map ${mapId} (${map.width}x${map.height}, 0-based)`
    );
  }

  // Find the next available event ID
  const maxId = map.events.reduce((max, event, index) => {
    return event && index > max ? index : max;
  }, 0);

  const pages = eventData.pages && eventData.pages.length > 0
    ? eventData.pages.map(p => createDefaultEventPage(p))
    : [createDefaultEventPage()];

  const newEvent: MapEvent = {
    name: eventData.name,
    note: eventData.note ?? '',
    x: eventData.x,
    y: eventData.y,
    pages,
    id: maxId + 1,
  };

  map.events[maxId + 1] = newEvent;

  const mapPath = getMapPath(projectPath, mapId);
  await writeJsonFile(mapPath, map);

  return newEvent;
}

/**
 * Delete an event from a map
 */
export async function deleteMapEvent(
  projectPath: string,
  mapId: number,
  eventId: number
): Promise<boolean> {
  const map = await getMap(projectPath, mapId);

  if (!map.events[eventId]) {
    return false;
  }

  map.events[eventId] = null;

  const mapPath = getMapPath(projectPath, mapId);
  await writeJsonFile(mapPath, map);

  return true;
}

/**
 * Search events by name
 */
export async function searchMapEvents(
  projectPath: string,
  mapId: number,
  searchTerm: string
): Promise<MapEvent[]> {
  const events = await getMapEvents(projectPath, mapId);
  const lowerSearchTerm = searchTerm.toLowerCase();

  return events.filter(event =>
    event && event.name.toLowerCase().includes(lowerSearchTerm)
  ) as MapEvent[];
}

/**
 * Add a command to an event page
 */
export async function addEventCommand(
  projectPath: string,
  mapId: number,
  eventId: number,
  pageIndex: number,
  command: EventCommand,
  position?: number
): Promise<MapEvent> {
  const map = await getMap(projectPath, mapId);

  if (!map.events[eventId]) {
    throw new Error(`Event ${eventId} not found on map ${mapId}`);
  }

  const event = map.events[eventId]!;

  if (!event.pages[pageIndex]) {
    throw new Error(`Page ${pageIndex} not found on event ${eventId}`);
  }

  const commandList = event.pages[pageIndex].list;
  const validCommand = validateEventCommand(command);
  if (validCommand.code === 0) {
    throw new Error('code 0 is the end-of-list marker; it is managed automatically and cannot be added as a command');
  }

  if (position !== undefined) {
    // Insert at a specific position (before the end command)
    if (!Number.isInteger(position) || position < 0 || position > commandList.length - 1) {
      throw new Error(`Position ${position} is out of range (0-${commandList.length - 1})`);
    }
    commandList.splice(position, 0, validCommand);
  } else {
    // Add before the end command (code 0)
    const endIndex = commandList.length > 0 && commandList[commandList.length - 1]?.code === 0
      ? commandList.length - 1
      : commandList.length;
    commandList.splice(endIndex, 0, validCommand);
  }

  const mapPath = getMapPath(projectPath, mapId);
  await writeJsonFile(mapPath, map);

  return event;
}

/**
 * Update (replace) an existing command on an event page.
 * The end-of-list marker (code 0) cannot be modified.
 */
export async function updateEventCommand(
  projectPath: string,
  mapId: number,
  eventId: number,
  pageIndex: number,
  commandIndex: number,
  command: EventCommand
): Promise<MapEvent> {
  const map = await getMap(projectPath, mapId);
  const event = map.events[eventId];
  if (!event) throw new Error(`Event ${eventId} not found on map ${mapId}`);
  const page = event.pages[pageIndex];
  if (!page) throw new Error(`Page ${pageIndex} not found on event ${eventId}`);

  const commandList = page.list;
  if (!Number.isInteger(commandIndex) || commandIndex < 0 || commandIndex >= commandList.length) {
    throw new Error(`Command index ${commandIndex} is out of range (0-${commandList.length - 1})`);
  }
  if (commandList[commandIndex]?.code === 0) {
    throw new Error(`Command ${commandIndex} is the end-of-list marker (code 0) and cannot be modified`);
  }
  const validCommand = validateEventCommand(command);
  if (validCommand.code === 0) {
    throw new Error('code 0 is the end-of-list marker; it is managed automatically and cannot be inserted as a command');
  }

  commandList[commandIndex] = validCommand;
  const mapPath = getMapPath(projectPath, mapId);
  await writeJsonFile(mapPath, map);

  return event;
}

/**
 * Remove a command from an event page. The end-of-list marker (code 0) cannot be removed.
 */
export async function removeEventCommand(
  projectPath: string,
  mapId: number,
  eventId: number,
  pageIndex: number,
  commandIndex: number
): Promise<MapEvent> {
  const map = await getMap(projectPath, mapId);
  const event = map.events[eventId];
  if (!event) throw new Error(`Event ${eventId} not found on map ${mapId}`);
  const page = event.pages[pageIndex];
  if (!page) throw new Error(`Page ${pageIndex} not found on event ${eventId}`);

  const commandList = page.list;
  if (!Number.isInteger(commandIndex) || commandIndex < 0 || commandIndex >= commandList.length) {
    throw new Error(`Command index ${commandIndex} is out of range (0-${commandList.length - 1})`);
  }
  if (commandList[commandIndex]?.code === 0) {
    throw new Error(`Command ${commandIndex} is the end-of-list marker (code 0) and cannot be removed`);
  }

  commandList.splice(commandIndex, 1);
  const mapPath = getMapPath(projectPath, mapId);
  await writeJsonFile(mapPath, map);

  return event;
}

/**
 * Update a map's entry in MapInfos.json (editor tree name, parent, order, expanded).
 */
export async function updateMapInfo(
  projectPath: string,
  mapId: number,
  updates: Partial<{ name: string; parentId: number; order: number; expanded: boolean }>
): Promise<any> {
  const mapInfosPath = getDataPath(projectPath, 'MapInfos.json');
  const mapInfos = await readJsonFile<any[]>(mapInfosPath);
  if (!mapInfos[mapId]) {
    throw new Error(`Map ${mapId} not found in MapInfos.json`);
  }
  const safeUpdates = validateUpdates(updates, {
    protectedKeys: ['id'],
    allowedKeys: ['name', 'parentId', 'order', 'expanded'],
  });

  if ('name' in safeUpdates) {
    if (typeof safeUpdates.name !== 'string' || safeUpdates.name.trim() === '') {
      throw new Error('Map name must be a non-empty string');
    }
  }
  if ('parentId' in safeUpdates) {
    const parentId = safeUpdates.parentId;
    if (!Number.isInteger(parentId) || (parentId as number) < 0) {
      throw new Error(`parentId must be a non-negative integer, got ${String(parentId)}`);
    }
    if (parentId === mapId) {
      throw new Error('A map cannot be its own parent');
    }
    if ((parentId as number) > 0 && !mapInfos[parentId as number]) {
      throw new Error(`Parent map ${parentId} not found in MapInfos.json`);
    }
  }
  if ('order' in safeUpdates) {
    if (!Number.isInteger(safeUpdates.order) || (safeUpdates.order as number) < 0) {
      throw new Error(`order must be a non-negative integer, got ${String(safeUpdates.order)}`);
    }
  }
  if ('expanded' in safeUpdates && typeof safeUpdates.expanded !== 'boolean') {
    throw new Error('expanded must be a boolean');
  }

  mapInfos[mapId] = { ...mapInfos[mapId], ...safeUpdates, id: mapId };
  await writeJsonFile(mapInfosPath, mapInfos);
  return mapInfos[mapId];
}

/**
 * Delete a map: removes MapXXX.json and clears its MapInfos.json slot.
 * Refuses to delete the map used as the game's starting map.
 */
export async function deleteMap(projectPath: string, mapId: number): Promise<boolean> {
  const mapInfosPath = getDataPath(projectPath, 'MapInfos.json');
  const mapInfos = await readJsonFile<any[]>(mapInfosPath);
  const mapPath = getMapPath(projectPath, mapId);
  let mapFileExists = true;
  try {
    await readJsonFile(mapPath);
  } catch (error) {
    if (error instanceof Error && /ENOENT/.test(error.message)) {
      mapFileExists = false;
    } else {
      throw error;
    }
  }
  if (!mapInfos[mapId] && !mapFileExists) return false;

  // Safety: don't orphan the start position
  const system = await readJsonFile<{ startMapId?: number }>(getDataPath(projectPath, 'System.json'));
  if (system.startMapId === mapId) {
    throw new Error(`Map ${mapId} is the game's starting map; change the starting position before deleting it`);
  }
  // Safety: don't delete a map that still has child maps in the editor tree
  const children = mapInfos.filter(info => info && info.parentId === mapId).map(info => info.id);
  if (children.length > 0) {
    throw new Error(`Map ${mapId} has child maps (${children.join(', ')}); reparent or delete them first`);
  }

  if (mapFileExists) {
    await unlink(mapPath);
  }
  if (mapInfos[mapId]) {
    mapInfos[mapId] = null;
    await writeJsonFile(mapInfosPath, mapInfos);
  }
  return true;
}

/**
 * Get map dimensions
 */
export async function getMapDimensions(
  projectPath: string,
  mapId: number
): Promise<{ width: number; height: number }> {
  const map = await getMap(projectPath, mapId);
  return {
    width: map.width,
    height: map.height
  };
}

/**
 * Set map tile at specific position
 */
export async function setMapTile(
  projectPath: string,
  mapId: number,
  x: number,
  y: number,
  layer: number,
  tileId: number
): Promise<void> {
  const map = await getMap(projectPath, mapId);

  if (x < 0 || x >= map.width || y < 0 || y >= map.height) {
    throw new Error(`Position (${x}, ${y}) is out of map bounds`);
  }
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    throw new Error(`Tile coordinates must be integers, got (${x}, ${y})`);
  }
  if (!Number.isInteger(layer) || layer < 0 || layer > 5) {
    throw new Error(`Layer ${layer} is invalid (expected an integer 0-5)`);
  }
  if (!Number.isInteger(tileId) || tileId < 0) {
    throw new Error(`tileId must be a non-negative integer, got ${tileId}`);
  }

  // RPG Maker MZ/MV stores tiles in a 1D array with 6 layers
  // Index = (layer * height + y) * width + x
  const index = (layer * map.height + y) * map.width + x;
  map.data[index] = tileId;

  const mapPath = getMapPath(projectPath, mapId);
  await writeJsonFile(mapPath, map);
}

export interface PaintOperation {
  type?: 'fill' | 'outline';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  layer: number;
  tileId: number;
}

/**
 * Batch paint tiles on a map. Reads map once, applies all operations, writes once.
 */
export async function paintMap(
  projectPath: string,
  mapId: number,
  operations: PaintOperation[]
): Promise<{ painted: number }> {
  const map = await getMap(projectPath, mapId);
  let painted = 0;

  for (const op of operations) {
    const { x1, y1, x2, y2, layer, tileId } = op;
    const isOutline = op.type === 'outline';

    if (!Number.isInteger(layer) || layer < 0 || layer > 5) {
      throw new Error(`Layer ${layer} is invalid (expected an integer 0-5)`);
    }
    if (![x1, y1, x2, y2].every(v => Number.isInteger(v))) {
      throw new Error(`Paint coordinates must be integers, got (${x1}, ${y1})-(${x2}, ${y2})`);
    }
    if (!Number.isInteger(tileId) || tileId < 0) {
      throw new Error(`tileId must be a non-negative integer, got ${tileId}`);
    }

    // Bounds check
    const cx1 = Math.max(0, Math.min(x1, x2));
    const cy1 = Math.max(0, Math.min(y1, y2));
    const cx2 = Math.min(map.width - 1, Math.max(x1, x2));
    const cy2 = Math.min(map.height - 1, Math.max(y1, y2));

    for (let y = cy1; y <= cy2; y++) {
      for (let x = cx1; x <= cx2; x++) {
        if (isOutline && x !== cx1 && x !== cx2 && y !== cy1 && y !== cy2) continue;
        const index = (layer * map.height + y) * map.width + x;
        map.data[index] = tileId;
        painted++;
      }
    }
  }

  const mapPath = getMapPath(projectPath, mapId);
  await writeJsonFile(mapPath, map);

  return { painted };
}
