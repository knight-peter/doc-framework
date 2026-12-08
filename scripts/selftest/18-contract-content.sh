#!/usr/bin/env bash
# 18：契约内容健康（v4 contract-content 阶段）
#
# 覆盖：
#   26.1 v4 契约（所有权 + INV + SC 1:1）不报所有权/SC 缺失；
#   26.2 缺所有权声明 → 点名；
#   26.3 §1–§8 历史痕迹 → 点名；
#   26.4 §8.2 索引表/正文失配 → 点名；
#   26.5 audit --json 能把模块与 §7 体量输出成机器可读；
#   26.6 委托文件不存在 → 点名；
#   26.7 新契约出现 TRAP → 点名；
#   26.8 新能力契约出现 SC/Scenario → 点名；
#   26.9 schema4（9 章 + §8 指针 + 测试/验收.md）通过；
#   26.10 schema4 §8 复制 SC 表/正文、缺 测试/验收.md → 点名。
set -uo pipefail
D="$TMP/contract-content"
mk_project "$D"
mkdir -p "$D/doc-framework/能力"
cat > "$D/doc-framework/能力/工作流契约.md" <<'EOT'
# 工作流契约
<!-- capability-schema: 3 | 能力契约 -->
> 文档类型：能力契约 ｜ 主责：svc-order
## 1. 能力说明（人读层）
- **是什么**：跨模块流程集成。
- **为什么需要**：避免各端各自回写流程状态。
- **不做什么**：不含流程设计器。
- **谁在用**：见 `总契约.md` §7。
## 2. 统一约定
1. 流程定义集中登记。
## 5. 失败模式与降级
| 场景 | 判据 | 返回/表现 | 消费方应当 |
|---|---|---|---|
| 无令牌 | 无 | 401 | 重新登录 |
## 6. 关联代码
- `services/order/src/A.java`（入口）
EOT
cat > "$D/doc-framework/模块/订单/契约.md" <<'EOT'
<!-- doc-framework:docstruct 4.1.1 | 文档结构版本 -->
<!-- contract-schema: 4 | 9 章 -->
# 订单模块契约
> 模块形态：业务-CRUD ｜ 主责服务：svc-order
> **本契约拥有**：订单状态机
> **委托给**：`能力/工作流契约.md`（流程）
> **本契约不拥有**：字段级（→ 接口.md）
## 1. 模块定位
订单。
## 2. 边界约定
无。
## 3. 数据模型
订单主表。
## 4. 接口概览
`/list`。
## 5. 应用落点
| 应用 | 代码路径 | 说明 |
|---|---|---|
| svc-order | `services/order/src/A.java` | 入口 |
## 6. 标杆参考
无。
## 7. 不变量
### 7.1 不变量（必须 / 不得）
| ID | 规则 | 违反症状 | 关联接口 |
|---|---|---|---|
| INV-订单-01 | 必须校验登录态 | 返回 401 | `/list` |
## 8. 测试与验证
> 验收场景 `SC-订单-NN` 的唯一事实源：`模块/订单/测试/验收.md`（由 /module-doc 维护；/module-test 只读）。
## 9. 生产环境 SQL 执行登记
| 日期 | 所属服务 | 文件 | 影响摘要 | 状态 |
|---|---|---|---|---|
| — | — | — | 无 | — |
EOT
mkdir -p "$D/doc-framework/模块/订单/测试"
cat > "$D/doc-framework/模块/订单/测试/验收.md" <<'EOT'
# 订单验收场景
<!-- doc-framework:docstruct 4.1.1 | 文档结构版本 -->
<!-- test-schema: 1 | 验收场景唯一事实源 -->
> 本文件整体是 SC 的唯一事实源。
## 验收场景
| ID | 场景短名 | 关联 INV | 对应接口 |
|:--:|----------|----------|----------|
| SC-订单-01 | 列表 | INV-订单-01 | `/list` |
#### Scenario: SC-订单-01 列表
- **WHEN** 请求列表
- **THEN** 返回 200
EOT
OUT=$(run "$D" check)
assert_ngrep "$OUT" '缺「本契约拥有' 'v4 契约有所有权声明：不报缺失' 'v4 契约仍报缺所有权'
assert_ngrep "$OUT" '测试/验收.md 索引表/正文数量不一致' 'v4 契约 SC 1:1：不报失配' 'v4 契约仍报 SC 失配'

