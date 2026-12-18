import { readFile, writeFile, rename, unlink, readdir, access } from 'fs/promises';
import { existsSync } from 'fs';
import { join, extname } from 'path';

export type ProjectKind = 'mz' | 'mv';

export interface ProjectInfo {
  kind: ProjectKind;
  /** Absolute or relative path to the project root (the directory that contains the .rmmzproject / .rpgproject file) */
  root: string;
  /** Path to the directory that actually holds System.json, Actors.json, MapXXX.json, ... */
  dataDir: string;
}

/**
 * Data directory candidates, relative to the project root.
 * - RPG Maker MZ (and old MV betas): <root>/data
 * - RPG Maker MV (all release versions): <root>/www/data
 */
const DATA_DIR_CANDIDATES = ['data', join('www', 'data')];

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Read and parse a JSON file from RPG Maker MZ/MV project
 */
export async function readJsonFile<T>(filePath: string): Promise<T> {
  try {
    const content = await readFile(filePath, 'utf-8');
    return JSON.parse(content) as T;
  } catch (error) {
    throw new Error(`Failed to read JSON file ${filePath}: ${error}`);
  }
}

let tempFileCounter = 0;

/**
 * Write JSON data to a file with proper formatting.
 *
 * The write is atomic: data goes to a temp file in the same directory and is
 * then renamed over the target, so a crash or full disk can never leave a
 * half-written (unparseable) project JSON behind.
 */
export async function writeJsonFile(filePath: string, data: any): Promise<void> {
  const jsonString = JSON.stringify(data, null, 2);
  const tempPath = `${filePath}.${process.pid}.${++tempFileCounter}.tmp`;
  try {
    await writeFile(tempPath, jsonString, 'utf-8');
    await rename(tempPath, filePath);
  } catch (error) {
    await unlink(tempPath).catch(() => {});
    throw new Error(`Failed to write JSON file ${filePath}: ${error}`);
  }
}

/**
 * List all files in a directory with a specific extension
 */
export async function listFiles(dirPath: string, extension: string): Promise<string[]> {
  try {
    const files = await readdir(dirPath);
    return files.filter(file => extname(file) === extension);
  } catch (error) {
    throw new Error(`Failed to list files in ${dirPath}: ${error}`);
  }
}

/**
 * Resolve the data directory of a project (async).
 * Returns null when no candidate directory contains System.json.
 */
export async function resolveDataDir(projectPath: string): Promise<string | null> {
  for (const candidate of DATA_DIR_CANDIDATES) {
    const dir = join(projectPath, candidate);
    if (await fileExists(join(dir, 'System.json'))) {
      return dir;
    }
  }
  return null;
}

/**
 * Resolve the data directory of a project (sync, used by the path helpers below).
 * Falls back to <root>/data when nothing matches, so error messages stay meaningful.
 */
export function resolveDataDirSync(projectPath: string): string {
  for (const candidate of DATA_DIR_CANDIDATES) {
    const dir = join(projectPath, candidate);
    if (existsSync(join(dir, 'System.json'))) {
      return dir;
    }
  }
  return join(projectPath, 'data');
}

/**
 * Get the full path to a data file in RPG Maker MZ/MV project.
 * Works for both MZ (<root>/data) and MV (<root>/www/data).
 */
export function getDataPath(projectPath: string, fileName: string): string {
  return join(resolveDataDirSync(projectPath), fileName);
}

/**
 * Get the full path to a map file in RPG Maker MZ/MV project
 */
export function getMapPath(projectPath: string, mapId: number): string {
  const fileName = `Map${String(mapId).padStart(3, '0')}.json`;
  return getDataPath(projectPath, fileName);
}

/**
 * Detect whether the given path is an RPG Maker MZ or MV project root and
 * locate its data directory. Returns null when it is not a valid project.
 */
export async function detectProject(projectPath: string): Promise<ProjectInfo | null> {
  if (!projectPath) return null;

  const hasMZ = await fileExists(join(projectPath, 'game.rmmzproject'));
  const hasMV = await fileExists(join(projectPath, 'Game.rpgproject'));
  if (!hasMZ && !hasMV) return null;

  const dataDir = await resolveDataDir(projectPath);
  if (!dataDir) return null;

  return {
    kind: hasMZ ? 'mz' : 'mv',
    root: projectPath,
    dataDir,
  };
}

/**
 * Human readable explanation of why a project path is rejected.
 * Returns null when the project is valid.
 */
export async function describeProjectProblem(projectPath: string): Promise<string | null> {
  if (!projectPath) {
    return 'RPGMAKER_PROJECT_PATH environment variable is not set';
  }

  const hasMZ = await fileExists(join(projectPath, 'game.rmmzproject'));
  const hasMV = await fileExists(join(projectPath, 'Game.rpgproject'));
  if (!hasMZ && !hasMV) {
    return `Not an RPG Maker project root: ${projectPath} (expected game.rmmzproject for MZ or Game.rpgproject for MV). ` +
      'Point RPGMAKER_PROJECT_PATH at the project folder, not at its data or www subfolder.';
  }

  const dataDir = await resolveDataDir(projectPath);
  if (!dataDir) {
    return `No System.json found under ${join(projectPath, 'data')} (MZ) or ${join(projectPath, 'www', 'data')} (MV). ` +
      'Make sure the project has been saved at least once in the RPG Maker editor.';
  }

  return null;
}

/**
 * Validate RPG Maker MZ/MV project path
 */
export async function validateProjectPath(projectPath: string): Promise<boolean> {
  try {
    return (await detectProject(projectPath)) !== null;
  } catch {
    return false;
  }
}
