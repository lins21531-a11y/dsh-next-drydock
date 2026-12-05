# DSH NEXT Drydock 源码

这是 dsh-drydock 的 DSH NEXT 社区移植。上游来源为 [nonentity303/dsh-drydock v1.1.7](https://github.com/nonentity303/dsh-drydock/tree/v1.1.7)，沿用 MIT 许可。适配目标是 [anywhere-labs/dsh-desktop（DSH NEXT）](https://github.com/anywhere-labs/dsh-desktop)。本项目采用独立版本号，从 0.1.0 起步。

构建时从 `upstream.json` 指定的提交取源码，再按顺序应用两个补丁。第一个支持真实 ASAR、统一 doctor 的资源候选，并优先使用打包的内核版本。第二个识别 DSH NEXT、接入只读诊断 CLI，并提供 Cordis 桌面入口。打包只选取诊断依赖、桌面入口及必要元数据。

## 构建与检查

需要 Git、Node.js 24 和 npm。

~~~powershell
npm test
npm run build
npm run sync:check
npm run sync:check -- v1.1.7
~~~

`npm test` 先在通用补丁上执行上游完整测试和 `gate:check`，再验证 NEXT 包。构建输出为 `dist/dsh-next-drydock-0.1.0-desktop-local.tgz`。用法见 [桌面包说明](port/README.md)。

`upstream-sync.yml` 支持每周检查和手动触发。它读取上游最新 GitHub Release 的标签并按顺序应用补丁。出现冲突时检查会失败。正式发布需在目标仓库配置 npm Trusted Publishing，并核对 registry 返回的 provenance。
