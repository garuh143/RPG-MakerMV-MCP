# RPG Maker MZ/MV MCP Server

A Model Context Protocol (MCP) server for RPG Maker MZ & MV integration. This server provides comprehensive tools for managing game data, maps, events, skills, and system settings through the MCP protocol.

> **Fork note**: this fork fixes the issues found in the upstream project — see [Changes in this fork](#changes-in-this-fork).

## Features

- **Actor Management**: Create, read, update, and search actors
- **Item/Equipment Management**: Manage items, weapons, armors, and skills
- **Skill Creation**: Create custom skills with natural language
  - Damage skills, healing skills, buffs, debuffs, status effects
  - Simplified helpers for common skill types
  - Full customization support
- **Map Management**: Access and modify map data, tiles, and properties; create new maps and batch-paint tiles
- **Event Management**: Create, update, and manage map events and commands
- **System Configuration**: Update game settings, variables, switches, and vocabulary
- **MZ + MV support**: project layout is auto-detected (`<root>/data` for MZ, `<root>/www/data` for MV)
- **Type Safety**: Full TypeScript support with comprehensive type definitions
- **Error Handling**: Clear, actionable error messages and startup validation

## Requirements

- Node.js 18 or newer
- An RPG Maker **MZ** or **MV** project saved at least once in the editor

## Installation

```bash
git clone <your-fork-or-this-repo-url>
cd RPG-MakerMV-MCP
npm install
npm run build
```

`npm install` also triggers the build via the `prepare` script.

## Configuration

Set the RPG Maker project **root** directory as an environment variable:

```bash
# Windows (cmd)
set RPGMAKER_PROJECT_PATH=C:\path\to\your\rpgmaker\project

# Windows (PowerShell)
$env:RPGMAKER_PROJECT_PATH = "C:\path\to\your\rpgmaker\project"

# macOS/Linux
export RPGMAKER_PROJECT_PATH=/path/to/your/rpgmaker/project
```

`RPGMAKER_PROJECT_PATH` must point at the folder that contains `game.rmmzproject` (MZ) or `Game.rpgproject` (MV). Do **not** point it at the `data/` or `www/` subfolder — the data directory is resolved automatically:

| Engine | Marker file in project root | Data directory |
|---|---|---|
| RPG Maker MZ | `game.rmmzproject` | `<root>/data` |
| RPG Maker MV | `Game.rpgproject` | `<root>/www/data` |

### Running the Server

```bash
npm start
```

Or directly:

```bash
node dist/index.js
```

The server validates the project path on startup and prints the detected engine and data directory to stderr. If the path is invalid it exits immediately with a message explaining what is missing.

### Configuring in Claude Desktop

Add to your Claude Desktop configuration file:

**Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

**macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "rpgmaker-mz-mv": {
      "command": "node",
      "args": ["/absolute/path/to/RPG-MakerMV-MCP/dist/index.js"],
      "env": {
        "RPGMAKER_PROJECT_PATH": "/absolute/path/to/your/rpgmaker/project"
      }
    }
  }
}
```

Replace both paths with the absolute path to this repository and to your RPG Maker project. The same block works in any MCP client (Claude Code, Cursor, WorkBuddy, etc.); restart the client after changing the configuration.

A template `.mcp.json` is included in the repository root — edit its placeholder paths before use.

## Available Tools

### Actor Tools

- `get_actors` - Get all actors from the project
- `get_actor` - Get a specific actor by ID
- `update_actor` - Update an actor's properties
- `create_actor` - Create a new actor
- `delete_actor` - Delete an actor by ID (slot set to `null`)
- `search_actors` - Search actors by name or nickname

### Item Tools

- `get_items` - Get all items from the project
- `get_weapons` - Get all weapons from the project
- `get_armors` - Get all armors from the project
- `get_item` / `get_weapon` / `get_armor` - Get a single record by ID
- `delete_item` / `delete_weapon` / `delete_armor` - Delete a record (slot set to `null`)
- `get_skills` - Get all skills from the project
- `create_item` - Create a new item (auto ID, editor defaults)
- `update_item` - Update an item's properties
- `create_weapon` - Create a new weapon (auto ID, editor defaults)
- `update_weapon` - Update a weapon's properties
- `create_armor` - Create a new armor (auto ID, editor defaults)
- `update_armor` - Update an armor's properties
- `search_items` - Search items by name or description

### Skill Tools

- `get_skill` - Get a specific skill by ID
- `create_skill` - Create a custom skill with full control
- `create_damage_skill` - Create a damage-dealing skill (simplified)
- `create_healing_skill` - Create a healing skill (simplified)
- `create_buff_skill` - Create a buff skill (simplified)
- `create_debuff_skill` - Create a debuff skill (simplified)
- `create_state_skill` - Create a state-inflicting skill (simplified)
- `update_skill` - Update a skill's properties
- `delete_skill` - Delete a skill by ID (core skills 1-2 are protected)
- `search_skills` - Search skills by name or description

### Map Tools

- `get_map` - Get map data by ID
- `get_map_infos` - Get information about all maps
- `create_map` - Create a new map (registers it in `MapInfos.json` and returns the new map ID)
- `update_map` - Update map properties (display name, encounter step, BGM/BGS, tileset, ...)
- `paint_map` - Batch-paint tiles on a map (fill rectangles or outlines; efficient for terrain, roads, walls)
- `set_map_tile` - Set a single tile on one layer
- `get_map_events` - Get all events from a specific map
- `get_map_event` - Get a specific event from a map
- `update_map_event` - Update a map event's properties
- `create_map_event` - Create a new event on a map
- `delete_map_event` - Delete an event from a map
- `search_map_events` - Search events on a map by name
- `add_event_command` - Add a command to an event page
- `update_event_command` / `remove_event_command` - Edit or remove a command (the `code: 0` end marker is protected)
- `update_map_info` - Rename a map in the editor tree or change its parent/order
- `delete_map` - Delete a map (refuses the starting map or a map with children)

### System Tools

- `get_system` - Get system data
- `get_variables` - Get all game variable names
- `set_variable_name` - Set a variable name
- `get_switches` - Get all game switch names
- `set_switch_name` - Set a switch name
- `get_game_title` - Get the game title
- `update_game_title` - Update the game title
- `update_starting_position` - Update the game starting position
- `get_party_members` / `update_party_members` - Read or set the starting party
- `get_starting_position` - Read the current starting position
- `get_terms` / `update_basic_term` / `update_command_term` - Read or update game vocabulary
- `validate_project` - Read-only health check: id/index mismatches, truncated map data, unterminated event lists, dangling references, start position

## Example Usage

Once configured, you can use an AI client to interact with your RPG Maker project:

### Example 1: Get All Actors

```
Show me all actors in my RPG Maker project
```

The client will use the `get_actors` tool to retrieve and display all actors.

### Example 2: Update an Actor

```
Update actor 1's name to "Hero" and initial level to 5
```

### Example 3: Create a New Item

```
Create a new item called "Health Potion" that restores 50 HP
```

### Example 4: Search Map Events

```
Find all events on map 1 that contain "treasure" in their name
```

### Example 5: Update Game Settings

```
Change the game title to "My Epic Adventure"
```

### Example 6: Create a Custom Skill

```
Create a fire magic skill called "Fireball" that costs 15 MP,
targets a single enemy, and deals "a.mat * 4 - b.mdf * 2" damage
```

### Example 7: Create a Healing Skill

```
Create a group healing spell called "Mass Heal" that costs 30 MP,
targets all allies, and heals "a.mat * 3 + 100" HP
```

## Data Structure Reference

### Actor Structure

```typescript
{
  id: number;
  name: string;
  nickname: string;
  profile: string;
  classId: number;
  initialLevel: number;
  maxLevel: number;
  characterName: string;
  characterIndex: number;
  faceName: string;
  faceIndex: number;
  battlerName: string;
  traits: Trait[];
  equips: number[];
  note: string;
}
```

### Map Event Structure

```typescript
{
  id: number;
  name: string;
  note: string;
  pages: EventPage[];
  x: number;
  y: number;
}
```

### Event Command Structure

```typescript
{
  code: number;        // Command code (see RPG Maker MZ/MV documentation)
  indent: number;      // Indentation level
  parameters: any[];   // Command parameters
}
```

## Common Event Command Codes

- `101` - Show Text
- `102` - Show Choices
- `111` - Conditional Branch
- `112` - Loop
- `113` - Break Loop
- `121` - Control Switches
- `122` - Control Variables
- `125` - Change Gold
- `126` - Change Items
- `201` - Transfer Player
- `356` - Plugin Command

For a complete list, refer to the RPG Maker MZ/MV documentation.

## Development

### Building

```bash
npm run build
```

### Watch Mode

```bash
npm run dev
```

### Tests

```bash
npm test
```

The test suite builds the project and runs `node --test` against temporary MZ and MV project fixtures. It covers layout detection for both engines, tool-level read/write on an MV project, a stdio MCP handshake with a real `tools/call`, startup failure on an invalid path, and the data-correctness fixes listed below (`test/optimizations.test.mjs`).

## Project Structure

```
RPG-MakerMV-MCP/
├── src/
│   ├── index.ts              # Main MCP server (tool definitions + dispatch)
│   ├── tools/
│   │   ├── actorTools.ts     # Actor management functions
│   │   ├── itemTools.ts      # Item/equipment management
│   │   ├── skillTools.ts     # Skill creation/management
│   │   ├── mapTools.ts       # Map and event management
│   │   └── systemTools.ts    # System settings management
│   └── utils/
│       ├── fileHandler.ts    # File I/O, project detection, path resolution
│       ├── toolSchema.ts     # JSON Schema validation of tool arguments
│       ├── validate.ts       # Runtime argument / updates validation helpers
│       └── types.ts          # TypeScript type definitions
├── test/
│   ├── project-layout.test.mjs
│   ├── optimizations.test.mjs
│   ├── cn-item-skill.test.mjs
│   └── phase3.test.mjs
├── dist/                     # Compiled JavaScript (generated)
├── package.json
├── tsconfig.json
├── LICENSE
└── README.md
```

## Changes in this fork

- **MV support fixed**: `getDataPath` previously hard-coded `<root>/data`, so standard MV projects (`<root>/www/data`) always failed validation. The data directory is now auto-detected (`data/` first, then `www/data/`), and project validation/diagnostics were updated to match.
- **`npm start` added**: the README documented it, but `package.json` had no `start` script.
- **Startup validation**: the server now fails fast with a specific message (not a project root / no `System.json` / env var missing) instead of starting and erroring on every tool call. Successful startup logs the detected engine and data directory.
- **Clearer runtime errors**: tool calls report the concrete reason a project path is rejected.
- **Graceful shutdown**: `SIGINT`/`SIGTERM` handling no longer leaves unhandled rejections.
- **Docs**: removed the author's personal `.mcp.json` paths and project-specific guides, corrected the client config example, documented `create_map` / `paint_map` and the MZ/MV layout table.
- **License file**: added the MIT `LICENSE` file that README/package.json already declared.
- **Tests**: added `npm test` with fixtures for both MZ and MV layouts.

### Second pass: data-correctness and usability fixes

- **`create_state_skill` chance is now 0-100**: the schema said `0.0-1.0`, but RPG Maker's effect code 21 `value1` is a percentage. The description and code now agree on 0-100 (values are clamped and rounded), so `chance: 50` means a 50% chance.
- **`encounterStep: 0` works**: `create_map` used `options.encounterStep || 30`, so `0` (documented as "disable random encounters") silently fell back to 30. Now uses `??`.
- **`tilesetId` default documented correctly**: the schema claimed default 2 (Outside) while the code used 1 (Overworld); the description now says 1.
- **Auto-generated IDs can no longer be overwritten**: `create_actor` / `create_item` spread the caller's object after `id`, so a caller-supplied `id` (e.g. from an LLM) could collide with existing records. IDs are now assigned last. `create_actor` and `create_item` also fill the editor's default field set so new records are valid in RPG Maker.
- **Errors set `isError: true`**: failed tool calls (validation, missing map, unknown tool, ...) now return the MCP-standard `isError` flag instead of a plain text payload that clients treat as success.
- **Runtime argument validation**: every `tools/call` is validated against the advertised `inputSchema` before any file is touched (`actorId: "1"` or a missing required field fails with a clear message instead of silently returning `null`). `update_*` tools reject empty `updates` and cannot change `id` (or `data`/`events` on maps).
- **`create_map_event` works without `pages`**: `pages` is optional; when omitted a single default page with a properly terminated (`code: 0`) command list is generated. Partially supplied pages are completed with defaults too.
- **Less context flooding**: `get_map` accepts `compact: true` to omit the large tile array and return `dataSummary` instead; `get_variables` / `get_switches` accept `nonEmptyOnly: true` to skip the thousands of blank names.
- **Skill helpers no longer hard-code Japanese**: simplified skill creators leave `description` empty and use `%1 uses <name>!` style battle messages instead of Japanese defaults.
- **Map IDs above 999**: `getNextMapId` now recognises `Map1000.json` and uses async `readdir`.
- **De-duplication**: `itemTools` no longer re-implements `getSkills`/`updateSkill`; it re-exports the `skillTools` versions.
- **Single source of version**: the MCP `serverInfo.version` is read from `package.json`.
- **Tests**: `test/optimizations.test.mjs` covers all of the above through both direct module calls and the real stdio MCP server.

### Third pass: complete the CRUD surface and harden validation

- **New MCP tools wired up** (the module functions already existed but were never exposed): `delete_actor`, `create_item`, `update_weapon`, `update_armor`, `create_debuff_skill`, `delete_skill`, `update_map`, `set_map_tile`, `delete_map_event`.
- **New item / weapon / armor creation**: `create_item`, `create_weapon`, `create_armor` assign the next ID automatically (caller-supplied `id` cannot override it), fill in editor defaults, and place the record at `array[id]` so `data[id].id === id` always holds — also fixed for `create_actor` and `create_skill` when the source array is shorter than the new ID.
- **Map validation**: `create_map_event` rejects coordinates outside the map (or non-integer); `set_map_tile` / `paint_map` reject layers outside 0-5; `add_event_command` rejects out-of-range `position` values instead of silently appending.
- **System validation**: `set_variable_name` / `set_switch_name` reject out-of-range IDs instead of creating sparse arrays; `update_starting_position` checks that the map exists and the position is inside it.
- **Null-safe search**: `search_actors`, `search_items`, `search_skills` no longer crash when `nickname` / `description` is missing from a record.
- **Tests**: `test/cn-item-skill.test.mjs` (item/weapon/armor/skill creation) and `test/phase3.test.mjs` (new MCP tools, validation, index placement) — 38 tests total.

### Fourth pass: safer writes, complete CRUD and project health check

- **`update_map` hardened**: `id`, `data`, `events`, `width` and `height` are now protected (changing width/height without resizing the tile array corrupted maps); unknown fields such as `dispalyName` are rejected with a suggestion.
- **`create_map` validation**: width/height must be integers 1-256, `tilesetId` positive, `scrollType` 0-3, non-negative `encounterStep`/`parentId`, and the parent map must exist.
- **Event editing**: `add_event_command` validates `command.code/indent/parameters` and refuses to insert the `code: 0` end marker; custom event pages get an end marker appended automatically; `update_event_command` and `remove_event_command` round out command editing.
- **Unknown `update_*` fields rejected** with "did you mean ...?" hints instead of being silently written into JSON.
- **Non-empty variables/switches keep their IDs**: `get_variables` / `get_switches` with `nonEmptyOnly: true` now return `{ id, name }` entries.
- **Less context flooding**: `get_system` accepts `compact: true` (counts instead of the huge arrays); `get_map compact: true` also summarizes events unless `includeEvents: true`; `get_map_events` accepts `compact: true`.
- **More tools**: single-item/weapon/armor getters and deleters, `update_map_info`, `delete_map`, party/start-position/terms tools, and the read-only `validate_project` health check.
- **Safer writes**: JSON writes are now atomic (temp file + rename) and MCP tool calls are serialized so concurrent read-modify-write calls cannot lose updates.
- **Clearer errors**: missing maps report `Map N not found` instead of a raw ENOENT.
- **Tests**: `test/pass4.test.mjs` covers the above — 65 tools, 49 tests total.

## Safety and Best Practices

1. **Backup Your Project**: Always backup your RPG Maker project before making changes
2. **Close RPG Maker Editor**: Close the RPG Maker editor when using this server to avoid conflicts
3. **Validate Changes**: Test your game after making changes to ensure everything works correctly
4. **Version Control**: Use git or another version control system for your project

## Limitations

- This server modifies JSON files directly. Make sure the RPG Maker editor is closed when using it
- Some advanced features may require manual editing in the RPG Maker editor
- Plugin-specific data structures may not be fully supported
- `update_*` tools reject `id`, empty updates and unknown field names (with a "did you mean" hint); map updates additionally protect `data`, `events`, `width` and `height`
- The schema validator covers the subset of JSON Schema used by this server's tool definitions (type, required, properties, items, enum); it is not a full JSON Schema implementation

## Troubleshooting

### "Not an RPG Maker project root"

`RPGMAKER_PROJECT_PATH` must point to the folder containing `game.rmmzproject` (MZ) or `Game.rpgproject` (MV). Do not point it at `data/` or `www/`.

### "No System.json found under ..."

The project root is correct but no `data/System.json` (MZ) or `www/data/System.json` (MV) exists. Open and save the project once in the RPG Maker editor.

### Changes Not Appearing

1. Make sure the RPG Maker editor is closed
2. Verify the project path is correct
3. Check that the JSON files have write permissions

### Tool Not Found

Restart the MCP client after updating the configuration file.

## Contributing

Contributions are welcome! Please ensure:

- Code follows TypeScript best practices
- All functions include proper error handling
- Type definitions are updated for new features
- Documentation is updated accordingly
- `npm test` passes

## License

MIT — see [LICENSE](LICENSE).

## Resources

- [RPG Maker MZ Official Website](https://www.rpgmakerweb.com/products/rpg-maker-mz)
- [Model Context Protocol Documentation](https://modelcontextprotocol.io/)
- [RPG Maker MZ Database Structure](https://github.com/rpgtkoolmv/rmmz-api-reference)

## Support

For issues and feature requests, please open an issue on the repository.
