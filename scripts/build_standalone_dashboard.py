#!/usr/bin/env python3
"""Build the full macro viewpoint dashboard as one network-free HTML file."""

from __future__ import annotations

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]

FETCH_BOOT = '''// 本地复刻版：原站把 DATA 直接内嵌在 HTML 的 <script type="application/json"> 里，
// 这里改成 fetch 一个独立的 data/snapshot.json，其余渲染逻辑保持一致，方便对照学习。
fetch("data/snapshot.json")
  .then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  })
  .then((DATA) => init(DATA))
  .catch((error) => {
    document.getElementById("warning").innerHTML =
      `<div class="data-warning">数据加载失败：${error.message}。请通过本地 HTTP 服务器打开本页（例如 python3 -m http.server），不要直接双击 index.html。</div>`;
  });'''

SAFE_URL = '''  const safeUrl = (value) => {
    try {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) ? escapeHtml(url.href) : "";
    } catch { return ""; }
  };'''


def script_safe_json(value: object) -> str:
    return (
        json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        .replace("</", "<\\/")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def replace_once(text: str, old: str, new: str, label: str) -> str:
    if text.count(old) != 1:
        raise RuntimeError(f"expected exactly one {label} block, found {text.count(old)}")
    return text.replace(old, new, 1)


def main() -> None:
    template = (ROOT / "index.html").read_text(encoding="utf-8")
    css = (ROOT / "style.css").read_text(encoding="utf-8")
    javascript = (ROOT / "app.js").read_text(encoding="utf-8")
    snapshot = json.loads((ROOT / "data" / "snapshot.json").read_text(encoding="utf-8"))

    javascript = replace_once(
        javascript,
        FETCH_BOOT,
        "// 离线单文件：数据已内嵌，不执行网络请求。\ninit(window.__DASHBOARD_DATA__);",
        "fetch bootstrap",
    )
    javascript = replace_once(
        javascript,
        SAFE_URL,
        "  // 离线版禁用外部链接；文章引用仍定位到本页对应卡片。\n  const safeUrl = () => \"\";",
        "safeUrl",
    )

    output = replace_once(
        template,
        '<link rel="stylesheet" href="style.css">',
        f"<style>\n{css}\n</style>",
        "stylesheet",
    )
    output = replace_once(
        output,
        '<p class="masthead-link"><a href="archive.html">浏览 4 月以来文章归档 →</a></p>',
        '<p class="masthead-link"><span class="offline-pill">离线观点汇总 · 无需联网</span></p>',
        "masthead link",
    )
    output = replace_once(
        output,
        '本地复刻版 · 当前分析数据截止 2026-08-12；Alpha 派全量刷新待 API 配额恢复后继续。',
        '离线单文件 · 已内嵌观点矩阵、宏观数据表、导读和 740 篇结构化文章 · 数据截止 2026-08-12',
        "footer",
    )
    output = replace_once(
        output,
        '<script src="app.js"></script>',
        "<script>window.__DASHBOARD_DATA__="
        + script_safe_json(snapshot)
        + ";</script>\n<script>\n"
        + javascript
        + "\n</script>",
        "application script",
    )

    destination = ROOT / "macro-viewpoint-summary-offline.html"
    destination.write_text(output, encoding="utf-8")
    print(
        f"built {destination} "
        f"({len(snapshot.get('articles', []))} articles, "
        f"{len(snapshot.get('matrix', {}).get('teams', []))} teams, "
        f"{destination.stat().st_size} bytes)"
    )


if __name__ == "__main__":
    main()
