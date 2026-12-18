# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Build & Run

```bash
npm install          # installs deps AND triggers build via prepare script
npm run build        # tsc compilation to dist/
npm run dev          # tsc --watch
npm start            # run the MCP server (reads RPGMAKER_PROJECT_PATH env var)
npm test             # build + node --test test/*.test.mjs
```

No linter or formatter is configured. Tests use the built-in `node:test` runner (Node 18+) against temporary MZ/MV project fixtures in `test/`.

## Architecture

This is an MCP (Model Context Protocol) server that lets AI clients read/write RPG Maker MZ & MV game project data (actors, skills, maps, events, etc.) via JSON file I/O.

**Single-class design**: `RPGMakerServer` in `src/index.ts` creates an MCP `Server`, registers a flat array of tool definitions in `getToolDefinitions()`, and dispatches calls via a `switch(name)` block in `executeToolFunction()`.

**Tool modules** (`src/tools/`): Each file exports stateless async functions. Every function takes `projectPath: string` as its first arg, reads JSON, mutates in memory, writes back. Modules: `actorTools.ts`, `itemTools.ts`, `skillTools.ts`, `mapTools.ts`, `systemTools.ts`.

**Utilities** (`src/utils/`):
- `fileHandler.ts` — JSON read/write helpers, path builders, project validation
- `toolSchema.ts` — validates tool `arguments` against the advertised `inputSchema` on every `tools/call`
- `validate.ts` — runtime argument/`updates` validation helpers (integer/string checks, protected keys, non-empty updates)
- `types.ts` — TypeScript interfaces for all RPG Maker data structures

**Transport**: StdioServerTransport (stdin/stdout). Connects via `@modelcontextprotocol/sdk`.

## Key Patterns

- **New entity IDs**: `Array.reduce` to find `maxId`, then `maxId + 1`. Spread caller data *first* so the generated `id` always wins. New records are placed at `array[id]` (padding with `null`) because RPG Maker indexes data arrays by id (`data[id].id === id`).
- **Delete**: Sets array element to `null` (RPG Maker convention). Skill deletion blocks IDs 1-2 (Attack/Guard).
- **Search**: Loads full array, case-insensitive filter on `name`/`description`/`nickname`.
- **ESM imports**: Must use `.js` extensions (Node16 module resolution with `"type": "module"`).
- **MV support**: `detectProject` accepts both `game.rmmzproject` (MZ) and `Game.rpgproject` (MV). Data lives in `<root>/data` for MZ and `<root>/www/data` for MV; `getDataPath`/`getMapPath` auto-detect via `resolveDataDirSync` (checks `data/System.json`, then `www/data/System.json`). Core data JSON format is shared between both engines.
- **Startup validation**: `run()` calls `describeProjectProblem` and exits with code 1 on an invalid `RPGMAKER_PROJECT_PATH`; the same helper produces per-call error messages.
- **Error results**: every failed `tools/call` returns `isError: true` with `Error: ...` text; argument schema mismatches return `isError: true` with `Invalid arguments for <tool>: ...`.
- **`updates` safety**: all `update_*` handlers run `validateUpdates` — empty objects and `id` (plus map `data`/`events`) changes are rejected; other fields are merged as-is.
- **Context-saving flags**: `get_map` accepts `compact` (omits tile array, returns `dataSummary`); `get_variables`/`get_switches` accept `nonEmptyOnly`.
- **Skill defaults**: simplified skill creators leave `description` empty and use English `%1 uses <name>!` messages.

## Configuration

Required env var: `RPGMAKER_PROJECT_PATH` — absolute path to an RPG Maker project directory.

The `.mcp.json` in the project root registers this server for Claude Code. The `claude_desktop_config.json` (at `%APPDATA%\Claude\`) registers it for Claude Desktop — these are separate environments with separate configs.

## Tool Inventory (48 exposed via MCP)

| Category | Count | Examples |
|----------|-------|---------|
| Actor | 6 | `get_actors`, `create_actor`, `delete_actor`, `search_actors` |
| Item/Weapon/Armor | 11 | `get_items`, `create_item`, `create_weapon`, `create_armor`, `update_item`, `update_weapon`, `update_armor`, `search_items` |
| Skill | 10 | `create_damage_skill`, `create_healing_skill`, `create_buff_skill`, `create_debuff_skill`, `create_state_skill`, `delete_skill` |
| Map/Event | 13 | `get_map`, `create_map`, `update_map`, `paint_map`, `set_map_tile`, `create_map_event`, `delete_map_event`, `add_event_command` |
| System | 8 | `get_game_title`, `set_variable_name`, `update_starting_position` |

Note: A few exported helper functions in tool modules are still **not wired** as MCP tools (`getItem`, `getMapDimensions`, `updateSystem`, `getPartyMembers`, `updatePartyMembers`, `getStartingPosition`, `getTerms`, `updateBasicTerm`, `updateCommandTerm`). They exist in source but have no tool definitions or dispatch cases.

## Caveats

- The server modifies RPG Maker JSON files directly; the RPG Maker editor must be closed to avoid file conflicts.
- Some tool modules export helper functions not yet exposed as MCP tools (see Tool Inventory note).
- `get_map` includes the full tile array by default — use `compact: true` for large maps.
