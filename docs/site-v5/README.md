# Bunla 官网首页增补稿 v5

沿用 [Bunla 官网](https://bunla-studio.app/) 的配色、标志、字体、截图与留白。首页从三个用户问题开始。要编曲、混音，还是先弹两句？Studio、Audio、Play 和灵动乐谱保留原位。v5 替代 v4 首页提案，Studio 内部整合仍沿用 [v3](https://github.com/budlion/bunla-studio/issues/70#issuecomment-8187207412) 的方向。

![原首页和灵动乐谱](preview/Desktop.png)

## 新品预览

导航增加「新品预览」。灵动乐谱下方沿用原站的截图展廊，一次看一个产品。六个入口都写明用途，截图下方讲一次实际操作。六款产品均标注开发中，计划支持单独使用或在 Studio 里接着当前歌曲工作。正式产品的下载入口保持原样。

![六款新品在原站中的位置](preview/Suite.png)

桌面左右对照，手机把选择器排成两行，不用左右滑动找产品。点图放大，可切换原尺寸并平移，按 Esc 关闭后焦点回到原图。截图加载失败时可原位重试。中文和英文切换时保留所选产品。

![手机上的新品预览](preview/Phone-Suite.png)

## 评审与交接

- 打开交付包的 `Bunla.html`，体验首页前三个产品、灵动乐谱和新品预览。离线版用静音示意图演示乐谱运动。完整试听、原站其他栏目与下载入口指向现有官网。
- 完整站点的候选改动在 `candidate/`。只有首页导航、样式和脚本引用、新品区的增量补丁，以及 `suite.css`、`suite.js` 和六张截图。未改动播放器、曲目、下载生成逻辑或产品代码。
- 评审通过后才接入正式站点。先从仓库根目录运行 `git apply --check <交付目录>/candidate/home.patch`，届时还需将两个模块文件和 `assets/suite/` 放入 `website/public/`。离线预览文件不用于部署。

## 复现

在仓库根目录或交付包的 `source/` 下运行以下命令。第一行只需 Python 3。第二行需使用仓库的 Playwright 依赖和本机 Chrome。

```sh
python3 docs/site-v5/compose.py /tmp/bunla-site-review --compare
NODE_PATH="$PWD/website/node_modules" node docs/site-v5/review.cjs /tmp/bunla-site-review
```

完整站点回归在具备原站资源的仓库内运行。给 `integration.cjs` 依次传入含下载信息的原站 HTML、用 `compose.insert` 添加增补内容的同一份 HTML，以及生成的 `candidate/` 路径。测试通过本地资源响应请求，不执行下载。

Chrome 验证覆盖 320 至 1920 像素的 17 种宽度、两种语言和六款新品。原三款产品与乐谱区的布局测量一致。在 390 和 1344 像素宽的中英文截图中，三款产品区域每个颜色通道的最大差值为 2/255。另测了手机导航、触控模拟、键盘、原图、失败重试、乐谱切换、功能索引和下载弹窗。Safari 和真机触控尚未验证。
