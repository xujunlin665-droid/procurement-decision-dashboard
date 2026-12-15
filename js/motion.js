(function () {
  "use strict";

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const jobs = new Set();
  const duration = 220;
  let pending;
  let frameStart;

  // A single frame loop for all visible changes, including simultaneous KPI updates.
  function tick(now) {
    pending = null;
    frameStart = null;
    for (const job of jobs) {
      const t = Math.max(0, (now - job.start) / duration);
      if (t >= 1 || !job.node.isConnected) {
        job.finish();
        jobs.delete(job);
      } else {
        job.draw(1 - (1 - t) ** 3);
      }
    }
    if (jobs.size) pending = requestAnimationFrame(tick);
  }

  function tween(node, draw, finish) {
    // Markers, guides and numbers scheduled for the same frame share a clock.
    frameStart ??= performance.now();
    jobs.add({ node, draw, finish, start: frameStart });
    draw(0);
    if (pending == null) pending = requestAnimationFrame(tick);
  }

  function settle() {
    cancelAnimationFrame(pending);
    tick(Infinity);
  }
  reduced.addEventListener("change", settle);
  document.addEventListener("visibilitychange", settle);
  window.addEventListener("beforeprint", settle);

  // Keep the exact formatted value in the DOM and live region throughout.
  function count(node, previous) {
    const text = node.textContent;
    if (previous?.textContent === text) return;
    const parse = value => Number(value.replace(/[,%]/g, ""));
    const from = previous ? parse(previous.previousElementSibling?.dataset.frame || previous.textContent) : 0;
    const to = parse(text);
    if (from === to || !Number.isFinite(to - from)) return;
    const decimals = text.match(/\.(\d+)/)?.[1].length || 0;
    const suffix = text.endsWith("%") ? "%" : "";
    const signed = text.startsWith("+") || previous?.textContent.startsWith("+");
    const frame = document.createElement("span");
    frame.className = "metric-frame";
    frame.setAttribute("aria-hidden", "true");
    node.before(frame);
    node.classList.add("is-counting");
    tween(node, t => {
      const value = Number((from + (to - from) * t).toFixed(decimals));
      frame.dataset.frame = (signed && value > 0 ? "+" : "") + DashboardUI.formatNumber(value, decimals) + suffix;
    }, () => {
      node.classList.remove("is-counting");
      frame.remove();
    });
  }

  function fade(node) {
    tween(node, t => { node.style.opacity = 0.45 + 0.55 * t; }, () => node.style.removeProperty("opacity"));
  }

  // Follow the rendered polyline through its flat interval, even on a large jump.
  function moveMarker(node, previous) {
    const line = node.ownerSVGElement.querySelectorAll("polyline")[node.querySelector("title") ? 0 : 1];
    const from = Number(previous.getAttribute("cx"));
    const x = node.getAttribute("cx");
    const y = node.getAttribute("cy");
    tween(node, t => {
      const position = from + (Number(x) - from) * t;
      node.setAttribute("cx", position);
      for (let i = 1; i < line.points.length; i++) {
        const a = line.points[i - 1], b = line.points[i];
        if (b.x < position || b.x === a.x) continue;
        node.setAttribute("cy", a.y + (b.y - a.y) * (position - a.x) / (b.x - a.x));
        break;
      }
    }, () => {
      node.setAttribute("cx", x);
      node.setAttribute("cy", y);
    });
  }

  function chart(node, previous) {
    if (!previous || node.localName === "svg") return fade(node);
    if (node.localName === "circle" && node.getAttribute("cx") !== previous.getAttribute("cx")) {
      return moveMarker(node, previous);
    }
    if (node.style.width) {
      const width = node.style.width;
      const from = parseFloat(previous.style.width);
      const change = parseFloat(width) - from;
      if (change) tween(node, t => { node.style.width = from + change * t + "%"; }, () => { node.style.width = width; });
      return;
    }

    // Only interpolate corresponding marks. Restore the renderer's exact strings.
    const attrs = { line: ["x1", "x2", "y1", "y2"], circle: ["cx", "cy"], polygon: ["points"], polyline: ["points"] };
    const changes = [];
    for (const attr of attrs[node.localName] || []) {
      const a = previous.getAttribute(attr);
      const b = node.getAttribute(attr);
      if (a === b) continue;
      const start = a.split(/[ ,]+/).map(Number);
      const end = b.split(/[ ,]+/).map(Number);
      if (start.length !== end.length) return fade(node);
      changes.push({ attr, b, start, end });
    }
    if (changes.length) tween(node, t => {
      for (const { attr, start, end } of changes) {
        node.setAttribute(attr, start.map((x, i) => x + (end[i] - x) * t).join(" "));
      }
    }, () => {
      for (const { attr, b } of changes) node.setAttribute(attr, b);
    });
  }

  const charts = {
    curve: "line[stroke-dasharray], polyline, circle",
    "supplier-radar": "polygon[data-series]",
    "supplier-sensitivity": "svg[role=img] > line",
    "supplier-weight-chart": ":scope > div [aria-hidden=true] > div",
    "rough-approx": "[role=img] > span",
    importance: ".bar-fill",
    "benchmark-result": "svg[role=img]"
  };

  function key(node, i) {
    if (node.dataset.series) return "series-" + node.dataset.series;
    if (node.localName === "line") return "line-" + node.hasAttribute("stroke-dasharray");
    if (node.localName === "circle") return "circle-" + Boolean(node.querySelector("title"));
    if (node.classList.contains("metric-value")) return node.closest(".metric").querySelector(".metric-label").textContent;
    return i;
  }

  // Observe only the small result containers replaced by the existing renderers.
  function watch(root) {
    const selector = charts[root.id];
    const read = () => new Map(Array.from(root.querySelectorAll(selector || ".metric-value"), (el, i) => [key(el, i), el]));
    let last = read();
    let updated = -Infinity;
    new MutationObserver(() => {
      const next = read();
      const now = performance.now();
      // Continuous dragging follows the actual input directly, without animation lag.
      if (now - updated > 70 && !reduced.matches && !document.hidden && !root.closest("[hidden],details:not([open])")) {
        for (const [id, el] of next) {
          if (el !== last.get(id)) (selector ? chart : count)(el, last.get(id));
        }
      }
      last = next;
      updated = now;
    }).observe(root, { childList: true, subtree: root.id === "supplier-radar" });
  }

  document.querySelectorAll(".kpi-grid[id], #units-result, #lifecycle-result, #quantitySaving, " +
    Object.keys(charts).map(id => "#" + id).join(", ")).forEach(watch);

  const seen = new WeakSet();
  function enter() {
    settle();
    const view = document.querySelector(".view:not([hidden])");
    if (!view || seen.has(view)) return;
    seen.add(view);
    if (!reduced.matches && !document.hidden) {
      view.querySelector(".kpi-grid")?.querySelectorAll(".metric-value").forEach(node => count(node));
    }
  }
  document.addEventListener("DOMContentLoaded", () => {
    const navigation = new MutationObserver(enter);
    document.querySelectorAll(".view").forEach(view => navigation.observe(view, { attributeFilter: ["hidden"] }));
    enter();
  }, { once: true });
})();
