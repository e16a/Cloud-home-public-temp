# 可选的圣诞钢琴曲

推荐候选是 **Silent Night（《平安夜》）**，Kevin MacLeod 的钢琴演奏，约 2 分 11 秒；作者曲目页标注 Piano、Relaxed、Calming。记录的作者许可为 CC BY 4.0，按其要求保留署名和许可链接。

- [作者曲目页](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100075)
- [作者许可说明](https://incompetech.com/music/royalty-free/licenses/)
- [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

公开源码包不包含录音。演示页只有在明确点击音乐按钮后，才从作者网站读取原曲。正式家庭站建议使用本地文件，避免播放时依赖外部网站。

## 准备本地版本

如已安装 ffmpeg，可以把音乐准备到自己的静态站媒体目录，路径必须位于分享源码仓库外：

```bash
python3 plugins/christmas/tools/fetch-music.py /srv/family-site/media/christmas/silent-night.mp3
```

脚本从作者网站下载，先核对原文件 SHA256，随后仅保留音频流、降低响度、加入轻微淡入淡出，转为约 1.3 MB 的 80 kbps 单声道 MP3。同时写入 `ATTRIBUTION.txt`。它不安装系统软件，不覆盖已有文件，也不改宿主站点配置。

```js
const christmas = mountChristmas({
  target: '#family-scene', enabled: true,
  music: {
    src: '/media/christmas/silent-night.mp3',
    credit: 'Silent Night — Kevin MacLeod (incompetech.com). CC BY 4.0. 本站降低音量并转为单声道。',
    source: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100075',
    license: 'https://creativecommons.org/licenses/by/4.0/',
    volume: .7,
  },
});
```

也可以用自己有权使用的无歌词曲目，同时换掉署名与许可。代码的 MIT 许可不代替音乐录音的许可。

## 播放规则

配置音乐后也默认静音，不会在打开页面时下载音频。用户点「开启音乐」才开始循环；静音立即暂停。祝福卡片打开时，开关移到卡片顶部。刷新、离开或切到后台会恢复安静，返回后需要再次点击。不开启音乐时设置 `music:null`，不会出现音乐按钮或发出音乐请求。

浏览器和设备仍有自己的媒体策略、静音键与系统音量；网页不会绕过这些限制。若脚本提示原曲校验失败，请重新核对作者来源，勿跳过校验后直接分发未知文件。
