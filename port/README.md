# DSH NEXT Drydock

A community port of dsh-drydock; not affiliated with DeepSeek.

DSH NEXT 的只读诊断工具，源自 [dsh-drydock v1.1.7](https://github.com/nonentity303/dsh-drydock/tree/v1.1.7)。报告列出桌面壳、内置 DSH 内核和兼容门禁状态。启用桌面 bundle 后，启动阶段只读取安装资源中的版本元数据并记录一条状态日志。插件管理界面继续由 DSH NEXT 提供。

## 本地测试

使用 Node.js 22.12 或更新版本。可将测试包安装到临时目录，独立运行诊断并查看 JSON。

~~~powershell
npm install --prefix .\drydock-test .\dsh-next-drydock-0.1.0-desktop-local.tgz
.\drydock-test\node_modules\.bin\dsh-next-drydock-doctor.cmd --json
npm uninstall --prefix .\drydock-test dsh-next-drydock
~~~

如果 DSH NEXT 装在自定义位置，可在当前 PowerShell 设置 `$env:DSH_DESKTOP_RESOURCES_DIR` 指向安装目录的 `resources` 子目录。doctor 支持 `--home`，默认聚焦 `desktop` profile。报告输出到标准输出，默认省略引擎日志尾部。

DSH NEXT 识别为 `desktop-next`，发布方为 `anywhere-labs`，描述符为只读。上游安装和更新门禁仍返回 `unreviewed-host`。
