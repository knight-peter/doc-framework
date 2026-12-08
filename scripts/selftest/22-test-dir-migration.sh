#!/usr/bin/env bash
# 22：migrate v7（schema6 迁移清单）
#
# 覆盖：
#   29.1 上一代（schema4）契约 → v7 输出 删 §9 / §5 锚点 / §7 断言化 / 标记 动作；
#   29.2 schema6 契约 → v7 无动作（不刷屏）；
#   29.3 migrate v7 只读，不写文件；
#   29.4 旧版本（v4/v5）入口已删除 → 用法错误退出码 1。
set -uo pipefail
D="$TMP/mig-v7"
mk_project "$D"
mkdir -p "$D/services/order/src/order" "$D/doc-framework/模块/订单/测试"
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
| 应用 | 文件位置 | 说明 |
|---|---|---|
| svc-order | `services/order/src/order/` | 入口 |
## 6. 标杆参考
无。
## 7. 不变量
### 7.1 不变量（必须 / 不得）
| ID | 规则 | 违反症状 | 关联接口 |
|---|---|---|---|
| INV-订单-01 | 必须校验登录态 | — | — |
## 8. 测试与验证
> 验收场景 `SC-订单-NN` 的唯一事实源：`模块/订单/测试/验收.md`。
## 9. 生产环境 SQL 执行登记
| 日期 | 所属服务 | 文件 | 影响摘要 | 状态 |
|---|---|---|---|---|
| 2026-01-02 | svc-order | `services/order/sql/change/x.sql` | 加索引 | 已执行 |
EOT
cat > "$D/doc-framework/模块/订单/测试/验收.md" <<'EOT'
# 订单验收场景
<!-- doc-framework:docstruct 4.1.1 | 文档结构版本 -->
<!-- test-schema: 1 -->
## 验收场景
| ID | 场景短名 |
|---|---|
| SC-订单-01 | 列表 |
#### Scenario: SC-订单-01 列表
- **WHEN** 请求
- **THEN** 200
EOT

filehash() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}';
  else shasum -a 256 "$1" | awk '{print $1}'; fi
}
BEFORE=$(filehash "$D/doc-framework/模块/订单/契约.md")
MIG=$(run "$D" migrate v7 --json)
AFTER=$(filehash "$D/doc-framework/模块/订单/契约.md")
assert_json "$MIG" "any(m['module']=='订单' and any('contract-schema: 6' in a for a in m['actions']) for m in d['modules'])" \
  'migrate v7：输出升 schema6 标记动作' 'migrate v7：缺标记动作'
assert_json "$MIG" "any(m['module']=='订单' and any('删 §9' in a for a in m['actions']) for m in d['modules'])" \
  'migrate v7：输出删 §9 动作（含 SQL 行数）' 'migrate v7：缺删 §9 动作'
assert_json "$MIG" "any(m['module']=='订单' and any('§7 断言化' in a for a in m['actions']) for m in d['modules'])" \
  'migrate v7：输出 §7 断言化动作' 'migrate v7：缺 §7 动作'
[ "$BEFORE" = "$AFTER" ] && ok "migrate v7：只读（契约未变）" || bad "migrate v7：不应写文件"

# schema6 契约 → 无动作
python3 - "$D/doc-framework/模块/订单/契约.md" <<'PY'
import sys
p=sys.argv[1]
s=open(p,encoding='utf-8').read()
s=s.replace('contract-schema: 4 | 9 章','contract-schema: 6 | 8 章')
i=s.index('## 9. 生产环境 SQL 执行登记')
open(p,'w',encoding='utf-8').write(s[:i])
PY
MIG=$(run "$D" migrate v7 --json)
assert_json "$MIG" "all(not any('contract-schema: 6' in a for a in m['actions']) for m in d['modules'])" \
  'migrate v7：schema6 契约不再建议升标记' 'migrate v7：schema6 仍建议升标记'

# v4/v5 已删除
run "$D" migrate v5 >/dev/null 2>&1; CODE=$?
assert_exit "$CODE" "1" 'migrate v5：已删除（退出码 1）' "migrate v5 仍可用（exit=${CODE}）"
