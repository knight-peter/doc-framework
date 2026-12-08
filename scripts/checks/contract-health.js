'use strict';
/** check 阶段 2.4：契约健康（§5 落点存在性 + 落点应用登记 + schema6 锚点纪律）。
 *  模块约定：ctx 只读（root/docRoot/docLabel/strict/readText/listDir/unreadable/registry 按需）；
 *  返回 { issues, notes } 由 commands/check.js 按阶段顺序汇总（不共享可变数组）。
 *
 *  为什么需要这个阶段：I1 是「契约 ⊆ 代码事实」，但它的机器化此前只有 doc-sync 的
 *  “基线之后有没有代码提交”——那是**时间**判据，不是**存在性**判据。§5 落点写了一个
 *  不存在的路径时，doc-sync 把它当 pathspec 匹配不到任何文件，检查静默失效。
 *  这里只做低成本事实核对（不读源码）：锚点存在、且在登记应用的代码根内。
 *
 *  schema6 起追加三条**锚点纪律**（只对 schema6 契约启用；存量 schema≤5 照旧只做存在性核对）：
 *    - 宽度：单锚点命中 >50 个 git 跟踪文件 → 太宽（应用根/共享层目录会让 doc-sync 噪声化）；
 *    - 共享：目录锚点被 ≥2 份 schema6 契约声明 → 共享目录不属任何单一模块，改用文件族 glob / 入口文件；
 *    - 预算：整模块 ≤10 个锚点、单应用 ≤4 个。
 */
const fs = require('fs');
const path = require('path');
const plan = require('../lib/plan');
const coverage = require('../lib/coverage');

const SCHEMA_RE = /<!--\s*contract-schema:\s*(\d+)\b/;
const WIDE_ANCHOR_FILES = 50;   // 单锚点命中文件数上限（超过即"太宽"）
const MAX_ANCHORS_PER_MODULE = 10;
const MAX_ANCHORS_PER_APP = 4;

