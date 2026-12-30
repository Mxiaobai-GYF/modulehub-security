/**
 * M5 演示模块用的最小安全接口：一键模拟检查 + 总览只读数据。
 * 纯 JS，index.jsx 与测试共用同一实现。
 */
export function createSecurityDemoApi(security, notice) {
  return {
    securityRunChecks: () => security.runChecks(),
    securityOverview: () => ({
      latest: security.getLatestReport(),
      privacy: security.getPrivacy(),
      notice,
    }),
  }
}
