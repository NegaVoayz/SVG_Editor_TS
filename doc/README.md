# Lab 1 Phase 2：CLI 插件化重构交付说明

本文档对应 `phase_cli_2.md` 第二部分，只说明 TypeScript CLI 的插件化重构、
两种装配方式、设计取舍和验证证据。VSCode 扩展属于第一部分，不在本文范围内。

实现结论：

- 内核在图形、命令、树标签和属性处理四个位置开放扩展点。
- `basic`、`box`、`box-label`、`stats`、`dir` 和 `tree-star` 六个插件均可独立启用。
- 代码装配与配置装配经过同一个 `PluginHost.install()`，注册、清单校验、冲突检查和回滚规则一致。
- `dir` 通过 `DirectoryReader` 端口访问文件系统，测试替身与 Node 适配器可互换。
- 当前仓库通过 `npm run check`、`npm test`、`npm run build` 和
  `npm run verify:assembly`。测试结果为 16 个测试文件、162 个测试全部通过。

### 与 C++ 参照实现的对应关系

本 CLI 与同项目的 C++ SVG 编辑器遵循相近的功能契约，但 TypeScript 侧使用类、
接口、注册表、Visitor 与 Unit of Work 表达边界。

| 能力 | C++ 参照实现 | TypeScript 实现 |
| --- | --- | --- |
| 插件装载 | DLL ABI 与导出注册函数 | ESM `PluginDefinition` 与 `PluginHost` |
| 命令 | 固定接口上的回调 | 类实现的 `CommandPlugin.execute()` |
| 图形与 `box` | 数据描述及类型化操作处理器 | `ShapeProvider`、`CompositeShapeProvider` |
| 属性修改 | 类型化意图按字段修改 | `AttributeHandler` 写入同一个 `UnitOfWork` |
| dirty 标签 | 读取变更意图并生成简短标签 | MVCC 行版本与 `TreeDecorator` |
| `stats` | 投影树行并按固定类型顺序统计 | `TreeQuery` 深度优先遍历，按首次出现排序 |
| `dir` | 通过 FileSystem 执行目录读取意图 | 通过 `DirectoryReader` 端口与 Node 适配器读取 |

## 1. 启动与验证

项目要求 Node.js 22 及以上版本。

```sh
npm ci
npm run check
npm test
npm run build
npm run verify:assembly
```

代码装配直接启动：

```sh
node dist/cli/main.js 'init; create g layer; create rect r 0 0 10 10 in layer; stats; dir; tree; help'
```

配置装配通过 `--config` 启动：

```sh
node dist/cli/main.js --config plugins.config.json 'init; create box b 0 0 20 10 "L"; stats; dir; tree; help'
```

`npm run verify:assembly` 会在固定临时工作目录中用同一份输入分别运行代码装配和
配置装配，并比较退出码、标准输出和标准错误。当前输出为：

```text
code and config assemblies are byte-identical
```

## 2. 重构前后的模块依赖

重构前的 CLI 直接依赖具体图形表、具体渲染规则和固定属性处理。Phase 2 将四处
易变行为移出内核，通过扩展点和注册表接入。

### 2.1 重构前

```plantuml
@startuml
skinparam componentStyle rectangle

package "CLI" {
  [main]
}
package "UI and application" {
  [Session]
  [IntentParser]
  [TreeRenderer]
}
package "Editing core" {
  [Editor]
  [AttributeWriter]
}
package "Fixed tables" {
  [Built-in shape table]
  [Built-in command dispatch]
  [Built-in type labels]
  [Built-in attribute table]
}

[main] --> [Session]
[Session] --> [IntentParser]
[Session] --> [Editor]
[Session] --> [TreeRenderer]
[IntentParser] --> [Built-in shape table]
[Session] --> [Built-in command dispatch]
[TreeRenderer] --> [Built-in type labels]
[Editor] --> [AttributeWriter]
[AttributeWriter] --> [Built-in attribute table]
@enduml
```

### 2.2 重构后