# schema4：9 章 + §8 指针 + 测试/验收.md → 通过
S4="$D/doc-framework/模块/订单4"
mkdir -p "$S4/测试"
cat > "$S4/契约.md" <<'EOT'
<!-- doc-framework:docstruct 4.0.0 | 文档结构版本 -->
<!-- contract-schema: 4 | 9 章；§8 指针 → 测试/验收.md；§9 生产 SQL -->
# 订单4模块契约
> 模块形态：业务-CRUD ｜ 主责服务：svc-order
> **本契约拥有**：订单状态机
> **委托给**：`能力/工作流契约.md`（流程）
> **本契约不拥有**：字段级（→ 接口.md）
## 1. 模块定位
订单4。
## 2. 边界约定
无。
## 3. 数据模型
订单主表。
## 4. 接口概览
`/list`。
## 5. 应用落点
| 应用 | 代码路径 | 说明 |
|---|---|---|
| svc-order | `services/order/src/A.java` | 入口 |
## 6. 标杆参考
无。
## 7. 不变量
### 7.1 不变量（必须 / 不得）
| ID | 规则 | 违反症状 | 关联接口 |
|---|---|---|---|
| INV-订单4-01 | 必须校验登录态 | 返回 401 | `/list` |
## 8. 测试与验证
> 验收场景 `SC-订单4-NN` 的唯一事实源：`模块/订单4/测试/验收.md`（由 /module-doc 维护；/module-test 只读）。
## 9. 生产环境 SQL 执行登记
| 日期 | 所属服务 | 文件 | 影响摘要 | 状态 |
|---|---|---|---|---|
| — | — | — | 无 | — |
EOT
cat > "$S4/测试/验收.md" <<'EOT'
# 订单4验收场景
<!-- doc-framework:docstruct 4.0.0 | 文档结构版本 -->
<!-- test-schema: 1 | 验收场景唯一事实源 -->
> 本文件整体是 SC 的唯一事实源。
## 验收场景
| ID | 场景短名 | 关联 INV | 对应接口 |
|:--:|----------|----------|----------|
| SC-订单4-01 | 列表 | INV-订单4-01 | `/list` |
#### Scenario: SC-订单4-01 列表
- **WHEN** 请求列表
- **THEN** 返回 200
EOT
OUT=$(run "$D" check)
assert_ngrep "$OUT" '❌' 'schema4 契约（9 章 + §8 指针）：无硬错误' 'schema4 契约仍有硬错误'

# schema4 §8 复制 SC 表/正文 → 点名
python3 - "$S4/契约.md" <<'PY'
import sys
p=sys.argv[1]
s=open(p,encoding='utf-8').read()
s=s.replace('> 验收场景 `SC-订单4-NN` 的唯一事实源：`模块/订单4/测试/验收.md`（由 /module-doc 维护；/module-test 只读）。',
'''> 验收场景 `SC-订单4-NN` 的唯一事实源：`模块/订单4/测试/验收.md`（由 /module-doc 维护；/module-test 只读）。
| ID | 场景短名 |
|---|---|
| SC-订单4-01 | 列表 |
#### Scenario: SC-订单4-01 列表
- **WHEN** 请求列表
- **THEN** 返回 200''')
open(p,'w',encoding='utf-8').write(s)
PY
OUT=$(run "$D" check)
assert_grep "$OUT" '契约 §8 只能是指针' 'schema4 §8 带 SC：check 点名' 'schema4 §8 带 SC：未点名'

# schema4 缺 测试/验收.md → 点名
rm -rf "$S4/测试"
OUT=$(run "$D" check)
assert_grep "$OUT" '契约缺 测试/验收.md' 'schema4 缺验收：check 点名' 'schema4 缺验收：未点名'
rm -rf "$S4"

