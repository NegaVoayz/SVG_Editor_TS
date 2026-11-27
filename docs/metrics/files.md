# Phase 2 文件清单与职责

本文按 `final` 到 `p2` 的差异列出 Phase 2 涉及的文件和职责。源码分类口径与
[`generate.mjs`](./generate.mjs) 一致：

- `core`：除插件包和装配文件之外的内核源码。
- `assembly`：`src/composition/`、`src/plugin/PluginHost.ts` 和
  `src/plugin/PluginConfig.ts`。
- `plugin`：`src/plugins/` 下的插件实现与清单。

[`report.md`](./report.md) 中的文件数、行数和复杂度统计覆盖目标引用中的全部
`src/**/*.ts`，而不只统计本页列出的差异文件。

## 1. 内核文件

| 文件 | 职责 |
| --- | --- |
| `src/cli/main.ts` | 解析 `--config`，加载指定装配，输出插件诊断后启动会话 |
| `src/editor/AttributeWriter.ts` | 分派属性处理器，在同一个事务中执行、提交、记录事件或回滚 |
| `src/editor/Editor.ts` | 接收属性处理器集合并暴露原始属性命令处理入口 |
| `src/editor/StructureService.ts` | 通过图形提供器保护复合图形的必要子部件 |
| `src/editor/attributes.ts` | 从 `CreateIntent.dimensions()` 统一检查创建尺寸 |
| `src/index.ts` | 导出默认代码装配，供测试和外部入口复用 |
| `src/io/SvgReader.ts` | 定义 `SvgReadValidator`，供图形插件在装载前校验解析树 |
| `src/model/document/Document.ts` | 保存持久化提交点、计算行版本变化，并在替换文档前运行读回校验 |
| `src/model/store/Hive.ts` | 维护历史下限，为行版本查询提供稳定的历史窗口 |
| `src/model/store/Snapshot.ts` | 提供指定快照中的行版本和前一版本查询 |
| `src/model/store/TreeStore.ts` | 暴露当前/指定提交的行版本接口 |
| `src/model/store/hiveState.ts` | 在 Hive 状态中加入 `historyFloor` |
| `src/planner/Planner.ts` | 将原始属性命令转发给 Editor，并把读回校验器传给 Document |
| `src/plugin/BuiltinProviders.ts` | 分离基础图形与 `box` 提供器；实现 `box` 读回校验和必要子部件识别 |
| `src/plugin/ExtensionPoints.ts` | 定义插件定义、上下文、命令、树标签、属性处理器和贡献清单契约 |
| `src/plugin/Registry.ts` | 管理图形提供器、读回校验器和必要子部件查询 |
| `src/plugin/ShapeProvider.ts` | 增加可选读回校验与必要子部件契约 |
| `src/plugin/index.ts` | 公开扩展点、插件宿主和配置加载接口 |
| `src/protocol/attr/AttributeCommand.ts` | 增加保留原始值、等待插件解析的 `RawAttributeCommand` |
| `src/protocol/cmd/CommandContext.ts` | 在命令上下文协议中加入原始属性设置入口 |
| `src/protocol/cmd/Create.ts` | 引入统一创建尺寸描述，并为插件创建意图预留扩展入口 |
| `src/protocol/refusal/Refusal.ts` | 增加多处理器冲突和必要复合子部件拒绝类型 |
| `src/ui/Parser.ts` | 将 `set` 构造为原始属性命令，并为未加载命令输出统一未知命令错误 |
| `src/ui/RefusalRenderer.ts` | 渲染属性处理器冲突和必要子部件拒绝信息 |
| `src/ui/Rendering.ts` | 将插件树标签和文档上下文注入树渲染器 |
| `src/ui/Session.ts` | 组装插件宿主，分派插件命令，动态生成 help，并提供命令错误边界 |
| `src/ui/TreeRenderer.ts` | 按注册顺序调用树标签并拼接名称侧/行尾标签 |

## 2. 装配层文件

