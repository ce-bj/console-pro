# 知识画像 AI 总结 Skill · 研发接入说明

知识画像 AI 总结的 Skill 在 `../knowledge-profile-skill/`，本文件夹是配套的研发与测试材料。Skill 可以交给任意支持工具调用的智能体系统。**提示词 / Skill 固定不变，分组与字段放在用户消息的任务 JSON 里**：测试时用现成的默认任务（见 `TESTING.md`），上线后由业务服务动态组装同样结构的 JSON 替换。它负责“在知识库中查找并总结”的字段，直取字段（公司名称、公司介绍、主营行业、所属行业、资质证书）由业务服务直接读取，不经过它。产品规则见 [知识库升级二期 · 第 1 章](../知识库升级二期.md#1-知识库画像)。

## 目录

Skill 和研发、测试材料分两个文件夹，装到智能体上的只有 Skill 文件夹：

```text
document/knowledge-base/
├── knowledge-profile-skill/          ← Skill，整个文件夹装到智能体上
│   ├── SKILL.md
│   └── references/
│       ├── search-guide.md
│       ├── exceptions.md
│       ├── examples.md
│       ├── input.schema.json
│       └── output.schema.json
└── knowledge-profile-dev/            ← 本文件夹：研发与测试材料，不装到智能体上
    ├── README.md                     本文件：研发接入说明
    ├── TESTING.md                    测试说明
    ├── PROMPT.md                     单文件提示词（不支持 Skill 的平台用它代替 Skill 文件夹）
    ├── defaults.json                 系统默认分组与字段（description 给用户，guide 给智能体）
    └── examples/                     发到对话框的任务 JSON 与样例结果
```

| 文件 | 给谁 | 作用 |
|---|---|---|
| `knowledge-profile-skill/SKILL.md` | 模型 | Skill 主文件：输入、工具、流程、判断规则、输出 |
| `knowledge-profile-skill/references/search-guide.md` | 模型 | kb_search 的入参、返回格式、检索语句写法、结果判断 |
| `knowledge-profile-skill/references/exceptions.md` | 模型 | 输入、工具、内容、输出四类异常的处理 |
| `knowledge-profile-skill/references/examples.md` | 模型 | 11 个典型情况的处理示例 |
| `knowledge-profile-skill/references/input.schema.json` | 模型 + 研发 | 任务输入结构；研发组装任务时按它校验 |
| `knowledge-profile-skill/references/output.schema.json` | 模型 + 研发 | 结果输出结构；研发收到结果时按它校验 |
| `PROMPT.md` | 模型 | 单文件版本，内容与 Skill 文件夹等价 |
| `defaults.json` | 研发 | 系统默认分组与字段：`description` 给用户看（原型与文档以此为准），`guide` 只给智能体，组装任务时附加 |
| `TESTING.md` | 测试 | 在智能体中跑通的步骤、检查项、异常场景和记录表 |
| `examples/default-task.json` | 测试 | 全部 16 个默认 AI 总结字段的任务，直接作为用户消息发送 |
| `examples/tasks-by-group/*.json` | 测试 | 按分组拆分的任务，给工具调用步数有限的平台 |
| `examples/sample-task.json` / `sample-result.json` | 测试 + 研发 | 含自定义字段的小样例及各状态的期望输出 |

## 接入方式

| 智能体系统 | 做法 |
|---|---|
| 支持 Agent Skills（如 Claude Code / Claude Agent SDK） | 把 `knowledge-profile-skill/` 整个文件夹放到 skills 目录；任务 JSON 作为用户消息发送 |
| 只支持系统提示词 | 使用 `PROMPT.md` 中的系统提示词与用户消息模板 |
| 自研编排 | 系统提示词 = `knowledge-profile-skill/` 中的 `SKILL.md` 正文 + `references/search-guide.md` + `references/exceptions.md`；示例按需追加。或直接用 `PROMPT.md` |

所有方式都需要挂载 MCP 服务：

| 项目 | 值 |
|---|---|
| MCP 服务名（serverName） | `knowledge`（在配置中定义，决定工具前缀） |
| 工具全名（给模型用） | `mcp__knowledge__kb_search` |

模型只依赖 `kb_search` 的以下约定，研发接口确定后请核对：

- 入参（服务端 `tools/list` 声明）：`query`（必填 string）、`topK`（integer，默认 5）、`searchMode`（`knn` / `bm25` / `hybrid`，默认 `hybrid`）、`productGroupId`（string，默认空）。模型的用法写在 `knowledge-profile-skill/references/search-guide.md` 1.1：一般 `topK: 8`，首次 `hybrid`，重试时精确词用 `bm25`、概念类用 `knn`，画像任务不传 `productGroupId`。入参变化时同步更新 `SKILL.md`、`PROMPT.md`、`search-guide.md`。
- 返回为标准 MCP 工具结果：`content[0].text`（与 `structuredContent.result` 相同）是一段 Markdown，首行 `共 N 条（模式 X，语义降级=是/否）：`，之后每条以 `序号. [score=…]` 开头；`isError` 表示调用是否失败。模型的拆条和判断规则写在 `knowledge-profile-skill/references/search-guide.md` 1.2。
- 当前条目只有正文和分数，没有标题、ID、知识库类型、更新时间，所以来源只能用原文片段（`quote`）核对，行业资料和过期资料只能靠正文判断。**建议后端在每条下面补一行说明**，例如 `来源：《联系我们》 | ID: chunk_8f21 | 类型：企业知识 | 更新：2026-10-01`。Skill 已经写好“条目里有就用”，补上后不用改提示词，来源核对和排除行业资料都会更准。
- 企业、门户、权限、只检索“已启用且学习完成”的知识，由服务端按会话绑定，模型不传。
- 相关知识正在学习时，如果能在条目或错误信息中写明“学习中”，模型会输出 `pending`；不写也可以，模型会按没有资料处理。
- 失败时返回 `isError: true`，文本写明原因（超时、限流、参数错误），模型会按 Skill 中 `exceptions.md` 的 B 类重试或标记失败。
- `语义降级=是` 时模型会改用关键词思路检索，并在 `warnings` 记 `SEMANTIC_DEGRADED`，方便排查向量服务。

## 业务服务要做的事

1. **组装输入**（`knowledge-profile-skill/references/input.schema.json`）：
   - 根据操作确定字段范围：首次生成 / 全部重新生成（保留手动）= 所有非手动的 AI 总结字段；覆盖手动 = 全部 AI 总结字段；单字段 = 该字段。
   - `groups` 只放本次要生成的字段，直取字段和不覆盖的手动字段不放入；分组名、分组描述、字段名、字段描述取当前保存的配置（系统默认或用户自定义）。
   - 系统默认分组和字段按 ID 从本文件夹的 `defaults.json` 附加 `guide`（给智能体的详细要求，页面不展示、用户不能编辑）；用户自定义的分组和字段不带 `guide`。
   - `context` 填直取的公司名称、所属行业，帮助模型判断资料是否属于本企业。
   - 现有画像内容不放入输入，避免模型用旧结果证明自己。
2. **调用智能体**，记录本次所有 `kb_search` 调用及返回，用于校验来源。
3. **校验输出**（`knowledge-profile-skill/references/output.schema.json`）：
   - 不合法 JSON 或不符合 schema → 整个任务重试 1 次，仍失败则所有字段保留原内容并标记读取失败；
   - 丢弃不在本次任务中的 `fieldId`；
   - 每条 `sources.quote` 必须是本次 `kb_search` 返回文本的原文片段（去掉空白后做子串比对），对不上的来源删除，删除后无来源的 `ready` 按 `missing` 处理；有 `ref` 时也可以按 ID 核对；
   - 执行期间被删除、改名或手动编辑的字段，丢弃迟到结果。
4. **写回画像**：

| status | 页面状态 | 写回 |
|---|---|---|
| `ready` | 可用 | 写入内容与来源，标记 AI 总结，更新“生成于” |
| `missing` | 资料不足 | 内容置空 |
| `conflict` | 来源冲突 | 保存候选值，用户选择“采用”后才提供给智能体 |
| `pending` | 知识学习中 | 内容置空，学习完成后可重新生成 |
| `error` | 读取失败 | **保留原内容和原维护方式**，显示错误原因，可重试 |

`missingParts` 和 `note` 可展示给运营，帮助判断要补充哪些资料。

5. **兜底**：

| 情况 | 业务服务处理 |
|---|---|
| 模型输出不是合法 JSON 或不符合 `output.schema.json` | 整个任务重试 1 次；仍失败则所有字段保留原内容，记读取失败 |
| `fieldId` 不在本次任务中 | 丢弃该条 |
| `sources.quote` 在本次 `kb_search` 返回文本中找不到 | 删除该来源；删除后无来源则按 `missing` 处理 |
| 任务执行期间字段被删除、改名或手动编辑 | 丢弃迟到的结果，不覆盖新内容 |
| 模型在 `warnings` 中报 `SEMANTIC_DEGRADED` | 告警给检索服务负责人，排查向量服务 |

## 推荐运行参数

| 参数 | 建议 |
|---|---|
| 模型 | 支持工具调用、中文能力强的模型，如 `claude-sonnet-5-5`；字段多或资料复杂时用 `claude-opus-5-5` |
| temperature | 0–0.2（事实提取，不需要发散） |
| 单次任务字段数 | 不超过 20 个；更多时按分组拆成多个任务并行 |
| 检索上限 | 单字段 3 次，单任务 3 × 字段数且不超过 60 次（模型自行遵守，服务端也可限制） |
| 超时 | 单次 kb_search 10 秒；整个任务 3 分钟 |

## 修改与版本

- 修改系统默认字段：先改 `defaults.json`，再同步原型 `prototype/src/pages/knowledge-config/websiteProfile.ts` 和二期文档 §1.2。
- 修改规则：`knowledge-profile-skill/` 下的文件与 `PROMPT.md` 同步更新。Skill 文件夹只放模型要读的内容，研发、测试说明放在本文件夹。
- 修改 `defaults.json` 后重新生成 `examples/default-task.json` 和 `examples/tasks-by-group/`（只取 `source=ai` 的字段）。
- 回归：按 `TESTING.md` 用 `examples/default-task.json` 跑一遍，对照测试记录表。
