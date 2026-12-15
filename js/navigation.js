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
  [...links, document.querySelector(".brand"), document.querySelector('a[href="#benchmark"]')].forEach(link => link.addEventListener("click", event => {
    if (link.hash === location.hash && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      navigate(true);
    }
  }));
  window.addEventListener("hashchange", () => navigate(true));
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


