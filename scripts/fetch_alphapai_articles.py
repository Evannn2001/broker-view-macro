#!/usr/bin/env python3
"""Fetch all tracked WeChat articles through AlphaPai's article-list API."""

from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import datetime
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SKILL_SCRIPTS = ROOT / ".agents" / "alphapai-research" / "scripts"
sys.path.insert(0, str(SKILL_SCRIPTS))

from alphapai_base import AlphaPaiClient, require_config  # noqa: E402
from cmd_social import article_list  # noqa: E402


ACCOUNT_TEAMS = {
    "宏观fans哲": ["东吴-宏观"],
    "黄牛念经": ["东方证券-宏观"],
    "CSC研究 宏观团队": ["中信建投-宏观"],
    "李迅雷金融与投资": ["中泰-宏观"],
    "中金点睛": ["中金-刘政宁", "中金-张峻栋", "中金-总量", "中金-缪延亮"],
    "段超宏观研究": ["兴业-宏观"],
    "一瑜中的": ["华创-宏观"],
    "华泰证券固收研究": ["华泰-固收"],
    "华泰证券宏观研究": ["华泰-宏观"],
    "宏观田点": ["国信-宏观"],
    "熊园观察": ["国盛-宏观"],
    "川阅全球宏观": ["国联民生-宏观"],
    "雪涛宏观笔记": ["国金-宏观"],
    "郭磊宏观茶座": ["广发-宏观"],
    "李超宏观研究与资产配置": ["浙商-宏观"],
    "申万宏源宏观": ["申万宏源-宏观"],
    "粤开志恒宏观": ["粤开证券-宏观"],
    "中国银河宏观": ["银河-宏观"],
    "于博宏观札记": ["长江-宏观"],
    "伍戈经济笔记": ["长江-首经"],
}


def fetch_account(client: AlphaPaiClient, account: str, start: str, end: str) -> dict:
    page = 1
    pages = None
    rows = []
    mismatches = []
    while pages is None or page <= pages:
        for attempt in range(5):
            result = article_list(
                client,
                page_num=page,
                page_size=100,
                start_date=start,
                end_date=end,
                source_name=account,
                exclude_content=False,
            )
            if result.get("code") == 200000:
                break
            message = result.get("message") or result.get("msg") or "unknown error"
            if "流量限制" not in message or attempt == 4:
                raise RuntimeError(f"{account} page {page}: {message}")
            delay = min(10 * (attempt + 1), 45)
            print(f"rate limited; retrying in {delay}s", flush=True)
            time.sleep(delay)
        payload = result.get("data") or {}
        pages = int(payload.get("totalPageNum") or 0)
        for row in payload.get("data") or []:
            if row.get("accountName") == account:
                rows.append(row)
            else:
                mismatches.append({"id": row.get("id"), "accountName": row.get("accountName")})
        print(f"page {page}/{pages}, kept={len(rows)}", flush=True)
        page += 1
        if page <= pages:
            time.sleep(5.0)
    return {
        "account_name": account,
        "teams": ACCOUNT_TEAMS[account],
        "total": len(rows),
        "source_name_mismatches": mismatches,
        "articles": rows,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--start", default="2026-04-01")
    parser.add_argument("--end", default=datetime.now().strftime("%Y-%m-%d"))
    parser.add_argument("--output", default="data/alphapai_articles_since_2026-04-01.json")
    args = parser.parse_args()

    client = AlphaPaiClient(require_config())
    output_path = ROOT / args.output
    partial_path = output_path.with_suffix(".partial.json")
    results = []
    if partial_path.exists():
        partial = json.loads(partial_path.read_text(encoding="utf-8"))
        if partial.get("period") == {"start": args.start, "end": args.end}:
            results = partial.get("accounts") or []
    completed = {item["account_name"] for item in results}
    for account in ACCOUNT_TEAMS:
        if account in completed:
            continue
        results.append(fetch_account(client, account, args.start, args.end))
        partial_path.write_text(
            json.dumps(
                {"period": {"start": args.start, "end": args.end}, "accounts": results},
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )

    all_rows = [row for result in results for row in result["articles"]]
    unique = {}
    for row in all_rows:
        key = row.get("id") or row.get("originUrl") or row.get("url")
        unique[key] = row
    output = {
        "schema_version": 1,
        "source": "AlphaPai OpenPai social article-list (excludeContent=false)",
        "fetched_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "period": {"start": args.start, "end": args.end},
        "account_count": len(results),
        "article_count": len(unique),
        "accounts": results,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")
    partial_path.unlink(missing_ok=True)
    print(f"saved {len(unique)} unique articles to {output_path}")


if __name__ == "__main__":
    main()