```plantuml
@startuml
skinparam componentStyle rectangle

package "CLI and UI" {
  [main]
  [Session]
  [IntentParser]
  [Rendering]
}
package "Kernel" as Kernel {
  [ExtensionPoints]
  [PluginHost]
  [ShapeRegistry]
  [CommandRegistry]
  [TreeDecoratorRegistry]
  [AttributeHandlerRegistry]
  [Editor]
  [AttributeWriter]
  [Document]
}
package "Assembly" as Assembly {
  [createDefaultPluginHost]
  [loadPluginConfig]
}
package "Plugins" as Plugins {
  [basic]
  [box]
  [box-label]
  [stats]
  [dir]
  [tree-star]
}

[main] --> [Session]
[main] --> [loadPluginConfig]
[Session] --> [createDefaultPluginHost]
[createDefaultPluginHost] --> [PluginHost]
[loadPluginConfig] --> [PluginHost]
[Session] --> [PluginHost]
[PluginHost] --> [ShapeRegistry]
[PluginHost] --> [CommandRegistry]
[PluginHost] --> [TreeDecoratorRegistry]
[PluginHost] --> [AttributeHandlerRegistry]
[IntentParser] --> [ShapeRegistry]
[Editor] --> [ShapeRegistry]
[Editor] --> [AttributeWriter]
[AttributeWriter] --> [AttributeHandlerRegistry]
[Rendering] --> [TreeDecoratorRegistry]
[Session] --> [CommandRegistry]
Plugins --> [ExtensionPoints] : implement
Assembly --> Plugins : import and instantiate
[PluginHost] --> [ExtensionPoints] : use contracts
@enduml
```

依赖方向保持单向：插件只依赖内核公开的领域抽象和扩展点；内核不导入
`src/plugins/` 中的任何具体插件，也不按插件名称写条件分支。`PluginHost` 与
`PluginConfig` 位于装配一侧，负责把插件接入内核。

### 2.3 设计模式与职责

| 模式或原则 | 落地位置 | 作用 |
| --- | --- | --- |
| Command | `CommandPlugin`、`StatsCommand`、`DirCommand` | 把一次用户命令封装成可注册对象，由统一入口分派 |
| Decorator | `TreeDecorator`、`TreeRenderer` | 在不修改树数据和渲染器的条件下为主行增加标签 |
| Adapter | `DirectoryReader`、`NodeDirectoryReader` | 把 Node 文件系统能力适配成命令可依赖的领域端口 |
| Registry / Strategy | `ShapeRegistry` 与 `ShapeProvider` | 按图形类型选择创建、读回校验和结构规则 |
| Composite | `CompositeShapeProvider` | 让 `box` 通过公开能力描述内部结构，核心无需知道 `box` 名称 |
| Unit of Work | `UnitOfWork` 与 `AttributeWriter` | 把多个子部件写入合并成一次提交、一次 undo |
| OCP | 四个扩展点、通用加载器和装配层 | 新增插件时扩展注册集合，不修改核心分派或装载器的具体插件列表 |

## 3. 四个扩展点

### 3.1 契约摘录

```ts
export abstract class ShapeProvider {
  abstract readonly kind: string;
  abstract create(id: string, args: readonly string[], parent: NodeRef,
    parentNamed: boolean): CreateIntent;
  validate?(parsed: ParsedSvg): void;
  ownsRequiredChild?(document: Document, child: Vid): boolean;
}

export abstract class CommandPlugin {
  abstract readonly name: string;
  abstract readonly help: string;
  abstract execute(arguments_: readonly string[], runtime: CommandRuntime): string;
}

export abstract class TreeDecorator {
  abstract readonly name: string;
  abstract decorate(row: TreeRow, context: DecorationContext): readonly Decoration[];
}

export abstract class AttributeHandler {
  abstract readonly name: string;
  abstract handles(node: Element, attribute: string): boolean;
  abstract parse(attribute: string, value: string): ParsedPluginAttribute;
  abstract apply(context: AttributeApplyContext): EditEvent | null;
}
```

完整的扩展接口分别位于
[`ShapeProvider.ts`](../src/plugin/ShapeProvider.ts) 和
[`ExtensionPoints.ts`](../src/plugin/ExtensionPoints.ts)。

### 3.2 扩展点清单

