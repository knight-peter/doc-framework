'use strict';
/** check 阶段 2.6：契约内容健康（所有权/§7/SC/历史/能力索引）。
 *  设计：存量格式默认 ℹ️（迁移提示），v4 契约（docstruct 3.1.1+ / 4.x 或已有所有权声明）默认 ❌/⚠️。
 *  只读；不修改任何文档。 */
const fs = require('fs');
const path = require('path');
const plan = require('../lib/plan');
const contract = require('../lib/contract');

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

function capabilityFiles(docRoot) {
  const dir = path.join(docRoot, plan.NAMES.zh.dirs.capabilities);
  if (!fs.existsSync(dir)) return [];
  try { return fs.readdirSync(dir).filter(f => f.endsWith('.md')); } catch { return []; }
}

function capabilitySchema(text) {
  const m = /<!--\s*capability-schema:\s*(\d+)\b/.exec(text || '');
  return m ? Number(m[1]) : 0;
}

function normOwner(s) {
  return String(s || '').replace(/[`*]/g, '').replace(/\s+/g, '').replace(/^(模块|应用)\//, '');
}

/** §7 行解析：能力 | 契约 | 主责 | 消费者 | 变更影响 */
function consumerNames(cell) {
  const raw = String(cell || '').trim();
  if (!raw || /^(见|无|—|未知)/.test(raw)) return null;
  const names = raw.split(/[、，,;；]/).map(s => s.trim().replace(/^(模块|应用)\//, '')).filter(Boolean);
  return names;
}

function readText(file) {
  try { return fs.readFileSync(file, 'utf-8'); } catch { return null; }
}

/** 总契约 §7 能力契约索引：返回 {rows, files, missingRows, missingFiles} */
function capabilityIndex(docRoot) {
  const totalPath = path.join(docRoot, plan.NAMES.zh.rootContract);
  const text = readText(totalPath);
  if (!text) return null;
  const sections = contract.splitSections(text);
  const s7 = contract.findSection(sections, 7);
  const files = capabilityFiles(docRoot);
  if (!s7) return { present: false, files, rows: [], missingRows: files, missingFiles: [] };
  const rows = contract.tableRows(s7.text).filter(c => c.length >= 2 && /\.md/.test(c[1] || ''));
  const rowFiles = rows.map(c => String(c[1]).replace(/`/g, '').split('/').pop());
  const missingRows = files.filter(f => !rowFiles.includes(f));
  const missingFiles = rowFiles.filter(f => !files.includes(f));
  return { present: true, files, rows, missingRows, missingFiles };
}

