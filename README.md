# broker_view_macro（前端复刻，阶段一）

本地复刻 `http://192.144.159.221/broker-view-macro`（宏观研究团队观点雷达）的**前端展示层**。
数据是从原站抓取的一份真实快照（2026-08-13，740 篇文章、23 个研究团队、15 个宏观维度），
不含任何微信抓取或 LLM 提取逻辑——那是阶段二要做的事，见下文「尚未做的事」。

## 运行

不能直接双击 `index.html` 打开（`fetch()` 读取 `data/snapshot.json` 需要走 HTTP，`file://` 协议下浏览器会拦截）。
本地起一个静态服务器即可：

```bash
cd broker_view_macro
python3 -m http.server 8731
```

然后浏览器打开 `http://127.0.0.1:8731/`。

## 4 月以来文章归档

打开 `http://127.0.0.1:8731/archive.html` 可按团队、栏目和关键词浏览 2026-04-01 以来的文章。
当前页面复用 `data/snapshot.json` 中已有的结构化分析，实际可用范围为 2026-04-13 至
2026-08-12，共 724 篇、23 个团队、20 个公众号。

不启动服务器时，可直接双击 `macro-articles-since-april-offline.html`。该文件内嵌 CSS、
JavaScript 和文章数据，加载页面时不会发起网络请求。重新生成命令：

```bash
python scripts/build_standalone_archive.py
```

完整观点汇总（总览、宏观数据、观点矩阵、团队/栏目导读和文章）也提供离线单文件：
`macro-viewpoint-summary-offline.html`。重新生成命令：

```bash
python scripts/build_standalone_dashboard.py
```

项目内提供 Alpha 派全量抓取脚本：

```bash
python scripts/fetch_alphapai_articles.py --start 2026-04-01 --end 2026-08-14
```

脚本严格使用 `social article-list`、保持 `excludeContent=false`、读取全部分页并按
`accountName` 精确核对来源；每完成一个公众号会写入断点文件。Alpha 派 API Key 仅保存在
本地 `.agents/alphapai-research/config.json`，整个 `.agents/` 目录已被 `.gitignore` 排除。

## 文件结构

原站是一个 1.6MB 的单文件（HTML + 内嵌 950KB JSON + 460 行 JS 全挤在一起）。这里拆成了四块，方便对照学习：

- `index.html` —— 纯结构：masthead（标题+统计条）、controls（4 个 tab + 筛选器）、三个空的内容挂载点（`#overview` `#scope` `#articles`）。内容全部由 JS 运行时填充，HTML 里基本看不到业务逻辑。
- `style.css` —— 原样保留的样式表，逐段看值得学的几处：
  - `:root` 里的 CSS 变量做主题色，全文件没有一处写死的十六进制色值重复。
  - `.controls` 用 `position: sticky` 做筛选栏吸顶。
  - `table.grid tbody th { position: sticky; left: 0 }` 让议题矩阵横向滚动时第一列（维度名）不跑。
  - 响应式全靠两个 `@media` 断点收窄网格列数，没有额外写移动端样式。
- `app.js` —— 渲染逻辑，是从原页面的 `<script>` 原样搬过来的，唯一的改动是开头：原站把数据用 `<script type="application/json">` 直接嵌进 HTML 同步读取，这里改成 `fetch("data/snapshot.json")` 异步加载后再调用 `init(DATA)`。值得学的几个模式：
  - **状态驱动重渲染**：一个 `state` 对象 + 每次交互后调 `render()`，不用任何框架就实现了 4 个 tab 视图切换。
  - **`escapeHtml` + `safeUrl`**：所有用户可见文本和外部链接过一遍白名单转义/协议校验，防 XSS——这是手写模板拼接（而非用框架）时最容易漏掉的一步。
  - **正则自动挂链接**（`articleIdPattern` / `linkedText`）：LLM 生成的摘要文本里会原样带着 `article_id`（如 `wechat:c73e38b...`），前端用一个按 id 长度降序排列的正则把它们批量替换成可点击的文章链接。
  - **议题矩阵的"浮动表头"**（`bindMatrixHead`）：矩阵横向很宽、纵向很长，需要表头固定，但 `position: sticky` 在双向滚动容器里做不到——于是手动克隆一份 `<thead>`，用 `position: fixed` 叠加，并监听滚动同步位置/宽度。这是原生 JS 里处理"大表格吸顶"的一个经典土办法。
  - **`localStorage` 记忆筛选状态**：矩阵的团队多选走 `localStorage`，刷新页面后选择还在。

## 数据

`data/snapshot.json` 是原站当次快照的完整拷贝（未做任何精简），结构：

```
{
  matrix: { dimensions, teams, cells, consensus, flips, changes, forecasts, ... },
  macro_tables: [...],   // 经济数据表（工业、投资、消费、CPI/PPI...）
  articles: [...],       // 740 篇文章，每篇含来源(wechat:/werss: id)、结论/逻辑/展望三段摘要
  summaries: [...]       // 49 份不同 scope（全部/按团队/按栏目）的 LLM 生成导读
}
```

## 尚未做的事（阶段二，未开始）

这份快照是死的，不会更新。要做成真正能跑起来的观点雷达，还需要：

1. 微信文章抓取——复用 [wechat_bond_digest](../wechat_bond_digest/) 已有的 WeRSS 通道，按券商研究公众号订阅。
2. LLM 观点提取——把每篇文章丢给模型，对照 `matrix.dimensions` 里定义的 15 个问题抽取立场（stance/score/quote/explicit/horizon），原站用的是 deepseek-v4-flash，这边应该换 Claude。
3. 矩阵聚合——按 team+dimension 去重取最新，计算 consensus/flips/changes，这部分是纯规则代码，不需要 LLM。
4. 导读生成——第二轮 LLM 调用，对聚合结果做 49 个 scope 的摘要。
5. 把 `data/snapshot.json` 换成管线的输出，而不是手工快照。

这些等前端这块过了之后再单独讨论，需要先定好跟踪哪些公众号。