| 扩展点 | 职责 | 当前实现 | 内核调用位置 | 未加载时的行为 | 违反契约时的反馈 |
| --- | --- | --- | --- | --- | --- |
| `ShapeProvider` | 定义一种图形的参数解析、创建和可选读回校验 | `BasicPlugin` 注册 `rect`、`circle`、`ellipse`、`line`、`text`、`g`、`polygon`；`BoxPlugin` 注册 `box` | [`IntentParser.create`](../src/ui/Parser.ts) 通过 `ShapeRegistry.provider()` 取实现；[`Document.open`](../src/model/document/Document.ts) 调用注册的 `validate()`；结构编辑通过 `ShapeRegistry.ownsRequiredChild()` 保护复合图形子部件 | 默认代码装配仍安装 `basic`，因此 Phase 1 图形不变；若某个可选图形未加载，`create <kind>` 报 `error: unknown shape type` | 参数或单位错误转为 `ProviderParseError`；非法/不一致的读回由校验器拒绝，且不替换当前文档 |
| `CommandPlugin` | 提供无需修改核心命令分派的 CLI 命令 | `StatsCommand`、`DirCommand` | [`Session.runInstruction`](../src/ui/Session.ts) 通过 `PluginHost.command(words)` 查找并执行；同一文件中的 `usage()` 动态列出已注册命令的 `help` | 未加载的命令不出现在 `help` 中，执行时由核心解析器报 `error: unknown command: <name>` | 命令抛错由 `Session` 捕获并输出错误，CLI 继续可用；命令名与核心命令或已注册命令冲突时安装阶段拒绝 |
| `TreeDecorator` | 为结构树行追加名称侧或行尾标签 | `BoxLabelDecorator` 注册名 `box-label`；`ModifiedStarDecorator` 注册名 `modified-star` | [`TreeRenderer.decorations`](../src/ui/TreeRenderer.ts) 按注册顺序调用装饰器 | 无装饰器时仍使用原 `tree` 渲染路径；标签为空，Phase 1 树输出保持原样 | 装饰器异常由包含 `Rendering.outcome()` 的命令边界捕获；当前会话仍可继续执行 |
| `AttributeHandler` | 定义某个属性在特定图形上的领域语义 | `BoxAttributeHandler` 注册名 `box-attributes`，处理 `box.fill` 与 `box.label` | [`AttributeWriter.applyRaw`](../src/editor/AttributeWriter.ts) 调用 `handles()`；[`AttributeWriter.applyHandler`](../src/editor/AttributeWriter.ts) 用同一个 `UnitOfWork` 调用 `parse()`、`apply()`、提交并记录一条事件 | 回落到 Phase 1 的 `ATTRIBUTES` 规则；合法属性照常修改，未定义属性报 `error: unknown attribute: <attr>` | 多个处理器同时命中时拒绝执行；处理器抛错时回滚整个事务，不继续执行默认处理 |

四个扩展点都由类或类的实例实现，而不是函数注册表。插件通过
`PluginContext.registerShape()`、`registerCommand()`、`registerDecorator()` 和
`registerAttributeHandler()` 把实现交给宿主。

## 4. 命令插件

### 4.1 `stats`

`StatsPlugin` 独立于核心命令表，通过 `CommandPlugin` 接入。命令不接受参数，
且要求已有文档。

```text
svg> stats
rect: 2  circle: 1  text: 1  (total 4, containers 2)
```

遍历规则：

- 从根 SVG 的直接子节点开始，按当前子节点顺序深度优先遍历。
- 根 SVG 不计入统计。
- 普通 `g`、`box` 容器计入 `containers`。
- `box` 内部的矩形和文字作为叶子照常计数。
- 图形类型按首次出现顺序显示；`total` 是叶子图形总数。
- 空文档输出 `(total 0, containers 0)`。
- `stats` 只读文档，不创建提交，也不进入 undo/redo 历史。
- 未加载 `stats` 插件时，执行 `stats` 报未知命令；加载后出现在 `help` 的
  `plugins` 区域。

实现见 [`src/plugins/stats/index.ts`](../src/plugins/stats/index.ts)，测试见
[`tests/stats.test.ts`](../tests/stats.test.ts)。

### 4.2 `dir`

`DirCommand` 列出 CLI 进程当前工作目录的直接子项，不依赖 SVG 文档，因此未执行
`init` 或 `read` 时也可使用。

```text
svg> dir
[DIR]  docs
[FILE]  .env
[FILE]  demo.svg
[OTHER]  shortcut
```

输出规则：

