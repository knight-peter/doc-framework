#!/usr/bin/env python3
"""门禁夹具：把 templates/ 下**全部模板**渲染成一套完整文档骨架（模拟 AI 的接入初始化）。

用途（两个门禁用例共用，所以独立成文件而不是内联副本）：
  1. `selftest.sh` §18.1「全模板渲染闭环」——断言双括号待填字段清零、单括号记法保留；
  2. `selftest.sh` §15.2f「模板自洽」——拿渲染产物跑真实 `check`，验证模板自带的 §9 示例行
     满足它自己教的回链凭据规则。

用法：python3 scripts/selftest-render-fixture.py <框架根> <目标项目根> [--plan-only <产物相对路径> --overlay @<json文件>]
  默认模式：渲染全部模板成完整文档骨架（§18.1 / §15.2f 用）。
  --plan-only：只渲染计划模板到指定相对路径（selftest §1 用）。取值以 BASE/作业为**单一来源**，
    调用方只给差异覆盖（--overlay @file：`{"lines": [[旧,新],...], "vals": {token:值}}`；
    lines 在 token 替换**之前**按序应用——特异替换先行，与 selftest 原纪律一致）。
输出：stdout 打印 `|` 分隔的问题清单；**空输出 = 通过**。退出码恒 0（判定交给调用方）。

渲染纪律（改夹具时别踩回去）：
  - **长 token 优先 + 迭代到不动点**：短 token（如 `{{表名}}`）会先命中长 token 的前缀，替换后残留出
    新的双括号 token；必须按长度降序替换并循环到稳定。
  - `{{框架版本}}` 是哨兵占位：取 `package.json` 的 version 填入。
  - `【…】` 是示例/可选项：填好后整段删除。**例外**：`【人工·…】` 是机器识别的**任务行标记**
    （见 docs/设计文档.md §8.2），必须**保留**——删掉它，人工行就退化成了阻塞「已完成」的普通行。
  - `{记法}` 是路径与命名记法（`{模块名}`、`{域}:{实体}:{操作}`）：落到项目实际值。
  - 只做数据替换，**不碰模板本身**。
"""
import json, pathlib, re, sys


def check_hits(text):
    """check 口径（与 cli.js 的 findPlaceholders 对拍钉死，见 selftest §18.5）：剥围栏 → 剥行内代码
    → 去双括号 token → 含中日韩的残留就是硬问题。放在模块级以便对拍直接 import。"""
    nf = re.sub(r'```[\s\S]*?```', '', text)
    ni = re.sub(r'`[^`\n]*`', '', nf)
    nfld = re.sub(r'\{\{[^{}\n]*\}\}', '', ni)
    return sorted({x for x in re.findall(r'\{[^{}\n]+\}', nfld) if re.search('[\u4e00-\u9fff]', x)})

