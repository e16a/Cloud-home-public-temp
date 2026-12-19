# 验收

在仓库根目录运行，不需要前端依赖：

```bash
python3 tools/privacy_audit.py .
python3 -m unittest discover -s tests -v
python3 -m unittest discover -s plugins/christmas/tests -v
node --test plugins/christmas/tests/calendar.mjs
```

`browser.mjs` 由 GitHub Actions 执行。浏览器依赖安装到 runner 临时目录，不写进源码；测试服务只监听回环地址，会话值每次随机生成，数据位于自动清理的临时目录。这个测试服务不能当作家庭站部署。

覆盖：默认关闭、反复启停、祝福持久化、Unicode 与文本注入、两台已登录设备共享、未登录拒绝访问、异站写入拒绝、65 秒真实积雪增长、减少动态效果、手机可读卡片、原生音频循环与静音、Canvas PNG、先保存后收起及保存失败保留布置。

截图只有代码绘制的虚构小院和合成祝福。CI 产物提供桌面、手机和 WebKit 截图，以及按固定清单打包的插件 ZIP。录音与数据库不随包分发。

WebKit 验证 Safari 引擎的基本行为，不代表完成了 iPhone 实机、系统静音模式或不同音箱听感验收；正式使用仍应在家庭设备上复核。
