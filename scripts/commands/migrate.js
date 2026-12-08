'use strict';
/** `doc-framework migrate v6|v7`：只读迁移报告（v6 能力契约单命名+RULE 编号 / v7 契约 schema6）。
 *  设计：迁移涉及“哪条规则属于能力契约/模块契约”的语义判断，**不做自动写入**；
 *  本命令只输出逐模块/逐能力契约动作清单，避免批量改错。
 *  6.0.0 起只保留**仍被使用的迁移路径**（v4/v5 已随旧格式识别一并删除）。 */
const fs = require('fs');
const path = require('path');
const env = require('../lib/env');
const plan = require('../lib/plan');
const contract = require('../lib/contract');
const { parseArgs } = require('../lib/util');

function listModules(docRoot) {
  const dir = path.join(docRoot, plan.NAMES.zh.dirs.modules);
  if (!fs.existsSync(dir)) return [];
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter(e => e.isDirectory())
      .map(e => e.name)
      .filter(name => fs.existsSync(path.join(dir, name, plan.NAMES.zh.moduleContract)));
  } catch { return []; }
}

/** v6：能力契约目录（旧 边界/ 与新 能力/ 都扫，仅用于生成动作清单）。 */
function listCapabilityFiles(docRoot) {
  const out = [];
  for (const [dirName, legacy] of [[plan.NAMES.zh.dirs.capabilities, false], ['边界', true]]) {
    const dir = path.join(docRoot, dirName);
    if (!fs.existsSync(dir)) continue;
    let files = [];
    try { files = fs.readdirSync(dir).filter(f => f.endsWith('.md')); } catch { continue; }
    for (const f of files) out.push({ dirName, legacy, file: f, abs: path.join(dir, f) });
  }
  return out;
}

