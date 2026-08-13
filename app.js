// 本地复刻版：原站把 DATA 直接内嵌在 HTML 的 <script type="application/json"> 里，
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
  });

function init(DATA) {
  const articles = Array.isArray(DATA.articles) ? DATA.articles : [];
  const summaries = Array.isArray(DATA.summaries) ? DATA.summaries : [];
  const MATRIX = DATA.matrix || {};
  const dimensions = Array.isArray(MATRIX.dimensions) ? MATRIX.dimensions : [];
  const matrixTeams = Array.isArray(MATRIX.teams) ? MATRIX.teams : [];
  const matrixTeamStorageKey = "matrix-visible-teams-v1";
  const loadMatrixTeams = () => {
    try {
      const saved = localStorage.getItem(matrixTeamStorageKey);
      if (saved === null) return new Set(matrixTeams);
      const parsed = JSON.parse(saved);
      return new Set(Array.isArray(parsed) ? parsed.filter((team) => matrixTeams.includes(team)) : matrixTeams);
    } catch { return new Set(matrixTeams); }
  };
  const selectedMatrixTeams = loadMatrixTeams();
  const cells = MATRIX.cells || {};
  const macroTables = Array.isArray(DATA.macro_tables) ? DATA.macro_tables : [];
  const state = { view: "overview", team: "", category: "", subcategory: "", query: "" };
  const categoryOrder = ["国内经济", "海外经济", "观点"];
  const articleById = new Map(articles.map((article) => [article.id, article]));
  const articleDomId = new Map(articles.map((article, index) => [article.id, `article-${index + 1}`]));
  const summaryByScope = new Map(summaries.map((summary) => [`${summary.scope_type}:${summary.scope_key}`, summary]));

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const safeUrl = (value) => {
    try {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) ? escapeHtml(url.href) : "";
    } catch { return ""; }
  };
  const articleIdPattern = articleById.size ? new RegExp(
    `['"“”‘’]?(${[...articleById.keys()].sort((a, b) => b.length - a.length).map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})['"“”‘’]?`, "g"
  ) : null;
  const articleLink = (id) => {
    const article = articleById.get(id);
    if (!article) return escapeHtml(id);
    const original = safeUrl(article.url);
    const href = original || `#${articleDomId.get(id)}`;
    const external = original ? ' target="_blank" rel="noopener noreferrer"' : "";
    return `<a class="inline-source" href="${href}"${external}>${escapeHtml(article.title || `${article.team} · ${dateOnly(article.published_at)}`)}</a>`;
  };
  const linkedText = (value) => {
    const text = String(value ?? "");
    if (!articleIdPattern) return escapeHtml(text);
    let html = "", last = 0;
    for (const match of text.matchAll(articleIdPattern)) {
      html += escapeHtml(text.slice(last, match.index)) + articleLink(match[1]);
      last = match.index + match[0].length;
    }
    return html + escapeHtml(text.slice(last));
  };
  const dateOnly = (value) => value ? String(value).slice(0, 10) : "—";
  const unique = (values) => [...new Set(values.filter(Boolean))];
  const cellKey = (team, dimension) => `${team}|${dimension}`;
  const scoreClass = (score) => (score > 0 ? "up" : score < 0 ? "down" : "flat");
  // 21 天以上的表态标灰、45 天以上直接注明过期：矩阵里最怕把陈年判断当成现在的观点。
  const staleNote = (days) => (days > 45 ? `已过期 ${days} 天未更新` : days > 21 ? `${days} 天未更新` : "");
  const chip = (entry, ageDays, team) => {
    const stale = ageDays > 21 ? " stale" : "";
    const title = [team ? `${team} · ${entry.stance}` : "", entry.statement || entry.stance, ageDays === undefined ? "" : staleNote(ageDays)].filter(Boolean).join(" · ");
    return `<span class="chip ${scoreClass(entry.score)}${stale}" title="${escapeHtml(title)}">${escapeHtml(entry.stance)}</span>`;
  };
  const setOptions = (select, values, selected, allLabel = "") => {
    const options = allLabel ? [`<option value="">${escapeHtml(allLabel)}</option>`] : [];
    options.push(...values.map((value) => `<option value="${escapeHtml(value)}"${value === selected ? " selected" : ""}>${escapeHtml(value)}</option>`));
    select.innerHTML = options.join("");
  };

  const teams = unique(articles.map((article) => article.team)).sort((a, b) => a.localeCompare(b, "zh-CN"));
  const categories = categoryOrder.filter((category) => articles.some((article) => article.primary_category === category));
  state.team = teams[0] || "";
  state.category = categories[0] || "";

  const teamSelect = document.getElementById("team-select");
  const categorySelect = document.getElementById("category-select");
  const subcategorySelect = document.getElementById("subcategory-select");
  setOptions(teamSelect, teams, state.team);
  setOptions(categorySelect, categories, state.category);

  function updateSubcategories() {
    const values = unique(articles.filter((article) => article.primary_category === state.category).map((article) => article.subcategory)).sort((a, b) => a.localeCompare(b, "zh-CN"));
    if (!values.includes(state.subcategory)) state.subcategory = "";
    setOptions(subcategorySelect, values, state.subcategory, "全部细分栏目");
  }

  function currentSummary() {
    if (state.view === "team") return summaryByScope.get(`team:${state.team}`);
    if (state.view === "category" && state.subcategory) return summaryByScope.get(`subcategory:${state.category}｜${state.subcategory}`);
    if (state.view === "category") return summaryByScope.get(`category:${state.category}`);
    return summaryByScope.get("overall:全部");
  }

  function filteredArticles() {
    const query = state.query.trim().toLowerCase();
    return articles.filter((article) => {
      if (state.view === "team" && article.team !== state.team) return false;
      if (state.view === "category" && article.primary_category !== state.category) return false;
      if (state.view === "category" && state.subcategory && article.subcategory !== state.subcategory) return false;
      if (!query) return true;
      return [article.title, article.team, article.account_name, article.primary_category, article.subcategory, ...(article.tags || [])]
        .join(" ").toLowerCase().includes(query);
    });
  }

  function evidenceLinks(ids, label = "") {
    const links = (Array.isArray(ids) ? ids : []).flatMap((id) => {
      const article = articleById.get(id);
      if (!article) return [];
      const original = safeUrl(article.url);
      const href = original || `#${articleDomId.get(id)}`;
      const external = original ? ' target="_blank" rel="noopener noreferrer"' : "";
      return [`<a href="${href}"${external} title="${escapeHtml(article.team)} · ${escapeHtml(dateOnly(article.published_at))}">${escapeHtml(article.title || `${article.team} · ${dateOnly(article.published_at)}`)}</a>`];
    });
    return links.length ? `<div class="evidence">${label ? `<span class="evidence-label">${escapeHtml(label)}</span>` : ""}${links.join("")}</div>` : "";
  }

  const insight = (title, text, action = "") => `<article class="insight"><h3>${title}</h3><p>${linkedText(text || "样本不足，暂不判断。")}</p>${action}</article>`;

  function changesModal() {
    const changes = Array.isArray(MATRIX.changes) ? MATRIX.changes : [];
    const grouped = new Map();
    changes.forEach((item) => grouped.set(item.team, [...(grouped.get(item.team) || []), item]));
    const content = changes.length ? [...grouped].map(([team, items]) => `
      <section class="changes-team"><h3>${escapeHtml(team)}</h3>${items.map((item) => `
        <p class="change-item${item.churn === true ? " churn" : ""}">
          ${escapeHtml(item.dimension)}：${chip(item.from)} → ${chip(item.to)} · ${escapeHtml(dateOnly(item.to?.published_at))} · ${articleLink(item.to?.article_id)}${item.churn === true ? " · 窗口内有反复" : ""}
        </p>`).join("")}</section>`).join("") : `<div class="empty">窗口内无立场变化</div>`;
    return `<div class="changes-modal" id="changes-modal" role="dialog" aria-modal="true" aria-labelledby="changes-title" hidden>
      <div class="changes-panel"><button class="changes-close" type="button" aria-label="关闭">×</button><h2 id="changes-title">各团队变化明细</h2>${content}</div>
    </div>`;
  }

  function bindChangesModal(node) {
    const modal = node.querySelector("#changes-modal");
    const open = node.querySelector("#changes-open");
    if (!modal || !open) return;
    const close = () => { modal.hidden = true; };
    open.addEventListener("click", () => { modal.hidden = false; modal.querySelector(".changes-close").focus(); });
    modal.querySelector(".changes-close").addEventListener("click", close);
    modal.addEventListener("click", (event) => { if (event.target === modal) close(); });
  }

  function cellDetail(team, dimension) {
    const cell = cells[cellKey(team, dimension)];
    if (!cell) return `<div class="detail-box">${escapeHtml(team)} 在 90 天内没有就「${escapeHtml(dimension)}」表态。</div>`;
    const history = (cell.history || []).slice(0, 6).map((item) => `
      <p><span class="cell-meta">${escapeHtml(dateOnly(item.published_at))}</span> ${chip(item)} ${escapeHtml(item.statement || "")}</p>
      <p class="quote">"${escapeHtml(item.quote)}"</p>${evidenceLinks([item.article_id])}`).join("<hr style='border:0;border-top:1px dashed #ddd5c6;margin:10px 0'>");
    const note = staleNote(cell.age_days);
    return `<div class="detail-box"><strong>${escapeHtml(team)} · ${escapeHtml(dimension)}</strong>${note ? ` <span class="cell-meta">（${escapeHtml(note)}）</span>` : ""}${history}</div>`;
  }

  function matrixPanel() {
    const consensusByDimension = new Map((MATRIX.consensus || []).map((item) => [item.dimension, item]));
    const visibleMatrixTeams = matrixTeams.filter((team) => selectedMatrixTeams.has(team));
    let lastGroup = "";
    const rows = dimensions.map((dimension) => {
      const label = dimension.label;
      const info = consensusByDimension.get(label) || { counts: {}, coverage: 0, is_divergent: false };
      const groupRow = dimension.group === lastGroup ? "" : `<tr class="group-head"><th scope="row">${escapeHtml(dimension.group)}</th><td colspan="${visibleMatrixTeams.length + 1}"></td></tr>`;
      lastGroup = dimension.group;
      const tds = visibleMatrixTeams.map((team) => {
        const cell = cells[cellKey(team, label)];
        if (!cell) return `<td class="blank" title="90 天内未表态">—</td>`;
        return `<td><button class="cell-btn" data-team="${escapeHtml(team)}" data-dimension="${escapeHtml(label)}">${chip(cell, cell.age_days, team)}</button></td>`;
      }).join("");
      const spread = Object.entries(info.counts || {}).filter(([, count]) => count)
        .map(([stance, count]) => `<span class="chip ${scoreClass(dimension.stances[stance])}">${escapeHtml(stance)} ${count}</span>`).join(" ");
      return `${groupRow}<tr data-dimension="${escapeHtml(label)}">
        <th scope="row" title="${escapeHtml(dimension.question || "")}">${escapeHtml(label)}${info.is_divergent ? '<span class="row-flag">分歧</span>' : ""}</th>
        ${tds}<td class="matrix-spread">${spread || '<span class="cell-meta">无表态</span>'}</td></tr>`;
    }).join("");
    return `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h2>议题矩阵</h2>
            <p>每格是该团队对该维度的最新表态，统一按「往后看」的口径抽取（悬停行头可见每维口径），点开看原句与历史。空格表示 90 天内未表态，浅色表示超过 21 天未更新，两端各有 ≥2 家才标「分歧」。</p>
            <button class="changes-link" id="changes-open" type="button">查看各团队变化明细</button>
          </div>
        </div>
        <div class="matrix-team-filter" aria-label="矩阵团队选择器">
          <button class="matrix-team-action" data-matrix-action="all" type="button">全选</button>
          <button class="matrix-team-action" data-matrix-action="none" type="button">清空</button>
          ${matrixTeams.map((team) => `<button class="matrix-team-toggle" type="button" data-matrix-team="${escapeHtml(team)}" aria-pressed="${selectedMatrixTeams.has(team)}">${escapeHtml(team.replace(/-宏观$/, ""))}</button>`).join("")}
        </div>
        <div class="matrix-scroll matrix-main"><table class="grid">
          <thead><tr><th>维度</th>${visibleMatrixTeams.map((team) => `<th title="${escapeHtml(team)}">${escapeHtml(team.replace(/-宏观$/, ""))}</th>`).join("")}<th class="matrix-spread">分布</th></tr></thead>
          <tbody>${rows || `<tr><td colspan="2">暂无数据</td></tr>`}</tbody>
        </table></div>
      </div>`;
  }

  function macroPanel() {
    if (!macroTables.length) return "";
    const rawValue = (value) => value && typeof value === "object" && "value" in value ? value.value : value;
    const numberValue = (value) => rawValue(value) !== null && rawValue(value) !== "" && Number.isFinite(Number(rawValue(value))) ? Number(rawValue(value)) : null;
    const cell = (value) => `${escapeHtml(numberValue(value) === null ? (rawValue(value) ?? "—") : numberValue(value).toFixed(1))}${value?.forecast ? '<span class="forecast-mark" title="Wind一致预期">Wind预期</span>' : ""}`;
    const heat = (value, min, max) => {
      const number = numberValue(value);
      if (number === null || min === max) return "";
      const ratio = (number - min) / (max - min);
      const start = ratio <= .5 ? [226, 239, 218] : [255, 255, 255];
      const end = ratio <= .5 ? [255, 255, 255] : [244, 204, 204];
      const progress = ratio <= .5 ? ratio * 2 : ratio * 2 - 1;
      return `background:rgb(${start.map((channel, index) => Math.round(channel + (end[index] - channel) * progress)).join(",")})`;
    };
    return macroTables.map((table) => {
      const [headers = [], ...rows] = Array.isArray(table.rows) ? table.rows : [];
      return `<div class="panel">
        <div class="panel-head"><div><h2>${escapeHtml(table.title)}</h2></div></div>
        <div class="matrix-scroll"><table class="grid">
          <thead><tr>${headers.map((value) => `<th>${cell(value)}</th>`).join("")}</tr></thead>
          <tbody>${rows.map((row) => {
            const numbers = row.slice(2).map(numberValue).filter((value) => value !== null);
            const min = Math.min(...numbers), max = Math.max(...numbers);
            return `<tr>${row.map((value, index) => index === 0 ? `<th scope="row">${cell(value)}</th>` : `<td${index > 1 && numbers.length ? ` style="${heat(value, min, max)}"` : ""}>${cell(value)}</td>`).join("")}</tr>`;
          }).join("")}</tbody>
        </table></div>
      </div>`;
    }).join("");
  }

  function bindMatrixHandlers(node) {
    node.querySelectorAll(".cell-btn").forEach((button) => button.addEventListener("click", () => {
      const row = button.closest("tr");
      const next = row.nextElementSibling;
      if (next && next.classList.contains("detail-row")) { next.remove(); return; }
      const detail = document.createElement("tr");
      detail.className = "detail-row";
      detail.innerHTML = `<td colspan="${selectedMatrixTeams.size + 2}">${cellDetail(button.dataset.team, button.dataset.dimension)}</td>`;
      row.after(detail);
      const scroller = button.closest(".matrix-main");
      detail.querySelector(".detail-box").style.width = `${scroller.clientWidth - 18}px`;
    }));
  }

  let clearMatrixHead = () => {};
  function bindMatrixHead(node) {
    clearMatrixHead();
    const scroller = node.querySelector(".matrix-main");
    const table = scroller?.querySelector("table");
    if (!table?.tHead) return;
    const floating = document.createElement("div");
    const clone = document.createElement("table");
    floating.className = "matrix-head-float";
    floating.hidden = true;
    floating.setAttribute("aria-hidden", "true");
    clone.className = "grid";
    clone.innerHTML = table.tHead.outerHTML;
    clone.style.tableLayout = "fixed";
    const columns = document.createElement("colgroup");
    clone.prepend(columns);
    floating.append(clone);
    document.body.append(floating);
    const sync = () => {
      const rect = scroller.getBoundingClientRect();
      const top = (document.querySelector(".controls")?.getBoundingClientRect().bottom || 0) + 6;
      floating.hidden = !(rect.top < top && rect.bottom > top + table.tHead.offsetHeight);
      if (floating.hidden) return;
      Object.assign(floating.style, { left: `${rect.left}px`, top: `${top}px`, width: `${rect.width}px` });
      clone.style.transform = `translateX(-${scroller.scrollLeft}px)`;
      clone.style.setProperty("--matrix-scroll-left", `${scroller.scrollLeft}px`);
    };
    const size = () => {
      clone.style.width = `${table.offsetWidth}px`;
      columns.innerHTML = [...table.tHead.rows[0].cells].map((cell) => `<col style="width:${cell.getBoundingClientRect().width}px">`).join("");
      sync();
    };
    scroller.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", size);
    size();
    clearMatrixHead = () => {
      scroller.removeEventListener("scroll", sync);
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", size);
      floating.remove();
    };
  }

  function bindMatrixTeamFilter(node) {
    const save = () => { try { localStorage.setItem(matrixTeamStorageKey, JSON.stringify([...selectedMatrixTeams])); } catch {} };
    node.querySelectorAll("[data-matrix-team]").forEach((button) => button.addEventListener("click", () => {
      const team = button.dataset.matrixTeam;
      selectedMatrixTeams.has(team) ? selectedMatrixTeams.delete(team) : selectedMatrixTeams.add(team);
      save();
      renderOverview();
    }));
    node.querySelector('[data-matrix-action="all"]')?.addEventListener("click", () => { matrixTeams.forEach((team) => selectedMatrixTeams.add(team)); save(); renderOverview(); });
    node.querySelector('[data-matrix-action="none"]')?.addEventListener("click", () => { selectedMatrixTeams.clear(); save(); renderOverview(); });
  }

  // 总览 = 导读散文在前、议题矩阵在后：先看结论，再对每一格核原句。
  // 导读按国内经济 / 海外经济两栏并列——美国宏观与国内同等重要，直接复用栏目视角的综合。
  function overviewDigest(scopeKey, kicker) {
    const summary = summaryByScope.get(`category:${scopeKey}`);
    if (!summary) return `<div class="caveat">「${escapeHtml(kicker)}」还没有综合导读。</div>`;
    return `
      <div class="digest-col">
        <div class="scope-hero digest-hero">
          <div class="scope-kicker">${escapeHtml(kicker)} · 导读</div>
          <h2>${linkedText(summary.headline || kicker)}</h2>
          <p>${linkedText(summary.core_judgment)}</p>
          <div class="scope-meta"><span>${summary.article_count || 0} 篇样本</span><span>${escapeHtml(dateOnly(summary.period?.start))} — ${escapeHtml(dateOnly(summary.period?.end))}</span></div>
        </div>
        <div class="insight-grid digest-insights">
          ${insight("共识", summary.consensus)}
          ${insight("研究延续", summary.continuities)}
          ${insight("近期变化", summary.changes)}
        </div>
      </div>`;
  }

  function renderOverview() {
    const node = document.getElementById("overview");
    const hero = `<div class="digest-grid">${overviewDigest("国内经济", "国内经济")}${overviewDigest("海外经济", "海外经济")}</div>`;
    node.innerHTML = `${hero}${macroPanel()}${matrixPanel()}${changesModal()}`;
    bindChangesModal(node);
    bindMatrixTeamFilter(node);
    bindMatrixHandlers(node);
    bindMatrixHead(node);
  }

  function renderScope() {
    const node = document.getElementById("scope");
    const summary = currentSummary();
    // 按团队视图给一张固定维度表，没表态的留白——各团队页之间才能直接对照。
    const teamGrid = state.view === "team" && state.team ? dimensions.map((dimension) => {
      const cell = cells[cellKey(state.team, dimension.label)];
      if (!cell) return `<article class="latest-card" style="border-top-color:#cec7b8;opacity:.6"><h4 style="color:var(--muted)">${escapeHtml(dimension.label)}</h4><p class="cell-meta">90 天内未表态</p></article>`;
      const note = staleNote(cell.age_days);
      return `<article class="latest-card">
        <h4 title="${escapeHtml(dimension.question || "")}">${escapeHtml(dimension.label)} ${chip(cell, cell.age_days)}</h4>
        <p>${escapeHtml(cell.statement)}</p>
        <p class="quote" style="color:#6a5f51;font-style:italic;margin-top:6px">"${escapeHtml(cell.quote)}"</p>
        <div class="view-meta"><span>${escapeHtml(dateOnly(cell.published_at))}</span>${note ? `<span>${escapeHtml(note)}</span>` : ""}</div>
        ${evidenceLinks([cell.article_id])}
      </article>`;
    }).join("") : "";
    // 导读缺失不该连带吞掉立场表：矩阵是程序算的，没有 AI 摘要一样要显示。
    const narrative = summary ? `
      <div class="scope-hero">
        <div class="scope-kicker">${escapeHtml(summary.label)} · 导读</div>
        <h2>${linkedText(summary.headline || summary.label)}</h2>
        <p>${linkedText(summary.core_judgment)}</p>
        <div class="scope-meta"><span>${summary.article_count || 0} 篇样本</span><span>${escapeHtml(dateOnly(summary.period?.start))} — ${escapeHtml(dateOnly(summary.period?.end))}</span></div>
      </div>
      <div class="insight-grid"${teamGrid || summary.sample_caveat ? ' style="border-radius:0"' : ""}>
        ${insight("共识", summary.consensus)}
        ${insight("研究延续", summary.continuities)}
        ${insight("近期变化", summary.changes)}
      </div>` : `<div class="caveat" style="margin:0">当前视图还没有综合导读。</div>`;
    const deepParts = [
      teamGrid ? `<div class="deep-section"><h3 class="section-title">${escapeHtml(state.team)} 的 ${dimensions.length} 维立场</h3><div class="latest-grid">${teamGrid}</div></div>` : "",
      summary?.sample_caveat ? `<div class="caveat">样本说明：${linkedText(summary.sample_caveat)}</div>` : "",
    ].filter(Boolean).join("");
    node.innerHTML = `
      ${narrative}
      ${deepParts ? `<div class="deep-sections"${summary ? "" : ' style="border-top:1px solid var(--line);border-radius:16px"'}>${deepParts}</div>` : ""}`;
  }

  function renderArticles() {
    const visible = filteredArticles();
    document.getElementById("article-count").textContent = `${visible.length} 篇`;
    const node = document.getElementById("articles");
    if (!visible.length) {
      node.innerHTML = `<div class="empty">没有符合当前筛选条件的文章。</div>`;
      return;
    }
    node.innerHTML = visible.map((article) => {
      const original = safeUrl(article.url);
      const claims = Array.isArray(article.claims) ? article.claims : [];
      const badges = [
        `<span class="badge primary">${escapeHtml(article.primary_category)} · ${escapeHtml(article.subcategory)}</span>`,
        ...(article.regions || []).map((item) => `<span class="badge region">${escapeHtml(item)}</span>`),
        ...(article.tags || []).map((item) => `<span class="badge">${escapeHtml(item)}</span>`),
      ].join("");
      const claimChips = claims.length
        ? `<div class="badges" style="margin-top:14px">${claims.map((claim) => `<span class="chip ${scoreClass((dimensions.find((item) => item.label === claim.dimension)?.stances || {})[claim.stance] ?? 0)}" title="${escapeHtml(claim.quote)}">${escapeHtml(claim.dimension)} · ${escapeHtml(claim.stance)}</span>`).join("")}</div>`
        : "";
      return `<article class="article-card" id="${articleDomId.get(article.id)}">
        <div class="article-top">
          <div>
            <div class="article-meta">${escapeHtml(article.team)} · ${escapeHtml(article.account_name)} · ${escapeHtml(dateOnly(article.published_at))}</div>
            <h3>${escapeHtml(article.title)}</h3>
            <div class="badges">${badges}</div>
          </div>
          ${original ? `<a class="source-link" href="${original}" target="_blank" rel="noopener noreferrer">查看原文 ↗</a>` : ""}
        </div>
        <div class="three-part">
          <section class="part"><h4>结论</h4><p>${escapeHtml(article.summary?.conclusion)}</p></section>
          <section class="part"><h4>逻辑</h4><p>${escapeHtml(article.summary?.logic)}</p></section>
          <section class="part"><h4>展望</h4><p>${escapeHtml(article.summary?.outlook)}</p></section>
        </div>
        ${claimChips}
      </article>`;
    }).join("");
  }

  const SECTIONS = {
    overview: ["overview"],
    team: ["scope", "article-section"],
    category: ["scope", "article-section"],
    all: ["article-section"],
  };

  function renderControls() {
    const visible = SECTIONS[state.view] || [];
    ["overview", "scope", "article-section"].forEach((id) => document.getElementById(id).hidden = !visible.includes(id));
    document.querySelectorAll(".team-control").forEach((node) => node.hidden = state.view !== "team");
    document.querySelectorAll(".category-control").forEach((node) => node.hidden = state.view !== "category");
    document.querySelectorAll(".article-control").forEach((node) => node.hidden = !visible.includes("article-section"));
    document.querySelectorAll(".tab").forEach((button) => button.setAttribute("aria-selected", String(button.dataset.view === state.view)));
  }

  function render() {
    renderControls();
    if (state.view === "overview") renderOverview();
    if (state.view === "team" || state.view === "category") renderScope();
    if ((SECTIONS[state.view] || []).includes("article-section")) renderArticles();
  }

  document.querySelectorAll(".tab").forEach((button) => button.addEventListener("click", () => {
    state.view = button.dataset.view;
    state.query = "";
    document.getElementById("search-input").value = "";
    render();
  }));
  teamSelect.addEventListener("change", () => { state.team = teamSelect.value; render(); });
  categorySelect.addEventListener("change", () => {
    state.category = categorySelect.value;
    state.subcategory = "";
    updateSubcategories();
    render();
  });
  subcategorySelect.addEventListener("change", () => { state.subcategory = subcategorySelect.value; render(); });
  document.getElementById("search-input").addEventListener("input", (event) => { state.query = event.target.value; renderArticles(); });
  document.addEventListener("keydown", (event) => {
    const modal = document.getElementById("changes-modal");
    if (event.key === "Escape" && modal && !modal.hidden) modal.hidden = true;
  });

  updateSubcategories();
  const period = DATA.period || {};
  const filled = Object.keys(cells).length;
  const capacity = dimensions.length * matrixTeams.length;
  const divergent = (MATRIX.consensus || []).filter((item) => item.is_divergent).length;
  document.getElementById("stats").innerHTML = [
    [articles.length, "文章"], [teams.length, "研究团队"],
    [capacity ? `${Math.round((filled / capacity) * 100)}%` : "—", `矩阵填充（${filled}/${capacity}）`],
    [divergent, "双向分歧维度"], [dateOnly(period.end), "数据截止"]
  ].map(([value, label]) => `<div class="stat"><strong>${escapeHtml(value)}</strong><span>${label}</span></div>`).join("");
  if (DATA.complete === false) document.getElementById("warning").innerHTML = `<div class="data-warning">本次分析尚未完成，页面保留的是最近一次完整结果。</div>`;
  render();
}
