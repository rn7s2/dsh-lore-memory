# dsh-lore-memory

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugin that gives the agent two kinds of persistent notes, kept per workspace. The design is in [RFC 0001](docs/rfcs/rfc-0001.md).

- **Lore**: rules you want followed in a workspace, such as "use pnpm, never npm". Lore changes only when you ask. The model gets the current lore every turn.
- **Memory**: knowledge the agent keeps for itself (constraints, conventions, decisions, procedures, facts). The agent curates it freely. The model gets it once, when an agent starts.

Both are searchable, in Chinese as well as English (jieba segmentation plus pinyin), on macOS, Linux x64, and Windows x64.

## Install

```sh
git clone https://github.com/rn7s2/dsh-lore-memory.git
```

Then ask the agent in DSH to install the bundle from that directory (Plugin Manager → `install_bundle` with the absolute path). The package ships its built `lib/` and the vendored tokenizer, so it has no install scripts and no runtime dependencies.

Requires DeepSeek Harness **0.3.0-rc.2+** (below 0.4.0) and Node.js 24.22.3+ in the 24.x line or 26.13.1+.

On Linux x64, the tokenizer is upstream's Ubuntu 22.04 build, so it needs glibc 2.32 or newer (Ubuntu 22.04+, Debian 12+). Alpine and other musl-based distributions are not supported.

On Windows x64, the tokenizer is upstream's MSVC build, so it needs the Microsoft Visual C++ 2015-2022 Redistributable (`MSVCP140.dll`, `VCRUNTIME140.dll`, and `VCRUNTIME140_1.dll`). Most machines that run other desktop apps already have it; without it the store reports itself as read-only with the load error, and listing and injection still work. The Windows build cannot open its dictionary from a path that is not plain ASCII (a user profile such as `C:\Users\张三`), so the plugin hands it the folder's 8.3 short name instead; on a volume that keeps no short names the store is read-only with that reason. In the `dbPath` setting, `~\` works like `~/`.

## Scopes

An entry belongs to the workspace folder it was written in. A session sees the entries of its own workspace and of every parent folder, matched on whole path components: `/work/acme` sees `/work`, while `/work/acme-other` does not see `/work/acme`. Windows paths work the same way (`C:\work\acme` sees `C:\work`, and the drive root `C:\` is a folder like any other). A session writes to its own workspace; a `lore` or `memory` call may name a parent folder explicitly and write there instead, so the agent can write broadly but never into a child or sibling. Workspaces are identified by their real path (symlinks resolved), so a symlinked path to a parent is the same scope; on Windows the real path also restores the on-disk casing, so two spellings of one folder are the same scope. A subagent reads and writes its parent session's workspace.

## How notes reach the model

- **Memory** is rendered into the system prompt (`<workspace-memory>`) when an agent's prompt is first built, and stays unchanged for that session. It survives compaction and resume. Memory added later is found with the `memory` tool.
- **Lore** is inserted as a fresh `<workspace-lore>` message at the start of every turn, just before that turn's new input. Earlier copies stay in place, so the prompt cache stays valid. Lore added by another session shows up at the next turn. When the last rule is removed, one turn announces that the earlier rules are withdrawn.

Both are grouped by scope, nearest first.

## Tools

| tool | actions | approval |
|---|---|---|
| `lore` | `query`, `add`, `edit`, `remove` | every change asks you through the host's approval prompt; in Full Access (no sandbox, prompts off) it applies directly; with prompts off in any other mode the agent cannot change lore |
| `memory` | `query`, `add`, `update`, `remove`; every entry has a `kind` | none |

Both tools take an optional `workspace`: an absolute path that is the session workspace or one of its parent folders. A change lands in that scope instead of the session workspace, and the approval prompt for lore names it. Without `workspace`, changes land in the session workspace, exactly as before. `query` takes no `workspace`, because it already covers the session workspace and its parents.

`query` with search terms returns entries matching **any** term, ranked by `bm25`, so entries matching more terms, and rarer ones, come first. Prefix matches (`test` finds `testing`) and pinyin (`zhoujielun` finds `周杰伦`) are intended. Without terms, `query` lists every visible entry, nearest scope first. Results are presented as reference knowledge, and each one shows its scope.

## Commands

| command | without argument | with argument |
|---|---|---|
| `/lore` | list visible lore | add the text as lore in this workspace (no approval: you typed it) |
| `/memory` | list visible memory | ask the agent to update this workspace's memory accordingly |

`/lore` only adds. To edit or remove lore, ask the agent and approve the change.

## Web page

The plugin adds a **Lore & Memory** entry to the sidebar, directly under **Automation tasks**, and one page for every scope:

- A breadcrumb over absolute path prefixes, starting at **All scopes**, with the child folders and their subtree counts. **All scopes** covers every drive; on Windows the next crumb is the drive root (`C:`).
- Two tabs, **Lore** and **Memory**, listing the entries stored at or below the selected prefix, with counts.
- Add, edit, and delete in place; memory entries also pick a kind. The scope field opens prefilled with the current breadcrumb path and selected, suggests the known folders, and accepts any absolute path whose folder exists; at **All scopes** it starts empty. A fresh profile can therefore add its first entry. A new entry needs a folder below the filesystem root; edits and deletes keep working for a folder that has since disappeared, and for entries an agent stored at the root.
- Long entries show three lines with **Show more / Show less**.
- Deleting asks inline beside the row's Delete action, not below the entry.
- A search field above the list runs the same bm25 search as the `lore` and `memory` tools, scoped to the current prefix and tab.
- One view lists at most 500 entries; when it is truncated, the page says so and narrowing the scope shows the rest.

This is the user's surface, so it edits any scope directly, including a parent folder, without the agent's approval step. It writes with `author = user` because the user performed the action; the agent's tools keep their own rules, including the approval for lore and the optional named workspace. A read-only or unavailable database is reported in a banner, and writes are disabled.

The page and the Host share one Remote specification (`src/remote.ts`): the browser mounts five operations (`overview`, `entries`, `create`, `update`, `delete`) under `ctx.remote.loreMemory`, and the Host registers the same descriptors at activation. Every browser-supplied field is checked by a strict codec before it reaches the store.

## Configuration

```yaml
- id: lore-memory
  name: dsh-lore-memory
  config:
    dbPath: ~/.dsh/lore-memory.db   # default; shared by every DSH profile
    searchLimitDefault: 8           # results when a query gives no limit (1-100)