| 文件 | 职责 |
| --- | --- |
| `src/composition/defaultPlugins.ts` | 代码装配组合根，按固定顺序安装六个默认插件 |
| `src/plugin/PluginHost.ts` | 暂存注册、比较贡献清单、检查重复、整体提交或丢弃草稿 |
| `src/plugin/PluginConfig.ts` | 读取 JSON 配置、动态导入 ESM 插件、读取清单、输出诊断并处理非法配置回退 |

以下非 TypeScript 文件支撑正式装配：

| 文件 | 职责 |
| --- | --- |
| `plugins.config.json` | 配置装配的默认六插件列表 |
| `scripts/copy-plugin-manifests.mjs` | 构建后将插件 `package.json` 复制到 `dist` |
| `scripts/verify-assembly.mjs` | 在固定临时工作目录比较代码装配与配置装配的输出 |
| `package.json` | 注册 `build`、`verify:assembly` 和 `metrics` 脚本 |

## 3. 插件文件

每行列出插件实现及其构建清单。`package.json#contributes` 必须与
`index.ts` 中实际注册的内容一致。

| 插件文件 | 清单文件 | 职责 |
| --- | --- | --- |
| `src/plugins/basic/index.ts` | `src/plugins/basic/package.json` | 注册 Phase 1 基础图形提供器 |
| `src/plugins/box/index.ts` | `src/plugins/box/package.json` | 注册 `box` 图形和 `box-attributes` 属性处理器 |
| `src/plugins/box-label/index.ts` | `src/plugins/box-label/package.json` | 为树中的 `box` 容器追加 `(box)` |
| `src/plugins/stats/index.ts` | `src/plugins/stats/package.json` | 提供只读图形统计命令 `stats` |
| `src/plugins/dir/index.ts` | `src/plugins/dir/package.json` | 提供 `dir` 命令、`DirectoryReader` 端口和 Node 适配器 |
| `src/plugins/tree-star/index.ts` | `src/plugins/tree-star/package.json` | 为 dirty 行追加 `*` |

## 4. 测试文件

| 文件 | 职责 |
| --- | --- |
| `tests/attributes.test.ts` | 验证属性事务、undo/redo、回滚、冲突和核心属性回退 |
| `tests/box-invariants.test.ts` | 验证畸形 `box` 拒绝读入、必要子部件保护和卸载降级 |
| `tests/decorators.test.ts` | 验证标签并存和 dirty 状态机 |
| `tests/dir.test.ts` | 验证目录端口测试替身、真实 Node 适配器、排序和文档隔离 |
| `tests/plugin-config.test.ts` | 验证配置顺序、options、禁用项、失败诊断和非法配置回退 |
| `tests/plugin.test.ts` | 验证默认安装、清单不一致、重复注册和激活回滚 |
| `tests/stats.test.ts` | 验证统计顺序、容器规则、空文档和历史隔离 |
| `tests/cli.test.ts` | 扩充插件接入后的 CLI 端到端回归 |
| `tests/editor.test.ts` | 扩充图形提供器和属性处理集成测试 |
| `tests/hive.test.ts` | 扩充历史下限和版本查询测试 |
| `tests/model.test.ts` | 扩充读回校验和模型集成测试 |

## 5. 验收对应

| 需求 | 主要文件 | 验证 |
| --- | --- | --- |
| 四个扩展点 | `src/plugin/ShapeProvider.ts`、`src/plugin/ExtensionPoints.ts` | `tests/plugin.test.ts` |
| `stats` 与 `dir` 命令 | `src/plugins/stats/`、`src/plugins/dir/` | `tests/stats.test.ts`、`tests/dir.test.ts` |
| 属性处理器契约 | `src/editor/AttributeWriter.ts`、`src/plugins/box/index.ts` | `tests/attributes.test.ts` |
| `box` 与读回边界 | `src/plugin/BuiltinProviders.ts`、`src/plugins/box/index.ts` | `tests/box-invariants.test.ts` |
| 树标签 | `src/ui/TreeRenderer.ts`、`src/plugins/box-label/`、`src/plugins/tree-star/` | `tests/decorators.test.ts` |
| 代码/配置装配 | `src/composition/defaultPlugins.ts`、`src/plugin/PluginConfig.ts` | `tests/plugin-config.test.ts`、`scripts/verify-assembly.mjs` |
