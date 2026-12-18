/**
 * Runtime argument validation helpers for MCP tool calls.
 *
 * JSON Schema in tool definitions is advisory only: MCP clients are not
 * required to validate arguments before calling a tool, and LLMs routinely
 * pass numbers as strings or omit required fields. These helpers turn those
 * mistakes into clear errors instead of silently corrupting project data.
 */

export class ToolArgumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolArgumentError';
  }
}

export function requireNumber(value: unknown, name: string, options: { integer?: boolean; min?: number } = {}): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ToolArgumentError(`${name} must be a number, got ${describe(value)}`);
  }
  if (options.integer && !Number.isInteger(value)) {
    throw new ToolArgumentError(`${name} must be an integer, got ${value}`);
  }
  if (options.min !== undefined && value < options.min) {
    throw new ToolArgumentError(`${name} must be >= ${options.min}, got ${value}`);
  }
  return value;
}

export function requireString(value: unknown, name: string): string {
  if (typeof value !== 'string') {
    throw new ToolArgumentError(`${name} must be a string, got ${describe(value)}`);
  }
  return value;
}

export function requireObject(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ToolArgumentError(`${name} must be an object, got ${describe(value)}`);
  }
  return value as Record<string, unknown>;
}

/**
 * Validate an `updates` object for an update_* tool.
 *
 * - must be a plain object
 * - must not be empty (a no-op update is almost always a model mistake)
 * - must not contain the given protected keys (usually `id`)
 * - unknown keys are rejected unless `allowUnknown` is set, so typos like
 *   `nmae` or fields that do not exist on the data structure fail loudly
 */
export function validateUpdates(
  value: unknown,
  options: { protectedKeys?: string[]; allowedKeys?: Iterable<string>; allowUnknown?: boolean; name?: string } = {}
): Record<string, unknown> {
  const name = options.name ?? 'updates';
  const updates = requireObject(value, name);
  const keys = Object.keys(updates);
  if (keys.length === 0) {
    throw new ToolArgumentError(`${name} must contain at least one property to update`);
  }
  for (const key of options.protectedKeys ?? []) {
    if (key in updates) {
      throw new ToolArgumentError(`${name} cannot change "${key}"`);
    }
  }
  if (options.allowedKeys && !options.allowUnknown) {
    const allowed = new Set(options.allowedKeys);
    const unknown = keys.filter(k => !allowed.has(k));
    if (unknown.length > 0) {
      throw new ToolArgumentError(`${name} contains unknown field(s): ${unknown.join(', ')}`);
    }
  }
  return updates;
}

function describe(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return `string "${value}"`;
  return typeof value;
}