# 坏契约：去所有权 + 历史痕迹 + 验收.md 重复 SC ID
python3 - "$D/doc-framework/模块/订单/契约.md" "$D/doc-framework/模块/订单/测试/验收.md" <<'PY'
import sys
p, acc = sys.argv[1], sys.argv[2]
s=open(p,encoding='utf-8').read()
s=s.replace('> **本契约拥有**：订单状态机\n','')
s=s.replace('> **委托给**：`能力/工作流契约.md`（流程）\n','')
s=s.replace('> **本契约不拥有**：字段级（→ 接口.md）\n','')
s=s.replace('| INV-订单-01 | 必须校验登录态 | 返回 401 | `/list` |','| INV-订单-01 | 必须校验登录态（2026-10-01 订正） | 返回 401 | `/list` |')
open(p,'w',encoding='utf-8').write(s)
a=open(acc,encoding='utf-8').read()
a=a.replace('| SC-订单-01 | 列表 | INV-订单-01 | `/list` |','| SC-订单-01 | 列表 | INV-订单-01 | `/list` |\n| SC-订单-01 | 重复 | INV-订单-01 | `/list` |')
open(acc,'w',encoding='utf-8').write(a)
PY
OUT=$(run "$D" check)
assert_grep "$OUT" '缺「本契约拥有' '缺所有权声明：check 点名' '缺所有权声明：未点名'
assert_grep "$OUT" '历史痕迹' '历史痕迹：check 点名' '历史痕迹：未点名'
assert_grep "$OUT" 'SC ID 重复' 'SC ID 重复：check 点名' 'SC ID 重复：未点名'

# 委托文件不存在（必须有完整所有权声明，才会进入委托路径；插在 §1 前）
python3 - "$D/doc-framework/模块/订单/契约.md" <<'PY'
import sys
p=sys.argv[1]
s=open(p,encoding='utf-8').read()
s=s.replace('## 1. 模块定位', '> **本契约拥有**：订单状态机\n> **委托给**：`能力/不存在.md`\n> **本契约不拥有**：字段级\n## 1. 模块定位', 1)
open(p,'w',encoding='utf-8').write(s)
PY
OUT=$(run "$D" check)
assert_grep "$OUT" '委托给」指向的文件不存在' '委托文件不存在：check 点名' '委托文件不存在：未点名'

# （TRAP 已随 6.0.0 清场删除：§7 只认 INV 表，不再解析 TRAP 行）

# 新能力契约禁止验收归属/SC/Scenario（D2）
cat > "$D/doc-framework/能力/坏契约.md" <<'EOT'
# 坏契约
<!-- capability-schema: 3 | 能力契约 -->
## 6. 验收归属
| ID | 场景短名 |
|---|---|
| SC-坏-01 | 通过 |
#### Scenario: SC-坏-01 通过
- **WHEN** x
- **THEN** y
EOT
OUT=$(run "$D" check)
assert_grep "$OUT" '能力契约出现验收归属/验收场景' '能力契约验收归属：check 点名' '能力契约验收归属：未点名'
assert_grep "$OUT" '能力契约出现 SC 表/正文' '能力契约 SC：check 点名' '能力契约 SC：未点名'
rm "$D/doc-framework/能力/坏契约.md"

# 存量 schema2：只给 ℹ️，不硬红
cat > "$D/doc-framework/能力/旧契约.md" <<'EOT'
# 旧契约
<!-- boundary-schema: 2 | 能力契约 -->
## 6. 验收归属
| ID | 场景短名 |
|---|---|
| SC-旧-01 | 通过 |
EOT
OUT=$(run "$D" check)
assert_ngrep "$OUT" '❌ 能力契约出现验收归属' '存量 schema2：验收归属不硬红' '存量 schema2：验收归属误报 ❌'
assert_grep "$OUT" '能力契约未迁移' '存量 schema2：给出迁移提示' '存量 schema2：缺迁移提示'
rm "$D/doc-framework/能力/旧契约.md"