- 当前目录取 `process.cwd()`，不会因 `read` 或 `save` 改成 SVG 文件所在目录。
- 不递归，不列 `.` 和 `..`，但保留其他以 `.` 开头的隐藏项。
- 目录、文件、其他项依次排列，同一组按名称升序排列。
- 每个条目前使用 `[DIR]`、`[FILE]` 或 `[OTHER]`，标记后跟两个空格。
- 空目录输出 `(empty directory)`。
- 读取失败输出 `error: cannot read directory: <path>`，随后仍可执行其他命令。
- 符号链接按目标分类；断开的链接或无法识别的条目归类为 `[OTHER]`。
- `dir` 不修改文档内容、dirty 状态、当前工作目录、undo/redo 历史，也不触发
  Phase 1 I/O 命令的撤销限制。

## 5. 属性扩展点与 `box`

### 5.1 `set` 的调用流程

执行 `set <id> <attr> <value>` 时，`AttributeWriter.applyRaw()` 按以下顺序处理：

1. 解析目标 id，查找当前文档中的元素。
2. 对所有已注册的 `AttributeHandler` 调用 `handles(node, attribute)`。
3. 恰好一个处理器命中时，由该处理器解析并修改文档。
4. 多个处理器命中时拒绝命令，不采用隐式优先级。
5. 没有处理器命中时，回落到核心 `ATTRIBUTES` 白名单。
6. 如果核心表也不支持该属性，返回 `error: unknown attribute: <attr>`。

属性处理器的完整上下文包括当前 `Document`、目标节点 id、目标节点对象、属性名、
已解析值以及当前 `UnitOfWork`。处理器可以更新多个行，但不得自行提交事务。

### 5.2 原子性与 undo/redo

`AttributeWriter.applyHandler()` 为一次 `set` 创建一个事务：

```text
handler.parse
  -> document.transaction()
  -> handler.apply(context)
  -> UnitOfWork.commit()
  -> history.record(one event)
```

因此：

- 即使处理器修改多个子部件，一次 `set` 仍只占一个 undo 单元。
- 一次 `undo` 恢复命令执行前的内容，一次 `redo` 恢复命令执行后的内容。
- 处理器在部分写入后抛错时，`UnitOfWork.rollback()` 丢弃全部暂存修改。
- 失败的命令不记录事件，文档内容和 undo/redo 历史保持执行前状态。
- 处理器失败后不会继续执行默认属性逻辑，避免掩盖错误或重复修改。

### 5.3 `box` 插件

创建命令：

```text
svg> create box n1 120 100 160 60 "开始" #f5a623
```

结构：

```text
g#n1 (data-kind="box")
├── rect#n1-rect
└── text#n1-label
    └── <text-node> "开始"
```

行为：

- 整个 `box` 在一个编辑事务中创建；任一派生 id 冲突时，整个命令失败。
- 派生 id 固定为 `<id>-rect` 和 `<id>-label`。
- 支持 `in` 子句，可作为普通容器参与 `move` 和嵌套。
- `ungroup` 拒绝复合图形。
- `set n1 fill ...` 修改内部矩形。
- `set n1 label ...` 修改内部文字子节点。
- 序列化保留 `data-kind="box"`。
- 未加载 `box` 插件时，带标记的 group 按普通 `g` 读入。

`BoxProvider` 实现通用的 `CompositeShapeProvider` 能力，包括图形匹配、树中显示名、
是否允许 ungroup、内容属性以及属性/内容目标的解析。核心通过这些公开能力处理
复合图形，不包含按 `box` 名称分支的创建或属性逻辑。

读回边界：

- 加载 `box` 后，每个 `g[data-kind="box"]` 必须直接拥有正确类型的
  `<id>-rect` 与 `<id>-label`，且标签文本元素必须有文本子节点。
- 结构缺失或类型错误时拒绝整个读入，不生成半成品 `box`，也不替换已有文档。
- 重复 id 属于全局文档错误，无论是否降级都必须拒绝整个读入。
- 删除、移动、分组 `box` 的必要子部件时，核心结构服务会拒绝操作。

实现见 [`src/plugins/box/index.ts`](../src/plugins/box/index.ts) 与
[`src/plugin/BuiltinProviders.ts`](../src/plugin/BuiltinProviders.ts)。

## 6. 树标签插件

| 注册名 | 输出位置 | 行为 |
| --- | --- | --- |
| `box-label` | 节点名称后 | `box` 容器显示为 `g#n1 (box)` |
| `modified-star` | 整行末尾 | 自上次保存以来版本发生变化的行追加 `*` |

