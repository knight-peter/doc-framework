'use strict';
/**
 * 契约内容解析（P3 `contract-content` 与 `audit` 共用）。
 *
 * 纪律：
 *   - 只读、不抛异常；解析失败返回空字段，由上层的 rules 决定级别；
 *   - 不依赖应用技术栈/代码，只读 Markdown 文本；
 *   - **只认两代结构**（6.0.0 起，无更老格式兼容——历史格式由老版本框架负责）：
 *     schema 6 = 现行（8 章：§9 SQL 退场、§5 落点锚点、§7 守护点+违反症状必填）；
 *     schema 4/5 = 上一代（9 章含 §9 生产 SQL）——读完即迁的对象，迁移完成后删除本档。
 */
const fs = require('fs');
const path = require('path');

const SECTION_TITLES = {
  1: ['模块定位'],
  2: ['边界约定'],
  3: ['数据模型'],
  4: ['接口概览'],
  5: ['应用落点'],
  6: ['标杆参考'],
  7: ['不变量'],
  8: ['测试与验证'],
  9: ['生产环境 SQL 执行登记'], // 仅上一代（schema 4/5）
};

/** 去掉代码围栏与行内代码，避免把示例/代码里的日期当历史痕迹。 */
function stripCode(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\n]*`/g, '');
}

/** 按 `## ` 切章节；`num` 可能为空（旧结构无编号）。 */
function splitSections(text) {
  const lines = String(text || '').split('\n');
  const heads = [];
  lines.forEach((line, i) => {
    const m = line.match(/^##\s+(?:(\d+)\.\s+)?(.+?)\s*$/);
    if (m) heads.push({ num: m[1] ? Number(m[1]) : null, title: m[2].trim(), start: i });
  });
  return heads.map((h, i) => {
    const end = i + 1 < heads.length ? heads[i + 1].start : lines.length;
    return { ...h, end, text: lines.slice(h.start, end).join('\n'), bytes: Buffer.byteLength(lines.slice(h.start, end).join('\n'), 'utf8') };
  });
}

function titleMatches(title, num) {
  const pats = SECTION_TITLES[num] || [];
  return pats.some(p => String(title).includes(p));
}

/** 按章号或标题找章节；章号优先。 */
function findSection(sections, num, titlePatterns) {
  const byNum = sections.find(s => s.num === num);
  if (byNum) return byNum;
  const pats = titlePatterns || SECTION_TITLES[num] || [];
  return sections.find(s => pats.some(p => String(s.title).includes(p))) || null;
}

function headerText(text, sections) {
  const lines = String(text || '').split('\n');
  const first = sections.length ? Math.min(...sections.map(s => s.start)) : lines.length;
  return lines.slice(0, first).join('\n');
}

function tableRows(sectionText) {
  const rows = [];
  for (const line of String(sectionText || '').split('\n')) {
    if (!line.trim().startsWith('|')) continue;
    if (/^\|[\s:|-]+\|?\s*$/.test(line.trim())) continue;
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
    if (!cells.length || cells.every(c => !c)) continue;
    rows.push(cells);
  }
  return rows;
}

/** §7 的 INV 表（6.0.0 起只认 INV 表：TRAP 已退场、编号条目兼容已删除）。 */
/** §7 单元格的"空"口径：`—` / `-` / `–` / 空串 一律视为未填写。 */
const BLANK_CELL_RE = /^(?:—|-|–|)$/;
function isBlankCell(s) { return BLANK_CELL_RE.test(String(s || '').trim()); }

/** 守护点分析（schema6 §7 第三列）：拆分并列项（、`，,；;` 与 `/`），识别四类守护与 SC 引用。 */
function guardAnalysis(guard) {
  const g = String(guard || '').trim();
  if (isBlankCell(g)) return { guardMissing: true, guardHumanOnly: false, guardScIds: [] };
  const tokens = g.split(/[、，,；;/]+/).map(s => s.trim()).filter(Boolean);
  const guardHumanOnly = tokens.length > 0 && tokens.every(t => /^人工[：:]/.test(t));
  const guardScIds = [...g.matchAll(/SC-[^\s|，、；/]+/g)].map(m => m[0]);
  return { guardMissing: false, guardHumanOnly, guardScIds };
}

function parseInvariants(section7, opts = {}) {
  if (!section7) return { invariants: [], maxItemBytes: 0 };
  const rows = tableRows(section7.text);
  const invariants = [];
  for (const cells of rows) {
    const id = (cells[0] || '').trim();
    // schema6 表：ID | 不变量 | 守护点 | 违反症状；上一代（schema4/5）表：ID | 规则 | 违反症状 | 关联接口
    if (!/^INV-/.test(id)) continue;
    const guard = opts.schema6 ? (cells[2] || '') : '';
    const symptom = opts.schema6 ? (cells[3] || '') : (cells[2] || '');
    invariants.push({
      id,
      rule: cells[1] || '',
      symptom,
      ref: opts.schema6 ? '' : (cells[3] || ''),
      guard,
      symptomMissing: isBlankCell(symptom),
      ...guardAnalysis(guard),
    });
  }
  let maxItemBytes = 0;
  for (const cells of rows) {
    const id = (cells[0] || '').trim();
    if (!/^INV-/.test(id)) continue;
    maxItemBytes = Math.max(maxItemBytes, Buffer.byteLength(cells.join(' | '), 'utf8'));
  }
  return { invariants, maxItemBytes };
}

/** SC 索引表 + Scenario 正文（`测试/验收.md` 整份文件，或用于检测上一代契约 §8 残留 SC）。 */
function parseScenarios(section8, moduleName) {
  if (!section8) return { tableIds: [], bodyIds: [], missingTable: false, empty: true };
  const sub = section8.text;
  const tableIds = [];
  for (const cells of tableRows(sub)) {
    const c0 = (cells[0] || '').trim();
    const mSc = c0.match(/^(SC-[A-Za-z0-9\u4e00-\u9fa5_-]+)$/);
    if (mSc) tableIds.push(mSc[1]);
  }
  const bodyIds = [...sub.matchAll(/^####\s+Scenario:\s*(SC-[^\s]+)/gm)].map(m => m[1]);
  const empty = tableIds.length === 0 && bodyIds.length === 0;
  return {
    tableIds,
    bodyIds,
    missingTable: bodyIds.length > 0 && tableIds.length === 0,
    empty,
    moduleName: moduleName || '',
  };
}

function parseOwnership(text, sections, docRoot) {
  const head = headerText(text, sections);
  const owns = (head.match(/本契约拥有\*{0,2}\s*[：:]\s*(.+)/) || [])[1] || '';
  const delegatedRaw = (head.match(/委托给\*{0,2}\s*[：:]\s*(.+)/) || [])[1] || '';
  const excludes = /本契约不拥有\*{0,2}\s*[：:]/.test(head);
  const delegates = [];
  if (delegatedRaw) {
    for (const m of delegatedRaw.matchAll(/`([^`]+\.md)`/g)) {
      const rel = m[1].trim();
      const abs = docRoot ? path.join(docRoot, rel) : null;
      delegates.push({ rel, exists: abs ? fs.existsSync(abs) : null });
    }
  }
  return { owns: owns.trim(), delegatedRaw: delegatedRaw.trim(), excludes, delegates, present: !!owns && !!delegatedRaw && excludes };
}

function historyHits(text) {
  const body = stripCode(text);
  const hits = [];
  const add = (label, re) => {
    for (const m of body.matchAll(re)) {
      const s = Math.max(0, (m.index || 0) - 30);
      hits.push({ label, sample: body.slice(s, (m.index || 0) + 60).replace(/\s+/g, ' ') });
    }
  };
  add('日期+动词', /[（(]\d{4}-\d{2}-\d{2}[^（）()]{0,60}?(?:修正|新增|补充|合并|订正|改写|调整|删除)/g);
  add('来源标记', /来源\s*[:：=]\s*(?:需求|代码|实现|合并)/g);
  add('修订沿革', /修订沿革|沿革|原文保留|已作废|已废弃|已退场/g);
  add('版本标记', /[（(]v\d+(?:\.\d+)+/g);
  return hits;
}

/**
 * @param {string} text 契约全文
 * @param {{docRoot?:string, moduleName?:string}} opts
 */
function analyzeContract(text, opts = {}) {
  const sections = splitSections(text);
  const totalBytes = Buffer.byteLength(String(text || ''), 'utf8');
  const s5 = findSection(sections, 5);
  const s7 = findSection(sections, 7);
  const s8 = findSection(sections, 8);
  // schema 版本：**只认两代**——`cur`（≥6，现行 8 章）与 `prev`（4/5，上一代 9 章）；
  // 无标记 / ≤3 / 跳号版本一律「结构不支持」，不再逐版本兼容。
  const schemaMatch = /<!--\s*contract-schema:\s*(\d+)\b/.exec(text);
  const schemaVersion = schemaMatch ? Number(schemaMatch[1]) : 0;
  const schema6 = schemaVersion >= 6;
  const prevSchema = schemaVersion === 4 || schemaVersion === 5;
  const supported = schema6 || prevSchema;
  const next = schemaVersion >= 5; // §1「人读层」硬要求（schema4 只汇总提示）
  // 上一代：SQL 在 §9；现行：无 SQL 章
  const sqlNum = prevSchema ? 9 : null;
  const sSql = sqlNum ? findSection(sections, sqlNum) : null;
  // schema6 仍残留 §9 SQL 章 → 结构错误（contract-content 报）
  const s9 = findSection(sections, 9);
  const schema6LeftoverSql = schema6 && !!s9 && /生产环境\s*SQL|SQL\s*执行登记/.test(String(s9.title));
  const chapterCount = sections.filter(s => s.num).length;
  const expectedChapters = schema6 ? 8 : (prevSchema ? 9 : 0);
  // 结构不合规/不支持（下游统一报"章节结构异常"；上一代缺 §9 由章节数判据兜底）
  const legacy = !supported
    || (prevSchema && !sections.some(s => s.num === 7));
  const inv = parseInvariants(s7, { schema6 });
  // 上一代的 §8 只应是指针；这里仍解析，供 check 判断“是否残留 SC”
  const sc = parseScenarios(s8, opts.moduleName);
  const ownership = parseOwnership(text, sections, opts.docRoot);
  const head = headerText(text, sections);
  const form = (head.match(/模块形态\s*[：:]\s*([^｜|\n]+)/) || [])[1] || '';
  const isPlatform = /平台-能力/.test(form) || /平台-能力/.test(head);
  const sm = text.match(/doc-framework:docstruct\s+v?(\d+)\.(\d+)\.(\d+)/);
  const newStruct = !!sm && (Number(sm[1]) > 3
    || (Number(sm[1]) === 3 && (Number(sm[2]) > 1 || (Number(sm[2]) === 1 && Number(sm[3]) >= 1))));
  const v4 = newStruct || /本契约拥有/.test(text);
  // §1–§8 正文（不含头部、§9/§10）
  const bodySections = sections.filter(s => (s.num && s.num >= 1 && s.num <= 8) || (!s.num && /应用落点|测试与验证/.test(s.title)));
  const body = bodySections.map(s => s.text).join('\n');
  const hits = historyHits(body);
  const sized = {};
  for (const s of sections) sized[s.num || s.title] = s.bytes;
  const s7Bytes = s7 ? s7.bytes : 0;
  const s7Share = totalBytes ? (s7Bytes / totalBytes) * 100 : 0;
  const scTable = sc.tableIds.length;
  const scBodies = sc.bodyIds.length;
  const scMismatch = (scTable > 0 || scBodies > 0) && scTable !== scBodies;
  const tableSet = new Set(sc.tableIds);
  const bodySet = new Set(sc.bodyIds);
  const scSetMismatch = (scTable > 0 || scBodies > 0)
    && (tableSet.size !== bodySet.size || [...tableSet].some(id => !bodySet.has(id)));
  const scDup = tableSet.size !== sc.tableIds.length || bodySet.size !== sc.bodyIds.length;
  return {
    totalBytes,
    sections,
    s5, s7, s8,
    s7Bytes,
    s7Share,
    inv,
    sc,
    scTable,
    scBodies,
    scMismatch,
    scSetMismatch,
    scDup,
    ownership,
    form: form.trim(),
    isPlatform,
    v4,
    schemaVersion,
    supported,
    prevSchema,
    modern: supported,  // 两代契约都要求 测试/验收.md（SC 唯一事实源）
    next,               // ≥5：§1「人读层」硬要求（schema4 只汇总提示）
    schema6,
    expectedChapters,
    schema6LeftoverSql,
    sqlNum,
    sSql,
    chapterCount,
    legacy,
    scInContract: !sc.empty,
    historyHits: hits,
    sized,
  };
}

/** 验收文件（测试/验收.md）解析：整份文件都是 SC，没有 §1 包装。 */
function analyzeAcceptance(text, opts = {}) {
  const sc = parseScenarios({ text: String(text || '') }, opts.moduleName);
  const totalBytes = Buffer.byteLength(String(text || ''), 'utf8');
  const parts = String(text || '').split(/^####\s+Scenario:/m).slice(1);
  const maxScBytes = parts.reduce((m, part) => Math.max(m, Buffer.byteLength('#### Scenario:' + part, 'utf8')), 0);
  const scTable = sc.tableIds.length;
  const scBodies = sc.bodyIds.length;
  const scMismatch = (scTable > 0 || scBodies > 0) && scTable !== scBodies;
  const tableSet = new Set(sc.tableIds);
  const bodySet = new Set(sc.bodyIds);
  const scSetMismatch = (scTable > 0 || scBodies > 0)
    && (tableSet.size !== bodySet.size || [...tableSet].some(id => !bodySet.has(id)));
  const scDup = tableSet.size !== sc.tableIds.length || bodySet.size !== sc.bodyIds.length;
  return { sc, scTable, scBodies, scMismatch, scSetMismatch, scDup, empty: sc.empty, maxScBytes, totalBytes };
}

module.exports = {
  stripCode,
  splitSections,
  findSection,
  tableRows,
  parseInvariants,
  parseScenarios,
  parseOwnership,
  historyHits,
  analyzeContract,
  analyzeAcceptance,
  SECTION_TITLES,
};
