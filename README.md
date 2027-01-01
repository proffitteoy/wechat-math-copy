# WeChat Math Copy · 公式排版与公众号复制

把 Obsidian 里的数学笔记排成富文本，**在本机预览，复制后手动粘贴到微信公众号编辑器**。适用于桌面版 Obsidian，界面为中文。无需配置公众号账号或密钥。

做数学科普和数学教育的博主、UP 主把讲稿整理成图文时，常常要在一句中文里穿插分式，再接上几行推导。有些 Markdown 排版插件在复制公式时会遇到兼容问题。比如，预览里居中的整组推导，粘贴后可能偏到左边。WeChat Math Copy 让你沿用熟悉的 TeX 写法，在复制前检查行内公式的高低、整组推导的位置和窄屏下的字号。

WeChat Math Copy lets math writers and educators preview Markdown notes offline, render TeX formulas as PNG or SVG, and copy the result as rich text for the WeChat Official Accounts editor.

[中文安装说明](#从-obsidian-社区目录安装) · [Installation](#installation) · [Usage](#usage)

![同一篇合成笔记在 320 像素宽度下的两种输出，含中文行内分式、对齐的积分与求和、带括号的矩阵](docs/math-preview.png)

[对齐与混排](examples/对齐与混排.md) 的本地 Chrome 渲染截图，左边为 4 倍 PNG，右边为路径 SVG。两列各宽 320 px。公众号可能改写图片和样式，粘贴后仍要复核。

## 从 Obsidian 社区目录安装

**0.1.2 需要桌面版 Obsidian 1.16.2 或更高版本。** 建议先在独立测试库中试用。

打开 [WeChat Math Copy 社区页面](https://community.obsidian.md/plugins/wechat-math-copy)，点击 **Add to Obsidian**。也可以在 Obsidian 的「设置 → 第三方插件 → 浏览」中搜索 **WeChat Math Copy**。核对作者为 `proffitteoy`，安装并启用插件。

## 从 GitHub Releases 手动安装

1. 打开本仓库的 [0.1.2 发行页](https://github.com/proffitteoy/wechat-math-copy/releases/tag/0.1.2)，从同一版本的 **Assets** 下载 `main.js` 和 `manifest.json`。安装只需要这两个文件，不需要源码压缩包、Node.js 或另装 MathJax。
2. 在目标库的配置目录下创建 `plugins/wechat-math-copy/`，把两个文件直接放进去。使用默认配置目录时，文件位置如下。

   ```text
   .obsidian/plugins/wechat-math-copy/
   ├── main.js
   └── manifest.json
   ```

3. 打开 Obsidian 的「设置 → 第三方插件」。确认信任来源后允许使用第三方插件，刷新已安装插件列表或重启 Obsidian，启用 **WeChat Math Copy**。

如果列表中没有插件，请检查 Obsidian 版本、当前库的配置目录，以及两个文件是否多套了一层文件夹。若只有源码，请参阅[构建与测试](#构建与测试)。

## 先试一篇短笔记

1. 打开[对齐与混排](examples/对齐与混排.md)，把 Markdown 原文复制到测试库的新笔记中。点击侧栏的 Σ，或在命令面板执行「预览并复制当前笔记」。插件取得**打开预览那一刻的整篇内容**，包括编辑中的文字。修改笔记后要重新打开预览。
2. 先选默认的「高清 PNG · 4 倍」。状态栏应显示 **4 个行内公式、2 个块公式**。在 320、375 和 600 px 之间切换，看看分母是否完整、两行等号是否对齐、矩阵后的结论是否仍在。切换宽度只影响预览。
3. 点击「复制富文本」，在目标编辑器中手动粘贴。如果出现 Markdown 转换提示，建议先保留原样。核对公式数量、居中、基线和末段，再看保存重开及手机预览的效果。

## 从行内公式到多行推导

行内用 `$…$`，独立公式用 `$$…$$`。多行推导可以在 `aligned` 中用 `&` 标记对齐位置，用 `\\` 换行。比如介绍等差数列求和时，可以把求和记号放进句子，把配对的两步留给独立公式。

```markdown
把前 $n$ 个正整数相加，记结果为 $S_n$。将同一串数倒过来再加一次，每一对的和都是 $n+1$。

$$
\begin{aligned}
2S_n &= \sum_{k=1}^n [k+(n+1-k)] \\
     &= n(n+1).
\end{aligned}
$$

所以 $S_n=\frac{n(n+1)}{2}$。
```

- **行内公式跟随文字。** 根据周围字号和字形下缘计算基线偏移，让 `$x_i^2$` 和 `$\frac{a+b}{2}$` 在中文行内各自对齐。粘贴端去掉 `vertical-align` 后仍可能上移。
- **推导整组居中。** 块公式单独成段。段落内的粗体和斜体会在公式两侧分开。显式 `\tag{1}` 随所在公式一起缩放，编号不会统一贴到整篇的右边缘。
- **一篇笔记共用一组宏。** 前面用 `\newcommand` 或 `\DeclareMathOperator` 定义，后面可直接用。纯定义块单独计数，不生成空图。换一篇笔记重新开始。见[宏与长公式](examples/公式回归.md)。
- **讲语法时也能保留源码。** 行内代码和围栏代码里的美元符号按字面显示。`$5 和 $10` 保留为金额，`$10$` 视为数学数字。有歧义时用 `\$`。行内公式不要跨行，尽量紧贴分隔符。`\(...\)` 和 `\[...\]` 按 Markdown 转义处理。

### 常见写法与样例

| 写作场景 | 合成样例中试过的写法 |
| --- | --- |
| [代数、分析和逻辑](examples/常用数学符号.md) | 希腊字母、上下标、嵌套分式、根式、极限、求和、积分、偏导、集合、逻辑箭头、范数、括号和装饰符 |
| [矩阵与分段函数](examples/常用数学符号.md) | `pmatrix`、`bmatrix`、`vmatrix`、`array`、`cases`、`aligned`、`gathered`、`CD` 交换图、显式编号和部分颜色 |
| [定理、提示与推导](examples/视口与提示块.md) | 引用和嵌套提示块可含行内式或独立块式。标题保留强调，折叠内容静态展开。可检查上划线、下划线和行列式竖线 |
| [正文里的分隔符](examples/分隔符与强调.md) | 紧邻中文的块式、行首比较号和加号、两侧有强调的公式、金额与代码 |
| [字体与转义](examples/本机字形与转义.md) | 公式中的中文、部分希腊字母和 Unicode 下标可能依赖本机字体。PNG 会提示核对字形，纯路径 SVG 遇到这类字符会停止复制 |

内置 MathJax 3.2.2，启用 `base`、`ams`、`newcommand`、`boldsymbol`、`amscd`、`braket`、`extpfeil`、`upgreek`、`color` 和 `cancel`。不加载远程扩展，也不沿用其他插件的宏。样例覆盖常见组合，不能代表完整的 LaTeX 环境。

## 选哪种格式

| 公式格式 | 适合的场景 | [公式回归](examples/公式回归.md)的 HTML 大小 |
| --- | --- | ---: |
| 高清 PNG ×4，默认 | 先试这项。保留本机绘制结果，公式多时体积较大 | 402.9 KiB |
| 精简 PNG ×2 | 长文复制体积大时再试，放大后留意细线和上下标 | 180.0 KiB |
| 路径 SVG，实验 | 可缩放，目标编辑器可能删除 SVG 标签或内部路径 | 117.1 KiB |

表中是同一篇合成笔记在本地浏览器中的测量值。倍率影响图片采样精度，不改变排版宽度。实际大小随内容变化，公众号对网页粘贴的处理需另行验证。

### 遇到问题

- **公式在手机上太小。** 长式会按可用宽度缩小，不会自动拆开。把它移到独立段落，用 `aligned` 手动分行。标题、链接和表格单元格内只用行内式。表格里的竖线可改用 `\vert` 或 `\lVert`、`\rVert`。
- **复制按钮不可用。** 先看报错行号，检查未闭合的分隔符、花括号、空公式、未定义命令和缺字。单式超过 16,000 个 UTF-16 代码单元需拆分。若提示高清画布超限，可试 2 倍 PNG。用[错误与字体](examples/错误与字体.md)或[未闭合公式与围栏](examples/未闭合公式与围栏.md)可复现错误拦截。
- **粘贴后缺图或位置改变。** 核对目标是否接收富文本、保留嵌入图片和对齐样式。SVG 丢失时试 PNG。普通 Markdown 图片只生成占位文字，需要手动插图。
- **写入剪贴板失败。** 检查系统或应用的剪贴板权限。插件会提示失败，不会仅写入纯文本并报告成功。

## 复制前的隐私检查

插件读取当前笔记，不修改原文，不扫描整个库，不上传图片或正文，不创建草稿或发表文章。仅点击「复制富文本」时，才会把 HTML 和对应纯文本交给系统剪贴板。纯文本保留公式的 TeX 内容，HTML 的图片替代文字或 SVG 标签也含 TeX。

笔记开头识别出的 YAML 不进入正文。**双链、嵌入标记、`%%注释%%` 和原始 HTML 可能作为可见文字保留**，折叠的提示块也会展开。常规链接可能带有完整地址及查询参数。请先删去私密内容，并留意系统剪贴板历史和跨设备同步。

## 验证范围

- **桌面端小样本实测**使用插件 0.1.2 和 Obsidian 1.16.2。在独立测试库中，合成公式能正常预览，一篇笔记定义的宏不会带到下一篇，出现公式错误时复制按钮会禁用。
- **离线回归**在 Windows 上通过 27 项单元测试及 Chrome 和 Edge 浏览器测试。两款浏览器均基于 Chromium，测试模拟 Obsidian 和剪贴板。常用符号样例得到 48 个行内式、12 个块式和 1 个纯宏定义块。公式回归样例的 19 个图形在三档宽度下均无横向溢出，4 个块式的中心偏差测得 0 px。另测了 120 个行内公式的合成笔记和模拟写入失败。
- **仍需核对**的环节包括 0.1.2 的系统剪贴板实际写入、公众号粘贴与保存重开、手机预览及发表页。最低版本按上述桌面实测环境设定，未验证更早的 Obsidian 版本。小样本和浏览器测量都不能保证所有公式、字体和编辑器组合显示正确。

## Installation

**WeChat Math Copy 0.1.2 requires Obsidian 1.16.2 or later on desktop.** The interface is in Chinese.

Open the [community listing](https://community.obsidian.md/plugins/wechat-math-copy) and select **Add to Obsidian**, or search for **WeChat Math Copy** in **Settings → Community plugins → Browse**. Check that the author is `proffitteoy`, then install and enable the plugin.

### Manual installation

1. Download `main.js` and `manifest.json` from the **Assets** section of [release 0.1.2](https://github.com/proffitteoy/wechat-math-copy/releases/tag/0.1.2). Both files must come from the same release. MathJax is bundled.
2. Create `.obsidian/plugins/wechat-math-copy/` in the vault and place both files directly inside it. If your vault uses a custom configuration folder, use that folder in place of `.obsidian`.
3. In **Settings → Community plugins**, allow community plugins if you trust the source. Reload the plugin list or restart Obsidian, then enable **WeChat Math Copy**.

## Usage

1. Open a note that contains math, or try the [sample note](examples/对齐与混排.md). Write inline math between single dollar signs and display math between double dollar signs.
2. Click **Σ** in the ribbon or run **预览并复制当前笔记** (Preview and copy the current note) from the command palette. The preview captures the whole note when you open it. Reopen it after editing.
3. Start with the default 4× PNG output. Check fractions and aligned equations at 320, 375 or 600 px. If a formula fails to render, correct the indicated line and reopen the preview to enable copying.
4. Click **复制富文本** (Copy rich text), then paste manually into the WeChat Official Accounts editor. Check images and alignment after pasting. The editor may strip SVG or change styles. Insert ordinary Markdown images separately.

The plugin processes the active note locally. It writes HTML and plain text to the system clipboard only when you click the copy button. It does not read existing clipboard contents, upload your notes or publish articles. Check the preview for private comments, links and collapsed sections before copying.

## 构建与测试

使用 Node.js 22.12 或以上版本，按 [package.json](package.json) 准备运行和开发依赖。模块可放在项目的 `node_modules`，也可用 `NODE_PATH` 指定已有模块目录。构建和测试脚本不会自动安装依赖。本次使用 Node.js 24.11.1 和 esbuild 0.27.0，尚无独立依赖锁文件。

```sh
node --test tests/parser.test.cjs
node build.cjs
node tests/browser.cjs
```

浏览器回归使用本机 Chrome，或用 `CHROME_PATH` 指定本机 Chrome 或 Edge 可执行文件。设置可选的 `MATH_TEST_OUTPUT` 可保存合成样例截图与 HTML，建议使用 `dist/review`。测试不需要个人笔记、公众号账号或系统剪贴板。

构建会在 `dist/wechat-math-copy/` 下生成 `main.js` 和 `manifest.json`，无需额外的 `styles.css`。`dist/build-info.json` 记录打包依赖，`dist/THIRD-PARTY-NOTICES.txt` 用于对照。项目许可证和完整第三方声明均在 `main.js` 末尾，随插件一起安装。

## 许可与反馈

本项目由 proffitteoy 开发，采用 [MIT 许可证](LICENSE)。打包依赖的许可与署名见[第三方许可声明](THIRD-PARTY-NOTICES.txt)。WeChat Math Copy 与微信及 Obsidian 官方无隶属关系。

反馈排版问题时，请提供一小段能复现的**合成 Markdown**，附上插件、Obsidian 和系统版本，所选格式、预览宽度，以及问题出现在哪一步。请勿附带私人笔记、账号信息、剪贴板原文或带访问参数的链接。
