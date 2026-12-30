import { useState } from 'react'

const STATUS_LABEL = { ok: '正常', warn: '关注', risk: '风险' }
const LEVEL_OPTIONS = [
  { value: '', label: '全部级别' },
  { value: 'info', label: 'info' },
  { value: 'warn', label: 'warn' },
  { value: 'error', label: 'error' },
]
const SIMULATED_NOTICE = '演示级模拟检查（接口按真实检查设计，可直接接入）'

function safeModules(ctx) {
  try {
    return ctx.modules?.list?.() ?? []
  } catch {
    return []
  }
}

export default function SecurityView({ ctx, security }) {
  const [tab, setTab] = useState('system')
  const [level, setLevel] = useState('')
  const [moduleId, setModuleId] = useState('')
  const [keyword, setKeyword] = useState('')
  const [report, setReport] = useState(() => security.getLatestReport())
  const [privacy, setPrivacy] = useState(() => security.getPrivacy())
  const [notice, setNotice] = useState('')

  const modules = safeModules(ctx)
  const moduleOptions = Array.from(
    new Set(['shell', ...modules.map((m) => m.id), 'security', 'one-ledger', 'canteen']),
  )

  const entries = security.collectLogs({
    kind: tab,
    level: level || undefined,
    moduleId: moduleId || undefined,
    keyword: keyword || undefined,
  })

  const runOverview = () => {
    const next = security.runChecks()
    setReport(next)
    setPrivacy(security.getPrivacy())
    setNotice(
      `已生成检查报告：${next.summary.ok} 正常 / ${next.summary.warn} 关注 / ${next.summary.risk} 风险（${next.notice}）`,
    )
  }

  const togglePrivacy = (e) => {
    const next = security.setPrivacy({ logDetail: e.target.checked })
    setPrivacy(next)
    setNotice(next.logDetail ? '日志明细脱敏已关闭' : '日志明细脱敏已开启：关闭后新日志展示时脱敏')
  }

  const resetFilters = () => {
    setLevel('')
    setModuleId('')
    setKeyword('')
  }

  return (
    <div className="sec-root">
      <div className="sec-banner" role="note">
        <strong>演示级模拟检查</strong>（接口按真实检查设计，可直接接入）。本页不执行真实安全扫描或网络检测。
      </div>

      <section className="sec-panel sec-overview">
        <div className="sec-panel__head">
          <h2>安全总览</h2>
          <button type="button" className="mh-btn mh-btn--primary sec-btn" onClick={runOverview}>
            一键总览
          </button>
        </div>
        <p className="mh-hint">
          一键总览会读取壳状态（角色隔离越权次数、模块状态、壳日志条数、隐私开关）并生成模拟检查报告，报告保存在{' '}
          <code>security.reports</code>。
        </p>
        {notice && (
          <p className="sec-notice" role="status">
            {notice}
          </p>
        )}
        {!report ? (
          <p className="mh-hint">还没有检查报告，点「一键总览」生成。</p>
        ) : (
          <>
            <p className="sec-meta">
              最近检查：{report.runAt} · 共 {report.summary.total} 项（正常 {report.summary.ok} / 关注 {report.summary.warn} / 风险{' '}
              {report.summary.risk}）
              <span className="sec-badge sec-badge--sim">模拟</span>
            </p>
            <ul className="sec-checks">
              {report.checks.map((c) => (
                <li key={c.id} className="sec-check" data-check-id={c.id} data-status={c.status}>
                  <div className="sec-check__head">
                    <span className="sec-check__title">{c.title}</span>
                    <span className="sec-check__id">{c.id}</span>
                    <span className={`sec-badge sec-badge--${c.status}`}>{STATUS_LABEL[c.status] ?? c.status}</span>
                    {c.simulated && <span className="sec-badge sec-badge--sim">模拟</span>}
                  </div>
                  <p className="sec-check__msg">{c.message}</p>
                  <pre className="sec-evidence">{JSON.stringify(c.evidence, null, 2)}</pre>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="sec-panel sec-risks">
        <div className="sec-panel__head">
          <h2>安全风险</h2>
          <span className="mh-hint">只列 warn / risk 项，证据来自最近一次报告</span>
        </div>
        {!report ? (
          <p className="mh-hint">点「一键总览」后在这里列出关注项。</p>
        ) : report.risks.length === 0 ? (
          <p className="sec-okmsg">最近一次模拟检查没有关注或风险项。</p>
        ) : (
          <ul className="sec-risklist">
            {report.risks.map((r) => (
              <li key={r.id} className={`sec-risk sec-risk--${r.status}`} data-risk-id={r.id}>
                <div className="sec-check__head">
                  <span className="sec-check__title">{r.title}</span>
                  <span className={`sec-badge sec-badge--${r.status}`}>{STATUS_LABEL[r.status] ?? r.status}</span>
                  <span className="sec-badge sec-badge--sim">模拟</span>
                </div>
                <p className="sec-check__msg">{r.description}</p>
                <pre className="sec-evidence">{JSON.stringify(r.evidence, null, 2)}</pre>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="sec-panel sec-privacy">
        <div className="sec-panel__head">
          <h2>隐私开关</h2>
          <span className="mh-hint">偏好存 security.privacy，变更留痕 security.privacy_changed</span>
        </div>
        <label className="sec-switch">
          <input
            type="checkbox"
            checked={privacy.logDetail}
            onChange={togglePrivacy}
            aria-label="日志明细（关闭后新日志展示时脱敏）"
          />
          <span>日志明细：{privacy.logDetail ? '开启' : '关闭'}</span>
        </label>
        <p className="mh-hint">
          关闭「日志明细」后，新日志在本模块展示时脱敏（按字段名剔除金额 / 成本 / 利润 / 手机号 / 邮箱 / 地址等敏感字段）；
          已有日志保持原样，壳日志原值不变，其他模块不受影响。
        </p>
        <p className="sec-meta">
          当前状态：{privacy.logDetail ? '明细开启' : '明细关闭（新日志展示脱敏）'}
          {privacy.redactFromSeq !== null ? ` · 脱敏起点 seq ≥ ${privacy.redactFromSeq}` : ''}
          {privacy.updatedAt ? ` · 更新于 ${privacy.updatedAt}` : ''}
        </p>
      </section>

      <section className="sec-panel sec-logs">
        <div className="sec-panel__head">
          <h2>日志（只读）</h2>
          <span className="mh-hint">来自壳只读接口 ctx.logs.read()，本模块不能修改或删除壳日志</span>
        </div>
        <div className="sec-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            className="sec-tab"
            aria-selected={tab === 'system'}
            aria-current={tab === 'system'}
            onClick={() => setTab('system')}
          >
            系统日志
          </button>
          <button
            type="button"
            role="tab"
            className="sec-tab"
            aria-selected={tab === 'user'}
            aria-current={tab === 'user'}
            onClick={() => setTab('user')}
          >
            用户操作日志
          </button>
        </div>
        <div className="sec-filters">
          <select
            className="sec-input"
            aria-label="按级别过滤"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
          >
            {LEVEL_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <select
            className="sec-input"
            aria-label="按模块过滤"
            value={moduleId}
            onChange={(e) => setModuleId(e.target.value)}
          >
            <option value="">全部模块</option>
            {moduleOptions.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
          <input
            className="sec-input"
            aria-label="按关键字过滤"
            placeholder="关键字（action 或 detail）"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
          <button type="button" className="sec-btn" onClick={resetFilters}>
            清除过滤
          </button>
          <span className="mh-hint">共 {entries.length} 条</span>
        </div>
        {entries.length === 0 ? (
          <p className="mh-hint">当前过滤下没有日志。</p>
        ) : (
          <ol className="sec-loglist">
            {[...entries].reverse().map((entry) => (
              <li key={entry.seq} className="sec-log" data-seq={entry.seq} data-action={entry.action}>
                <div className="sec-log__head">
                  <span>#{entry.seq}</span>
                  <span>{entry.moduleId}</span>
                  <span className={`sec-badge sec-badge--level sec-badge--${entry.level}`}>{entry.level}</span>
                  <span>{entry.action}</span>
                  {entry.redacted && <span className="sec-badge sec-badge--sim">已脱敏</span>}
                </div>
                {entry.detail !== null && entry.detail !== undefined && (
                  <pre className="sec-evidence">{JSON.stringify(entry.detail)}</pre>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      <p className="mh-hint sec-foot">说明：以上检查为模拟实现，接口按真实检查设计，后续可直接替换为真实检查服务。</p>
    </div>
  )
}
