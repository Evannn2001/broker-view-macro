(async function () {
  "use strict";

  const START = "2026-04-01";
  const PAGE_SIZE = 40;
  let rows = [];
  let shown = PAGE_SIZE;

  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#039;");
  const safeUrl = (value) => {
    try {
      const url = new URL(value, window.location.href);
      return ["http:", "https:"].includes(url.protocol) ? url.href : "#";
    } catch { return "#"; }
  };
  const unique = (items) => [...new Set(items.filter(Boolean))];
  const dateOnly = (value) => String(value || "").slice(0, 10);

  function option(value) {
    return `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`;
  }

  function filtered() {
    const team = document.getElementById("archive-team").value;
    const category = document.getElementById("archive-category").value;
    const query = document.getElementById("archive-search").value.trim().toLocaleLowerCase("zh-CN");
    return rows.filter((article) => {
      if (team && article.team !== team) return false;
      if (category && article.primary_category !== category) return false;
      if (!query) return true;
      return [article.title, article.team, article.account_name, article.primary_category,
        article.subcategory, ...(article.tags || [])].join(" ").toLocaleLowerCase("zh-CN").includes(query);
    });
  }

  function articleCard(article) {
    const summary = article.summary || {};
    const tags = (article.tags || []).map((tag) => `<span class="badge">${escapeHtml(tag)}</span>`).join("");
    const claims = (article.claims || []).map((claim) =>
      `<span class="chip" title="${escapeHtml(claim.quote)}">${escapeHtml(claim.dimension)} · ${escapeHtml(claim.stance)}</span>`
    ).join("");
    const title = window.__ARCHIVE_OFFLINE__
      ? `<span>${escapeHtml(article.title)}</span>`
      : `<a href="${escapeHtml(safeUrl(article.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(article.title)}</a>`;
    return `<article class="article-card">
      <div class="article-topline">
        <span>${escapeHtml(article.team)}</span>
        <time datetime="${escapeHtml(article.published_at)}">${escapeHtml(dateOnly(article.published_at))}</time>
      </div>
      <h3>${title}</h3>
      <div class="badges">
        <span class="badge primary">${escapeHtml(article.primary_category)} · ${escapeHtml(article.subcategory)}</span>
        ${tags}
      </div>
      <div class="article-parts">
        <section class="part"><h4>结论</h4><p>${escapeHtml(summary.conclusion || "未提取")}</p></section>
        <section class="part"><h4>逻辑</h4><p>${escapeHtml(summary.logic || "未提取")}</p></section>
        <section class="part"><h4>展望</h4><p>${escapeHtml(summary.outlook || "未提取")}</p></section>
      </div>
      ${claims ? `<div class="badges claim-row">${claims}</div>` : ""}
      <div class="article-source">公众号：${escapeHtml(article.account_name)}</div>
    </article>`;
  }

  function render() {
    const matches = filtered();
    const visible = matches.slice(0, shown);
    document.getElementById("archive-count").textContent = `${matches.length} 篇`;
    document.getElementById("archive-caption").textContent = `2026-04-01 起 · 当前显示 ${visible.length} / ${matches.length} 篇`;
    document.getElementById("archive-articles").innerHTML = visible.length
      ? visible.map(articleCard).join("")
      : '<div class="caveat">当前筛选条件下没有文章。</div>';
    const more = document.getElementById("archive-more");
    more.hidden = visible.length >= matches.length;
    more.textContent = `继续加载（剩余 ${matches.length - visible.length} 篇）`;
  }

  try {
    let data = window.__ARCHIVE_DATA__;
    if (!data) {
      const response = await fetch("data/snapshot.json");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      data = await response.json();
    }
    rows = (data.articles || [])
      .filter((article) => dateOnly(article.published_at) >= START)
      .sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)));

    const teams = unique(rows.map((article) => article.team)).sort((a, b) => a.localeCompare(b, "zh-CN"));
    const categories = unique(rows.map((article) => article.primary_category)).sort((a, b) => a.localeCompare(b, "zh-CN"));
    document.getElementById("archive-team").insertAdjacentHTML("beforeend", teams.map(option).join(""));
    document.getElementById("archive-category").insertAdjacentHTML("beforeend", categories.map(option).join(""));
    document.getElementById("archive-stats").innerHTML = [
      [rows.length, "已结构化文章"], [teams.length, "研究团队"],
      [unique(rows.map((article) => article.account_name)).length, "公众号"],
      [dateOnly(data.period?.end), "数据截止"],
    ].map(([value, label]) => `<div class="stat"><strong>${escapeHtml(value)}</strong><span>${escapeHtml(label)}</span></div>`).join("");

    ["archive-team", "archive-category"].forEach((id) => document.getElementById(id).addEventListener("change", () => { shown = PAGE_SIZE; render(); }));
    document.getElementById("archive-search").addEventListener("input", () => { shown = PAGE_SIZE; render(); });
    document.getElementById("archive-more").addEventListener("click", () => { shown += PAGE_SIZE; render(); });
    render();
  } catch (error) {
    document.getElementById("archive-warning").innerHTML = `<div class="caveat">加载失败：${escapeHtml(error.message)}。请通过本地 HTTP 服务器打开页面。</div>`;
  }
})();
