# 交互式钢琴研习曲库

在线访问地址（均已部署，无需启动本地服务）：

- **Cloudflare Workers**：https://piano.zczy9669.workers.dev/
- **GitHub Pages**：https://magic-turtlecn.github.io/piano/
- **GitHub 仓库**：https://github.com/Magic-Turtlecn/piano

## 已收录曲目直达链接

| 曲目 | 作曲 / 改编 | 调性 | 原速 | 篇幅 | Cloudflare | GitHub Pages |
| --- | --- | --- | --- | --- | --- | --- |
| 《花的微笑》 (*Smile of the Flower*) | 石进 | g小调 (♭B, ♭E) | ♩=97 | 84 小节 / 4 页 | [打开研习](https://piano.zczy9669.workers.dev/shijin/smile%20of%20the%20flower/index.html) | [打开研习](https://magic-turtlecn.github.io/piano/shijin/smile%20of%20the%20flower/index.html) |
| 《夜的钢琴曲一》 (*The 1st Melody of the Night*) | 石进 | g小调 / B♭大调 | ♩=120 | 52 小节 / 2 页 | [打开研习](https://piano.zczy9669.workers.dev/shijin/Melody%20of%20the%20Night%201/index.html) | [打开研习](https://magic-turtlecn.github.io/piano/shijin/Melody%20of%20the%20Night%201/index.html) |
| 《夜的钢琴曲五》 (*Melody of the Night 5*) | 石进 | b小调 (♯F, ♯C) | ♩=50 | 28 小节 / 1 页 | [打开研习](https://piano.zczy9669.workers.dev/shijin/Melody%20of%20the%20Night%205/index.html) | [打开研习](https://magic-turtlecn.github.io/piano/shijin/Melody%20of%20the%20Night%205/index.html) |
| 《Avid》 (*86 -不存在的战区- Ending Theme*) | 泽野弘之 / Animenz 改编 | G大调 → A大调 | ♩=140 | 190 小节 / 8 页 | [打开研习](https://piano.zczy9669.workers.dev/animenz/Avid/index.html) | [打开研习](https://magic-turtlecn.github.io/piano/animenz/Avid/index.html) |

## 钢琴音色说明

全站统一使用 **施坦威音乐会大三角** 采样：

- 源自 Public Domain 的 `sfzinstruments/SplendidGrandPiano`（AKAI 施坦威音乐会大三角，SFZ 映射 by kinwie），包含 `PP` / `MP` / `MF` / `FF` **4 个真实力度层**、**226 个原生 44.1 kHz 真立体声 MP3**（LAME VBR `-q:a 2`，总计 `29.23 MB`，按曲目按需加载并由 Service Worker 独立持久缓存 `piano-steinway-v2`）。
- 声学处理：已做起音 `offset` 对齐、去直流偏移、区域 `pan` 修正、单声道兼容立体声宽度约束（`s/m ≤ 0.72`）、`G6–C8` 无止音器自然延音、清晰度 EQ（`-1.0 dB @ 220 Hz` 去浑 / `+0.8 dB @ 3.4 kHz`）、同键复击自掩蔽（`55ms`）及三级透明防破音母带链路。
- 注意：请通过上方在线网址或本地 HTTP 服务访问；直接双击打开 `file://` 本地 HTML 会因浏览器限制无法加载 MP3 采样。

## iPad / 手机全屏使用建议

本项目已配置 PWA（`manifest.webmanifest` 与 `sw.js`），支持独立全屏运行和静态资源缓存：

1. 用 iPad 的 Safari 打开上述任一网站首页（如 `https://piano.zczy9669.workers.dev/` 或 `https://magic-turtlecn.github.io/piano/`）
2. 点击右上角「分享」按钮
3. 选择「添加到主屏幕」，之后即可从桌面图标全屏打开练琴

## 后续更新说明

新增曲目后，在 [songs.js](songs.js) 中追加曲目信息，并将改动提交推送到 `main` 分支：

- **GitHub Pages** 会自动同步更新
- **Cloudflare Workers**（Worker 名称：`piano`，已关联 `Magic-Turtlecn/piano` 的 `main` 分支）会通过 Builds 触发自动构建部署
