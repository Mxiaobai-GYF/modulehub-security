/**
 * 安全模块数据层（纯 JS，无 DOM/React 依赖；只经壳 ctx 读写）。
 *
 * 只读约束：
 * - 壳日志只经 ctx.logs.read()（壳提供的只读接口）读取，返回冻结副本；
 *   本模块不拥有壳日志键，也没有任何改/删壳日志的途径。
 * - 隐私开关只影响本模块展示（关闭后新日志脱敏）与本模块自己写日志时的 detail，
 *   不改壳日志原值；壳日志键本身永远不变。
 *
 * 检查项为「演示级模拟检查（接口按真实检查设计，可直接接入）」：
 * 每项都标 simulated: true，证据来自真实壳状态（storage.denied 条数、模块状态、日志条数、隐私开关）。
 */

export const KEYS = Object.freeze({
  privacy: 'security.privacy',
  reports: 'security.reports',
  policy: 'security.policy',
})

export const SIMULATED_NOTICE = '演示级模拟检查（接口按真实检查设计，可直接接入）'

export const DEFAULT_PRIVACY = Object.freeze({
  logDetail: true,
  redactFromSeq: null,
  updatedAt: null,
})

/** 敏感字段名：金额 / 成本 / 利润 / 价格 / 合计 / 余额 / 手机号 / 邮箱 / 地址 / 联系人 / 证件 / 银行 */
const SENSITIVE_KEY_RE =
  /(amount|cost|profit|price|total|salary|income|expense|phone|mobile|tel|email|mail|address|addr|contact|idcard|bank|account|balance|money|fee|wage|金额|成本|利润|价格|合计|余额|手机号|手机|邮箱|地址|联系人|证件|银行)/i

const SYSTEM_ACTION_PREFIXES = Object.freeze([
  'module.',
  'manifest.',
  'storage.',
  'modules.call',
  'permission.',
  'event.handler_crash',
  'role.',
])

export class SecurityError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'SecurityError'
    this.code = code
  }
}

/** 系统日志：壳级事件；其余（ledger.* / canteen.* / security.* 等）为用户操作日志 */
export function classifyLog(entry) {
  const action = String(entry?.action ?? '')
  if (SYSTEM_ACTION_PREFIXES.some((p) => action.startsWith(p))) return 'system'
  return 'user'
}

/** 递归剔除敏感字段（按字段名），返回新对象，不修改入参 */
export function redactDetail(detail) {
  if (detail === null || detail === undefined) return detail
  if (Array.isArray(detail)) return detail.map(redactDetail)
  if (typeof detail !== 'object') return detail
  const out = {}
  for (const [key, value] of Object.entries(detail)) {
    if (SENSITIVE_KEY_RE.test(key)) continue
    out[key] = redactDetail(value)
  }
  return out
}

/** 列出对象里的敏感字段名（只看字段名，不返回值；用于隐私检查证据） */
export function sensitiveFieldNames(detail, acc = new Set()) {
  if (detail === null || detail === undefined || typeof detail !== 'object') return acc
  if (Array.isArray(detail)) {
    for (const item of detail) sensitiveFieldNames(item, acc)
    return acc
  }
  for (const [key, value] of Object.entries(detail)) {
    if (SENSITIVE_KEY_RE.test(key)) acc.add(key)
    else sensitiveFieldNames(value, acc)
  }
  return acc
}

export function hasSensitiveField(detail) {
  return sensitiveFieldNames(detail).size > 0
}

const clone = (value) => {
  if (value === null || value === undefined) return null
  try {
    return JSON.parse(JSON.stringify(value))
  } catch {
    return null
  }
}

