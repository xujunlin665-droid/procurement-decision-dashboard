(function () {
  const views = [...document.querySelectorAll(".view")];
  const aliases = { should: "sim", ve: "sim", benchmark: "base" };
  const links = [...document.querySelectorAll("[data-nav]")];
  function navigate(transition) {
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
    document.getElementById("breadcrumb").textContent = selected.childNodes[1].textContent.trim();
    const nav = document.getElementById("view-nav");
    if (nav.scrollWidth > nav.clientWidth) {
      const containerBounds = nav.getBoundingClientRect();
      const linkBounds = selected.getBoundingClientRect();
      if (linkBounds.left < containerBounds.left || linkBounds.right > containerBounds.right) {
        nav.scrollLeft += linkBounds.left - containerBounds.left - (nav.clientWidth - linkBounds.width) / 2;
      }
    }
    if (transition) {
      const target = aliases[fragment] ? document.getElementById(fragment) : null;
      if (target) target.scrollIntoView();
      else window.scrollTo(0, 0);
      document.getElementById("content").focus({ preventScroll: true });
    }
  }
  links.forEach(link => link.addEventListener("click", event => {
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
})();