function stageContractContent(ctx, registry) {
  const { docRoot, docLabel, strict } = ctx;
  const issues = [];
  const notes = [];
  const report = (msg, hard) => {
    if (hard) issues.push(`❌ ${msg}`);
    else if (strict) issues.push(`⚠️ ${msg}`);
    else notes.push(`ℹ️ ${msg}`);
  };

  const modules = listModules(docRoot);
  let legacyHumanLayer = 0; // schema4 存量未标「人读层」的份数（只汇总一条，不逐份刷）
  let legacySym = 0;        // 存量契约 §7 缺「违反症状」的条数（汇总一条 note）
  let legacyGuard = 0;      // 存量契约 §7 缺「守护点」的条数（同上）
  const legacySqlMods = []; // 存量契约 §9 仍登记 SQL 行的模块
  let legacySqlRows = 0;
  for (const mod of modules) {
    const file = path.join(docRoot, plan.NAMES.zh.dirs.modules, mod, plan.NAMES.zh.moduleContract);
    const text = readText(file);
    if (text === null) continue;
    const rel = path.relative(path.dirname(docRoot), file);
    const a = contract.analyzeContract(text, { docRoot, moduleName: mod });
    const hard = a.v4;
    const testPath = path.join(docRoot, plan.NAMES.zh.dirs.modules, mod, plan.NAMES.zh.dirs.tests, plan.NAMES.zh.testAcceptance);
    const testText = fs.existsSync(testPath) ? readText(testPath) : null;

    if (a.legacy) {
      report(`契约章节结构不支持（当前 ${a.chapterCount} 章、` + (a.schemaVersion ? `contract-schema: ${a.schemaVersion}` : '无 schema 标记')
        + `；只认两代：schema4/5 = 9 章含 §9，schema6 = 8 章无 §9）：${rel}——先对齐模板（migrate v7）`, hard);
    }
    if (a.schema6LeftoverSql) {
      report(`schema6 契约不得再含 §9 生产 SQL 章（已退场，SQL 唯一来源是计划 §3「执行环境」列）：${rel}——整章删除`, true);
    }
    if (a.supported && a.chapterCount !== a.expectedChapters) {
      report(a.schema6
        ? `schema6 契约应为 8 章（当前 ${a.chapterCount} 章）：${rel}——删 §9 生产 SQL`
        : `schema4/5 契约应为 9 章（当前 ${a.chapterCount} 章）：${rel}——对齐上一代结构（含 §9 生产 SQL）`, true);
    }

    if (a.ownership.present) {
      for (const d of a.ownership.delegates) {
        if (d.exists === false) report(`契约「委托给」指向的文件不存在：${rel} → ${d.rel}`, hard);
      }
    } else {
      report(`契约头部缺「本契约拥有 / 委托给 / 本契约不拥有」所有权声明：${rel}`, hard);
    }

    if (a.historyHits.length) {
      const labels = [...new Set(a.historyHits.map(h => h.label))].join('、');
      report(`契约 §1–§8 出现历史痕迹（${labels}，共 ${a.historyHits.length} 处）：${rel}——历史归 git，留结论删来历`, hard);
    }

    if (a.inv.invariants.length) {
      const ids = a.inv.invariants.map(x => x.id);
      const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
      if (dup.length) report(`契约 §7 ID 重复：${rel} → ${[...new Set(dup)].join('、')}`, true);
      for (const id of ids) {
        const m = id.match(/^INV-(.+?)-\d{2}$/);
        if (!m || m[1] !== mod) report(`契约 §7 ID 不是「INV-${mod}-NN」：${rel} → ${id}`, hard);
      }
      // §7 守护点/违反症状：schema6 硬校验；上一代（schema4/5）只累计，循环后一条汇总 note（不逐份刷屏）
      const missSym = a.inv.invariants.filter(x => x.symptomMissing).map(x => x.id);
      const missGuard = a.inv.invariants.filter(x => x.guardMissing).map(x => x.id);
      const humanOnly = a.inv.invariants.filter(x => !x.guardMissing && x.guardHumanOnly).map(x => x.id);
      if (a.schema6) {
        if (missSym.length) {
          report(`契约 §7 有 ${missSym.length} 条不变量缺「违反症状」：${rel} → ${missSym.slice(0, 5).join('、')}${missSym.length > 5 ? ' 等' : ''}——写不出可观测坏结果的条目不是不变量（删 / 转 SC / 转计划 / 转应用规范）`, true);
        }
        if (missGuard.length) {
          report(`契约 §7 有 ${missGuard.length} 条不变量缺「守护点」：${rel} → ${missGuard.slice(0, 5).join('、')}${missGuard.length > 5 ? ' 等' : ''}——守护点四选一：SC / 代码 / 机器检查（人工只能附加）`, true);
        }
        if (humanOnly.length) {
          report(`契约 §7 守护点不得只写「人工」：${rel} → ${humanOnly.join('、')}——没有 SC/代码/机器守护的条目不该进 §7`, true);
        }
      // 守护点引用的 SC 必须存在于 测试/验收.md（缺验收文件由上面的判据负责，不重复报）
        const scIds = [...new Set(a.inv.invariants.flatMap(x => x.guardScIds))];
        if (scIds.length && testText !== null) {
          const t = contract.analyzeAcceptance(testText, { moduleName: mod });
          const known = new Set([...t.sc.tableIds, ...t.sc.bodyIds]);
          const missing = scIds.filter(id => !known.has(id));
          if (missing.length) report(`契约 §7 守护点引用的 SC 不存在于 测试/验收.md：${rel} → ${missing.join('、')}`, true);
        }
      } else {
        legacySym += missSym.length;
        legacyGuard += missGuard.length;
      }
    } else if (hard) {
      report(`v4 契约 §7 缺 INV 表：${rel}`, true);
    }

    const invLimit = a.schema6 ? 10 : 20; // schema6 收紧到 10（守护点必填后，装不下说明内容不属于本模块）
    if (a.inv.invariants.length > invLimit) report(`契约 §7 不变量 ${a.inv.invariants.length} 条 >${invLimit}：${rel}——上移能力契约/应用规范或删历史`, false);
    if (a.inv.maxItemBytes > 800) report(`契约 §7 单条 ${a.inv.maxItemBytes}B >800：${rel}——在写机制/历史，不是在写规则`, false);
    const s7Limit = a.schema6 ? 6 : 15;
    if (a.s7Bytes > s7Limit * 1024) report(`契约 §7 ${(a.s7Bytes / 1024).toFixed(1)}KB >${s7Limit}KB：${rel}——先分类/上移/压缩`, false);
    if (a.totalBytes > 50 * 1024) report(`契约总量 ${(a.totalBytes / 1024).toFixed(1)}KB >50KB：${rel}`, false);

    // 上一代（schema 4/5）§9 仍登记 SQL 行 → 循环后汇总一条 note（schema6 无本章，由章节数判据管）
    if (a.prevSchema && a.sSql) {
      const sqlRows = a.sSql.text.split('\n').filter(l => l.trim().startsWith('|') && /\.sql/i.test(l));
      if (sqlRows.length) { legacySqlMods.push(mod); legacySqlRows += sqlRows.length; }
    }

    if (a.supported) {
      if (testText === null) {
        report(`契约缺 测试/验收.md（SC 唯一事实源）：${rel}`, true);
      } else {
        const t = contract.analyzeAcceptance(testText, { moduleName: mod });
        if (t.empty) report(`契约的 测试/验收.md 缺 SC 索引/正文：${rel}`, true);
        if (t.scSetMismatch && !t.scMismatch) report(`契约的 测试/验收.md 索引表/正文 ID 集合不一致：${rel}（表 ${t.scTable} / 正文 ${t.scBodies}）`, true);
      }
      if (a.scInContract) {
        report(`契约 §8 只能是指针，发现 SC 表/正文：${rel}（表 ${a.scTable} / 正文 ${a.scBodies}）——SC 迁 测试/验收.md`, true);
      }
      const s8Text = a.s8 ? a.s8.text : '';
      if (!/测试\/验收\.md/.test(s8Text)) {
        report(`契约 §8 指针未指向「测试/验收.md」：${rel}`, true);
      }
    }

    const refs = (text.match(/§7-\d+/g) || []).length;
    if (refs > 0) report(`契约含 ${refs} 处脆弱引用「§7-n」：${rel}——改用 INV ID`, false);

    // §5 单元格体量（只对表格行做粗略检查）
    if (a.s5) {
      let maxCell = 0;
      for (const line of a.s5.text.split('\n')) {
        if (!line.trim().startsWith('|') || /^\|[\s:|-]+\|?\s*$/.test(line.trim())) continue;
        for (const c of line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|')) maxCell = Math.max(maxCell, Buffer.byteLength(c.trim(), 'utf8'));
      }
      if (maxCell > 2 * 1024) report(`契约 §5 单元格 ${maxCell}B >2KB：${rel}——差异说明只留 ≤2 句 + 回链`, false);
    }

    // schema5：§1「人读层」声明（D8）。只对新结构硬要求；schema4 存量只汇总一条提示。
    if (a.next) {
      const s1 = contract.findSection(a.sections, 1);
      if (!s1) {
        issues.push(`⚠️ schema5 契约缺 §1 模块定位：${rel}`);
      } else {
        // findSection 的 text 含节标题行：取「首个非空且非标题」行才是正文首行
        const firstLine = String(s1.text || '').split('\n')
          .map(l => l.trim())
          .find(l => l && !/^##\s/.test(l)) || '';
        if (/^>\s*人读层[：:]/.test(firstLine.trim())) {
          // 合规
        } else if (/^>\s*人读层[：:]/m.test(String(s1.text || ''))) {
          notes.push(`ℹ️ schema5 契约「人读层」声明不在 §1 首行：${rel}——实施类技能按首行跳过，建议上移到首行`);
        } else {
          issues.push(`⚠️ schema5 契约 §1 缺「人读层」声明行：${rel}——首行补「> 人读层：……实施时跳过，写/审契约时必读」`);
        }
      }
    } else if (a.supported) {
      legacyHumanLayer++;
    }

    if (a.isPlatform) {
      const s1 = contract.findSection(a.sections, 1);
      const hasConsumer = s1 && /消费者|消费方/.test(s1.text) && /\|/.test(s1.text);
      const hasFailure = /失败模式|401|403/.test(a.sections.map(s => s.text).join('\n'));
      if (!hasConsumer) report(`平台能力契约缺消费者表：${rel}`, hard);
      if (!hasFailure) report(`平台能力契约缺失败模式（401/403/超时/降级）：${rel}`, hard);
    }
  }

  const idx = capabilityIndex(docRoot);
  if (idx) {
    if (!idx.present) {
      if (idx.files.length) report(`总契约缺「§7 能力契约索引」，但已有 ${idx.files.length} 份能力契约：${docLabel}/总契约.md`, false);
    } else {
      if (idx.missingRows.length) report(`能力契约索引漏登记：${idx.missingRows.slice(0, 5).join('、')}${idx.missingRows.length > 5 ? ' 等' : ''}`, false);
      if (idx.missingFiles.length) report(`能力契约索引指向不存在的文件：${idx.missingFiles.slice(0, 5).join('、')}`, true);
      // 仅 schema3 能力契约参与主责/消费者一致性校验（存量不参与 strict 升级）
      for (const row of idx.rows) {
        const file = String(row[1] || '').replace(/`/g, '').split('/').pop();
        const capText = readText(path.join(docRoot, plan.NAMES.zh.dirs.capabilities, file));
        if (capText === null || capabilitySchema(capText) < 3) continue;
        const names = consumerNames(row[3]);
        if (names && names.length < 2) {
          report(`能力契约消费者 <2：${file}（${names.join('、')}）——应解散回写或改平台能力契约`, false);
        }
        const headerMain = normOwner((/主责[：:]\s*([^｜|\n]+)/.exec(capText) || [])[1] || '');
        const rowMain = normOwner(row[2]);
        if (headerMain && rowMain && !headerMain.includes(rowMain) && !rowMain.includes(headerMain)) {
          report(`能力契约主责与能力契约头部不一致：${file}（§7=${row[2]} / 头部=${headerMain}）`, false);
        }
      }
    }
  }

  if (legacyHumanLayer) {
    notes.push(`ℹ️ ${legacyHumanLayer} 份 schema4 契约未标「人读层」——重渲染即可（本期不做迁移）`);
  }
  if (legacySym || legacyGuard) {
    notes.push(`ℹ️ 存量契约 §7 共 ${legacySym} 条缺「违反症状」、${legacyGuard} 条缺「守护点」（schema6 起两列必填、硬校验）；存量不集中清理——下次 /module-doc 触点按新表头收敛`);
  }
  if (legacySqlMods.length) {
    notes.push(`ℹ️ ${legacySqlMods.length} 份存量契约的 §9 仍登记 SQL（共 ${legacySqlRows} 行）：schema6 起本章已退场——生产 SQL 唯一来源是计划 §3「执行环境」列，待上线清单跑 doc-framework list --prod-sql；下次 /module-doc 触点清空本节（含「已执行」历史行，凭据在 git）`);
  }

  return { issues, notes };
}

module.exports = { stageContractContent };
