import { readJsonFile, writeJsonFile, getDataPath } from '../utils/fileHandler.js';
import { validateUpdates } from '../utils/validate.js';
import { Actor } from '../utils/types.js';

/** Fields that update_actor is allowed to change (id is never updatable). */
export const ACTOR_UPDATE_KEYS = ['name', 'nickname', 'profile', 'classId', 'initialLevel', 'maxLevel', 'characterName', 'characterIndex', 'faceName', 'faceIndex', 'battlerName', 'traits', 'equips', 'note'] as const;

/**
 * Get all actors from the project
 */
export async function getActors(projectPath: string): Promise<Actor[]> {
  const actorsPath = getDataPath(projectPath, 'Actors.json');
  return await readJsonFile<Actor[]>(actorsPath);
}

/**
 * Get a specific actor by ID
 */
export async function getActor(projectPath: string, actorId: number): Promise<Actor | null> {
  const actors = await getActors(projectPath);
  return actors.find(actor => actor && actor.id === actorId) || null;
}

/**
 * Update an actor's data
 */
export async function updateActor(
  projectPath: string,
  actorId: number,
  updates: Partial<Actor>
): Promise<Actor> {
  const safeUpdates = validateUpdates(updates, { protectedKeys: ['id'], allowedKeys: ACTOR_UPDATE_KEYS, allowUnknown: true });

  const actors = await getActors(projectPath);
  const actorIndex = actors.findIndex(actor => actor && actor.id === actorId);

  if (actorIndex === -1) {
    throw new Error(`Actor with ID ${actorId} not found`);
  }

  actors[actorIndex] = { ...actors[actorIndex], ...safeUpdates, id: actorId };

  const actorsPath = getDataPath(projectPath, 'Actors.json');
  await writeJsonFile(actorsPath, actors);

  return actors[actorIndex];
}

/**
 * Default field values for a newly created actor, mirroring what the RPG Maker
 * editor writes when you create a blank actor. Without these the editor fails
 * to open the actor / crashes on missing fields.
 */
const DEFAULT_ACTOR: Omit<Actor, 'id' | 'name'> = {
  nickname: '',
  profile: '',
  classId: 1,
  initialLevel: 1,
  maxLevel: 99,
  characterName: '',
  characterIndex: 0,
  faceName: '',
  faceIndex: 0,
  battlerName: '',
  traits: [],
  equips: [],
  note: ''
};

/**
 * Create a new actor
 */
export async function createActor(
  projectPath: string,
  actorData: Partial<Omit<Actor, 'name'>> & Pick<Actor, 'name'>
): Promise<Actor> {
  const actors = await getActors(projectPath);

  // Find the next available ID
  const maxId = actors.reduce((max, actor) => {
    return actor && actor.id > max ? actor.id : max;
  }, 0);

  // Spread first so the auto-generated ID cannot be overridden by caller data
  const newId = maxId + 1;
  const newActor: Actor = {
    ...DEFAULT_ACTOR,
    ...actorData,
    id: newId
  };

  // RPG Maker indexes Actors.json by actor id, so place it at index newId
  // (padding with null when the array is shorter than the id).
  while (actors.length <= newId) {
    actors.push(null as any);
  }
  actors[newId] = newActor;

  const actorsPath = getDataPath(projectPath, 'Actors.json');
  await writeJsonFile(actorsPath, actors);

  return newActor;
}

/**
 * Delete an actor
 */
export async function deleteActor(projectPath: string, actorId: number): Promise<boolean> {
  const actors = await getActors(projectPath);
  const actorIndex = actors.findIndex(actor => actor && actor.id === actorId);

  if (actorIndex === -1) {
    return false;
  }

  actors[actorIndex] = null as any;

  const actorsPath = getDataPath(projectPath, 'Actors.json');
  await writeJsonFile(actorsPath, actors);

  return true;
}

/**
 * Search actors by name
 */
export async function searchActors(projectPath: string, searchTerm: string): Promise<Actor[]> {
  const actors = await getActors(projectPath);
  const lowerSearchTerm = searchTerm.toLowerCase();

  return actors.filter(actor =>
    actor && (
      (actor.name ?? '').toLowerCase().includes(lowerSearchTerm) ||
      (actor.nickname ?? '').toLowerCase().includes(lowerSearchTerm)
    )
  );
}
