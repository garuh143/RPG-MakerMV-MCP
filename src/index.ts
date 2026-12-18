#!/usr/bin/env node

import { createRequire } from 'module';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from '@modelcontextprotocol/sdk/types.js';

import { describeProjectProblem, detectProject } from './utils/fileHandler.js';
import { validateToolArguments } from './utils/toolSchema.js';
import * as actorTools from './tools/actorTools.js';
import * as itemTools from './tools/itemTools.js';
import * as mapTools from './tools/mapTools.js';
import * as systemTools from './tools/systemTools.js';
import * as skillTools from './tools/skillTools.js';
import * as projectTools from './tools/projectTools.js';

/**
 * RPG Maker MZ/MV MCP Server
 *
 * A high-quality Model Context Protocol server for RPG Maker MZ & MV integration.
 * Provides comprehensive tools for managing game data, maps, events, and system settings.
 */

// Global project path - should be set via environment variable
const PROJECT_PATH = process.env.RPGMAKER_PROJECT_PATH || '';

// Read the version from package.json so it is declared in one place only.
const require = createRequire(import.meta.url);
let SERVER_VERSION = '1.0.0';
try {
  SERVER_VERSION = require('../package.json').version || SERVER_VERSION;
} catch {
  // package.json unavailable (e.g. bundled) - keep the fallback
}

class RPGMakerServer {
  private server: Server;
  private projectPath: string;
  /** Serialize tool calls so concurrent read-modify-write calls cannot race. */
  private callQueue: Promise<unknown> = Promise.resolve();