两个标签互不感知。`TreeRenderer` 在实例中持有装饰器列表，并按安装顺序调用；
名称侧标签按顺序拼接，行尾标签按顺序拼接。默认装配先安装 `box-label`，再安装
`tree-star`，但两者使用不同位置，不产生覆盖。

### 6.1 dirty 语义

`modified-star` 不在模块级保存可变集合。它直接查询 `Document` 的保存基线和
MVCC 行版本：

- 当前行版本与保存快照中的同一行版本不同，则该行 dirty。
- 文本元素直接可见的 `PlainTextNode` 子行也参与比较，因为它决定该行显示内容。
- 不做序列化字符串比较，也不把叶子变化递归传播到所有祖先。

可观察结果：

- 新节点立即显示 `*`。
- 保存后 `*` 消失。
- 再次编辑后 `*` 出现。
- `undo` 回到保存点时 `*` 消失。
- `redo` 回到修改点时 `*` 恢复。
- 子图形内容变化只标记实际变化的行，不自动标记无关祖先容器。

没有装饰器时，树标签输出路径不会增加额外空格或字符，因此 Phase 1 树基线保持
逐字节一致。

## 7. 插件宿主与两种装配方式

### 7.1 同一个安装路径

两种装配方式都最终构造 `PluginDefinition` 并调用
[`PluginHost.install()`](../src/plugin/PluginHost.ts)。安装过程是：

1. 创建临时注册草稿 `PluginDraft`。
2. 调用插件的 `activate(draft, options)`。
3. 将草稿中的实际注册名与 `contributes` 声明进行集合比较。
4. 对图形、命令、装饰器和属性处理器执行重复注册预检。
5. 全部检查通过后一次性提交到正式注册表。

任一步失败都丢弃草稿，不留下部分注册。同一插件内部出现重复注册也会在提交前
拒绝，因此不会出现“前两个注册成功、第三个失败”的半安装状态。

### 7.2 方式 A：代码装配

| 比较项 | 方式 A：代码装配 | 方式 B：配置装配 |
| --- | --- | --- |
| 谁实例化插件 | 顶层组合根导入插件实例 | 配置加载器按模块字符串动态导入 |
| 谁决定插件集合 | 组合根源码 | `plugins.config.json` 条目 |
| 新增插件的主要变化 | 新插件包 + 一个顶层装配文件 | 新插件包 + 配置/依赖元数据 |
| 静态检查 | 完整 | 插件接口由运行时清单和契约测试校验 |
| 共同路径 | `PluginHost.install()` | `PluginHost.install()` |

代码装配位于 [`src/composition/defaultPlugins.ts`](../src/composition/defaultPlugins.ts)：

```ts
export function createDefaultPluginHost(): PluginHost {
  const host = new PluginHost();
  host.install(basicPlugin);
  host.install(boxPlugin);
  host.install(boxLabelPlugin);
  host.install(statsPlugin);
  host.install(dirPlugin);
  host.install(treeStarPlugin);
  return host;
}
```

优点是有完整静态类型检查、调试路径直接。新增编译期插件需要修改这个顶层装配
文件并重新构建；内核和既有插件无需修改。

### 7.3 方式 B：配置装配

配置装配由 [`src/plugin/PluginConfig.ts`](../src/plugin/PluginConfig.ts) 完成。
仓库根目录的 [`plugins.config.json`](../plugins.config.json) 当前装配六个默认模块：

```json
{
  "plugins": [
    { "module": "./dist/plugins/basic/index.js" },
    { "module": "./dist/plugins/box/index.js" },
    { "module": "./dist/plugins/box-label/index.js" },
    { "module": "./dist/plugins/stats/index.js" },
    { "module": "./dist/plugins/dir/index.js" },
    { "module": "./dist/plugins/tree-star/index.js" }
  ]
}
```

每个条目支持：

```json
{
  "module": "./dist/plugins/stats/index.js",
  "enabled": true,
  "options": {}
}
```

- `module`：必填，非空字符串。
- `enabled`：可选布尔值，缺省为 `true`；为 `false` 时完全跳过，不解析模块。
- `options`：可选普通对象，原样传给 `activate(context, options)`。
- 相对模块路径以配置文件所在目录为基准；裸包名按 Node/ESM 模块解析规则解析。
- 条目按配置数组顺序加载。

