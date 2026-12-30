# ModuleHub · 安全模块

安全总览、安全风险、隐私开关（日志明细脱敏）、系统日志/用户操作日志只读页签。

检查项为**演示级模拟检查（接口按真实检查设计，可直接接入）**，每项 `simulated: true`；证据来自壳的真实状态（越权日志条数、模块状态、日志条数、隐私开关）。

## 目录

- `index.jsx`：模块入口（`mount`）
- `SecurityView.jsx`：安全界面
- `module.json`：清单（id `security`、权限含 `logs.read`）
- `src/security.js`：检查项、隐私开关、脱敏、日志收集
- `src/demoApi.js`：功能演示接口
- `security.css`：样式

## 接入

在主仓 `modulehub` 中该模块位于 `modules/security/`，由壳的 `src/main.jsx` 静态登记 manifest；壳日志只读经 `ctx.logs.read`，跨模块不写彼此存储键。