/** v6：单份能力契约的迁移动作。 */
function capabilityActionsFor(entry) {
  let text = '';
  try { text = fs.readFileSync(entry.abs, 'utf-8'); } catch { return []; }
  const actions = [];
  const marker = /<!--\s*(?:capability|boundary)-schema:\s*(\d+)\b/.exec(text);
  if (entry.legacy) actions.push(`目录更名：git mv 边界 能力（本文件 → 能力/${entry.file.replace(/边界\.md$/, '契约.md')}）`);
  else if (/边界\.md$/.test(entry.file)) actions.push(`文件更名：${entry.file} → ${entry.file.replace(/边界\.md$/, '契约.md')}`);
  if (!/<!--\s*capability-schema:\s*4\b/.test(text)) actions.push('标记改为 <!-- capability-schema: 4 -->');
  if (/^##\s*6\.\s*验收归属/m.test(text)) actions.push('删除 §6 验收归属：验收改走主责契约 §8 → 测试/验收.md');
  if (/^##\s*7\.\s*关联代码/m.test(text)) actions.push('§7 关联代码 → §6');
  if (/^\|\s*消费者\s*\|/m.test(text)) actions.push('§1 删消费者表：清单回写 总契约 §7，§1 改为「谁在用」指针 + 人读层');
  const hasHuman = /不做什么/.test(text);
  if (!hasHuman) actions.push('§1 补人读层：是什么 / 为什么需要 / 不做什么 / 谁在用（≤800B）');
  if (!/^##\s*6\.\s*关联代码/m.test(text) && !/^##\s*7\.\s*关联代码/m.test(text)) actions.push('补 §6 关联代码（路径 + 职责）');
  const legacyRefs = (text.match(/边界\//g) || []).length;
  if (legacyRefs) actions.push(`正文含 ${legacyRefs} 处「边界/」路径 → 改为「能力/」`);
  return actions.map(a => (marker ? a : `（未迁移标记）${a}`));
}

/** v6：模块契约、总契约、计划与应用规范中的旧路径引用。 */
function legacyRefActions(docRoot) {
  const out = [];
  const scan = (file, label) => {
    let text = '';
    try { text = fs.readFileSync(file, 'utf-8'); } catch { return; }
    const n = (text.match(/边界\//g) || []).length;
    if (n) out.push(`${label}：${n} 处「边界/」引用 → 能力/`);
  };
  for (const mod of listModules(docRoot)) {
    scan(path.join(docRoot, plan.NAMES.zh.dirs.modules, mod, plan.NAMES.zh.moduleContract), `模块/${mod}/契约.md`);
    const planDir = path.join(docRoot, plan.NAMES.zh.dirs.modules, mod, plan.NAMES.zh.modulePlanDir);
    let plans = [];
    try { plans = fs.readdirSync(planDir).filter(f => f.endsWith('.md') && !fs.statSync(path.join(planDir, f)).isDirectory()); } catch { /* 无计划目录 */ }
    for (const f of plans) scan(path.join(planDir, f), `模块/${mod}/计划/${f}`);
  }
  scan(path.join(docRoot, plan.NAMES.zh.rootContract), '总契约.md');
  const rootPlanDir = path.join(docRoot, plan.NAMES.zh.dirs.plans);
  let rootPlans = [];
  try { rootPlans = fs.readdirSync(rootPlanDir).filter(f => f.endsWith('.md') && !fs.statSync(path.join(rootPlanDir, f)).isDirectory()); } catch { /* 无全局计划 */ }
  for (const f of rootPlans) scan(path.join(rootPlanDir, f), `计划/${f}`);
  const standardsDir = path.join(docRoot, plan.NAMES.zh.dirs.standards);
  let specs = [];
  try { specs = fs.readdirSync(standardsDir).filter(f => f.endsWith('.md')); } catch { /* 无规范 */ }
  for (const f of specs) scan(path.join(standardsDir, f), `规范/${f}`);
  return out;
}

/** v7（6.0.0 → 7.0.0 唯一保留的契约迁移）：把任意旧契约**按原文扫描**生成动作清单。
 *  为什么不复用 lib/contract.js：7.0.0 起该解析器只认 schema6——旧契约对它等于"不支持"；
 *  迁移工具需要看到旧结构本身，所以在这里做**一次性的原文扫描**（不构成运行时兼容分支）。 */
function v7Actions(a, mod, docRoot, text) {
  const out = [];
  if (a.schemaVersion >= 6) return out;
  out.push('标记改为 <!-- contract-schema: 6 -->（docstruct 哨兵随框架版本）');

  // §9 生产 SQL 章（旧结构 9 章）
  const s9 = text.split(/^##\s*9\.\s*[^\n]*\n/m)[1];
  if (s9 !== undefined) {
    const rows = s9.split('\n').filter(l => l.trim().startsWith('|') && /\.sql/i.test(l));
    out.push(rows.length
      ? `删 §9 生产 SQL 章（${rows.length} 行）：唯一来源改计划 §3「执行环境」列；「待执行」行先核对有无对应计划（没有 → 补计划），「已执行」行凭据在 git 不留档`
      : '删 §9 生产 SQL 章（空表一并删除）');
  }

  // §5：列名 + 收敛
  const scope = plan.parseContractScope(docRoot, mod);
  if (scope && scope.pairs.length) {
    const hasWide = scope.pairs.some(p => p.kind === 'dir');
    const oldHeader = /文件位置|文件路径|落点文件|落点路径/.test(
      (text.split(/^##\s*5\./m)[1] || '').split(/^##\s*6\./m)[0] || '');
    if (scope.pairs.length > 10 || hasWide) {
      out.push(`§5 收敛为落点锚点（当前 ${scope.pairs.length} 个路径${hasWide ? '，含目录' : ''}）：私有目录 / 文件族 glob / 每应用 ≤2 入口文件；应用根与共享层目录不得再登记`);
    }
    if (oldHeader) out.push('§5 列名「文件位置」→「落点锚点」');
  }

  // §7：旧四列 = ID | 规则 | 违反症状 | 关联接口（原文扫描，schema6 解析器已不认旧列序）
  const invRows = [...text.matchAll(/^\|\s*(INV-[^|]+?)\s*\|([^\n]*)$/gm)].map(m => {
    const cells = m[2].split('|').map(c => c.trim());
    return { id: m[1].trim(), symptom: cells[1] || '' };
  });
  if (invRows.length) {
    const blank = invRows.filter(r => /^(?:—|-|–|)$/.test(r.symptom)).length;
    const parts = [];
    if (invRows.length > 10) parts.push(`分流 ${invRows.length} → ≤10（删 §3/§4/§5 已有事实 / 可测行为转 SC / 缺陷转计划 / 实现约定转应用规范）`);
    if (blank) parts.push(`${blank} 条缺违反症状`);
    parts.push('表头改「ID | 不变量（必须/不得）| 守护点 | 违反症状」（守护点=SC/代码/机器检查，人工只能附加）');
    out.push(`§7 断言化：${parts.join('；')}`);
  }
  return out;
}

function migrate(argv = []) {
  const { flags, positionals, unknownFlags } = parseArgs(argv, ['--root'], ['--dry-run', '--write', '--json']);
  if (unknownFlags.length) { console.log(`❌ 未识别选项：${unknownFlags.join(', ')}（用法：doc-framework migrate v6|v7 [--dry-run] [--json] [--root <项目根>]）`); return 1; }
  const ver = positionals[0];
  if (!['v6', 'v7'].includes(ver)) { console.log('❌ 只支持：doc-framework migrate v6|v7（只读迁移报告）；v4/v5 已随旧格式识别一并删除'); return 1; }
  if (flags['--write']) {
    console.log(`❌ ${ver} 迁移不做自动写入：规则归属/SC 语义需要判断；`);
    console.log(`   请用 migrate ${ver} --dry-run 生成动作清单，按模块人工迁移，再用 check --strict + audit 验收。`);
    return 1;
  }
  const root = env.resolveRoot(flags['--root']);
  const { docRoot, docLabel } = plan.resolveDocRoot(root);
  if (!fs.existsSync(docRoot)) { console.log(`❌ 未找到文档根 ${docLabel}/`); return 1; }

  if (ver === 'v6') {
    const entries = listCapabilityFiles(docRoot);
    const capabilities = [];
    for (const e of entries) {
      const actions = capabilityActionsFor(e);
      if (!actions.length) continue;
      let bytes = 0;
      let schema = 0;
      try {
        const text = fs.readFileSync(e.abs, 'utf-8');
        bytes = Buffer.byteLength(text, 'utf8');
        const m = /<!--\s*(?:capability|boundary)-schema:\s*(\d+)\b/.exec(text);
        schema = m ? Number(m[1]) : 0;
      } catch { /* 不可读由 check 报 */ }
      capabilities.push({ file: `${e.dirName}/${e.file}`, bytes, schema, actions });
    }
    const references = legacyRefActions(docRoot);
    if (flags['--json']) { console.log(JSON.stringify({ version: ver, docRoot: docLabel, capabilities, references }, null, 2)); return 0; }
    console.log(`[migrate ${ver}] ${docLabel}｜${capabilities.length} 份能力契约需要迁移动作，${references.length} 份文档含旧路径引用（只读报告）`);
    for (const b of capabilities) {
      console.log(`\n- ${b.file}`);
      for (const a of b.actions) console.log(`  · ${a}`);
    }
    if (references.length) {
      console.log('\n引用回写（人工）：');
      for (const r of references) console.log(`  · ${r}`);
    }
    console.log('\n提示：先 `git mv 边界 能力` 并重命名文件，再改内容；完成后跑 check --strict + audit。');
    return 0;
  }

  const modules = listModules(docRoot);
  const rows = [];
  for (const mod of modules) {
    const file = path.join(docRoot, plan.NAMES.zh.dirs.modules, mod, plan.NAMES.zh.moduleContract);
    let text;
    try { text = fs.readFileSync(file, 'utf-8'); } catch { continue; }
    const a = contract.analyzeContract(text, { docRoot, moduleName: mod });
    const actions = v7Actions(a, mod, docRoot, text);
    if (actions.length) rows.push({ module: mod, bytes: a.totalBytes, actions });
  }
  if (flags['--json']) { console.log(JSON.stringify({ version: ver, docRoot: docLabel, modules: rows }, null, 2)); return 0; }
  console.log(`[migrate ${ver}] ${docLabel}｜${rows.length} 份契约需要迁移动作（只读报告）`);
  for (const r of rows) {
    console.log(`\n- ${r.module}（${(r.bytes / 1024).toFixed(1)}KB）`);
    for (const a of r.actions) console.log(`  · ${a}`);
  }
  console.log('\n提示：按 audit 排序逐模块迁移；不要全场批量改 §7-n 引用。');
  return 0;
}

module.exports = { migrate };