配置加载器只依赖字符串模块名和 ESM 动态导入，不包含具体插件包的导入、名称映射
或按插件名分支的逻辑。加载器位于装配一侧，不属于内核。

### 7.4 清单声明

每个插件目录都有 `package.json`，由 `contributes` 声明四类注册名：

```json
{
  "name": "@svg-editor-ts/plugin-box",
  "type": "module",
  "main": "./index.js",
  "contributes": {
    "shapes": ["box"],
    "commands": [],
    "decorators": [],
    "attributes": ["box-attributes"]
  }
}
```

四个类别缺省为空数组。配置加载器读取声明，插件激活后由 `PluginHost` 比较声明
集合与实际注册集合；类别和名称都必须一致。

### 7.5 失败与恢复

| 情况 | 输出或处理 |
| --- | --- |
| 模块解析失败或文件不存在 | `error: plugin not found: <module>` |
| 模块没有默认导出 | `error: plugin has no default export: <module>` |
| `contributes` 与实际注册不一致 | `error: plugin manifest mismatch: <name> (declared: ..., registered: ...)` |
| `activate` 或插件模块求值抛错 | `error: plugin failed to activate: <name> (<reason>)` |
| 注册名重复，包括与核心命令冲突 | `error: duplicate registration: <category>/<name>` |
| 配置文件语法或顶层结构非法 | `error: invalid plugin config`，改用默认代码装配启动 |

单个插件失败只丢弃该插件，已成功安装的插件保留，后续条目继续加载，CLI 不退出。
配置整体非法时才回退到完整的默认代码装配。

### 7.6 新增插件

采用方式 A 时：

1. 新建插件包，提供与 `package.json#contributes` 一致的默认 `PluginDefinition`。
2. 在 `src/composition/defaultPlugins.ts` 导入并 `install()`。
3. 重新构建后启动。

采用方式 B 时：

1. 完成插件包及清单。
2. 在 `plugins.config.json` 增加模块条目。
3. 保留既有运行源码不变，直接通过 `--config` 启动。

## 8. `dir` 的适配器设计

`dir` 将“列出目录”的用例与“Node 文件系统”这一具体平台能力分开：

| 角色 | 类型或类 | 职责 |
| --- | --- | --- |
| Target（目标接口） | `DirectoryReader` | 只暴露 `read(path): DirectoryReadResult` |
| Adapter（适配器） | `NodeDirectoryReader` | 把 `node:fs` 的 `readdirSync`、`statSync` 结果转换为入口对象和统一结果 |
| Adaptee（被适配者） | Node 文件系统 API | 执行真实目录读取、类型判断和符号链接目标查询 |
| Client（客户端） | `DirCommand` | 获取当前目录、调用端口、排序、格式化并返回文本 |
| Value object | `DirectoryEntry` | 封装名称与 `directory`、`file`、`other` 三种类型 |

这是对象适配器：`NodeDirectoryReader` 通过组合调用 `node:fs`，没有修改或继承
文件系统对象。`DirCommand` 只依赖 `DirectoryReader`，因此测试可注入
`FakeReader`，生产环境注入 `NodeDirectoryReader`。

调用关系：

```text
DirCommand.execute()
  -> process.cwd()
  -> DirectoryReader.read(path)
       -> NodeDirectoryReader
            -> readdirSync(path, { withFileTypes: true })
            -> statSync(...), only for symbolic links
  -> sort by kind, then name
  -> format [DIR], [FILE], [OTHER]
```

`DirCommand` 也可以注入 `cwd` 函数，测试无需修改全局工作目录。测试覆盖：

- 测试替身：混合目录/文件/其他项、隐藏项、稳定排序、空目录、读取失败。
- 真实适配器：临时目录中创建目录和文件，再通过 `NodeDirectoryReader` 读取。
- 文档隔离：未初始化时可用；已有文档时执行不改变文档深度、dirty 状态或历史。
- 两种装配：固定目录和固定输入下输出逐字节一致。

## 9. 架构决策记录（ADR）

以下四项均标记为 accepted，详细版本见
[`docs/Phase2Decisions.md`](../docs/Phase2Decisions.md)。

### ADR-1：属性处理器使用暂存式 Unit of Work

**背景**：一个属性修改可能涉及复合图形的多个子部件，同时必须表现为一次 undo。

