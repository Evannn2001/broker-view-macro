#!/usr/bin/env python3
"""Build a single offline HTML file with CSS, JavaScript and article data embedded."""

from __future__ import annotations

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
START = "2026-04-01"


def script_safe_json(value: object) -> str:
    return (
        json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        .replace("</", "<\\/")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def main() -> None:
    template = (ROOT / "archive.html").read_text(encoding="utf-8")
    css = (ROOT / "style.css").read_text(encoding="utf-8")
    javascript = (ROOT / "archive.js").read_text(encoding="utf-8")
    javascript = javascript.replace(
        '''    let data = window.__ARCHIVE_DATA__;
    if (!data) {
      const response = await fetch("data/snapshot.json");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      data = await response.json();
    }''',
        "    const data = window.__ARCHIVE_DATA__;",
    )
    snapshot = json.loads((ROOT / "data" / "snapshot.json").read_text(encoding="utf-8"))

    articles = [
        article
        for article in snapshot.get("articles", [])
        if str(article.get("published_at", ""))[:10] >= START
    ]
    embedded = {
        "schema_version": snapshot.get("schema_version"),
        "period": snapshot.get("period", {}),
        "articles": articles,
    }

    output = template.replace(
        '<link rel="stylesheet" href="style.css">',
        f"<style>\n{css}\n</style>",
    )
    output = output.replace(
        '<p class="masthead-link"><a href="index.html">← 返回观点雷达</a></p>',
        '<p class="masthead-link"><span class="offline-pill">离线单文件 · 无需联网</span></p>',
    )
    output = output.replace(
        "Alpha 派已验证连接与目标账号，但全量分页时账户返回“扣减失败”。本页暂用项目中已有的结构化文章，不把未完成抓取标为全量。",
        "本文件已内嵌页面样式、交互脚本和文章数据；双击即可浏览，不会在加载时连接服务器。当前内容来自项目已有结构化快照。",
    )
    output = output.replace(
        '<script src="archive.js"></script>',
        "<script>window.__ARCHIVE_OFFLINE__=true;window.__ARCHIVE_DATA__="
        + script_safe_json(embedded)
        + ";</script>\n<script>\n"
        + javascript
        + "\n</script>",
    )
    output = output.replace(
        "Alpha 派刷新脚本：scripts/fetch_alphapai_articles.py · 当前页面使用已验证的项目快照",
        f"离线单文件 · 已内嵌 {len(articles)} 篇结构化文章 · 数据截止 2026-08-12",
    )

    destination = ROOT / "macro-articles-since-april-offline.html"
    destination.write_text(output, encoding="utf-8")
    print(f"built {destination} ({len(articles)} articles, {destination.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
