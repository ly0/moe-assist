"use strict";
(() => {
  // shared/assist/protocol.ts
  var ASSIST_PROTOCOL = 1;
  var ASSIST_TAG = "moe-assist";
  function isAssistEnvelope(v) {
    if (typeof v !== "object" || v === null) return false;
    const o = v;
    return o.tag === ASSIST_TAG && o.v === ASSIST_PROTOCOL && (o.from === "page" || o.from === "ext") && typeof o.type === "string";
  }

  // extension/src/common.ts
  var TAB_PORT = "moe-assist-tab";
  var KEEPALIVE_MS = 2e4;
  var HELLO_ECHO_MS = 1e3;
  var INTENT_BUTTONS = '[data-testid="assist-toggle"], [data-testid="assist-hint"]';
  function isIntentClick(event) {
    if (!event.isTrusted) return false;
    const target = event.target;
    if (typeof target !== "object" || target === null || typeof target.closest !== "function") return false;
    const button = target.closest.call(target, INTENT_BUTTONS);
    return typeof button === "object" && button !== null && button.disabled !== true;
  }
  var isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
  function pageMessage(data) {
    if (!isAssistEnvelope(data) || data.from !== "page") return null;
    const o = data;
    switch (o.type) {
      case "hello":
      case "status":
        return isObj(o.status) ? { type: o.type, status: o.status } : null;
      case "task":
        if (o.task === null) return { type: "task", task: null };
        return isObj(o.task) && typeof o.task.id === "string" && typeof o.task.kind === "string" ? { type: "task", task: o.task } : null;
      case "reply":
        return typeof o.id === "string" && isObj(o.reply) && typeof o.reply.ok === "boolean" ? { type: "reply", id: o.id, reply: o.reply } : null;
      default:
        return null;
    }
  }
  function toPageEnvelope(body) {
    return { tag: ASSIST_TAG, v: ASSIST_PROTOCOL, from: "ext", ...body };
  }

  // extension/src/content.ts
  var port = null;
  var keepalive;
  var ext = null;
  var lastExtHelloAt = -Infinity;
  var lastStatus = null;
  var lastTask = null;
  var watchingClicks = false;
  function toPage(body) {
    window.postMessage(toPageEnvelope(body), window.location.origin);
  }
  function helloPage() {
    if (!ext) return;
    lastExtHelloAt = performance.now();
    toPage({ type: "hello", ext });
  }
  function toWorker(msg) {
    try {
      port?.postMessage(msg);
    } catch {
    }
  }
  function resend() {
    if (lastStatus) toWorker({ type: "page", msg: { type: "status", status: lastStatus } });
    if (lastTask) toWorker({ type: "page", msg: { type: "task", task: lastTask.task } });
  }
  function onClick(event) {
    if (ext?.companion === "disconnected" && isIntentClick(event)) toWorker({ type: "intent" });
  }
  function watchClicks(on) {
    if (on === watchingClicks) return;
    watchingClicks = on;
    if (on) window.addEventListener("click", onClick, true);
    else window.removeEventListener("click", onClick, true);
  }
  function onWorker(msg) {
    if (msg.type === "ext") {
      ext = msg.ext;
      watchClicks(ext.companion === "disconnected");
      helloPage();
      if (ext.companion === "connected") resend();
    } else if (msg.type === "toPage") {
      toPage(msg.msg);
    }
  }
  function connect() {
    if (port || !chrome.runtime?.id) return;
    try {
      port = chrome.runtime.connect({ name: TAB_PORT });
    } catch {
      port = null;
      return;
    }
    port.onMessage.addListener(onWorker);
    port.onDisconnect.addListener(() => {
      port = null;
      clearInterval(keepalive);
      if (chrome.runtime?.id) {
        setTimeout(connect, 1e3);
      } else if (ext) {
        watchClicks(false);
        ext = { version: ext.version, companion: "disconnected" };
        helloPage();
      }
    });
    keepalive = setInterval(() => toWorker({ type: "keepalive" }), KEEPALIVE_MS);
  }
  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const msg = pageMessage(event.data);
    if (!msg) return;
    if (msg.type === "hello" || msg.type === "status") lastStatus = msg.status;
    else if (msg.type === "task") lastTask = { task: msg.task };
    if (!port) connect();
    toWorker({ type: "page", msg });
    if (msg.type === "hello" && performance.now() - lastExtHelloAt > HELLO_ECHO_MS) helloPage();
  });
})();
