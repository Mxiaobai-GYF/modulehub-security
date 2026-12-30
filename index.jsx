import './security.css'
import { createSecurity, SIMULATED_NOTICE } from './src/security.js'
import { createSecurityDemoApi } from './src/demoApi.js'
import SecurityView from './SecurityView.jsx'

/** 模块入口：壳 loadAll 时调用 mount(ctx)；只经 ctx 读壳日志与存储 */
export function mount(ctx) {
  const security = createSecurity(ctx)
  ctx.registerView({
    id: 'security-main',
    label: '安全',
    render: () => <SecurityView ctx={ctx} security={security} />,
  })
  // 给演示模块用的最小受控接口：一键检查 + 总览只读数据
  return { api: createSecurityDemoApi(security, SIMULATED_NOTICE) }
}

export { SIMULATED_NOTICE }
export function unmount() {}
