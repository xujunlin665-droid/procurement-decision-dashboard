(function () {
  const views = [...document.querySelectorAll(".view")];
  const aliases = { should: "sim", ve: "sim", benchmark: "base" };
  const links = [...document.querySelectorAll("[data-nav]")];
  const sidebar = document.getElementById("sidebar");
  const trigger = document.getElementById("toggle-nav");
  const shade = document.getElementById("nav-shade");
  const shell = document.querySelector(".shell");
  const small = matchMedia("(max-width: 860px)");
  let desktopOpen = true;

  function setSidebar(open, moveFocus = false) {
    const drawer = small.matches && open;
    if (!small.matches) desktopOpen = open;
    document.body.classList.toggle("nav-closed", !open);
    document.body.classList.toggle("drawer-open", drawer);
    trigger.setAttribute("aria-expanded", String(open));
    trigger.setAttribute("aria-label", open ? "收起导航" : "展开导航");
    sidebar.inert = !open;
    shell.inert = drawer;
    document.querySelector(".skip").inert = drawer;
    if (moveFocus) {
      if (drawer) sidebar.querySelector("[aria-current]").focus();
      else trigger.focus({ preventScroll: true });
    }
  }
  setSidebar(!small.matches);
  small.addEventListener("change", () => setSidebar(!small.matches && desktopOpen));
  trigger.addEventListener("click", () => setSidebar(sidebar.inert, true));
  document.getElementById("close-nav").addEventListener("click", () => setSidebar(false, true));
  shade.addEventListener("click", () => setSidebar(false, true));
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && small.matches && !sidebar.inert) setSidebar(false, true);
  });

  function navigate(transition) {
    if (small.matches) setSidebar(false);
    const fragment = location.hash.slice(1);
    if (fragment === "content") return;
    const requested = aliases[fragment] || fragment;
    const active = views.find(view => view.id === requested) || views[0];
    views.forEach(view => { view.hidden = view !== active; });
    links.forEach(link => {
      if (link.dataset.nav === active.id) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    const selected = links.find(link => link.dataset.nav === active.id);
    document.getElementById("breadcrumb").textContent = selected.textContent.trim();
    if (transition) {
      const target = aliases[fragment] ? document.getElementById(fragment) : null;
      if (target) target.scrollIntoView({ block: "start" });
      else window.scrollTo(0, 0);
      if (target) target.tabIndex = -1;
      (target || document.getElementById("content")).focus({ preventScroll: true });
    }
  }
  [...links, document.querySelector('a[href="#benchmark"]')].forEach(link => link.addEventListener("click", event => {
    if (link.hash === location.hash && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      navigate(true);
    }
  }));
  // Index real module anchors, including the three existing detail shortcuts.
  const finder = document.getElementById("finder");
  const query = document.getElementById("module-query");
  const matches = document.getElementById("matches");
  const terms = {
    base: "项目 明细 附件 维保 TCO 帕累托 报价",
    units: "配置 kW 单价 电池",
    technical: "证据 功率 备电 参数",
    lead: "价格 风险 调价 合同 阈值",
    sim: "折扣 情景 节约",
    supplier: "供应商 评分 权重 雷达 判断矩阵",
    rough: "供应商 约简 决策规则",
    sources: "口径 数据来源 说明"
  };
  const modules = links.map(link => [link.dataset.nav, link.textContent.trim(), terms[link.dataset.nav]]);
  modules.push(["benchmark", "成本差异瀑布", "报价对比 基准"],
    ["should", "Should Cost 与目标成本", "降本 正推 反推"],
    ["ve", "VA/VE 需求与技术关系矩阵", "重要度 价值工程 QFD"]);

  function filter() {
    const words = query.value.toLowerCase().trim().split(/\s+/);
    matches.replaceChildren();
    for (const [id, label, extra] of modules) {
      const text = (label + " " + extra).toLowerCase();
      if (!words.every(word => text.includes(word))) continue;
      const a = document.createElement("a");
      a.href = "#" + id;
      a.textContent = label;
      if (a.hash === (location.hash || "#base")) a.setAttribute("aria-current", "page");
      matches.append(a);
    }
    document.getElementById("find-empty").hidden = !!matches.childElementCount;
  }
  function openSearch() {
    if (small.matches && !sidebar.inert) setSidebar(false, true);
    query.value = "";
    filter();
    finder.showModal();
    query.focus();
  }
  document.querySelector(".find").addEventListener("click", openSearch);
  if (/Mac|iPhone|iPad/.test(navigator.platform)) document.querySelector(".find kbd").textContent = "⌘ K";
  document.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (finder.open) finder.close();
      else openSearch();
    }
  });
  query.addEventListener("input", filter);
  finder.addEventListener("keydown", event => {
    if (event.isComposing) return;
    const current = document.activeElement;
    if (event.key === "Escape") {
      event.preventDefault();
      finder.close();
    } else if (event.key === "Enter" && current === query) {
      event.preventDefault();
      matches.firstElementChild?.click();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const down = event.key === "ArrowDown";
      const next = current.parentNode === matches
        ? down ? current.nextElementSibling : current.previousElementSibling
        : down ? matches.firstElementChild : matches.lastElementChild;
      (next || query).focus();
    }
  });
  matches.addEventListener("click", event => {
    const link = event.target.closest("a");
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    finder.close();
    if (link.hash === location.hash) {
      event.preventDefault();
      navigate(true);
    }
  });
  finder.addEventListener("click", event => {
    if (event.target !== finder) return;
    const box = finder.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) finder.close();
  });
  window.addEventListener("hashchange", () => {
    if (finder.open) finder.close();
    navigate(true);
  });
  window.addEventListener("load", () => {
    const fragment = location.hash.slice(1);
    if (fragment && fragment !== "content" && !aliases[fragment]) {
      requestAnimationFrame(() => window.scrollTo(0, 0));
    }
  }, { once: true });
  navigate(Boolean(location.hash));
  // Wide data tables stay independently scrollable by keyboard after CSV updates.
  document.querySelectorAll(".scroll:not([tabindex])").forEach(el => {
    el.tabIndex = 0;
  });
})();


