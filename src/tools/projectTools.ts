import { readdir } from 'fs/promises';
import { readJsonFile, getDataPath, detectProject } from '../utils/fileHandler.js';

export interface ValidationIssue {
  level: 'error' | 'warning';
  file: string;
  message: string;
}

export interface ValidationReport {
  ok: boolean;
  project: { kind: string; dataDir: string } | null;
  summary: {
    maps: number;
    events: number;
    actors: number;
    skills: number;
    items: number;
    weapons: number;
    armors: number;
  };
  issues: ValidationIssue[];
}

const MAX_ISSUES_PER_CHECK = 10;

async function readOptionalJson<T>(projectPath: string, fileName: string, issues: ValidationIssue[]): Promise<T | null> {
  try {
    return await readJsonFile<T>(getDataPath(projectPath, fileName));
  } catch (error) {
    if (error instanceof Error && /ENOENT/.test(error.message)) {
      issues.push({ level: 'error', file: fileName, message: `File is missing: ${fileName}` });
      return null;
    }
    issues.push({
      level: 'error',
      file: fileName,
      message: `Invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
    });
    return null;
  }
}

function countNonNull(records: any[] | null): number {
  return Array.isArray(records) ? records.filter(Boolean).length : 0;
}

/**
 * Validate the structural integrity of an RPG Maker MZ/MV project.
 *
 * Read-only "health check" for projects edited through this MCP server: catches
 * index/id mismatches, truncated tile arrays, unterminated event command lists,
 * dangling references and an out-of-bounds starting position.
 */
export async function validateProject(projectPath: string): Promise<ValidationReport> {
  const issues: ValidationIssue[] = [];
  const project = await detectProject(projectPath);
  if (!project) {
    return {
      ok: false,
      project: null,
      summary: { maps: 0, events: 0, actors: 0, skills: 0, items: 0, weapons: 0, armors: 0 },
      issues: [{ level: 'error', file: '.', message: 'Not a valid RPG Maker MZ/MV project root' }],
    };
  }

  const actors = await readOptionalJson<any[]>(projectPath, 'Actors.json', issues);
  const classes = await readOptionalJson<any[]>(projectPath, 'Classes.json', issues);
  const skills = await readOptionalJson<any[]>(projectPath, 'Skills.json', issues);
  const items = await readOptionalJson<any[]>(projectPath, 'Items.json', issues);
  const weapons = await readOptionalJson<any[]>(projectPath, 'Weapons.json', issues);
  const armors = await readOptionalJson<any[]>(projectPath, 'Armors.json', issues);
  const states = await readOptionalJson<any[]>(projectPath, 'States.json', issues);
  const tilesets = await readOptionalJson<any[]>(projectPath, 'Tilesets.json', issues);
  const mapInfos = await readOptionalJson<any[]>(projectPath, 'MapInfos.json', issues);
  const system = await readOptionalJson<any>(projectPath, 'System.json', issues);

  // 1. data[i].id === i for every non-null record
  const idIndexed: Array<[string, any[] | null]> = [
    ['Actors.json', actors],
    ['Classes.json', classes],
    ['Skills.json', skills],
    ['Items.json', items],
    ['Weapons.json', weapons],
    ['Armors.json', armors],
    ['States.json', states],
    ['Tilesets.json', tilesets],
  ];
  for (const [file, records] of idIndexed) {
    if (!Array.isArray(records)) continue;
    let reported = 0;
    records.forEach((record, index) => {
      if (!record) return;
      if (record.id !== index) {
        if (reported++ < MAX_ISSUES_PER_CHECK) {
          issues.push({
            level: 'error',
            file,
            message: `Record at index ${index} has id ${record.id} (expected ${index})`,
          });
        }
      }
    });
    if (reported > MAX_ISSUES_PER_CHECK) {
      issues.push({ level: 'error', file, message: `...and ${reported - MAX_ISSUES_PER_CHECK} more id/index mismatches` });
    }
  }

  // 2. Actor class references
  if (Array.isArray(actors) && Array.isArray(classes)) {
    const classIds = new Set(classes.filter(Boolean).map(c => c.id));
    for (const actor of actors) {
      if (!actor) continue;
      if (!classIds.has(actor.classId)) {
        issues.push({
          level: 'error',
          file: 'Actors.json',
          message: `Actor ${actor.id} (${actor.name}) references missing classId ${actor.classId}`,
        });
      }
    }
  }

  // 3. Skill state / skill-type references
  if (Array.isArray(skills)) {
    const stateIds = Array.isArray(states) ? new Set(states.filter(Boolean).map(s => s.id)) : null;
    const skillTypeCount = Array.isArray(system?.skillTypes) ? system.skillTypes.length : null;
    for (const skill of skills) {
      if (!skill) continue;
      if (skillTypeCount !== null && (skill.stypeId < 0 || skill.stypeId >= skillTypeCount)) {
        issues.push({
          level: 'warning',
          file: 'Skills.json',
          message: `Skill ${skill.id} (${skill.name}) uses stypeId ${skill.stypeId}, but System.json defines ${skillTypeCount} skill type slot(s)`,
        });
      }
      if (stateIds && Array.isArray(skill.effects)) {
        for (const effect of skill.effects) {
          if (effect && (effect.code === 21 || effect.code === 22) && !stateIds.has(effect.dataId)) {
            issues.push({
              level: 'error',
              file: 'Skills.json',
              message: `Skill ${skill.id} (${skill.name}) references missing state ${effect.dataId}`,
            });
          }
        }
      }
    }
  }

  // 4. Maps: data length, events, commands, tileset references
  let dataFiles: string[] = [];
  try {
    dataFiles = await readdir(project.dataDir);
  } catch {
    issues.push({ level: 'error', file: 'data', message: `Cannot read data directory ${project.dataDir}` });
  }
  const mapFileIds = dataFiles
    .map(f => /^Map(\d+)\.json$/.exec(f))
    .filter((m): m is RegExpExecArray => m !== null)
    .map(m => parseInt(m[1], 10))
    .sort((a, b) => a - b);
  const mapFileSet = new Set(mapFileIds);
  const tilesetIds = Array.isArray(tilesets) ? new Set(tilesets.filter(Boolean).map(t => t.id)) : null;

  let eventCount = 0;
  const mapBounds = new Map<number, { width: number; height: number }>();
  for (const mapId of mapFileIds) {
    const file = `Map${String(mapId).padStart(3, '0')}.json`;
    let map: any;
    try {
      map = await readJsonFile<any>(getDataPath(projectPath, file));
    } catch (error) {
      issues.push({ level: 'error', file, message: `Invalid JSON: ${error instanceof Error ? error.message : String(error)}` });
      continue;
    }
    mapBounds.set(mapId, { width: map.width, height: map.height });

    const expectedLength = map.width * map.height * 6;
    if (!Array.isArray(map.data) || map.data.length !== expectedLength) {
      issues.push({
        level: 'error',
        file,
        message: `Tile data length is ${Array.isArray(map.data) ? map.data.length : 'missing'}, expected ${expectedLength} (${map.width}x${map.height}x6)`,
      });
    }
    if (tilesetIds && !tilesetIds.has(map.tilesetId)) {
      issues.push({
        level: 'warning',
        file,
        message: `Map references missing tilesetId ${map.tilesetId}`,
      });
    }

    if (!Array.isArray(map.events)) {
      issues.push({ level: 'error', file, message: 'events is not an array' });
      continue;
    }
    map.events.forEach((event: any, index: number) => {
      if (!event) return;
      eventCount++;
      const label = `event ${index} (${event.name ?? 'unnamed'})`;
      if (event.id !== index) {
        issues.push({ level: 'error', file, message: `${label} has id ${event.id} (expected ${index})` });
      }
      if (!Number.isInteger(event.x) || !Number.isInteger(event.y) ||
          event.x < 0 || event.x >= map.width || event.y < 0 || event.y >= map.height) {
        issues.push({
          level: 'error',
          file,
          message: `${label} position (${event.x}, ${event.y}) is outside map bounds ${map.width}x${map.height}`,
        });
      }
      if (!Array.isArray(event.pages) || event.pages.length === 0) {
        issues.push({ level: 'error', file, message: `${label} has no pages` });
        return;
      }
      event.pages.forEach((page: any, pageIndex: number) => {
        const list = page?.list;
        if (!Array.isArray(list) || list.length === 0) {
          issues.push({ level: 'error', file, message: `${label} page ${pageIndex} has no command list` });
          return;
        }
        const last = list[list.length - 1];
        if (!last || last.code !== 0) {
          issues.push({ level: 'error', file, message: `${label} page ${pageIndex} command list does not end with code 0` });
        }
        list.forEach((cmd: any, cmdIndex: number) => {
          if (!cmd || !Number.isInteger(cmd.code) || !Number.isInteger(cmd.indent) || !Array.isArray(cmd.parameters)) {
            issues.push({
              level: 'error',
              file,
              message: `${label} page ${pageIndex} command ${cmdIndex} is malformed (expected code/indent/parameters)`,
            });
          }
        });
      });
    });
  }

  // 5. MapInfos <-> MapXXX.json consistency
  if (Array.isArray(mapInfos)) {
    mapInfos.forEach((info: any, index: number) => {
      if (!info) return;
      if (info.id !== index) {
        issues.push({ level: 'error', file: 'MapInfos.json', message: `Entry at index ${index} has id ${info.id} (expected ${index})` });
      }
      if (!mapFileSet.has(index)) {
        issues.push({ level: 'error', file: 'MapInfos.json', message: `Map ${index} (${info.name}) has no Map${String(index).padStart(3, '0')}.json file` });
      }
      if (info.parentId !== 0 && !(info.parentId > 0 && mapInfos[info.parentId])) {
        issues.push({ level: 'warning', file: 'MapInfos.json', message: `Map ${index} references missing parent map ${info.parentId}` });
      }
    });
  }
  for (const mapId of mapFileIds) {
    if (Array.isArray(mapInfos) && !mapInfos[mapId]) {
      issues.push({
        level: 'warning',
        file: 'MapInfos.json',
        message: `Map${String(mapId).padStart(3, '0')}.json exists but map ${mapId} is not registered in MapInfos.json (it will not appear in the editor)`,
      });
    }
  }

  // 6. System: start position and party members
  if (system) {
    const startMap = system.startMapId;
    if (!Number.isInteger(startMap) || startMap < 1) {
      issues.push({ level: 'error', file: 'System.json', message: `startMapId is invalid (${startMap})` });
    } else if (!mapFileSet.has(startMap)) {
      issues.push({ level: 'error', file: 'System.json', message: `startMapId ${startMap} has no map file` });
    } else {
      const bounds = mapBounds.get(startMap);
      if (bounds && (system.startX < 0 || system.startX >= bounds.width || system.startY < 0 || system.startY >= bounds.height)) {
        issues.push({
          level: 'error',
          file: 'System.json',
          message: `Start position (${system.startX}, ${system.startY}) is outside map ${startMap} (${bounds.width}x${bounds.height})`,
        });
      }
    }
    if (Array.isArray(system.partyMembers) && Array.isArray(actors)) {
      const actorIds = new Set(actors.filter(Boolean).map(a => a.id));
      const missing = system.partyMembers.filter((id: number) => !actorIds.has(id));
      if (missing.length > 0) {
        issues.push({ level: 'error', file: 'System.json', message: `partyMembers references missing actor ID(s): ${missing.join(', ')}` });
      }
    }
  }

  return {
    ok: !issues.some(issue => issue.level === 'error'),
    project: { kind: project.kind, dataDir: project.dataDir },
    summary: {
      maps: mapFileIds.length,
      events: eventCount,
      actors: countNonNull(actors),
      skills: countNonNull(skills),
      items: countNonNull(items),
      weapons: countNonNull(weapons),
      armors: countNonNull(armors),
    },
    issues,
  };
}
