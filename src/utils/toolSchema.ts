/**
 * Lightweight JSON Schema validator for MCP tool arguments.
 *
 * The @modelcontextprotocol/sdk server does not validate incoming arguments
 * against the advertised inputSchema; clients/LLMs can send numbers as strings
 * or omit required fields. This validates the subset of JSON Schema used by
 * this server's tool definitions (type, required, properties, items, enum,
 * additionalProperties: false) and throws an actionable error on mismatch.
 */

type Schema = {
  type?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  enum?: unknown[];
  additionalProperties?: boolean;
  description?: string;
};

function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  return typeof value;
}

function matchesType(value: unknown, type: string): boolean {
  const actual = typeOf(value);
  if (type === 'number') return actual === 'number' || actual === 'integer';
  if (type === 'integer') return actual === 'integer';
  return actual === type;
}

function validateValue(value: unknown, schema: Schema, path: string): void {
  if (schema.type !== undefined) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!allowed.some(t => matchesType(value, t))) {
      throw new Error(
        `Invalid argument "${path}": expected ${allowed.join(' or ')}, got ${typeOf(value)}` +
          (typeof value === 'string' ? ` ("${value}")` : '')
      );
    }
  }

  if (schema.enum && !schema.enum.includes(value)) {
    throw new Error(
      `Invalid argument "${path}": must be one of ${schema.enum.map(v => JSON.stringify(v)).join(', ')}`
    );
  }

  if (typeOf(value) === 'object') {
    const obj = value as Record<string, unknown>;
    for (const key of schema.required ?? []) {
      if (!(key in obj) || obj[key] === undefined || obj[key] === null) {
        throw new Error(`Missing required argument "${path === '' ? key : `${path}.${key}`}"`);
      }
    }
    const props = schema.properties ?? {};
    for (const [key, child] of Object.entries(obj)) {
      if (child === undefined) continue;
      const propSchema = props[key];
      if (propSchema) {
        validateValue(child, propSchema, path === '' ? key : `${path}.${key}`);
      } else if (schema.additionalProperties === false) {
        throw new Error(
          `Unknown argument "${path === '' ? key : `${path}.${key}`}" (allowed: ${Object.keys(props).join(', ') || 'none'})`
        );
      }
    }
  }

  if (typeOf(value) === 'array' && schema.items) {
    (value as unknown[]).forEach((item, index) => {
      validateValue(item, schema.items as Schema, `${path}[${index}]`);
    });
  }
}

export function validateToolArguments(schema: Schema | undefined, args: unknown): void {
  if (!schema) return;
  validateValue(args ?? {}, schema, '');
}