**决定**：处理器获得当前 `UnitOfWork` 和公开的 `Document` 上下文，只能写入暂存
事务；由 `AttributeWriter` 统一提交并记录一条事件。多个处理器同时命中时拒绝
命令，不按注册顺序隐式覆盖。处理器失败时回滚整个事务，并跳过默认处理。

**结果**：一次 `set` 是一个原子 undo 单元；部分写入不会泄漏；处理器冲突具有
明确行为。

### ADR-2：结构不完整的 `box` 拒绝整次读入

**背景**：`box` 必须始终保持矩形和标签子部件，不能把缺失字段的对象暴露给编辑
核心。

**决定**：`box` 插件通过 `ShapeProvider.validate()` 在替换文档之前检查所有
`g[data-kind="box"]`。必要子部件缺失或类型错误时拒绝整个 SVG；未安装 `box`
插件时，该标记 group 按普通 `g` 读入。重复 id 始终拒绝，不能靠降级消除。

**结果**：不会出现半成品 `box`；失败读入保留原文档和历史；卸载插件时仍可读取
相同文件。

### ADR-3：dirty 标签比较 MVCC 版本，不传播到祖先

**背景**：dirty 标签需要正确处理新建、保存、再编辑、undo、redo 和文本子节点。

**决定**：保存点是 `persistedCommit`。每个树行比较当前版本与保存快照中的版本；
文本元素额外比较直接可见的 `PlainTextNode` 子行。不比较序列化字符串，也不
把叶子变化递归传播给祖先。

**结果**：新节点立即 dirty；`undo` 回到保存点后星号消失；`redo` 恢复星号；
无关容器保持干净。

### ADR-4：两种装配共享暂存注册和清单校验

**背景**：配置装配不能绕过代码装配的契约检查，也不能因一个坏插件破坏已成功
插件或导致 CLI 退出。

**决定**：配置加载器解析默认导出和 `package.json#contributes`，构造
`PluginDefinition` 后调用与代码装配相同的 `PluginHost.install()`。安装先写入
草稿，完成清单一致性、重复注册和激活异常检查后整体提交。

**结果**：清单不一致、激活失败和重复注册不会留下部分状态；两种装配在插件集合
相同时产生逐字节一致的输出。

## 10. 测试与交付证据

### 10.1 验证结果

本仓库当前验证结果：

| 命令 | 结果 |
| --- | --- |
| `npm run check` | TypeScript strict 检查和 ESLint 通过，0 warning |
| `npm test` | 16 个测试文件，162 个测试通过 |
| `npm run build` | TypeScript 构建通过，并复制插件清单到 `dist` |
| `npm run verify:assembly` | 代码装配与配置装配输出逐字节一致 |

### 10.2 测试矩阵

| 测试文件 | 覆盖内容 |
| --- | --- |
| [`tests/plugin.test.ts`](../tests/plugin.test.ts) | 默认装配、清单不一致、跨插件和插件内部重复注册、激活失败回滚 |
| [`tests/plugin-config.test.ts`](../tests/plugin-config.test.ts) | 顺序加载、禁用项、options、模块缺失、无默认导出、清单不一致、激活失败、重复注册、非法配置回退 |
| [`tests/attributes.test.ts`](../tests/attributes.test.ts) | `box` 的 `fill`/`label` 各自 undo/redo、部分写入回滚、多处理器拒绝、核心属性回退 |
| [`tests/decorators.test.ts`](../tests/decorators.test.ts) | `(box)` 与 `*` 并存、保存/编辑/undo/redo 状态机、祖先不传播 |
| [`tests/dir.test.ts`](../tests/dir.test.ts) | 测试替身、真实临时目录、隐藏项、排序、空目录、读取失败、未初始化可用 |
| [`tests/stats.test.ts`](../tests/stats.test.ts) | 首次出现顺序、容器计数、空文档、无历史变更、动态 `help` |
| [`tests/box-invariants.test.ts`](../tests/box-invariants.test.ts) | 畸形 box 拒绝读入、必要子部件保护、未加载插件时降级 |

### 10.3 指标

指标由 [`docs/metrics/generate.mjs`](../docs/metrics/generate.mjs) 从 Git 引用
`final` 和 `p2` 生成，结果是
[`docs/metrics/report.md`](../docs/metrics/report.md)。行数按非空 TypeScript
源码行统计；圈复杂度是 TypeScript AST 上的确定性决策点计数。Phase 2 新增和
修改的文件清单与职责见
[`docs/metrics/files.md`](../docs/metrics/files.md)。