  constructor() {
    this.server = new Server(
      {
        name: 'rpgmaker-mz-mv-server',
        version: SERVER_VERSION,
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.projectPath = PROJECT_PATH;
    this.setupHandlers();
    this.setupErrorHandling();
  }

  private setupErrorHandling(): void {
    this.server.onerror = (error) => {
      console.error('[MCP Error]', error);
    };

    const closeAndExit = async () => {
      try {
        await this.server.close();
      } catch (error) {
        console.error('[MCP Error] failed to close server:', error);
      }
      process.exit(0);
    };
    process.on('SIGINT', closeAndExit);
    process.on('SIGTERM', closeAndExit);
  }

  private setupHandlers(): void {
    // List available tools
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      return {
        tools: this.getToolDefinitions(),
      };
    });

    // Handle tool execution
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      try {
        const problem = await describeProjectProblem(this.projectPath);
        if (problem) {
          throw new Error(problem);
        }

        const toolName = request.params.name;
        const args = request.params.arguments || {};

        // Validate arguments against the advertised inputSchema before touching
        // any file, so bad input (e.g. actorId: "1") fails loudly up front.
        const tool = this.getToolDefinitions().find(t => t.name === toolName);
        if (!tool) {
          throw new Error(`Unknown tool: ${toolName}`);
        }
        try {
          validateToolArguments(tool.inputSchema as any, args);
        } catch (validationError) {
          const message = validationError instanceof Error ? validationError.message : String(validationError);
          return {
            isError: true,
            content: [{ type: 'text', text: `Invalid arguments for ${toolName}: ${message}` }],
          };
        }

        return await this.handleToolCall(toolName, args);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Error: ${errorMessage}`,
            },
          ],
        };
      }
    });
  }

  private getToolDefinitions(): Tool[] {
    const tools: Tool[] = [
      // Actor Tools
      {
        name: 'get_actors',
        description: 'Get all actors from the RPG Maker MZ/MV project',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'get_actor',
        description: 'Get a specific actor by ID',
        inputSchema: {
          type: 'object',
          properties: {
            actorId: {
              type: 'number',
              description: 'The ID of the actor to retrieve',
            },
          },
          required: ['actorId'],
        },
      },
      {
        name: 'update_actor',
        description: 'Update an actor\'s properties',
        inputSchema: {
          type: 'object',
          properties: {
            actorId: {
              type: 'number',
              description: 'The ID of the actor to update',
            },
            updates: {
              type: 'object',
              description: 'Object containing properties to update',
            },
          },
          required: ['actorId', 'updates'],
        },
      },
      {
        name: 'create_actor',
        description: 'Create a new actor',
        inputSchema: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            nickname: { type: 'string' },
            profile: { type: 'string' },
            classId: { type: 'number' },
            initialLevel: { type: 'number' },
            maxLevel: { type: 'number' },
            characterName: { type: 'string' },
            characterIndex: { type: 'number' },
            faceName: { type: 'string' },
            faceIndex: { type: 'number' },
            battlerName: { type: 'string' },
            traits: { type: 'array' },
            equips: { type: 'array' },
            note: { type: 'string' },
          },
          required: ['name'],
        },
      },
      {
        name: 'delete_actor',
        description: 'Delete an actor by ID. Sets the Actors.json slot to null (RPG Maker convention); the ID is not reused.',
        inputSchema: {
          type: 'object',
          properties: {
            actorId: { type: 'number', description: 'The ID of the actor to delete' },
          },
          required: ['actorId'],
        },
      },
      {
        name: 'search_actors',
        description: 'Search actors by name or nickname',
        inputSchema: {
          type: 'object',
          properties: {
            searchTerm: {
              type: 'string',
              description: 'The search term to find actors',
            },
          },
          required: ['searchTerm'],
        },
      },

      // Item Tools
      {
        name: 'get_items',
        description: 'Get all items from the project',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'get_weapons',
        description: 'Get all weapons from the project',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'get_armors',
        description: 'Get all armors from the project',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'get_skills',
        description: 'Get all skills from the project',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'get_skill',
        description: 'Get a specific skill by ID',
        inputSchema: {
          type: 'object',
          properties: {
            skillId: { type: 'number', description: 'The ID of the skill to retrieve' },
          },
          required: ['skillId'],
        },
      },
      {
        name: 'create_skill',
        description: 'Create a new skill with custom properties',
        inputSchema: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Skill name' },
            description: { type: 'string', description: 'Skill description' },
            iconIndex: { type: 'number', description: 'Icon index (0-1000+)' },
            mpCost: { type: 'number', description: 'MP cost' },
            tpCost: { type: 'number', description: 'TP cost' },
            scope: { type: 'number', description: 'Target scope (1=enemy single, 2=enemy all, 7=ally all, etc.)' },
            damage: {
              type: 'object',
              description: 'Damage configuration',
              properties: {
                type: { type: 'number', description: 'Damage type (0=none, 1=HP damage, 3=HP recover, etc.)' },
                elementId: { type: 'number', description: 'Element ID (0=none, 2=fire, 3=ice, etc.)' },
                formula: { type: 'string', description: 'Damage formula (e.g., "a.mat * 4 - b.mdf * 2")' },
              },
            },
            effects: {
              type: 'array',
              description: 'Skill effects (buffs, debuffs, states, etc.)',
            },
            animationId: { type: 'number', description: 'Animation ID' },
            message1: { type: 'string', description: 'Battle message' },
            stypeId: { type: 'number', description: 'Skill type (1=magic, 2=special, etc.)' },
          },
          required: ['name'],
        },
      },
      {
        name: 'create_damage_skill',
        description: 'Create a damage-dealing skill (simplified)',
        inputSchema: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Skill name' },
            damageFormula: { type: 'string', description: 'Damage formula (e.g., "a.mat * 4")' },
            mpCost: { type: 'number', description: 'MP cost' },
            scope: { type: 'number', description: 'Target scope (1=enemy single, 2=enemy all)' },
            elementId: { type: 'number', description: 'Element ID (0=none, 2=fire, 3=ice, 4=thunder, etc.)' },
            description: { type: 'string', description: 'Skill description' },
          },
          required: ['name', 'damageFormula', 'mpCost', 'scope'],
        },
      },
      {
        name: 'create_healing_skill',
        description: 'Create a healing skill (simplified)',
        inputSchema: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Skill name' },
            healFormula: { type: 'string', description: 'Heal formula (e.g., "a.mat * 3 + 100")' },
            mpCost: { type: 'number', description: 'MP cost' },
            scope: { type: 'number', description: 'Target scope (7=ally all, 11=user)' },
            description: { type: 'string', description: 'Skill description' },
          },
          required: ['name', 'healFormula', 'mpCost', 'scope'],
        },
      },
      {
        name: 'create_buff_skill',
        description: 'Create a buff skill (simplified)',
        inputSchema: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Skill name' },
            buffType: { type: 'number', description: 'Buff type (2=ATK, 3=DEF, 4=MAT, 5=MDF, 6=AGI)' },
            turns: { type: 'number', description: 'Number of turns the buff lasts' },
            mpCost: { type: 'number', description: 'MP cost' },
            scope: { type: 'number', description: 'Target scope (7=ally all, 11=user)' },
            description: { type: 'string', description: 'Skill description' },
          },
          required: ['name', 'buffType', 'turns', 'mpCost', 'scope'],
        },
      },
      {
        name: 'create_debuff_skill',
        description: 'Create a debuff skill (simplified)',
        inputSchema: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Skill name' },
            debuffType: { type: 'number', description: 'Debuff type (2=ATK, 3=DEF, 4=MAT, 5=MDF, 6=AGI)' },
            turns: { type: 'number', description: 'Number of turns the debuff lasts' },
            mpCost: { type: 'number', description: 'MP cost' },
            scope: { type: 'number', description: 'Target scope (1=enemy single, 2=enemy all)' },
            description: { type: 'string', description: 'Skill description' },
          },
          required: ['name', 'debuffType', 'turns', 'mpCost', 'scope'],
        },
      },
      {
        name: 'create_state_skill',
        description: 'Create a state-inflicting skill (poison, sleep, etc.)',
        inputSchema: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Skill name' },
            stateId: { type: 'number', description: 'State ID (4=poison, 5=blind, 6=silence, 8=confusion, etc.)' },
            chance: { type: 'number', description: 'Success chance in percent (0-100), e.g. 50 for a 50% chance' },
            mpCost: { type: 'number', description: 'MP cost' },
            scope: { type: 'number', description: 'Target scope (1=enemy single, 2=enemy all)' },
            description: { type: 'string', description: 'Skill description' },
          },
          required: ['name', 'stateId', 'chance', 'mpCost', 'scope'],
        },
      },
      {
        name: 'update_skill',
        description: 'Update a skill\'s properties',
        inputSchema: {
          type: 'object',
          properties: {
            skillId: { type: 'number', description: 'The skill ID to update' },
            updates: { type: 'object', description: 'Properties to update' },
          },
          required: ['skillId', 'updates'],
        },
      },
      {
        name: 'delete_skill',
        description: 'Delete a skill by ID. Sets the Skills.json slot to null; core skills 1 (Attack) and 2 (Guard) cannot be deleted.',
        inputSchema: {
          type: 'object',
          properties: {
            skillId: { type: 'number', description: 'The ID of the skill to delete' },
          },
          required: ['skillId'],
        },
      },
      {
        name: 'search_skills',
        description: 'Search skills by name or description',
        inputSchema: {
          type: 'object',
          properties: {
            searchTerm: { type: 'string', description: 'Search term' },
          },
          required: ['searchTerm'],
        },
      },
      {
        name: 'update_item',
        description: 'Update an item\'s properties',
        inputSchema: {
          type: 'object',
          properties: {
            itemId: { type: 'number' },
            updates: { type: 'object' },
          },
          required: ['itemId', 'updates'],
        },
      },
      {
        name: 'create_item',
        description: 'Create a new item in Items.json. The ID is assigned automatically (max existing ID + 1); editor default fields are filled in.',
        inputSchema: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Item name' },
            description: { type: 'string', description: 'Item description' },
            iconIndex: { type: 'number', description: 'Icon index' },
            itypeId: { type: 'number', description: 'Item type ID (1=regular item, 2=key item, ...)' },
            price: { type: 'number', description: 'Price in gold (0 = not sold in shops)' },
            consumable: { type: 'boolean', description: 'Whether the item is consumed on use (default: true)' },
            effects: { type: 'array', description: 'Item effects (e.g. [{ code: 11, dataId: 0, value1: 500, value2: 0 }] for HP recovery)' },
            traits: { type: 'array', description: 'Traits array' },
            note: { type: 'string', description: 'Note field' },
          },
          required: ['name'],
        },
      },
      {
        name: 'update_weapon',
        description: 'Update a weapon\'s properties',
        inputSchema: {
          type: 'object',
          properties: {
            weaponId: { type: 'number', description: 'The ID of the weapon to update' },
            updates: { type: 'object', description: 'Properties to update (name, description, iconIndex, wtypeId, price, params, traits, etypeId, animationId, note)' },
          },
          required: ['weaponId', 'updates'],
        },
      },
      {
        name: 'update_armor',
        description: 'Update an armor\'s properties',
        inputSchema: {
          type: 'object',
          properties: {
            armorId: { type: 'number', description: 'The ID of the armor to update' },
            updates: { type: 'object', description: 'Properties to update (name, description, iconIndex, atypeId, price, params, traits, etypeId, note)' },
          },
          required: ['armorId', 'updates'],
        },
      },
      {
        name: 'create_weapon',
        description: 'Create a new weapon in Weapons.json. The ID is assigned automatically (max existing ID + 1); editor default fields are filled in.',
        inputSchema: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Weapon name' },
            description: { type: 'string', description: 'Weapon description' },
            iconIndex: { type: 'number', description: 'Icon index' },
            wtypeId: { type: 'number', description: 'Weapon type ID (default: 1)' },
            price: { type: 'number', description: 'Price in gold' },
            params: { type: 'array', description: 'Parameter modifiers [mhp, mmp, atk, def, mat, mdf, agi, luk]' },
            traits: { type: 'array', description: 'Traits array' },
            etypeId: { type: 'number', description: 'Equipment type ID (default: 1)' },
            animationId: { type: 'number', description: 'Attack animation ID (default: 1)' },
            note: { type: 'string', description: 'Note field' },
          },
          required: ['name'],
        },
      },
      {
        name: 'create_armor',
        description: 'Create a new armor in Armors.json. The ID is assigned automatically (max existing ID + 1); editor default fields are filled in.',
        inputSchema: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Armor name' },
            description: { type: 'string', description: 'Armor description' },
            iconIndex: { type: 'number', description: 'Icon index' },
            atypeId: { type: 'number', description: 'Armor type ID (default: 1)' },
            price: { type: 'number', description: 'Price in gold' },
            params: { type: 'array', description: 'Parameter modifiers [mhp, mmp, atk, def, mat, mdf, agi, luk]' },
            traits: { type: 'array', description: 'Traits array' },
            etypeId: { type: 'number', description: 'Equipment type ID (default: 1)' },
            note: { type: 'string', description: 'Note field' },
          },
          required: ['name'],
        },
      },
      {
        name: 'search_items',
        description: 'Search items by name or description',
        inputSchema: {
          type: 'object',
          properties: {
            searchTerm: { type: 'string' },
          },
          required: ['searchTerm'],
        },
      },

      // Map Tools
      {
        name: 'get_map',
        description: 'Get map data by ID. Pass compact=true to omit the large 1D tile array and return a small summary instead (recommended when you only need metadata/properties).',
        inputSchema: {
          type: 'object',
          properties: {
            mapId: {
              type: 'number',
              description: 'The ID of the map to retrieve',
            },
            compact: {
              type: 'boolean',
              description: 'When true, omit the tiles data array and return dataSummary/eventsSummary instead (default: false)',
            },
            includeEvents: {
              type: 'boolean',
              description: 'With compact=true, keep full events instead of the one-line eventsSummary',
            },
          },
          required: ['mapId'],
        },
      },
      {
        name: 'get_map_infos',
        description: 'Get information about all maps',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'get_map_events',
        description: 'Get all events from a specific map',
        inputSchema: {
          type: 'object',
          properties: {
            mapId: { type: 'number' },
            compact: { type: 'boolean', description: 'Return one-line event summaries instead of full event pages' },
          },
          required: ['mapId'],
        },
      },
      {
        name: 'get_map_event',
        description: 'Get a specific event from a map',
        inputSchema: {
          type: 'object',
          properties: {
            mapId: { type: 'number' },
            eventId: { type: 'number' },
          },
          required: ['mapId', 'eventId'],
        },
      },
      {
        name: 'update_map_event',
        description: 'Update a map event\'s properties',
        inputSchema: {
          type: 'object',
          properties: {
            mapId: { type: 'number' },
            eventId: { type: 'number' },
            updates: { type: 'object' },
          },
          required: ['mapId', 'eventId', 'updates'],
        },
      },
      {
        name: 'create_map_event',
        description: 'Create a new event on a map. pages is optional; if omitted a single default event page (with an empty, properly terminated command list) is generated.',
        inputSchema: {
          type: 'object',
          properties: {
            mapId: { type: 'number' },
            name: { type: 'string' },
            x: { type: 'number' },
            y: { type: 'number' },
            note: { type: 'string' },
            pages: { type: 'array' },
          },
          required: ['mapId', 'name', 'x', 'y'],
        },
      },
      {
        name: 'search_map_events',
        description: 'Search events on a map by name',
        inputSchema: {
          type: 'object',
          properties: {
            mapId: { type: 'number' },
            searchTerm: { type: 'string' },
          },
          required: ['mapId', 'searchTerm'],
        },
      },
      {
        name: 'add_event_command',
        description: 'Add a command to an event page',
        inputSchema: {
          type: 'object',
          properties: {
            mapId: { type: 'number' },
            eventId: { type: 'number' },
            pageIndex: { type: 'number' },
            command: {
              type: 'object',
              properties: {
                code: { type: 'number', description: 'Event command code (e.g. 101=Show Text). code 0 is reserved for the end marker.' },
                indent: { type: 'number', description: 'Indentation level (0-based)' },
                parameters: { type: 'array', description: 'Command parameters array' },
              },
              required: ['code', 'indent', 'parameters'],
              additionalProperties: false,
            },
            position: { type: 'number' },
          },
          required: ['mapId', 'eventId', 'pageIndex', 'command'],
        },
      },
      {
        name: 'create_map',
        description: 'Create a new map with specified dimensions and properties. Returns the new map ID and map data.',
        inputSchema: {
          type: 'object',
          properties: {
            name: {
              type: 'string',
              description: 'Map name as shown in the editor (e.g. "Fantasy City"). Defaults to "MAP{NNN}"',
            },
            width: {
              type: 'number',
              description: 'Map width in tiles (default: 17)',
            },
            height: {
              type: 'number',
              description: 'Map height in tiles (default: 13)',
            },
            displayName: {
              type: 'string',
              description: 'Display name shown to the player when entering the map',
            },
            tilesetId: {
              type: 'number',
              description: 'Tileset ID to use. 1=Overworld, 2=Outside, 3=Inside, 4=Dungeon, 5=SF Outside, 6=SF Inside (default: 1)',
            },
            scrollType: {
              type: 'number',
              description: 'Scroll type: 0=No Loop, 1=Loop Vertically, 2=Loop Horizontally, 3=Loop Both (default: 0)',
            },
            disableDashing: {
              type: 'boolean',
              description: 'Whether to disable dashing on this map (default: false)',
            },
            encounterStep: {
              type: 'number',
              description: 'Steps between random encounters, 0 to disable (default: 30)',
            },
            note: {
              type: 'string',
              description: 'Note field for plugin metadata or comments',
            },
            parentId: {
              type: 'number',
              description: 'Parent map ID in the editor hierarchy. 0 = root level (default: 0)',
            },
          },
        },
      },
      {
        name: 'paint_map',
        description: 'Paint tiles on a map using batch operations (fill rectangles or draw outlines). Efficient for creating terrain, roads, walls, and decorations in one call. Reads/writes map data only once regardless of operation count.',
        inputSchema: {
          type: 'object',
          properties: {
            mapId: {
              type: 'number',
              description: 'The ID of the map to paint',
            },
            operations: {
              type: 'array',
              description: 'Array of paint operations. Each paints a rectangular area.',
              items: {
                type: 'object',
                properties: {
                  type: {
                    type: 'string',
                    enum: ['fill', 'outline'],
                    description: '"fill" paints all tiles in the rectangle. "outline" paints only border tiles.',
                  },
                  x1: { type: 'number', description: 'Left edge (0-based)' },
                  y1: { type: 'number', description: 'Top edge (0-based)' },
                  x2: { type: 'number', description: 'Right edge (0-based, inclusive)' },
                  y2: { type: 'number', description: 'Bottom edge (0-based, inclusive)' },
                  layer: { type: 'number', description: 'Tile layer (0-5). 0-1: ground, 2-3: upper decorations, 4: shadow, 5: region' },
                  tileId: { type: 'number', description: 'Tile ID. A2 grass=192, dirt=240, stone=288. B-page starts at 1536. C-page starts at 2048. Use 0 to clear a tile.' },
                },
                required: ['type', 'x1', 'y1', 'x2', 'y2', 'layer', 'tileId'],
              },
            },
          },
          required: ['mapId', 'operations'],
        },
      },
      {
        name: 'update_map',
        description: 'Update map properties (displayName, note, encounterStep, tilesetId, scrollType, disableDashing, bgm, bgs, parallax..., battleback...). The tiles array and events cannot be changed through this tool.',
        inputSchema: {
          type: 'object',
          properties: {
            mapId: { type: 'number', description: 'The ID of the map to update' },
            updates: { type: 'object', description: 'Map properties to update (id, data and events are rejected)' },
          },
          required: ['mapId', 'updates'],
        },
      },
      {
        name: 'set_map_tile',
        description: 'Set a single tile on one layer of a map.',
        inputSchema: {
          type: 'object',
          properties: {
            mapId: { type: 'number', description: 'The ID of the map' },
            x: { type: 'number', description: 'Tile X coordinate (0-based)' },
            y: { type: 'number', description: 'Tile Y coordinate (0-based)' },
            layer: { type: 'number', description: 'Tile layer (0-5)' },
            tileId: { type: 'number', description: 'Tile ID (0 clears the tile)' },
          },
          required: ['mapId', 'x', 'y', 'layer', 'tileId'],
        },
      },
      {
        name: 'delete_map_event',
        description: 'Delete an event from a map by ID. Sets the events slot to null; the event ID is not reused.',
        inputSchema: {
          type: 'object',
          properties: {
            mapId: { type: 'number', description: 'The ID of the map' },
            eventId: { type: 'number', description: 'The ID of the event to delete' },
          },
          required: ['mapId', 'eventId'],
        },
      },

      // System Tools
      {
        name: 'get_system',
        description: 'Get system data',
        inputSchema: {
          type: 'object',
          properties: {
            compact: { type: 'boolean', description: 'Omit the large variables/switches/terms arrays and return counts instead' },
          },
        },
      },
      {
        name: 'get_variables',
        description: 'Get all game variable names. With nonEmptyOnly=true returns [{ id, name }] so variable IDs are preserved.',
        inputSchema: {
          type: 'object',
          properties: {
            nonEmptyOnly: {
              type: 'boolean',
              description: 'Only return variables that have a name set (default: false)',
            },
          },
        },
      },
      {
        name: 'set_variable_name',
        description: 'Set a variable name',
        inputSchema: {
          type: 'object',
          properties: {
            variableId: { type: 'number' },
            name: { type: 'string' },
          },
          required: ['variableId', 'name'],
        },
      },
      {
        name: 'get_switches',
        description: 'Get all game switch names. With nonEmptyOnly=true returns [{ id, name }] so switch IDs are preserved.',
        inputSchema: {
          type: 'object',
          properties: {
            nonEmptyOnly: {
              type: 'boolean',
              description: 'Only return switches that have a name set (default: false)',
            },
          },
        },
      },
      {
        name: 'set_switch_name',
        description: 'Set a switch name',
        inputSchema: {
          type: 'object',
          properties: {
            switchId: { type: 'number' },
            name: { type: 'string' },
          },
          required: ['switchId', 'name'],
        },
      },
      {
        name: 'get_game_title',
        description: 'Get the game title',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'update_game_title',
        description: 'Update the game title',
        inputSchema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
          },
          required: ['title'],
        },
      },
      {
        name: 'update_starting_position',
        description: 'Update the game starting position',
        inputSchema: {
          type: 'object',
          properties: {
            mapId: { type: 'number' },
            x: { type: 'number' },
            y: { type: 'number' },
          },
          required: ['mapId', 'x', 'y'],
        },
      },
      // Fourth pass: missing read/delete tools, map metadata, event editing, health check
      {
        name: 'get_item',
        description: 'Get a single item by ID',
        inputSchema: { type: 'object', properties: { itemId: { type: 'number' } }, required: ['itemId'] },
      },
      {
        name: 'get_weapon',
        description: 'Get a single weapon by ID',
        inputSchema: { type: 'object', properties: { weaponId: { type: 'number' } }, required: ['weaponId'] },
      },
      {
        name: 'get_armor',
        description: 'Get a single armor by ID',
        inputSchema: { type: 'object', properties: { armorId: { type: 'number' } }, required: ['armorId'] },
      },
      {
        name: 'delete_item',
        description: 'Delete an item by ID (slot set to null; ID is not reused)',
        inputSchema: { type: 'object', properties: { itemId: { type: 'number' } }, required: ['itemId'] },
      },
      {
        name: 'delete_weapon',
        description: 'Delete a weapon by ID (slot set to null; ID is not reused)',
        inputSchema: { type: 'object', properties: { weaponId: { type: 'number' } }, required: ['weaponId'] },
      },
      {
        name: 'delete_armor',
        description: 'Delete an armor by ID (slot set to null; ID is not reused)',
        inputSchema: { type: 'object', properties: { armorId: { type: 'number' } }, required: ['armorId'] },
      },
      {
        name: 'delete_map',
        description: 'Delete a map: removes MapXXX.json and clears its MapInfos.json slot. Refuses to delete the starting map or a map with child maps.',
        inputSchema: { type: 'object', properties: { mapId: { type: 'number' } }, required: ['mapId'] },
      },
      {
        name: 'update_map_info',
        description: 'Rename a map in the editor tree or change its parent/order/expanded flag in MapInfos.json',
        inputSchema: {
          type: 'object',
          properties: {
            mapId: { type: 'number' },
            updates: {
              type: 'object',
              description: 'Allowed: name, parentId, order, expanded (id cannot change)',
              properties: {
                name: { type: 'string' },
                parentId: { type: 'number' },
                order: { type: 'number' },
                expanded: { type: 'boolean' },
              },
            },
          },
          required: ['mapId', 'updates'],
        },
      },
      {
        name: 'update_event_command',
        description: 'Replace a command on an event page. The end-of-list marker (code 0) cannot be modified.',
        inputSchema: {
          type: 'object',
          properties: {
            mapId: { type: 'number' },
            eventId: { type: 'number' },
            pageIndex: { type: 'number' },
            commandIndex: { type: 'number' },
            command: {
              type: 'object',
              properties: {
                code: { type: 'number' },
                indent: { type: 'number' },
                parameters: { type: 'array' },
              },
              required: ['code', 'indent', 'parameters'],
              additionalProperties: false,
            },
          },
          required: ['mapId', 'eventId', 'pageIndex', 'commandIndex', 'command'],
        },
      },
      {
        name: 'remove_event_command',
        description: 'Remove a command from an event page. The end-of-list marker (code 0) cannot be removed.',
        inputSchema: {
          type: 'object',
          properties: {
            mapId: { type: 'number' },
            eventId: { type: 'number' },
            pageIndex: { type: 'number' },
            commandIndex: { type: 'number' },
          },
          required: ['mapId', 'eventId', 'pageIndex', 'commandIndex'],
        },
      },
      {
        name: 'get_party_members',
        description: 'Get the IDs of the actors in the starting party',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'update_party_members',
        description: 'Set the starting party members (array of existing actor IDs)',
        inputSchema: {
          type: 'object',
          properties: {
            partyMembers: { type: 'array', items: { type: 'number' }, description: 'Actor IDs in party order, e.g. [1, 2]' },
          },
          required: ['partyMembers'],
        },
      },
      {
        name: 'get_starting_position',
        description: 'Get the game starting position (mapId, x, y)',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'get_terms',
        description: 'Get the game vocabulary terms (basic, commands, params, messages)',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'update_basic_term',
        description: 'Update one entry of System.json terms.basic (0=Level, 1=Lv, 2=HP, 3=HP, ...)',
        inputSchema: {
          type: 'object',
          properties: {
            index: { type: 'number', description: 'Index in terms.basic' },
            value: { type: 'string', description: 'New term text' },
          },
          required: ['index', 'value'],
        },
      },
      {
        name: 'update_command_term',
        description: 'Update one entry of System.json terms.commands (0=Fight, 1=Escape, 2=Attack, ...)',
        inputSchema: {
          type: 'object',
          properties: {
            index: { type: 'number', description: 'Index in terms.commands' },
            value: { type: 'string', description: 'New term text' },
          },
          required: ['index', 'value'],
        },
      },
      {
        name: 'validate_project',
        description: 'Read-only health check: verifies data[i].id === i, map tile array lengths, event command lists ending with code 0, event bounds, dangling references (classId, stateId, tilesetId, partyMembers) and the starting position. Returns { ok, summary, issues }.',
        inputSchema: { type: 'object', properties: {} },
      },
    ];
    // Reject unknown top-level arguments so typos like `actorID` or stray
    // fields fail loudly instead of being silently ignored.
    return tools.map(tool => ({
      ...tool,
      inputSchema: {
        ...(tool.inputSchema as any),
        additionalProperties: false,
      },
    })) as Tool[];
  }

  private async handleToolCall(name: string, args: any): Promise<any> {
    // Tool calls share project files. Run them one at a time so two concurrent
    // read-modify-write calls cannot overwrite each other's changes.
    const run = this.callQueue.then(() => this.executeToolFunction(name, args));
    this.callQueue = run.catch(() => {});
    const result = await run;

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  }

  private async executeToolFunction(name: string, args: any): Promise<any> {
    switch (name) {
      // Actor Tools
      case 'get_actors':
        return await actorTools.getActors(this.projectPath);
      case 'get_actor':
        return await actorTools.getActor(this.projectPath, args.actorId);
      case 'update_actor':
        return await actorTools.updateActor(this.projectPath, args.actorId, args.updates);
      case 'create_actor':
        return await actorTools.createActor(this.projectPath, args);
      case 'delete_actor': {
        const deleted = await actorTools.deleteActor(this.projectPath, args.actorId);
        if (!deleted) throw new Error(`Actor with ID ${args.actorId} not found`);
        return { success: true };
      }
      case 'search_actors':
        return await actorTools.searchActors(this.projectPath, args.searchTerm);

      // Item Tools
      case 'get_items':
        return await itemTools.getItems(this.projectPath);
      case 'get_weapons':
        return await itemTools.getWeapons(this.projectPath);
      case 'get_armors':
        return await itemTools.getArmors(this.projectPath);
      case 'update_item':
        return await itemTools.updateItem(this.projectPath, args.itemId, args.updates);
      case 'create_item':
        return await itemTools.createItem(this.projectPath, args);
      case 'update_weapon':
        return await itemTools.updateWeapon(this.projectPath, args.weaponId, args.updates);
      case 'update_armor':
        return await itemTools.updateArmor(this.projectPath, args.armorId, args.updates);
      case 'create_weapon':
        return await itemTools.createWeapon(this.projectPath, args);
      case 'create_armor':
        return await itemTools.createArmor(this.projectPath, args);
      case 'search_items':
        return await itemTools.searchItems(this.projectPath, args.searchTerm);

      // Skill Tools
      case 'get_skills':
        return await skillTools.getSkills(this.projectPath);
      case 'get_skill':
        return await skillTools.getSkill(this.projectPath, args.skillId);
      case 'create_skill':
        return await skillTools.createSkill(this.projectPath, args);
      case 'create_damage_skill':
        return await skillTools.createDamageSkill(
          this.projectPath,
          args.name,
          args.damageFormula,
          args.mpCost,
          args.scope,
          args.elementId,
          args.description
        );
      case 'create_healing_skill':
        return await skillTools.createHealingSkill(
          this.projectPath,
          args.name,
          args.healFormula,
          args.mpCost,
          args.scope,
          args.description
        );
      case 'create_buff_skill':
        return await skillTools.createBuffSkill(
          this.projectPath,
          args.name,
          args.buffType,
          args.turns,
          args.mpCost,
          args.scope,
          args.description
        );
      case 'create_debuff_skill':
        return await skillTools.createDebuffSkill(
          this.projectPath,
          args.name,
          args.debuffType,
          args.turns,
          args.mpCost,
          args.scope,
          args.description
        );
      case 'create_state_skill':
        return await skillTools.createStateSkill(
          this.projectPath,
          args.name,
          args.stateId,
          args.chance,
          args.mpCost,
          args.scope,
          args.description
        );
      case 'update_skill':
        return await skillTools.updateSkill(this.projectPath, args.skillId, args.updates);
      case 'delete_skill': {
        const deleted = await skillTools.deleteSkill(this.projectPath, args.skillId);
        if (!deleted) throw new Error(`Skill with ID ${args.skillId} not found`);
        return { success: true };
      }
      case 'search_skills':
        return await skillTools.searchSkills(this.projectPath, args.searchTerm);

      // Map Tools
      case 'get_map':
        return await mapTools.getMap(this.projectPath, args.mapId, { compact: args.compact === true, includeEvents: args.includeEvents === true });
      case 'get_map_infos':
        return await mapTools.getMapInfos(this.projectPath);
      case 'get_map_events':
        return await mapTools.getMapEvents(this.projectPath, args.mapId, { compact: args.compact === true });
      case 'get_map_event':
        return await mapTools.getMapEvent(this.projectPath, args.mapId, args.eventId);
      case 'update_map_event':
        return await mapTools.updateMapEvent(this.projectPath, args.mapId, args.eventId, args.updates);
      case 'create_map_event':
        return await mapTools.createMapEvent(this.projectPath, args.mapId, args);
      case 'search_map_events':
        return await mapTools.searchMapEvents(this.projectPath, args.mapId, args.searchTerm);
      case 'add_event_command':
        return await mapTools.addEventCommand(
          this.projectPath,
          args.mapId,
          args.eventId,
          args.pageIndex,
          args.command,
          args.position
        );
      case 'create_map':
        return await mapTools.createMap(this.projectPath, args);
      case 'paint_map':
        return await mapTools.paintMap(this.projectPath, args.mapId, args.operations);
      case 'update_map':
        return await mapTools.updateMap(this.projectPath, args.mapId, args.updates);
      case 'set_map_tile':
        await mapTools.setMapTile(this.projectPath, args.mapId, args.x, args.y, args.layer, args.tileId);
        return { success: true };
      case 'delete_map_event': {
        const deleted = await mapTools.deleteMapEvent(this.projectPath, args.mapId, args.eventId);
        if (!deleted) throw new Error(`Event ${args.eventId} not found on map ${args.mapId}`);
        return { success: true };
      }

      // System Tools
      case 'get_system':
        return await systemTools.getSystem(this.projectPath, { compact: args.compact === true });
      case 'get_variables':
        return await systemTools.getVariables(this.projectPath, { nonEmptyOnly: args.nonEmptyOnly === true });
      case 'set_variable_name':
        await systemTools.setVariableName(this.projectPath, args.variableId, args.name);
        return { success: true };
      case 'get_switches':
        return await systemTools.getSwitches(this.projectPath, { nonEmptyOnly: args.nonEmptyOnly === true });
      case 'set_switch_name':
        await systemTools.setSwitchName(this.projectPath, args.switchId, args.name);
        return { success: true };
      case 'get_game_title':
        return await systemTools.getGameTitle(this.projectPath);
      case 'update_game_title':
        await systemTools.updateGameTitle(this.projectPath, args.title);
        return { success: true };
      case 'update_starting_position':
        await systemTools.updateStartingPosition(this.projectPath, args.mapId, args.x, args.y);
        return { success: true };

      // Fourth pass: additional tools
      case 'get_item':
        return await itemTools.getItem(this.projectPath, args.itemId);
      case 'get_weapon':
        return await itemTools.getWeapon(this.projectPath, args.weaponId);
      case 'get_armor':
        return await itemTools.getArmor(this.projectPath, args.armorId);
      case 'delete_item': {
        const deleted = await itemTools.deleteItem(this.projectPath, args.itemId);
        if (!deleted) throw new Error(`Item with ID ${args.itemId} not found`);
        return { success: true };
      }
      case 'delete_weapon': {
        const deleted = await itemTools.deleteWeapon(this.projectPath, args.weaponId);
        if (!deleted) throw new Error(`Weapon with ID ${args.weaponId} not found`);
        return { success: true };
      }
      case 'delete_armor': {
        const deleted = await itemTools.deleteArmor(this.projectPath, args.armorId);
        if (!deleted) throw new Error(`Armor with ID ${args.armorId} not found`);
        return { success: true };
      }
      case 'delete_map': {
        const deleted = await mapTools.deleteMap(this.projectPath, args.mapId);
        if (!deleted) throw new Error(`Map ${args.mapId} not found`);
        return { success: true };
      }
      case 'update_map_info':
        return await mapTools.updateMapInfo(this.projectPath, args.mapId, args.updates);
      case 'update_event_command':
        return await mapTools.updateEventCommand(
          this.projectPath,
          args.mapId,
          args.eventId,
          args.pageIndex,
          args.commandIndex,
          args.command
        );
      case 'remove_event_command':
        return await mapTools.removeEventCommand(
          this.projectPath,
          args.mapId,
          args.eventId,
          args.pageIndex,
          args.commandIndex
        );
      case 'get_party_members':
        return await systemTools.getPartyMembers(this.projectPath);
      case 'update_party_members':
        await systemTools.updatePartyMembers(this.projectPath, args.partyMembers);
        return { success: true };
      case 'get_starting_position':
        return await systemTools.getStartingPosition(this.projectPath);
      case 'get_terms':
        return await systemTools.getTerms(this.projectPath);
      case 'update_basic_term':
        await systemTools.updateBasicTerm(this.projectPath, args.index, args.value);
        return { success: true };
      case 'update_command_term':
        await systemTools.updateCommandTerm(this.projectPath, args.index, args.value);
        return { success: true };
      case 'validate_project':
        return await projectTools.validateProject(this.projectPath);

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  }

  async run(): Promise<void> {
    // Fail fast with an actionable message instead of starting a server that
    // errors on every tool call.
    const problem = await describeProjectProblem(this.projectPath);
    if (problem) {
      console.error(`[rpgmaker-mcp] ${problem}`);
      process.exit(1);
    }

    const project = await detectProject(this.projectPath);
    if (project) {
      console.error(
        `[rpgmaker-mcp] RPG Maker ${project.kind.toUpperCase()} project: ${project.root} (data: ${project.dataDir})`
      );
    }

    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('RPG Maker MZ/MV MCP server running on stdio');
  }
}

// Start the server
const server = new RPGMakerServer();
server.run().catch(console.error);