# 文档影响=无契约变更，但仍有非“不写契约”增量 → 硬报错
mkdir -p "$D/doc-framework/模块/订单/计划"
cat > "$D/doc-framework/模块/订单/计划/2026-01-03-无变更.md" <<'EOT'
# 2026-01-03 无变更测试
<!-- doc-framework:docstruct 3.1.1 | 文档结构版本 -->
> 计划形态：完整
> 状态：已批准
> 文档影响：无契约变更（仅样式）
> 依据模块契约：`模块/订单/契约.md`
## 1. 需求与思路
仅样式。
## 2. 逐应用表态
| 应用 | 表态 | 说明 |
|---|---|---|
| app-web | 改动 | 样式 |
## 语义增量
> 合并状态：待合并
### ADDED（新增）
| # | 目标位置 | 对象 | 内容 | 主计划 | 归属 |
|---|---|---|---|---|---|
| A1 | 契约 §7 | 不变量 | 新增 | | 模块契约 |
## 3. 变更文件清单
- `app-web/src/a.css`
## 4. 任务清单
- [ ] 改样式
EOT
OUT=$(run "$D" check)
assert_grep "$OUT" '文档影响=无契约变更，但仍有' '文档影响/增量不一致：check 点名' '文档影响/增量不一致：未点名'
rm "$D/doc-framework/模块/订单/计划/2026-01-03-无变更.md"

# audit 机器可读
JSON=$(run "$D" audit --json)
assert_json "$JSON" "any(m['module']=='订单' and m['s7Bytes']>0 for m in d['modules'])" 'audit --json：输出模块与 §7 体量' 'audit --json：缺模块/体量'

# migrate v7 只读报告：动作清单可机器读，且不写文件
filehash() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}';
  else shasum -a 256 "$1" | awk '{print $1}'; fi
}
BEFORE=$(filehash "$D/doc-framework/模块/订单/契约.md")
MIG=$(run "$D" migrate v7 --json)
AFTER=$(filehash "$D/doc-framework/模块/订单/契约.md")
assert_json "$MIG" "any(m['module']=='订单' and m['actions'] for m in d['modules'])" 'migrate v7 --json：输出动作清单' 'migrate v7 --json：缺动作'
[ "$BEFORE" = "$AFTER" ] && ok "migrate v7：只读（契约未变）" || bad "migrate v7：不应写文件"

# ── 26.11+：schema6（8 章 / §7 断言化 / §9 退场）──
S6="$D/doc-framework/模块/订单6"
mkdir -p "$S6/测试" "$D/services/order/src/order"
cat > "$S6/契约.md" <<'EOT'
<!-- doc-framework:docstruct 6.0.0 | 文档结构版本 -->
<!-- contract-schema: 6 | 8 章 -->
# 订单6模块契约
> 模块形态：业务-CRUD ｜ 主责服务：svc-order
> **本契约拥有**：订单状态机
> **委托给**：`能力/工作流契约.md`（流程）
> **本契约不拥有**：字段级（→ 接口.md）
## 1. 模块定位
> 人读层：本节说明模块定位；实施时跳过，写/审契约时必读。
订单6。
## 2. 边界约定
无。
## 3. 数据模型
订单主表。
## 4. 接口概览
`/list`。
## 5. 应用落点
| 应用 | 页面结构 | 落点锚点 | 权限控制方式 | 差异说明 |
|---|---|---|---|---|
| svc-order | — | `services/order/src/order/` | 注解 | 业务真相 |
## 6. 标杆参考
无。
## 7. 不变量
### 7.1 不变量（必须 / 不得）
| ID | 不变量（必须 / 不得） | 守护点 | 违反症状 |
|---|---|---|---|
| INV-订单6-01 | 必须校验登录态 | SC-订单6-01 | 未登录请求返回 200 |
## 8. 测试与验证
> 验收场景 `SC-订单6-NN` 的唯一事实源：`模块/订单6/测试/验收.md`（由 /module-doc 维护；/module-test 只读）。
EOT
cat > "$S6/测试/验收.md" <<'EOT'
# 订单6验收场景
<!-- doc-framework:docstruct 6.0.0 | 文档结构版本 -->
<!-- test-schema: 1 | 验收场景唯一事实源 -->
> 本文件整体是 SC 的唯一事实源。
## 验收场景
| ID | 场景短名 | 关联 INV | 对应接口 |
|:--:|----------|----------|----------|
| SC-订单6-01 | 列表 | INV-订单6-01 | `/list` |
#### Scenario: SC-订单6-01 列表
- **WHEN** 请求列表
- **THEN** 返回 200
EOT
OUT=$(run "$D" check 2>&1)
grep -q '订单6' <<< "$OUT" && { bad "schema6 合规契约被点名"; printf '%s\n' "$OUT" | grep '订单6' | sed 's/^/     /'; } || ok "schema6 契约（8 章 + 守护点/症状齐全）：无点名"

