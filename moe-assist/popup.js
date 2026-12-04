"use strict";
(() => {
  // extension/src/common.ts
  var POPUP_PORT = "moe-assist-popup";
  function parsePort(v) {
    const n = typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v.trim()) : v;
    return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 65535 ? n : null;
  }

  // extension/src/popup.ts
  var el = (id) => document.getElementById(id);
  var statusEl = el("status");
  var codeBox = el("code-box");
  var problemEl = el("problem");
  var portInput = el("port");
  var testResult = el("test-result");
  var worker = chrome.runtime.connect({ name: POPUP_PORT });
  var send = (msg) => worker.postMessage(msg);
  var current = null;
  function render(info) {
    current = info;
    const { companion, pairCode } = info.ext;
    statusEl.className = `status ${companion === "connected" ? "ok" : companion === "unpaired" ? "wait" : "off"}`;
    statusEl.textContent = companion === "connected" ? `\u5DF2\u8FDE\u63A5\u672C\u5730\u7A0B\u5E8F moe-mcp ${info.companionVersion ?? ""}` : companion === "unpaired" ? "\u5F85\u914D\u5BF9\uFF1A\u5DF2\u8FDE\u4E0A moe-mcp" : `\u672A\u8FDE\u63A5\u672C\u5730\u7A0B\u5E8F\uFF08127.0.0.1:${info.port}\uFF09`;
    codeBox.hidden = companion !== "unpaired" || !pairCode;
    el("code").textContent = pairCode ?? "";
    problemEl.hidden = !info.problem;
    problemEl.textContent = info.problem ?? "";
    if (document.activeElement !== portInput) portInput.value = String(info.port);
  }
  worker.onMessage.addListener((msg) => {
    if (msg.type === "info") render(msg.info);
  });
  el("save").addEventListener("click", () => {
    const port = parsePort(portInput.value);
    if (port === null) {
      testResult.textContent = "\u7AEF\u53E3\u8981\u662F 1\u201365535 \u4E4B\u95F4\u7684\u6574\u6570";
      return;
    }
    testResult.textContent = "";
    send({ type: "setPort", port });
  });
  el("unpair").addEventListener("click", () => {
    testResult.textContent = "\u5DF2\u89E3\u9664\u914D\u5BF9\uFF1A\u628A\u65B0\u7684\u914D\u5BF9\u7801\u544A\u8BC9 AI \u5373\u53EF\u91CD\u65B0\u914D\u5BF9";
    send({ type: "unpair" });
  });
  el("test").addEventListener("click", async () => {
    const port = parsePort(portInput.value) ?? current?.port;
    if (!port) return;
    testResult.textContent = "\u6D4B\u8BD5\u4E2D\u2026";
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`, { cache: "no-store", signal: AbortSignal.timeout(3e3) });
      const health = await res.json();
      if (health.name !== "moe-mcp") throw new Error("not moe-mcp");
      const ext = health.extension ? health.paired ? "\u63D2\u4EF6\u5DF2\u914D\u5BF9" : "\u63D2\u4EF6\u5DF2\u8FDE\u4E0A\uFF0C\u5F85\u914D\u5BF9" : "\u63D2\u4EF6\u8FD8\u6CA1\u8FDE\u4E0A";
      testResult.textContent = `moe-mcp ${String(health.version)} \u5728\u7EBF \xB7 ${ext}`;
    } catch {
      testResult.textContent = `\u8FDE\u4E0D\u4E0A 127.0.0.1:${port}\uFF1A\u8BF7\u786E\u8BA4 AI \u5DE5\u5177\u5DF2\u542F\u52A8 moe-mcp\uFF0C\u4E14\u7AEF\u53E3\u4E00\u81F4`;
    }
  });
})();