def main():
    ARGS = sys.argv[1:]
    FW, P = pathlib.Path(ARGS[0]), pathlib.Path(ARGS[1])
    PLAN_ONLY = '--plan-only' in ARGS
    OVERLAY = {}
    if '--overlay' in ARGS:
        _raw = ARGS[ARGS.index('--overlay') + 1]
        OVERLAY = json.loads(pathlib.Path(_raw[1:]).read_text(encoding='utf-8') if _raw.startswith('@') else _raw)
    T = FW / 'templates'
    VER = 'v' + re.search(r'"version":\s*"([^"]+)"', (FW / 'package.json').read_text(encoding='utf-8')).group(1)

    # 项目级取值（一个多应用工作区：前端 app-web + 后端 svc-order）
    BASE = {
     'app-1': 'app-web', 'app-web': 'app-web', '类型-1': '前端应用', '技术栈-1': 'Vue 3 / Vite',
     '代码根-1': 'apps/web', '数据库/存储-1': '—', '依赖的应用-1': 'svc-order',
     'app-2': 'svc-order', 'svc-main': 'svc-order', 'svc-bff': 'svc-order', 'app-mobile': 'app-web',
     '类型-2': '后端服务', '技术栈-2': 'Java 17 / Spring Boot 3', '代码根-2': 'services/order',
     '数据库/存储-2': 'mysql: order_db', '依赖的应用-2': '—',
     '工作流引擎': '无', '主键策略': '雪花ID（服务端生成）', '软删除约定': 'del_flag 0/2',
     '审计字段': 'create_by/create_time/update_by/update_time', '业务域清单': 'order',
     '分页约定': 'pageNum/pageSize + total', '形态': '简单 CRUD', '形态1': '简单 CRUD', '形态2': '审批流',
     'app': 'svc-order', '标杆模块': 'order', '标杆模块1': 'order', '代码路径': 'services/order/src',
     '标杆代码路径': 'services/order/src/main/java/order', '参考点': 'OrderController',
     '检查项-1': '继承统一 Controller 基类', '检查项-2': '构造器注入',
     '应用名称': 'app-web', '应用标识': 'app-web', '涉及应用标识': 'app-web',
     '前端应用 / 后端服务 / 聚合层(BFF) / 共享库': '前端应用', '代码根路径': 'apps/web',
     '数据库/存储': '—', '依赖的应用': 'svc-order', '应用内结构': 'views/order/ + api/order/',
     '模块文件清单': '页面 + api 文件', '栈特有约定': '组合式 API', '权限控制方式': 'v-hasPermi 指令',
     '路由机制': 'vue-router 动态路由', '请求封装': 'axios 实例 + 拦截器',
     '组件库与列表页模式': 'Element Plus 表格族', '依赖注入/注解风格': '构造器注入',
     '检查项1': '按钮权限指令控制', '检查项2': '列表页布局组件', '覆盖项': '无',
     '全局默认': '—', '本应用': '—', '理由': '无覆盖', '后端上传接口前缀': '/api',
     '建档方式': '代码对账', '主题': '导出', '一句话摘要': '服务端流式导出订单数据',
     '何时需要读': '改动导出相关代码前', '主题定位': '订单数据的流式导出（导出接口与前端下载链路）',
     '约定与红线': '一律流式写出，禁止全量加载到内存', '实现/标杆路径': 'services/order/src/OrderExportController.java',
     '写操作校验模型': '岗位优先 + 单位兜底', '实体类名': 'Order',
     '认证方式': 'JWT', '权限校验模型': '岗位优先 + 单位兜底',
     '业务主表/关联表': 't_order', '业务主数据': 't_order', '业务主表': 't_order',
     '服务': 'svc-order', '过滤字段': 'order_no', '过滤值': 'SO20260101',
     '流程key': 'orderFlow', '流程引擎库': 'order_flow',
     '业务域': 'order', '一句话说明': '订单业务域', '一句话说明2': '',
     '前端应用1': 'app-web', '前端应用2': '（无）', '聚合层应用': '（无）', '主责服务': 'svc-order',
     '模块名': 'order', '各应用落点': 'svc-order: services/order/src', '模块形态': '简单 CRUD',
     '标杆参考': '—', '能力依赖': '—', '依赖的下游模块/数据': '—',
     '业务域1': 'order', '业务域2': 'order',
     '模块A': 'order', '模块B': 'inventory', '模块A、模块B': 'order、inventory', '依赖说明': '扣减库存',
     '流程名': '下单', '涉及模块': 'order、inventory', '涉及应用': 'svc-order',
     '触发/入口': 'POST /order/submit', '角色/模块（应用）': 'app-web', '动作': '提交',
     '模块（应用）': 'svc-order', 'svc-main: 路径; app-web: 路径; app-mobile: 路径': 'svc-order: services/order/src',
     # 模块四件套 / 能力契约 / 探索 / AGENTS 专用
     '主责任务落点文件': 'services/order/src/main/java/order/OrderController.java',
     '落点文件': 'apps/web/src/views/order/List.vue', '落点应用': 'app-web',
     '落点应用1': 'svc-order', '落点应用2': 'app-web',
     '页面结构': '列表页 + 审批弹窗', '差异说明': '无', '与标杆的差异说明': '无差异',
     '模块定位': '订单模块，负责创建/查询/提交。', '上游依赖': '（无）', '本模块组件': 'OrderService',
     '下游依赖': '（无）', '数据流': '调用', '不做的边界1': '不管库存扣减', '不做的边界2': '不管支付',
     'BF编号': '无', '内部步骤': '校验参数', '初始状态': '草稿', '状态A': '草稿', '状态B': '已提交',
     '触发动作': '提交', '驳回动作': '驳回', '终态': '已完成', 'code': '0', '枚举名': '草稿',
     '说明': '说明', '资源路径': 'order', '动作路径': 'submit', '接口A': '/order/submit',
     '接口B': '/order/list', '状态变化': '置为已提交', '状态不变，仅写业务字段': '不变',
     '优先校验': '岗位校验', '兜底校验': '单位校验', '操作': 'list', '校验值': '岗位=审核员',
     '兜底值': '单位=本单位', '字段名': 'id', '类型': 'bigint', '主键策略2': '—',
     '陷阱或约定1': '订单号唯一', '陷阱或约定2': '删除为软删除', '验收项': '订单可提交',
     '场景短名': '提交订单', '触发条件与动作': '填报账号提交订单', '可观测结果': '主表 status=待审核',
     '可观测结果': '主表 status=待审核', '结论一句话': '新增导出接口', '计划标识 @提交SHA': '2026-01-02-订单导出 @a1b2c3d',
     '需求 / 代码 / 实现 / 合并': '合并', '需求 / 代码': '代码',
     '提炼或补建的结论一句话': '初始化时从代码提炼标杆契约', '凭据': '初始化 @a1b2c3d',
     '增量一句话摘要': '新增导出接口并支持过滤', '小改结论一句话': '列表文案调整',
     '计划标识 @提交SHA': '2026-01-02-订单导出 @a1b2c3d', '@提交SHA': '@a1b2c3d', 'YYYY-MM-DD': '2026-01-02', '所属服务': 'svc-order',
     '影响摘要': '订单表新增 order_no 索引', '待执行 / 已执行': '已执行',
     '接口名': '订单列表', '错误码': '400', '场景': '参数错误', '提示文案': '参数不合法',
     '消费方': 'app-web', '模块目标': '—', '模块定位一句话': '—',
     '测试目标': '提交启动流程、逐节点审核', '适用 / 不适用': '适用',
     '依据': '不适用', '各服务地址': 'svc-order: http://localhost:8081',
     '流程定义状态': 'orderFlow 已部署', '表结构状态': 't_order 字段已存在', '权限要求': '填报/审批账号各一',
     '角色1': '填报', '账号1': 'filler', '姓名1': '张三', '角色岗位1': '填报员', '说明1': '提交人',
     '角色2': '审批', '账号2': 'auditor', '姓名2': '李四', '角色岗位2': '审批员', '说明2': '审核人',
     '用例名': '提交订单', '接口基础路径': 'order',
     '场景描述': '提交订单', '编号': '1', '项目测试类路径 / SQL': 'OrderFlowTest#submitOrder',
     '能力': '工作流', '接入方式': '引入工作流引擎', '规则1': '流程定义集中登记', '规则2': '状态归属主责服务',
     '步骤1': '登记流程定义', '步骤2': '接入审批接口', '陷阱1': '驳回后状态回草稿', '陷阱2': '重提复用流程实例',
     '变更内容': '新增超时自动驳回', '探索主题': '订单导出方案', '涉及应用': 'svc-order',
     '交接出口': '/module-plan order', '背景与问题': '导出数据量增长', '做法': '服务端流式导出',
     '改动面': 'Controller + Service', '风险': '大文件内存占用', '冲突点': '无',
     '选定方案': 'A', '选定理由': '复用既有权限体系', '被否理由': 'B 方案需新增上传服务',
     '对契约的影响': '契约 §4 新增导出接口', '未决问题1': '导出格式', '未决问题2': '是否需要异步',
     '拟新增模块名': 'export', '职责与边界': '只管导出，不管数据权限', '调用关系': '被 order 调用',
     '共享项': '共享订单状态机', 'N': '14', 'n': '1',
     '字段': 'id', '是/否': '是', '表名': 't_order',
     '权限模型': '岗位优先 + 单位兜底', '弹窗 / 上传 / 下载': '审批弹窗 → 上传 → 下载',
     'PASS/FAIL + 留痕': 'PASS', 'PASS/FAIL/跳过': 'PASS', '关键路径': '登录 → 列表 → 审批弹窗',
     '断言': '聚合结果与主责服务一致', '断言内容': '主表状态反写', '步骤': '主责服务写入 → 调聚合层接口',
     '脚本/手动': '脚本', '遗留问题': '无', '预期': '状态变为已提交',
     '探索中 | 已定案 | 已使用 | 已作废': '已定案',
     '无 | 已立项→「计划路径」 | 已并入→「文档路径」 | 维持"不做"': '已立项→doc-framework/模块/order/计划/2026-01-02-订单导出.md',
     '待审核 | 修订中 | 已批准 | 实施中 | 已完成 | 已废弃': '已批准',
     '改动 / 本次不改 / 不适用': '改动',
     'x.y': '3.1', '表/章节': '订单表', '字段/状态/接口/落点/场景': '字段 orderNo',
     '目标语义': '新增可选过滤参数', '对象': 'orderNo', '现值': '无', '目标值': 'string',
     '下一状态': '已提交', '任务': '实施',
     '服务代码根': 'services/order',
     '实施主题': '订单导出', '变更类型': '兼容（新增接口）', '验收项': '导出可用', '待确认项': '导出格式',
     '需求与证据': '运营需要按筛选条件一键导出订单（现状：列表页只能翻页看，无导出能力）。',
     '实施后结果': '运营可在订单列表页一键导出 Excel，导出内容与当前筛选条件一致。',
     '思路': '先在后端新增导出接口，再在前端挂导出按钮，最后补接口层与端层验证。',
     '不做什么': '不改列表接口的既有出参与分页语义。',
     '本计划特有落账项': '无',
     '执行环境': '生产+开发', '数据库与缓存': 'mysql + redis', '步骤与断言': '请求 `/list` ⇒ 200',
     '执行方': '生产', '人工或平台侧动作': '重新部署后端',
     '调用谁 / 被谁调用 / 共享的状态机或权限域；跨模块接口的字段与语义（此时该模块尚无契约，接口语义以此为准）': '被 app-web 调用。',
     '主责应用/模块': 'svc-order', '入口/通道/数据/权限等': '入口/通道/数据/权限',
     '一句话定义': '跨应用统一的工作流集成语义', '防什么混乱/重复，写当前问题不写历史': '避免各端各自回写流程状态',
     '排除项': '不含流程设计器', '一行，仅当长期稳定时写': '新增业务模块接入审批流',
     '消费者1、消费者2': 'app-web、svc-order', '文件路径': 'services/order/src/A.java',
     '本端差异；无则填 `—`': '—', '不踩坑的做法': '按文档顺序执行',
     '为什么会这样': '异步加载导致首帧读不到', '可观测的坏结果': '返回 401 且无重新进入出口',
     'SC-… / 代码：… / 机器检查：…（可附加 人工：…）': 'SC-order-01',
     '谁做什么 → 看到什么坏结果': '非发起人审核 → 返回成功',
     '主责落点锚点': 'services/order/src/order/',
     '落点锚点': 'apps/web/src/views/order/',
     '委托内容2': '本端实现机制', '委托内容': '跨应用形态差异',
     '委托文档路径2': '规范/应用-app-web.md', '委托文档路径': '能力/工作流契约.md',
     '应用/模块': 'app-web', '影响': '入口/通道', '必须/不得…': '必须…', '接口/—': 'POST /order',
     '本契约拥有的语义1': '订单状态机', '本契约拥有的语义2': '订单落点',
     '消费内容': '订单状态', '用途': '状态载体', '看到的现象': '首帧为空',
     '表/缓存': 't_order', '401': '401', '403': '403', '上游超时/不可用': '上游超时',
     '判据': '会话不存在', '受限态越界': '白名单外',
     '可观测结果：接口响应/页面表现/令牌/状态': '返回 403',
     '应用代码根/入口文件': 'services/order/src/A.java', '无令牌/会话过期': '无令牌',
     '模块/应用': 'app-web', '模块/接口': 'order', '职责': '入口',
     '超时/降级': '超时', '重新登录/重新进入': '重新登录', '重试/兜底': '重试',
     '静默降级/不弹无权限': '静默降级', '模块契约/能力契约/接口/应用规范/总契约索引': '模块契约',
     '主责模块': 'order', '换票/绑定/三态': 'order', '本端页面冒烟': 'app-web',
     '登录/受限/登出': 'order',
     '无契约变更 / 模块契约 / 测试 / 能力契约 / 接口 / 应用规范 / 混合': '模块契约',
     '模块契约/测试/能力契约/接口/应用规范/总契约索引/不写契约': '模块契约',
     '理由': '仅调整本端实现',
     '能力语义1': '订单状态机', '能力语义2': '订单落点', '状态机/协议': '状态机',
     '能力契约路径': '能力/工作流契约.md', '应用规范路径': '规范/应用-app-web.md',
     '接口文档路径': '模块/order/接口.md', '能力定位': '订单状态能力',
     '跨应用形态/接入差异': '各端入口差异', '本端实现机制': '组合式 API', '字段级真相': '接口.md',
     '状态A': '待提交', '状态B': '已提交', '动作': '提交', '失效/登出': '登出',
     '枚举名': '状态', '资源路径': 'order', 'path': 'export', '匿名/令牌/受限令牌': '登录态',
     '消费方应当': '提示并降级', '入口文件/路由': 'views/order/index.vue',
     '调用/桥/SDK': 'HTTP', '令牌/匿名': '令牌', '详见能力契约/应用规范': '见能力契约',
     '场景短名': '导出成功', '接口': 'POST /order/export', '触发条件与动作': '点击导出',
     'HTTP/内部调用/桥/SDK': 'HTTP', '入口/触发': '入口', '原因': '异步加载',
     '可观测结果：令牌/状态码/会话/页面表现': '返回令牌', '成功/失败出口': '成功出口',
     '明确不做的事情': '不做业务 CRUD', '本能力': '登录态', '状态不变': '状态不变',
     '现象': '首帧为空', '能力处理': '签发令牌', '表/缓存/配置': 'login_tokens',
     '规避': '按顺序执行', '跨应用形态差异、各端实现、字段级接口': '形态差异/端实现/字段',
    }

    TRANS = [('{文档根}', 'doc-framework'), ('{模块名}', 'order'), ('{主题}', '导出'),
             ('{域}', 'order'), ('{实体}', 'order'), ('{操作}', 'list'), ('{能力}', '工作流'),
             ('{层级}', 'order'), ('{模块}', 'order'), ('{计划路径}', 'doc-framework/模块/order/计划/x.md')]


    def render(text, extra, trans=None):
        """渲染纪律：**长 token 优先**，且**迭代到不动点**——否则 `{{表名}}` 会被 `{{表名/章节}}`
        之类的短 token 先命中，替换后残留出新的双括号 token。"""
        text = text.replace('{{框架版本}}', VER)
        m = dict(BASE); m.update(extra)
        pairs = sorted(m.items(), key=lambda kv: -len(kv[0]))
        for _ in range(8):
            before = text
            for k, v in pairs:
                text = text.replace('{{%s}}' % k, v)
            if text == before:
                break
        text = re.sub(r'【(?!人工[·:：])[^】\n]*】', '', text)
        over = {} if trans is None else trans
        for k, v in TRANS:
            text = text.replace(k, over.get(k, v))
        return text, sorted(set(re.findall(r'\{\{[^{}\n]*\}\}', text)))



    JOBS = [
     ('项目档案.md.tpl', 'doc-framework/项目档案.md', {}),
     ('总契约.md.tpl', 'doc-framework/总契约.md', {}),
     ('测试规范.md.tpl', 'doc-framework/测试规范.md', {}),
     ('接口规范.md.tpl', 'doc-framework/接口规范.md', {}),
     ('规范/类型-前端.md.tpl', 'doc-framework/规范/类型-前端.md', {}),
     ('规范/类型-后端.md.tpl', 'doc-framework/规范/类型-后端.md', {}),
     ('规范/应用-{应用标识}.md.tpl', 'doc-framework/规范/应用-app-web.md', {}),
     ('规范/应用-{应用标识}.md.tpl', 'doc-framework/规范/应用-svc-order.md',
      {'应用名称': 'svc-order', '应用标识': 'svc-order', '前端应用 / 后端服务 / 聚合层(BFF) / 共享库': '后端服务',
       '代码根路径': 'services/order', '数据库/存储': 'mysql: order_db'}),
     ('规范/{应用}-{主题}.md.tpl', 'doc-framework/规范/app-web-导出.md', {}),
     ('规范/{应用}-{主题}.md.tpl', 'doc-framework/规范/svc-order-导出.md',
      {'应用名称': 'svc-order', '应用标识': 'svc-order'}),
     ('模块/{模块名}/契约.md.tpl', 'doc-framework/模块/order/契约.md', {}),
     ('模块/{模块名}/契约-平台能力.md.tpl', 'doc-framework/模块/order-platform/契约.md', {'模块名': 'order-platform'}),
     ('模块/{模块名}/接口.md.tpl', 'doc-framework/模块/order/接口.md', {}),
     ('模块/{模块名}/测试/验收.md.tpl', 'doc-framework/模块/order/测试/验收.md', {}),
     ('模块/{模块名}/测试/方案.md.tpl', 'doc-framework/模块/order/测试/方案.md', {}),
     ('模块/{模块名}/测试/主题_测试.md.tpl', 'doc-framework/模块/order/测试/接口层_测试.md', {'主题': '接口层', '覆盖 SC': 'SC-订单-01'}),
     ('模块/{模块名}/测试/test.sh.tpl', 'doc-framework/模块/order/测试/test.sh', {}),
     ('能力/{能力}契约.md.tpl', 'doc-framework/能力/工作流契约.md', {}),
     ('探索/YYYY-MM-DD-{主题}.md.tpl', 'doc-framework/探索/2026-01-02-订单导出方案.md', {}),
     ('计划/YYYY-MM-DD-{实施主题}.md.tpl', 'doc-framework/模块/order/计划/2026-01-02-订单导出.md',
      {'应用标识1': 'svc-order', '应用标识2': 'app-web', '服务端应用标识': 'svc-order',
       '前端应用标识': 'app-web', '文件路径': 'services/order/src/A.java', '说明': '主责'}),
    ]

    # --list-jobs：只打印 JOBS 里的模板路径（供 selftest 断言"夹具覆盖全部可渲染模板"）
    if '--list-jobs' in ARGS:
        for tpl, _out, _extra in JOBS:
            print(tpl)
        return

    bad = []
    plan_txt = None
    if PLAN_ONLY:
        # 模式二（selftest §1）：只渲染计划模板。特异整行替换（lines）先于 token 替换；
        # 本模式沿用 §1 口径——只查双括号残留与关键行，不跑 check_hits（单括号记法由 TRANS 统一处理）。
        out_rel = ARGS[ARGS.index('--plan-only') + 1]
        tpl, _, extra = next(j for j in JOBS if j[0].startswith('计划/'))
        src = (T / tpl).read_text(encoding='utf-8')
        src = re.sub(r'\n\| \{\{覆盖项\}\}.*\|\n', '\n', src)
        for old, new in OVERLAY.get('lines', []):
            if old not in src:
                bad.append('overlay 行未命中：%s' % old[:40])
                break
            src = src.replace(old, new)
        if not bad:
            merged = dict(extra); merged.update(OVERLAY.get('vals', {}))
            text, left = render(src, merged, OVERLAY.get('trans'))
            if left:
                bad.append('计划模板双括号残留 %s' % left)
            (P / out_rel).parent.mkdir(parents=True, exist_ok=True)
            (P / out_rel).write_text(text, encoding='utf-8')
            plan_txt = text
    else:
        for tpl, out, extra in JOBS:
            src = (T / tpl).read_text(encoding='utf-8')
            # 「无覆盖则整行删除」的示例行，按指引删除
            src = re.sub(r'\n\| \{\{覆盖项\}\}.*\|\n', '\n', src)
            text, left = render(src, extra)
            if left:
                bad.append('%s 双括号残留 %s' % (out, left))
            hits = check_hits(text)
            if hits:
                bad.append('%s 单括号残留(会被 check 报) %s' % (out, hits))
            (P / out).parent.mkdir(parents=True, exist_ok=True)
            (P / out).write_text(text, encoding='utf-8')

        # 计划模板渲染出的成品要能被 show 解析出白名单（渲染是否"语义可用"的抽查）
        plan_txt = (P / 'doc-framework/模块/order/计划/2026-01-02-订单导出.md').read_text(encoding='utf-8')
        # 渲染产物要落到真实的文档骨架里 → 补上 check 要求的目录，再跑一次真实 check
        for d in ['doc-framework/计划', 'doc-framework/能力', 'doc-framework/规范', 'doc-framework/模块', 'doc-framework/探索']:
            (P / d).mkdir(parents=True, exist_ok=True)
        # 初始化收尾：删掉引导文件（否则 check 报"未清理"，那是正确行为、与本用例无关）
        for f in ['doc-framework/README.md', '接入指南.md']:
            fp = P / f
            if fp.exists():
                fp.unlink()
        agents = P / 'AGENTS.md'
        if agents.exists():
            agents.write_text(re.sub(r'<!-- ↓↓↓ 接入引导段.*?接入引导段结束 ↑↑↑ -->\n', '', agents.read_text(encoding='utf-8'), flags=re.S), encoding='utf-8')

    # 断言按「行内包含」判定（模板标题带章号，如 `## 2. 逐应用表态（授权作用域）`）
    for must in ['> 状态：已批准', '> 计划形态：完整', '> 合并状态：待合并',
                 '逐应用表态（授权作用域）', '变更文件清单', '任务清单（实施时逐项勾选）',
                 # 登记行必须在渲染后存活（`【…】` 的示例删除规则有例外，见文件头渲染纪律），
                 # 且**不带勾选框**——勾选框是"AI 任务"的专属符号
                 '- 5.2 【人工·生产】重新部署后端']:
        if must not in plan_txt:
            bad.append('计划渲染产物缺少关键行：%s' % must)
    # 反向：登记行不得带勾选框（判据 `parseChecklist` 只认勾选行＝AI 任务）
    if re.search(r'^\s*-\s*\[[ xX]\]\s*\d+(?:\.\d+)*\s*【人工', plan_txt, re.M):
        bad.append('计划渲染产物里的人工登记行带了勾选框（应无方括号）')
    print('|'.join(bad))


if __name__ == '__main__':
    main()
