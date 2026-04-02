import { readJsonFile, writeJsonFile, getMapPath, getDataPath } from '../utils/fileHandler.js';
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';
import { MapData, MapEvent, EventCommand } from '../utils/types.js';

/**
 * Find the next available map ID by checking existing map files and MapInfos
 */
export async function getNextMapId(projectPath: string): Promise<number> {
  const dataDir = getDataPath(projectPath, '');
  const files = readdirSync(dataDir);
  const mapIds = files
    .filter(f => /^Map(\d{3})\.json$/.test(f) && f !== 'MapInfos.json')
    .map(f => parseInt(f.match(/^Map(\d{3})\.json$/)![1], 10));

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
  const width = options.width || 17;
  const height = options.height || 13;
  const tilesetId = options.tilesetId || 1;
  const displayName = options.displayName || '';
  const scrollType = options.scrollType || 0;
  const disableDashing = options.disableDashing || false;
  const encounterStep = options.encounterStep || 30;
  const note = options.note || '';
  const parentId = options.parentId !== undefined ? options.parentId : 0;
  const mapName = options.name || '';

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

  // Write the map file
  const mapPath = getMapPath(projectPath, mapId);
  await writeJsonFile(mapPath, map);

  // Update MapInfos.json to register the new map
  const mapInfosPath = getDataPath(projectPath, 'MapInfos.json');
  const mapInfos = await readJsonFile<any[]>(mapInfosPath);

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

/**
 * Get map data by ID
 */
export async function getMap(projectPath: string, mapId: number): Promise<MapData> {
  const mapPath = getMapPath(projectPath, mapId);
  return await readJsonFile<MapData>(mapPath);
}

/**
 * Get all map info
 */
export async function getMapInfos(projectPath: string): Promise<any[]> {
  const mapInfosPath = getDataPath(projectPath, 'MapInfos.json');
  return await readJsonFile<any[]>(mapInfosPath);
}

/**
 * Update map properties
 */
export async function updateMap(
  projectPath: string,
  mapId: number,
  updates: Partial<MapData>
): Promise<MapData> {
  const map = await getMap(projectPath, mapId);
  const updatedMap = { ...map, ...updates };

  const mapPath = getMapPath(projectPath, mapId);
  await writeJsonFile(mapPath, updatedMap);

  return updatedMap;
}

/**
 * Get events from a specific map
 */
export async function getMapEvents(projectPath: string, mapId: number): Promise<(MapEvent | null)[]> {
  const map = await getMap(projectPath, mapId);
  return map.events;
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

  map.events[eventId] = { ...map.events[eventId]!, ...updates };

  const mapPath = getMapPath(projectPath, mapId);
  await writeJsonFile(mapPath, map);

  return map.events[eventId]!;
}

/**
 * Create a new event on a map
 */
export async function createMapEvent(
  projectPath: string,
  mapId: number,
  eventData: Omit<MapEvent, 'id'>
): Promise<MapEvent> {
  const map = await getMap(projectPath, mapId);

  // Find the next available event ID
  const maxId = map.events.reduce((max, event, index) => {
    return event && index > max ? index : max;
  }, 0);

  const newEvent: MapEvent = {
    id: maxId + 1,
    ...eventData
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

  if (position !== undefined && position >= 0 && position < commandList.length - 1) {
    // Insert at specific position (before the end command)
    commandList.splice(position, 0, command);
  } else {
    // Add before the end command (code 0)
    commandList.splice(commandList.length - 1, 0, command);
  }

  const mapPath = getMapPath(projectPath, mapId);
  await writeJsonFile(mapPath, map);

  return event;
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

    // Bounds check
    const cx1 = Math.max(0, Math.min(x1, x2));
    const cy1 = Math.max(0, Math.min(y1, y2));
    const cx2 = Math.min(map.width - 1, Math.max(x1, x2));
    const cy2 = Math.min(map.height - 1, Math.max(y1, y2));

    if (layer < 0 || layer > 5) continue;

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
