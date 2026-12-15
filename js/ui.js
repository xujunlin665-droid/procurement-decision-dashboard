(function () {
  "use strict";
  const formatters = new Map();

  function formatNumber(value, digits = 0) {
    if (typeof value !== "number" || !Number.isFinite(value)) return "—";
    if (!formatters.has(digits)) {
      formatters.set(digits, new Intl.NumberFormat("zh-CN", {
        minimumFractionDigits: digits, maximumFractionDigits: digits
      }));
    }
    return formatters.get(digits).format(Object.is(value, -0) ? 0 : value);
  }

  function percent(ratio, digits = 2) {
    return typeof ratio === "number" && Number.isFinite(ratio) ? formatNumber(ratio * 100, digits) + "%" : "—";
  }

  function escape(value) {
    const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return String(value ?? "").replace(/[&<>"']/g, char => entities[char]);
  }

  function downloadCsv(filename, headers, records) {
    const url = URL.createObjectURL(new Blob([DashboardCsv.stringify(headers, records)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function metric(label, value, detail = "") {
    const parts = String(value).match(/^([+-]?[\d,]+(?:\.\d+)?%?)( .+)?$/);
    const display = parts
      ? `<span class="metric-value">${escape(parts[1])}</span>${parts[2] ? `<span class="metric-unit">${escape(parts[2])}</span>` : ""}`
      : escape(value);
    return `<div class="metric"><span class="metric-label">${escape(label)}</span><strong>${display}</strong>${detail ? `<small>${escape(detail)}</small>` : ""}</div>`;
  }

  // Existing renderers refresh their outputs on input, preset changes and resets.
  // Keep the accessible native slider and paint its track from the same value.
  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll('input[type="range"]').forEach(slider => {
      const output = document.querySelector(`output[for="${slider.id}"]`);
      const sync = () => {
        const fraction = (slider.valueAsNumber - Number(slider.min)) / (Number(slider.max) - Number(slider.min));
        slider.style.setProperty("--position", (fraction * 100) + "%");
        if (output) slider.setAttribute("aria-valuetext", output.textContent);
      };
      sync();
      slider.addEventListener("input", sync);
      if (output) new MutationObserver(sync).observe(output, { childList: true });
    });
  }, { once: true });

  window.DashboardUI = { formatNumber, percent, escape, downloadCsv, metric };
})();
