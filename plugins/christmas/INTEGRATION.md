# 接入家人共享祝福

插件默认只在当前浏览器保存。若需要全家共用，复用家庭站点已有的身份验证，同源 API 负责保存。这里没有新的公共账号、通用口令或独立监听端口。

## 前端

```js
import { mountChristmas, createHttpStore } from '/plugins/christmas/christmas.js';

const christmas = mountChristmas({
  target: '#family-scene', enabled: true,
  store: createHttpStore({ url: '/api/christmas' }),
});
```

接口约定：

| 请求 | 行为 |
|---|---|
| `GET /api/christmas` | 登录后读本季状态、礼物和家人祝福 |
| `POST /api/christmas/wishes` | JSON：`id`、`gift`、`sender`、`body`；返回保存后的状态 |
| `POST /api/christmas/archive/2026` | PNG 数据；仅该季结束后接受，保存完整元数据后返回确认 |
| `GET /api/christmas/archive/2026` | 登录后读取已经保存的 PNG |

状态包括 `year/today/first/last/active/accepting/packing/gifts/wishes/archive`。日期为 YYYY-MM-DD；礼物 ID 为 `YYYY-MM-DD-0` 到 `-2`。`archive` 为同源、需登录的图片 URL。写请求带 `Origin` 和 `X-Home-Christmas: 1`；服务端应验证已有会话和允许的 Origin，不能只信前端。

## 标准库参考实现

`server.py` 提供 SQLite 存储、WSGI 中间件以及 BaseHTTPRequestHandler 桥接；**导入不会启动服务器**。接入者必须提供鉴权函数、允许的站点来源，以及位于静态根目录之外的数据目录。

```python
from pathlib import Path
from plugins.christmas.server import ChristmasStore, ChristmasApplication

store = ChristmasStore(
    Path.home() / '.local/state/home-christmas',
    web_root=Path('/srv/family-site'),
    time_zone='Asia/Shanghai',
)
application = ChristmasApplication(
    existing_wsgi_application,
    store,
    authenticate=existing_session_check,  # 使用宿主已有的会话验证，不要改成恒定 True
    allowed_origins=('https://home.example.test',), # 换成自己的真实站点来源
)
```

这个回调接收 WSGI `environ`，只在已登录家庭成员时返回真；宿主负责判断谁属于家庭。没有回调或没有明确来源时，参考实现拒绝创建。GET、POST 和留影都需要认证；外站写入会被拒绝。

## 本仓库现有 gatekeeper

从仓库根目录启动时可把 `plugins.christmas.server` 加入 Python 导入路径。保留现有 gatekeeper 配置与签名 Cookie，只在主动启用的启动文件中建立 `store`；在 `H.do_GET` 和 `H.do_POST` 的路由分派之前添加：

```python
from plugins.christmas.server import dispatch

# 两个方法开头都放这段；_tok() 是本仓库既有的签名会话检查。
if dispatch(self, store, authenticated=bool(self._tok()),
            allowed_origins=('https://home.example.test',)):
    return
```

例如以 `PYTHONPATH=. python3 gatekeeper/gatekeeper.py` 启动，或在自己的启动器里加入仓库根目录。静态插件文件由网页服务器托管，`/api/christmas` 路径转发到原来的鉴权后端即可。不要给新接口加绕过登录的代理规则，也不要把 `store.root` 当成静态根目录。

这里提供的是接入点，仓库原有 gatekeeper、账号表、Caddy 配置和默认页面均未自动修改。应先在自己的测试站验证未登录 401、异站 POST 403、两台已登录设备共享同一张卡片，再用于家庭主页。

## 存储与退出

每季祝福存在私有 SQLite 中；成功留影是 `<年份>/christmas.png` 和 `wishes.json`。写入使用临时文件与替换，最后才标记本季已归档；第一次成功的留影不会被后来的重复请求覆盖。数据库和归档文件的权限为 0600。

移除前端引用或执行 `christmas.destroy()` 会停止插件。存储属于家庭持久数据，停用时不会删掉。日历窗口和时区要在前后端保持一致。需要不同存储时实现同样的 `load/saveWish/archive` 接口；失败应抛异常，只有持久化成功后才能返回确认。