export function createSecurity(ctx, { now = () => new Date() } = {}) {
  const iso = () => now().toISOString()

  // 壳日志只读读取（失败时降级为不可达，不抛给界面）
  function readRawLogs() {
    try {
      if (!ctx.logs || typeof ctx.logs.read !== 'function') return { ok: false, logs: [], error: 'E_LOGS_UNAVAILABLE' }
      const logs = ctx.logs.read()
      return { ok: true, logs: Array.isArray(logs) ? logs : [], error: null }
    } catch (err) {
      return { ok: false, logs: [], error: err?.code ?? 'E_LOGS_UNAVAILABLE' }
    }
  }

  function readModules() {
    try {
      if (!ctx.modules || typeof ctx.modules.list !== 'function') return []
      return ctx.modules.list()
    } catch {
      return []
    }
  }

  function maxSeq() {
    const { logs } = readRawLogs()
    return logs.reduce((max, e) => Math.max(max, Number(e?.seq) || 0), 0)
  }

  // ---------------- 隐私开关 ----------------

  function getPrivacy() {
    const stored = ctx.storage.get(KEYS.privacy)
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return { ...DEFAULT_PRIVACY }
    return {
      logDetail: stored.logDetail !== false,
      redactFromSeq: Number.isInteger(stored.redactFromSeq) ? stored.redactFromSeq : null,
      updatedAt: typeof stored.updatedAt === 'string' ? stored.updatedAt : null,
    }
  }

  /** 本模块自己写日志：隐私开关关闭时先脱敏 detail，再交给壳（不改壳已有日志） */
  function logOwn(level, action, detail = null) {
    const privacy = getPrivacy()
    const safeDetail = privacy.logDetail === false ? redactDetail(detail) : detail
    ctx.log({ level, action, detail: safeDetail })
  }

  /**
   * 设置隐私偏好：{ logDetail?: boolean }。
   * 关闭时记录 redactFromSeq = 当前最大 seq + 1：此后新产生的日志在展示时脱敏，已有日志保持原样。
   */
  function setPrivacy(patch = {}) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new SecurityError('E_PRIVACY_INVALID', 'setPrivacy 需要对象 { logDetail: boolean }')
    }
    if ('logDetail' in patch && typeof patch.logDetail !== 'boolean') {
      throw new SecurityError('E_PRIVACY_INVALID', 'logDetail 必须是布尔值')
    }
    const current = getPrivacy()
    const next = { ...current }
    if ('logDetail' in patch) {
      if (patch.logDetail === false) {
        if (current.logDetail !== false || current.redactFromSeq === null) {
          next.redactFromSeq = maxSeq() + 1
        }
      } else {
        next.redactFromSeq = null
      }
      next.logDetail = patch.logDetail
    }
    next.updatedAt = iso()
    ctx.storage.set(KEYS.privacy, next)
    logOwn('info', 'security.privacy_changed', {
      logDetail: next.logDetail,
      redactFromSeq: next.redactFromSeq,
    })
    try {
      ctx.events.emit('security:privacy_changed', { logDetail: next.logDetail })
    } catch {
      /* 事件失败不影响开关持久化 */
    }
    return next
  }

  /** 按隐私开关决定一条日志的展示形态：关闭后 seq >= redactFromSeq 的新日志脱敏；已有日志（seq 更小）原样 */
  function toDisplayEntry(entry, privacy) {
    if (!privacy || privacy.logDetail !== false) return entry
    const from = Number.isInteger(privacy.redactFromSeq) ? privacy.redactFromSeq : 0
    if ((Number(entry?.seq) || 0) < from) return entry
    return Object.freeze({ ...entry, detail: redactDetail(entry.detail), redacted: true })
  }

  // ---------------- 日志采集 ----------------

  /** 读最近日志：kind=system|user|all，可按 level / moduleId / keyword 过滤，只读 */
  function collectLogs({ kind = 'all', level, moduleId, keyword, limit } = {}) {
    const { logs } = readRawLogs()
    const privacy = getPrivacy()
    const kw = typeof keyword === 'string' && keyword.trim() ? keyword.trim().toLowerCase() : ''
    let out = logs.map((e) => toDisplayEntry(e, privacy))
    if (kind === 'system' || kind === 'user') out = out.filter((e) => classifyLog(e) === kind)
    if (level) out = out.filter((e) => e.level === level)
    if (moduleId) out = out.filter((e) => e.moduleId === moduleId)
    if (kw) {
      out = out.filter((e) => {
        if (String(e.action ?? '').toLowerCase().includes(kw)) return true
        try {
          return JSON.stringify(e.detail ?? null).toLowerCase().includes(kw)
        } catch {
          return false
        }
      })
    }
    if (typeof limit === 'number' && limit > 0) out = out.slice(-limit)
    return out
  }

  // ---------------- 检查框架 ----------------

  const RISK_DESCRIPTIONS = Object.freeze({
    role_isolation: '存在越权存储访问尝试（storage.denied），建议核对角色与存储键作用域规则',
    module_health: '有模块未处于就绪状态，请查看模块错误并重新装载',
    log_integrity: '壳日志接口不可达，日志审计能力降级',
    privacy_switch: '日志明细开关开启且模块日志中含敏感字段，可关闭明细展示脱敏保护',
  })

  /** 一键总览：跑一遍模拟检查，返回报告并落 security.reports */
  function runChecks() {
    const runAt = iso()
    const { ok: logsReachable, logs, error: logsError } = readRawLogs()
    const modules = readModules()
    const privacy = getPrivacy()
    const checks = []

    // 1) 角色隔离：看 storage.denied 越权尝试次数
    const denied = logs.filter((e) => e.action === 'storage.denied')
    const deniedCount = denied.length
    checks.push({
      id: 'role_isolation',
      title: '角色隔离',
      status: deniedCount === 0 ? 'ok' : deniedCount <= 2 ? 'warn' : 'risk',
      simulated: true,
      evidence: {
        deniedAttempts: deniedCount,
        recent: denied.slice(-3).map((e) => ({
          seq: e.seq,
          moduleId: e.moduleId,
          key: e.detail?.key ?? null,
          role: e.detail?.role ?? null,
          op: e.detail?.op ?? null,
        })),
      },
      message: deniedCount === 0 ? '未见越权存储访问' : `发现 ${deniedCount} 次越权存储访问尝试（storage.denied）`,
    })

    // 2) 模块健康：壳 listModules() 的 status/error
    const errorMods = modules.filter((m) => m.status === 'error')
    const notReady = modules.filter((m) => m.status !== 'ready')
    checks.push({
      id: 'module_health',
      title: '模块健康',
      status: errorMods.length > 0 ? 'risk' : notReady.length > 0 ? 'warn' : 'ok',
      simulated: true,
      evidence: {
        total: modules.length,
        ready: modules.filter((m) => m.status === 'ready').length,
        modules: modules.map((m) => ({
          id: m.id,
          status: m.status,
          error: m.error?.code ?? null,
        })),
      },
      message: notReady.length === 0 ? '全部模块就绪' : `${notReady.length} 个模块未就绪`,
    })

    // 3) 日志完整性：壳日志是否可达、条数、最近更新时间
    const last = logs.length > 0 ? logs[logs.length - 1] : null
    checks.push({
      id: 'log_integrity',
      title: '日志完整性',
      status: logsReachable ? 'ok' : 'warn',
      simulated: true,
      evidence: {
        reachable: logsReachable,
        count: logs.length,
        lastSeq: last?.seq ?? null,
        lastTime: last?.time ?? null,
        error: logsError ?? null,
      },
      message: logsReachable ? `壳日志可达，共 ${logs.length} 条` : `壳日志不可达：${logsError ?? 'unknown'}`,
    })

    // 4) 隐私开关：是否开启，哪些模块在记录敏感字段（只看字段名，不看值）
    const sensitiveModules = new Set()
    const sensitiveFields = new Set()
    for (const e of logs) {
      const names = sensitiveFieldNames(e.detail)
      if (names.size > 0) {
        sensitiveModules.add(e.moduleId)
        for (const n of names) sensitiveFields.add(n)
      }
    }
    const sensitiveModulesList = [...sensitiveModules]
    checks.push({
      id: 'privacy_switch',
      title: '隐私开关',
      status: privacy.logDetail === false ? 'ok' : sensitiveModulesList.length > 0 ? 'warn' : 'ok',
      simulated: true,
      evidence: {
        logDetail: privacy.logDetail,
        redactFromSeq: privacy.redactFromSeq,
        sensitiveModules: sensitiveModulesList,
        sensitiveFields: [...sensitiveFields],
      },
      message:
        privacy.logDetail === false
          ? '日志明细开关已关闭，新日志展示时脱敏'
          : sensitiveModulesList.length > 0
            ? `${sensitiveModulesList.length} 个模块的日志含敏感字段`
            : '日志明细开关开启，未见敏感字段',
    })

    const risks = checks
      .filter((c) => c.status !== 'ok')
      .map((c) => ({
        id: c.id,
        title: c.title,
        status: c.status,
        simulated: true,
        evidence: c.evidence,
        description: RISK_DESCRIPTIONS[c.id] ?? '需要关注',
      }))
    const summary = {
      total: checks.length,
      ok: checks.filter((c) => c.status === 'ok').length,
      warn: checks.filter((c) => c.status === 'warn').length,
      risk: checks.filter((c) => c.status === 'risk').length,
      simulated: true,
      notice: SIMULATED_NOTICE,
    }
    const report = { runAt, checks, risks, summary, simulated: true, notice: SIMULATED_NOTICE }
    ctx.storage.set(KEYS.reports, clone(report))
    logOwn('info', 'security.checks_run', {
      total: summary.total,
      ok: summary.ok,
      warn: summary.warn,
      risk: summary.risk,
    })
    return report
  }

  function getLatestReport() {
    const stored = ctx.storage.get(KEYS.reports)
    return stored && typeof stored === 'object' && Array.isArray(stored.checks) ? stored : null
  }

  /** 检查项说明/阈值（可选键 security.policy；未写入时返回默认说明） */
  function getPolicy() {
    const stored = ctx.storage.get(KEYS.policy)
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) return stored
    return {
      simulatedNotice: SIMULATED_NOTICE,
      thresholds: { roleIsolationWarn: 1, roleIsolationRisk: 3 },
      checks: ['role_isolation', 'module_health', 'log_integrity', 'privacy_switch'],
    }
  }

  return {
    getPrivacy,
    setPrivacy,
    collectLogs,
    runChecks,
    getLatestReport,
    getPolicy,
  }
}