```

## Storage and failures

There is one SQLite database (WAL mode) per machine, holding the entries and an FTS5 index that triggers keep in step with every write. Several DSH processes can use it at once. A write that finds the database locked retries without blocking the host, and fails with "busy, try again" after about 5 seconds.

Failures are reported and never break the session:

- **Tokenizer missing or tampered with**: every vendored file is checked against a pinned SHA-256 before it is loaded. If one fails, the store becomes read-only: listing and injection still work, while search and writes fail with the reason.
- **Database unavailable**: the tools and commands fail with the reason, and nothing is injected.
- **Changing an entry from a parent workspace without naming it**: refused, and the message says which `workspace` to pass instead.
- **Naming a workspace that is neither the session's nor a parent folder, or a relative path**: refused, and nothing is changed.

## Development

```sh
pnpm install
pnpm run check   # typecheck, tests, build, and verify the committed lib/ is fresh
```

The sources are in `src/`; `lib/index.js` (Host) and `lib/client.js` (browser module) are the committed esbuild output. The tests use temporary databases only.

`native/simple/` vendors the unmodified macOS, Linux x64, and Windows x64 binaries and dictionary of [wangfenjin/simple](https://github.com/wangfenjin/simple) v0.7.1 (MIT, see `native/simple/LICENSE`). The Windows file keeps its upstream name, `simple.dll`. Their hashes are pinned in `src/tokenizer.ts`; `.gitattributes` stops Git from rewriting the vendored dictionary's line endings on a Windows checkout, which would otherwise break the pinned hashes.

## License

MIT
