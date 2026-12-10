"use strict";
(() => {
  // extension/src/common.ts
  var POPUP_PORT = "moe-assist-popup";
  var KEEPALIVE_MS = 2e4;
  function parseHealth(body) {
    if (!isObj(body) || body.name !== "moe-mcp") return null;
    return { version: typeof body.version === "string" ? body.version.slice(0, 40) : "?", extension: body.extension === true, paired: body.paired === true };
  }
  var TAKEN_BACK_NOTE = "\u53E6\u4E00\u8FB9\u7684\u63D2\u4EF6\u53EF\u80FD\u8FD8\u662F\u65E7\u7248\uFF080.1.0\uFF09\uFF0C\u5B83\u4F1A\u9A6C\u4E0A\u62A2\u56DE\u8FDE\u63A5\uFF1A\u8BF7\u628A\u90A3\u8FB9\u4E5F\u66F4\u65B0\u5230 0.1.1\u3002";
  function popupView(info) {
    const { companion, pairCode } = info.ext;
    const parked = companion === "disconnected" && info.parked;
    return {
      status: companion === "connected" ? "\u5DF2\u8FDE\u63A5\u672C\u5730\u7A0B\u5E8F moe-mcp" + (info.companionVersion ? " " + info.companionVersion : "") : companion === "unpaired" ? "\u5F85\u914D\u5BF9\uFF1A\u5DF2\u8FDE\u4E0A moe-mcp" : parked ? "\u5DF2\u8BA9\u7ED9\u53E6\u4E00\u4E2A Chrome \u7528\u6237" : `\u672A\u8FDE\u63A5\u672C\u5730\u7A0B\u5E8F\uFF08127.0.0.1:${info.port}\uFF09`,
      tone: companion === "connected" ? "ok" : companion === "unpaired" || parked ? "wait" : "off",
      pairCode: companion === "unpaired" && pairCode ? pairCode : null,
      parked,
      takenBack: parked && info.takenBack ? TAKEN_BACK_NOTE : null,
      problem: info.problem || null
    };
  }
  function parsePort(v) {
    const n = typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v.trim()) : v;
    return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 65535 ? n : null;
  }
  var isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

  // extension/src/popup.ts
  var el = (id) => document.getElementById(id);
  var statusEl = el("status");
  var codeBox = el("code-box");
  var parkedBox = el("parked");
  var takenBackEl = el("taken-back");
  var problemEl = el("problem");
  var portInput = el("port");
  var testResult = el("test-result");
  var worker = null;
  var current = null;
  function connect() {
    if (worker || !chrome.runtime?.id) return;
    const port = chrome.runtime.connect({ name: POPUP_PORT });
    worker = port;
    port.onMessage.addListener((msg) => {
      if (msg.type === "info") render(msg.info);
    });
    port.onDisconnect.addListener(() => {
      if (worker !== port) return;
      worker = null;
      setTimeout(connect, 300);
    });
  }
  function send(msg) {
    if (!worker) connect();
    try {
      worker?.postMessage(msg);
    } catch {
    }
  }
  function render(info) {
    current = info;
    const view = popupView(info);
    statusEl.className = "status " + view.tone;
    statusEl.textContent = view.status;
    codeBox.hidden = view.pairCode === null;
    el("code").textContent = view.pairCode ?? "";
    parkedBox.hidden = !view.parked;
    takenBackEl.hidden = view.takenBack === null;
    takenBackEl.textContent = view.takenBack ?? "";
    problemEl.hidden = view.problem === null;
    problemEl.textContent = view.problem ?? "";
    if (document.activeElement !== portInput) portInput.value = String(info.port);
  }
  connect();
  setInterval(() => send({ type: "keepalive" }), KEEPALIVE_MS);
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
  el("takeover").addEventListener("click", () => {
    testResult.textContent = "";
    send({ type: "takeover" });
  });
  el("test").addEventListener("click", async () => {
    const port = parsePort(portInput.value) ?? current?.port;
    if (!port) return;
    testResult.textContent = "\u6D4B\u8BD5\u4E2D\u2026";
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`, { cache: "no-store", signal: AbortSignal.timeout(3e3) });
      const health = parseHealth(await res.json());
      if (!health) throw new Error("not moe-mcp");
      const ext = !health.extension ? "\u63D2\u4EF6\u8FD8\u6CA1\u8FDE\u4E0A" : current?.parked ? "\u53E6\u4E00\u4E2A Chrome \u7528\u6237\u91CC\u7684\u63D2\u4EF6\u6B63\u8FDE\u7740\u5B83" : health.paired ? "\u63D2\u4EF6\u5DF2\u914D\u5BF9" : "\u63D2\u4EF6\u5DF2\u8FDE\u4E0A\uFF0C\u5F85\u914D\u5BF9";
      testResult.textContent = `moe-mcp ${health.version} \u5728\u7EBF \xB7 ${ext}`;
    } catch {
      testResult.textContent = `\u8FDE\u4E0D\u4E0A 127.0.0.1:${port}\uFF1A\u8BF7\u786E\u8BA4 AI \u5DE5\u5177\u5DF2\u542F\u52A8 moe-mcp\uFF0C\u4E14\u7AEF\u53E3\u4E00\u81F4`;
    }
  });
})();
