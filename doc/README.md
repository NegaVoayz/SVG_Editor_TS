# Phase 2 CLI plugin delivery

This document is the Phase 2 index for the TypeScript CLI. The VSCode
extension part is intentionally out of scope.

## Twin-project context

This CLI is the TypeScript twin of the neighbouring C++ SVG editor. Both implement
the same functional contract with comparable module boundaries, while the TypeScript
side is organized around classes, interfaces, registries, visitors, and a Unit of Work.
The C++ side leans on closed sum types, compile-time intent catalogs, and functional
plugin callbacks.

The C++ implementation supplied executable precedents and behaviour used as an oracle
during TypeScript development. Phase 1 records that relationship in `docs/OopPlan.md`;
Phase 2 follows it while adapting the design to ESM modules, JSON composition, and the
OOP model in this repository.

| Contract area | C++ implementation | TypeScript implementation |
| --- | --- | --- |
| Plugin loading | DLL ABI plus exported registration functions | `PluginHost` plus ESM `PluginDefinition` modules |
| Commands | Read, write, and one-shot callbacks over closed IR | `CommandPlugin.execute()` over CLI arguments and `Document` |
| Shapes and box | Data descriptors, projectors, and typed operation handlers | `ShapeProvider`, `AttributeHandler`, and `TreeDecorator` objects |
| Attribute edits | `Set<Field>` through typed `IntentFlow` | `AttributeHandler` inside one `UnitOfWork` |
| Dirty labels | `HasChanged` read intent plus a brief generator | MVCC row versions plus a tree decorator |
| `stats` | Projected tree rows in a fixed kind order | `TreeQuery` traversal in first-seen kind order |
| `dir` | Core `ListDirectory` intent through FileSystem | Plugin command through a `DirectoryReader` port |

AI planning and implementation were used, but the resulting contract and architecture
were formed against the existing twin implementation, shared requirements, and recorded
oracle behaviour. The differences above are the TypeScript-specific design responses.

## Extension-point checklist

| Extension point | Core interface | Implementations | Core call site | Default when absent | Failure contract |
| --- | --- | --- | --- | --- | --- |
| Shape provider | `ShapeProvider` in `src/plugin/ShapeProvider.ts` | Basic: rect, circle, ellipse, line, text, g, polygon; Box: box | `IntentParser.create`, `ShapeRegistry.providerFor`, `Document.open` validators | Unknown shape error; no composite recognition | Parse errors render as `error:`; invalid registration is rejected |
| Command | `CommandPlugin` in `src/plugin/ExtensionPoints.ts` | `StatsCommand`, `DirCommand` | `Session.runInstruction`, `PluginHost.command`, dynamic `usage` | Core commands remain; the plugin command is absent from help | Unloaded commands report `error: unknown command: <name>`; command errors leave the session usable |
| Tree decorator | `TreeDecorator` in `src/plugin/ExtensionPoints.ts` | `ModifiedStarDecorator`, `BoxLabelDecorator` | `TreeRenderer.decorations` | Tree row bytes are unchanged | Decorator failures remain inside the command boundary |
| Attribute handler | `AttributeHandler` in `src/plugin/ExtensionPoints.ts` | `BoxAttributeHandler` | `AttributeWriter.applyRaw` | Existing `ATTRIBUTES` fallback; unknown names are refused | One handler owns one `set`, ambiguity is refused, and partial writes roll back |

`PluginHost.install` is the only registration path used by both assemblies.
It stages registrations, compares the plugin `package.json` contribution set
with actual activation, checks conflicts, and commits only after all checks.

## Code assembly

`createDefaultPluginHost()` in `src/composition/defaultPlugins.ts` installs:

- `@svg-editor-ts/plugin-basic`
- `@svg-editor-ts/plugin-box`
- `@svg-editor-ts/plugin-box-label`
- `@svg-editor-ts/plugin-stats`
- `@svg-editor-ts/plugin-dir`
- `@svg-editor-ts/plugin-tree-star`

The CLI uses this composition root when `--config` is absent.

## Config assembly

```sh
node dist/cli/main.js --config plugins.config.json "init; stats; tree"
```

An entry accepts:

```json
{
  "module": "./dist/plugins/stats/index.js",
  "enabled": true,
  "options": {}
}
```

Relative modules resolve from the configuration file directory. Bare modules
use Node package resolution. `enabled: false` skips activation. Options are
passed to `activate(context, options)`.

Each plugin directory has a `package.json`; `contributes` may contain
`shapes`, `commands`, `decorators`, and `attributes`, all defaulting to empty.
`npm run build` copies the manifests beside the compiled modules.

Diagnostics do not stop startup or remove successful plugins:

```text
error: plugin not found: <module>
error: plugin has no default export: <module>
error: plugin manifest mismatch: <name> (declared: ..., registered: ...)
error: plugin failed to activate: <name> (<reason>)
error: duplicate registration: <category>/<name>
error: invalid plugin config
```

Invalid configuration falls back to the default code assembly.

## Directory adapter

`DirectoryReader` is the command-side port. `DirCommand` owns sorting,
formatting, empty/error responses, and command arity. `NodeDirectoryReader`
adapts Node `readdirSync` and `statSync`. Unit tests substitute a fake reader;
an integration test also runs the real adapter against a temporary directory.

Directories render as `[DIR]`, ordinary files as `[FILE]`, and other entries
as `[OTHER]`. Symlinks are classified by target; broken links are `[OTHER]`.

## Dependency shape

Before Phase 2:

```plantuml
@startuml
cli -> ui
ui -> parser
parser -> "built-in shape table"
ui -> renderer
renderer -> "built-in type labels"
editor -> "hard-coded box attributes"
@enduml
```

After Phase 2:

```plantuml
@startuml
package "Core" {
  [PluginHost]
  [CommandRegistry]
  [TreeDecoratorRegistry]
  [AttributeHandlerRegistry]
}
package "Assembly" {
  [Default code]
  [Config loader]
}
package "Plugins" {
  [Basic]
  [Box]
  [Box label]
  [Stats]
  [Dir]
  [Tree star]
}
[CLI] --> [Default code]
[CLI] --> [Config loader]
[Default code] --> [PluginHost]
[Config loader] --> [PluginHost]
[PluginHost] --> [CommandRegistry]
[PluginHost] --> [TreeDecoratorRegistry]
[PluginHost] --> [AttributeHandlerRegistry]
[Plugins] --> [PluginHost]
@enduml
```

## AI review record

AI suggestions were checked against the repository rather than accepted as
instructions:

- Accepted: C++ staged registration and registration-order decoration fit the
  TypeScript plugin host.
- Rejected: copying the C++ DLL/IR translation layer. Immutable command objects
  and `UnitOfWork` already provide that boundary without a second native ABI.
- Accepted after correction: dirty state uses MVCC version IDs, not serialized
  content. A text element's visible content is its direct text row version, so
  that owned child is included without recursive ancestor propagation.
- Rejected: silently loading malformed boxes as ordinary groups. Whole-read
  rejection preserves the no-partial-document rule.
