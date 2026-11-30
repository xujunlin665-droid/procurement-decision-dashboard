(function (root, factory) {
  const csv = factory();
  if (typeof module === "object" && module.exports) module.exports = csv;
  else root.DashboardCsv = csv;
})(globalThis, function () {
  "use strict";

  function parse(input) {
    const text = String(input).replace(/^\uFEFF/, "");
    const lines = [];
    let row = [];
    let field = "";
    let state = "plain";

    function finishField() {
      row.push(field.trim());
      field = "";
      state = "plain";
    }

    function finishRow() {
      finishField();
      if (row.length > 1 || row[0] !== "") lines.push(row);
      row = [];
    }

    for (let index = 0; index < text.length; index++) {
      const char = text[index];
      if (state === "quoted") {
        if (char !== '"') field += char;
        else if (text[index + 1] === '"') {
          field += '"';
          index++;
        } else state = "closed";
        continue;
      }
      if (char === ",") finishField();
      else if (char === "\r" || char === "\n") {
        finishRow();
        if (char === "\r" && text[index + 1] === "\n") index++;
      } else if (state === "closed") {
        if (!/\s/.test(char)) throw new Error("CSV 引号结束后应接逗号或换行。");
      } else if (char === '"') {
        if (field.trim()) throw new Error("CSV 未转义的引号。");
        field = "";
        state = "quoted";
      } else field += char;
    }

    if (state === "quoted") throw new Error("CSV 引号未闭合。");
    if (row.length || field.length || state === "closed") finishRow();
    const [headers, ...values] = lines;
    if (!headers || headers.some(header => !header)) throw new Error("CSV 缺少有效表头。");
    if (new Set(headers).size !== headers.length) throw new Error("CSV 表头存在重复字段。");

    const records = values.map((cells, index) => {
      if (cells.length !== headers.length) throw new Error(`CSV 第 ${index + 1} 条数据的列数与表头不一致。`);
      return Object.fromEntries(headers.map((name, column) => [name, cells[column]]));
    });
    return { headers, records };
  }

  function stringify(headers, records) {
    function escape(value) {
      let content = String(value ?? "");
      const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(content);
      if (!numeric && /^[\s\uFEFF]*[=+\-@]/.test(content)) content = "'" + content;
      return /[,\r\n"]/.test(content) ? '"' + content.replaceAll('"', '""') + '"' : content;
    }
    const lines = [headers.map(escape).join(","), ...records.map(record => headers.map(key => escape(record[key])).join(","))];
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }

  return { parse, stringify };
});
