# 交互式钢琴研习曲库

在线访问地址（均已部署，无需启动本地服务）：

- **Cloudflare Workers**：https://piano.zczy9669.workers.dev/
- **GitHub Pages**：https://magic-turtlecn.github.io/piano/
- **GitHub 仓库**：https://github.com/Magic-Turtlecn/piano

## 已收录曲目直达链接

| 曲目 | 作曲 / 改编 | 调性 | 原速 | 篇幅 | Cloudflare | GitHub Pages |
| --- | --- | --- | --- | --- | --- | --- |
| 《花的微笑》 (*Smile of the Flower*) | 石进 | g小调 (♭B, ♭E) | ♩=97 | 84 小节 / 4 页 | [打开研习](https://piano.zczy9669.workers.dev/shijin/smile%20of%20the%20flower/index.html) | [打开研习](https://magic-turtlecn.github.io/piano/shijin/smile%20of%20the%20flower/index.html) |
| 《夜的钢琴曲一》 (*The 1st Melody of the Night*) | 石进 | g小调 / B♭大调 | ♩=120 | 52 小节 / 2 页 | [打开研习](https://piano.zczy9669.workers.dev/shijin/The%201st%20Melody%20of%20the%20Night/index.html) | [打开研习](https://magic-turtlecn.github.io/piano/shijin/The%201st%20Melody%20of%20the%20Night/index.html) |
| 《Avid》 (*86 -不存在的战区- Ending Theme*) | 泽野弘之 / Animenz 改编 | G大调 → A大调 | ♩=140 | 190 小节 / 8 页 | [打开研习](https://piano.zczy9669.workers.dev/animenz/Avid/index.html) | [打开研习](https://magic-turtlecn.github.io/piano/animenz/Avid/index.html) |

## iPad / 手机全屏使用建议

本项目已配置 PWA（`manifest.webmanifest` 与 `sw.js`），支持独立全屏运行和静态资源缓存：

1. 用 iPad 的 Safari 打开上述任一网站首页（如 `https://piano.zczy9669.workers.dev/` 或 `https://magic-turtlecn.github.io/piano/`）
2. 点击右上角「分享」按钮
3. 选择「添加到主屏幕」，之后即可从桌面图标全屏打开练琴

## 后续更新说明

新增曲目后，在 [songs.js](songs.js) 中追加曲目信息，并将改动提交推送到 `main` 分支：

- **GitHub Pages** 会自动同步更新
- **Cloudflare Workers**（Worker 名称：`piano`，已关联 `Magic-Turtlecn/piano` 的 `main` 分支）会通过 Builds 触发自动构建部署