| 责任域 | 文件数（前→后） | 行数（前→后） | 复杂度（前→后） | 增量 |
| --- | ---: | ---: | ---: | ---: |
| core | 111 → 112 | 10,260 → 10,843 | 1,374 → 1,432 | +58 |
| assembly | 0 → 3 | 0 → 465 | 0 → 84 | +84 |
| plugin | 0 → 6 | 0 → 366 | 0 → 57 | +57 |

脚本运行方式：

```sh
npm run metrics
node docs/metrics/generate.mjs --write
```

第一条打印报告，第二条更新 `docs/metrics/report.md`。

### 10.4 关键文件清单

| 路径 | 职责 |
| --- | --- |
| [`src/plugin/ShapeProvider.ts`](../src/plugin/ShapeProvider.ts) | 图形扩展契约与复合图形能力 |
| [`src/plugin/ExtensionPoints.ts`](../src/plugin/ExtensionPoints.ts) | 命令、树标签、属性处理器及插件定义 |
| [`src/plugin/Registry.ts`](../src/plugin/Registry.ts) | 图形注册、查找、读回校验和必要子部件查询 |
| [`src/plugin/PluginHost.ts`](../src/plugin/PluginHost.ts) | 暂存注册、清单校验、冲突检查、提交与回滚 |
| [`src/plugin/PluginConfig.ts`](../src/plugin/PluginConfig.ts) | 配置解析、ESM 加载、诊断和非法配置回退 |
| [`src/composition/defaultPlugins.ts`](../src/composition/defaultPlugins.ts) | 代码装配组合根 |
| [`src/plugins/basic/index.ts`](../src/plugins/basic/index.ts) | Phase 1 基础图形插件 |
| [`src/plugins/box/index.ts`](../src/plugins/box/index.ts) | `box` 图形与属性处理器 |
| [`src/plugins/box-label/index.ts`](../src/plugins/box-label/index.ts) | `(box)` 树标签 |
| [`src/plugins/stats/index.ts`](../src/plugins/stats/index.ts) | `stats` 命令 |
| [`src/plugins/dir/index.ts`](../src/plugins/dir/index.ts) | `dir` 命令、目录端口与 Node 适配器 |
| [`src/plugins/tree-star/index.ts`](../src/plugins/tree-star/index.ts) | `modified-star` 树标签 |
| [`src/editor/AttributeWriter.ts`](../src/editor/AttributeWriter.ts) | 属性处理分派、事务提交、undo 事件与回滚 |
| [`src/ui/Session.ts`](../src/ui/Session.ts) | 插件命令分派、动态 help 和错误边界 |
| [`src/ui/TreeRenderer.ts`](../src/ui/TreeRenderer.ts) | 名称侧/行尾标签渲染与顺序 |
| [`scripts/verify-assembly.mjs`](../scripts/verify-assembly.mjs) | 双装配逐字节一致性验收 |

## 11. AI 建议的检查与修正

实现过程中，AI 建议作为候选方案处理，最终结果以仓库代码、Phase 1 行为和测试
为准。主要记录如下：

- 接受并调整：借鉴参考实现的暂存注册思路，但改为 TypeScript 的
  `PluginDraft -> preflight -> commit`，并加入插件内部重复名检查和统一错误格式。
- 接受并验证：属性处理器共享一个 `UnitOfWork`，由 `AttributeWriter` 统一提交；
  用“部分写入后抛错”的测试确认整体回滚。
- 修正：dirty 语义采用 MVCC 行版本而非序列化文本比较；文本元素的直接
  `PlainTextNode` 子行也纳入比较。
- 修正：不把畸形 `box` 静默解释为普通 group；插件已加载时整次读入失败，只有
  未加载插件时才按普通 `g` 降级。
- 舍弃：没有照搬参考实现的 DLL/ABI 或额外中间表示。TypeScript 侧的
  `PluginDefinition`、对象注册表和 `PluginHost` 已足以提供稳定边界。
- 舍弃：没有使用模块级 dirty 集合或按插件名分支的配置映射；前者会破坏会话
  隔离，后者会破坏扩展点的开闭原则。
