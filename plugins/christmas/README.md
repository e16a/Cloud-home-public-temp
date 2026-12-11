# 可选圣诞季 · Christmas Season 0.1.0

给愿意过圣诞节的家庭主页加一棵树、一场会留下积雪的雪、每天三只礼物，以及能读清楚的祝福卡片。它是一个主动选择启用的插件；仓库原来的页面不会自动变成圣诞主题。

不需要前端框架或构建工具。插件没有家庭账号、照片、真实祝福、个人配置、后台任务或外部 AI 接口。树和演示小院由代码绘制，插件包不包含宿主的像素美术文件。

## 先试试看

在仓库根目录运行：

```bash
python3 -m http.server 8990 --bind 127.0.0.1 --directory plugins/christmas
```

打开 `http://127.0.0.1:8990/`，勾选「开启圣诞布置」。演示使用虚构小院和可调整的演示日期，留言仅保存在当前浏览器。取消勾选即可关掉，点「卸载插件」可检查完整移除效果。演示里的音乐会在明确点击播放后访问曲目作者网站；正式家庭站可使用本地音乐。

## 接入一个普通家庭主页

1. 把 `web/` 内的文件复制到自己的静态站插件目录，例如 `/plugins/christmas/`。
2. 在自己的页面加入样式和独立配置模块：

```html
<link rel="stylesheet" href="/plugins/christmas/christmas.css">
<script type="module" src="/christmas-config.js"></script>
```

`christmas-config.js`：

```js
import { mountChristmas } from '/plugins/christmas/christmas.js';

const christmas = mountChristmas({
  target: '#family-scene', // 有明确高度的场景容器，里面可放图片或 Canvas
  enabled: true,         // 不写或写 false 都不会自动开启
  namespace: 'our-family-christmas',
  calendar: { timeZone: 'Asia/Shanghai', start: '12-01', end: '01-06' },
  snow: true, tree: true, gifts: true, wishes: true, archive: true,
  music: null,
});

await christmas.ready;
// await christmas.setEnabled(false); // 移除控件、Canvas、监听和动画，保留已经保存的数据
// await christmas.setEnabled(true);  // 可以重新开启
// await christmas.destroy();        // 完全卸载；之后需要重新 mount
```

目标必须是包裹场景的容器，不要直接传 `img` 或 `canvas`。插件只在明确启用后建立 DOM、存储和事件监听；导入模块本身不会改变页面。每个容器只挂一个实例，不同家庭或测试容器使用不同 `namespace`。

本公开库现有的 scene-v7 首页可以使用 [几何适配器](web/yeti-v7.js)：

```js
import { mountChristmas } from '/plugins/christmas/christmas.js';
import { yetiVillageV7 } from '/plugins/christmas/yeti-v7.js';
const christmas = mountChristmas({
  ...yetiVillageV7(document.querySelector('.pixel-hero')),
  enabled: true,
  namespace: 'our-family-christmas',
});
```

这是显式配置示例，不会修改原来的首页文件。适配器按图片当前裁切计算雪的落点，不改原图，也不改宿主的天气、时令、字体或登录。若主人另改了布局，可调整树的位置和遮挡区域。

## 哪些可以选择

| 配置 | 默认 | 含义 |
|---|---|---|
| `enabled` | `false` | 主动选择启用 |
| `calendar` | 12 月 1 日到次年 1 月 6 日，上海时区 | 可改时区和每年固定日期；日期使用 MM-DD |
| `snow` / `tree` / `gifts` / `wishes` / `archive` | `true` | 分别选择积雪、树、礼物、祝福与留影 |
| `music` | `null` | 没有音乐来源，也不会请求音频；配置后仍默认静音 |
| `store` | 当前浏览器 IndexedDB | 接入共享后端时替换，见 INTEGRATION.md |
| `treePosition` | `{x:.23, foot:.87, height:.47, width:.31}` | 相对场景的树位置与最大尺寸 |
| `surfaces` | 空数组 | 屋檐和其他树冠的折线落点，坐标相对场景为 0–1 |
| `occluders` | 空数组 | 地面雪应绕开的矩形 `{x,y,width,height}` |
| `groundRows` / `horizon` | `[.70,.85,.98]` / `.58` | 草地纵深与地平线 |
| `controls` / `panelAfter` | 场景内 / 场景后 | 可把按钮放到宿主工具条，把卡片放到指定区块后 |
| `theme` | 自动 | `light`、`dark` 或返回这两者的函数；自定义色彩用 `--hc-*` CSS 变量 |

只需要雪时可设 `tree:false, gifts:false, wishes:false, archive:false, music:null`。所有动态效果尊重系统「减少动态效果」，不可见和后台页面停止动画。节日雪属于布景，不代表现实所在地正在下雪。

## 积雪与礼物

雪落到配置的屋檐、树枝和地面时会留下厚度，过陡的局部雪堆向两侧摊开，到上限后保持稳定。积雪画面存在当前浏览器，刷新后延续。默认树、星星和礼物都是 Canvas 绘制的像素图形。

每天按配置时区出现同样的三只礼物。点没有卡片的礼物写祝福；有卡片时先读全文。正文为 20px，点「也挂一句祝福」才进入输入框。文字按普通文本显示，最多 160 个 Unicode 字符，署名最多 20 个；重试同一张卡片不会重复写入。

## 祝福在哪里

默认是**仅当前浏览器保存**，界面会明确这样写。这适合试用、单设备小站；清除浏览器站点数据也会清除这些卡片和本机留影。家庭成员换手机能看到同一批祝福，需要接入已有登录保护的同源后端，见 [INTEGRATION.md](INTEGRATION.md)。共享接口连接失败时不会悄悄退回本机模式，更不会把未保存的卡片说成已保存。

## 先留影，再收起

一月七日后下一次打开时，先把场景中的同源图片、Canvas、插件图层和祝福摘录合成为 PNG，再由存储适配器确认保存，随后才收起布置。失败时保留布置，可以重试。没有人在打开页面时，插件不在服务器后台运行；需要无人值守定时截图的主人可另接自己的截图任务。

本机模式将 PNG 和完整祝福元数据放在 IndexedDB；共享模式由后端保存到静态目录之外。图片上最多选摘三张祝福，完整正文在归档元数据里。页面上方「留影」可随时下载一张 PNG，不会提前结束圣诞季。

默认截图适合图片、Canvas 组成的场景；CSS 背景或复杂 DOM 可传 `captureBackground: async ({target,state}) => canvasOrImage`。外站图片若不允许 Canvas 导出，留影会失败并保留布置，改用同源素材或自己的截图适配器。开启后可以调用 `await christmas.snapshot()` 得到 PNG Blob。

## 代码、素材与发布

插件代码与演示小院为 [MIT](LICENSE)。宿主原有的 YETI 美术仍按仓库的 [CC BY-NC 4.0](../../LICENSE-assets.md) 使用；插件包没有复制这些图像。音乐单独遵守原作者许可，见 [MUSIC.md](MUSIC.md)。

公开源码不收真实祝福、相册、截图、口令、数据库、运行日志、个人配置或音乐原文件。现有隐私扫描规则保持不变。发布包只按固定清单生成到仓库外：

```bash
python3 plugins/christmas/tools/build-plugin.py /tmp/christmas-plugin.zip
python3 tools/privacy_audit.py .
```

测试与使用说明见 [tests/](tests/)。停用或卸载插件不会删除用户卡片、留影，也不改变宿主的账号和站点服务。