/** 阶段 2.4：逐模块契约 §5 落点核对。 */
function stageContractHealth(ctx, registry) {
  const { root, docRoot, listDir, readText, strict } = ctx;
  const issues = [];
  const notes = [];
  const report = (msg) => (strict ? issues.push(`⚠️ ${msg}`) : notes.push(`ℹ️ ${msg}`));
  const modulesDir = path.join(docRoot, plan.NAMES.zh.dirs.modules);
  if (!fs.existsSync(modulesDir)) return { issues, notes };
  if (!registry) {
    // 缺应用清单时无法把 §5 的应用标识映射到代码根；registry 阶段已经硬报，这里不再重复刷屏。
    notes.push('ℹ️ 档案无「应用清单」，契约 §5 落点核对跳过（注册表是代码根的唯一来源）');
    return { issues, notes };
  }
  const appOf = id => registry.find(a => a.id === id) || null;
  // 用于识别“§5 把落点写到了另一个应用”的情形；最长前缀优先，与 matchApp 口径一致。
  const appRoots = registry.filter(a => a.root !== '.').sort((a, b) => b.root.length - a.root.length);
  // git 文件全集只取一次（glob 锚点的存在性/宽度判定都用它；无 git 时降级为跳过宽度判据）
  let cache;
  const gitAll = () => {
    if (cache === undefined) cache = coverage.gitFiles(root);
    return cache;
  };
  let gitNote = false;
  const dirClaimants = new Map(); // schema6 目录锚点 repoRel → Set<模块>（共享判据）
  for (const mod of listDir(modulesDir)) {
    const contractPath = path.join(modulesDir, mod, plan.NAMES.zh.moduleContract);
    if (!fs.existsSync(contractPath)) continue;
    // 先探可读性：parseContractScope 读失败会返回 null，会把“读不出”伪装成“没有 §5”。
    const text = readText(contractPath);
    if (text === null) continue;
    const schema6 = Number((SCHEMA_RE.exec(text) || [])[1] || 0) >= 6;
    const scope = plan.parseContractScope(docRoot, mod);
    if (!scope) continue;
    const rel = path.relative(root, scope.contractPath);
    if (!scope.apps.length) {
      notes.push(`ℹ️ 契约 §5「应用落点」为空或未解析到：${rel}（直改通道将无法使用；可先 /module-doc 补全）`);
    }
    if (scope.paths.length && !scope.pairs.length) {
      notes.push(`ℹ️ 契约 §5 有「落点锚点」但没有应用列，无法校验落点归属：${rel}`);
    }
    // schema6 预算：整模块 / 单应用锚点数
    if (schema6 && scope.pairs.length > MAX_ANCHORS_PER_MODULE) {
      report(`契约 §5 锚点 ${scope.pairs.length} 个 >${MAX_ANCHORS_PER_MODULE}：${rel}——锚点不是文件清单，收敛为私有目录/文件族 glob/入口文件`);
    }
    const perApp = {};
    for (const pair of scope.pairs) {
      const app = appOf(pair.app);
      if (!app) {
        notes.push(`ℹ️ 契约 §5 落点应用未在档案应用清单登记：${mod} → ${pair.app}（路径 ${pair.path} 已跳过）`);
        continue;
      }
      if (schema6) perApp[app.id] = (perApp[app.id] || 0) + 1;
      // §5 路径两种写法都见过：应用根相对（views/order/...）与仓库根相对（services/order/src/...）。
      // 已以本应用根开头则原样用；否则若明确以**另一个**应用根开头，也按仓库根相对处理
      // （这样“登记到了别的应用”会被下面的归属判据抓住，而不是被拼到本应用根下假装存在）。
      const raw = pair.path;
      const otherApp = appRoots.find(a => a.id !== app.id
        && (raw === a.root || raw.startsWith(`${a.root}/`)));
      const repoRel = app.root === '.' || raw === app.root || raw.startsWith(`${app.root}/`) || otherApp
        ? raw
        : path.posix.join(app.root, raw);
      // 归属判据：路径必须在本应用代码根内。放到别的应用根下 → 直改边界会失真，即使文件存在也要报。
      if (app.root !== '.' && repoRel !== app.root && !repoRel.startsWith(`${app.root}/`)) {
        report(`契约 §5 落点路径不在应用代码根内：${rel} → 应用「${app.id}」 ${repoRel}（应用根 ${app.root}）`);
        continue;
      }
      if (pair.kind === 'glob') {
        // glob 锚点：存在性 = 至少 1 个 git 跟踪文件命中（不读源码）
        const all = gitAll();
        if (all === null) {
          if (!gitNote) { notes.push('ℹ️ 无 git（或调用失败），§5 glob 锚点的命中/宽度核对跳过'); gitNote = true; }
          continue;
        }
        const hits = all.filter(f => coverage.anchorMatches(repoRel, 'glob', f));
        if (!hits.length) {
          report(`契约 §5 落点锚点（glob）无命中：${rel} → 应用「${app.id}」 ${repoRel}`
            + '（命名族不存在或已改名；确认后修正 §5）');
        } else if (schema6 && hits.length > WIDE_ANCHOR_FILES) {
          report(`契约 §5 锚点过宽：${rel} → ${repoRel} 命中 ${hits.length} 个文件 >${WIDE_ANCHOR_FILES}——拆窄或改用私有目录/入口文件`);
        }
        continue;
      }
      const abs = path.join(root, repoRel);
      if (!fs.existsSync(abs)) {
        report(`契约 §5 落点路径不存在：${rel} → 应用「${app.id}」 ${repoRel}`
          + '（文档与代码可能已漂移；确认后修正 §5，或补登记缺失实现）');
        continue;
      }
      if (!schema6) continue;
      if (pair.kind === 'dir') {
        if (app.root !== '.' && repoRel === app.root) {
          report(`契约 §5 锚点不得是整个应用根：${rel} → 应用「${app.id}」 ${repoRel}——它会让本应用任何提交都命中本模块的文档落后检查`);
        }
        if (!dirClaimants.has(repoRel)) dirClaimants.set(repoRel, new Set());
        dirClaimants.get(repoRel).add(mod);
        const all = gitAll();
        if (all !== null) {
          const n = all.filter(f => f.startsWith(repoRel + '/')).length;
          if (n > WIDE_ANCHOR_FILES) {
            report(`契约 §5 锚点过宽：${rel} → ${repoRel}/ 含 ${n} 个文件 >${WIDE_ANCHOR_FILES}——拆窄或改用文件族 glob/入口文件`);
          }
        }
      }
    }
    if (schema6) {
      for (const [appId, n] of Object.entries(perApp)) {
        if (n > MAX_ANCHORS_PER_APP) {
          report(`契约 §5 应用「${appId}」锚点 ${n} 个 >${MAX_ANCHORS_PER_APP}：${rel}——每应用 ≤${MAX_ANCHORS_PER_APP} 个，逐文件枚举请改私有目录/文件族 glob`);
        }
      }
    }
  }
  for (const [repoRel, mods] of dirClaimants) {
    if (mods.size >= 2) {
      report(`契约 §5 目录锚点被多个模块声明：${repoRel}/（${[...mods].slice(0, 5).join('、')}）——共享目录不属任何单一模块，改用文件族 glob 或入口文件`);
    }
  }
  return { issues, notes };
}

module.exports = { stageContractHealth };