# 26.12 缺守护点 + 缺违反症状 → ❌
python3 - "$S6/契约.md" <<'PY'
import sys
p=sys.argv[1]
s=open(p,encoding='utf-8').read()
s=s.replace('| INV-订单6-01 | 必须校验登录态 | SC-订单6-01 | 未登录请求返回 200 |','| INV-订单6-01 | 必须校验登录态 | — | — |')
open(p,'w',encoding='utf-8').write(s)
PY
OUT=$(run "$D" check 2>&1); CODE=$?
assert_grep "$OUT" '缺「违反症状」' 'schema6 缺违反症状：check 点名' 'schema6 缺违反症状：未点名'
assert_grep "$OUT" '缺「守护点」' 'schema6 缺守护点：check 点名' 'schema6 缺守护点：未点名'
assert_exit "$CODE" "1" 'schema6 缺守护点/症状：❌ 进退出码' "schema6 缺守护点/症状：未进退出码（exit=${CODE}）"

# 26.13 守护点仅「人工」→ ❌
python3 - "$S6/契约.md" <<'PY'
import sys
p=sys.argv[1]
s=open(p,encoding='utf-8').read()
s=s.replace('| INV-订单6-01 | 必须校验登录态 | — | — |','| INV-订单6-01 | 必须校验登录态 | 人工：评审 | 未登录请求返回 200 |')
open(p,'w',encoding='utf-8').write(s)
PY
OUT=$(run "$D" check 2>&1)
assert_grep "$OUT" '守护点不得只写「人工」' 'schema6 守护点仅人工：check 点名' 'schema6 守护点仅人工：未点名'

# 26.14 守护点引用不存在的 SC → ❌
python3 - "$S6/契约.md" <<'PY'
import sys
p=sys.argv[1]
s=open(p,encoding='utf-8').read()
s=s.replace('| INV-订单6-01 | 必须校验登录态 | 人工：评审 | 未登录请求返回 200 |','| INV-订单6-01 | 必须校验登录态 | SC-订单6-99 | 未登录请求返回 200 |')
open(p,'w',encoding='utf-8').write(s)
PY
OUT=$(run "$D" check 2>&1)
assert_grep "$OUT" '守护点引用的 SC 不存在于 测试/验收.md' 'schema6 守护点 SC 不存在：check 点名' 'schema6 守护点 SC 不存在：未点名'

# 26.15 schema6 残留 §9 生产 SQL 章 → ❌（两条判据都命中：退场章 + 章节数）
python3 - "$S6/契约.md" <<'PY'
import sys
p=sys.argv[1]
s=open(p,encoding='utf-8').read()
s=s.replace('| INV-订单6-01 | 必须校验登录态 | SC-订单6-99 | 未登录请求返回 200 |','| INV-订单6-01 | 必须校验登录态 | SC-订单6-01 | 未登录请求返回 200 |')
s+='''
## 9. 生产环境 SQL 执行登记
| 日期 | 所属服务 | 文件 | 影响摘要 | 状态 |
|---|---|---|---|---|
| 2026-01-02 | svc-order | `services/order/sql/change/x.sql` | 加索引 | 已执行 |
'''
open(p,'w',encoding='utf-8').write(s)
PY
OUT=$(run "$D" check 2>&1)
assert_grep "$OUT" '不得再含 §9 生产 SQL 章' 'schema6 残留 §9：check 点名（退场章）' 'schema6 残留 §9：未点名'
assert_grep "$OUT" 'schema6 契约应为 8 章' 'schema6 残留 §9：check 点名（章节数）' 'schema6 章节数：未点名'
# 存量 §9 SQL 行 → 汇总 note（订单4 在 26.10 已删；订单 schema2 §10 空表不含 .sql 行，此处应只有 订单6 不计——存量汇总是 schema3/4/5）
rm -rf "$S6"
