// shared/assist/protocol.ts
var ASSIST_PROTOCOL = 1;
var ASSIST_DEFAULT_PORT = 47615;

// extension/src/common.ts
var TAB_PORT = "moe-assist-tab";
var POPUP_PORT = "moe-assist-popup";
var PING_MS = 2e4;
function backoffMs(attempt2) {
  return Math.min(1e4, 1e3 * 2 ** Math.max(0, attempt2));
}
var randomUint32 = () => crypto.getRandomValues(new Uint32Array(1))[0];
function newPairCode(random = randomUint32) {
  return String(random() % 1e4).padStart(4, "0");
}
var isPairCode = (v) => typeof v === "string" && /^\d{4}$/.test(v);
function parsePort(v) {
  const n = typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v.trim()) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 65535 ? n : null;
}
function extInfo(version, link2, pairCode) {
  return link2 === "unpaired" ? { version, companion: link2, pairCode } : { version, companion: link2 };
}
var isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var isTabId = (v) => Number.isInteger(v) && v >= 0;
function companionMessage(raw) {
  if (typeof raw !== "string") return null;
  let v;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(v)) return null;
  switch (v.type) {
    case "welcome":
      return typeof v.proto === "number" && typeof v.companion === "string" && typeof v.paired === "boolean" ? { type: "welcome", proto: v.proto, companion: v.companion.slice(0, 40), paired: v.paired } : null;
    case "paired":
      return typeof v.token === "string" && v.token !== "" ? { type: "paired", token: v.token } : null;
    case "toPage": {
      const msg = v.msg;
      return isTabId(v.tabId) && isObj(msg) && msg.type === "call" && typeof msg.id === "string" && isObj(msg.call) && typeof msg.call.op === "string" ? { type: "toPage", tabId: v.tabId, msg } : null;
    }
    case "pong":
      return { type: "pong" };
    default:
      return null;
  }
}

// extension/src/worker.ts
var VERSION = chrome.runtime.getManifest().version;
var settings = { port: ASSIST_DEFAULT_PORT, token: null, pairCode: newPairCode() };
var ready = loadSettings();
var ws = null;
var link = "disconnected";
var companionVersion = null;
var problem = null;
var attempt = 0;
var retryTimer = null;
var lastExtJson = "";
var tabs = /* @__PURE__ */ new Map();
var popups = /* @__PURE__ */ new Set();
async function loadSettings() {
  const [local, session] = await Promise.all([chrome.storage.local.get(["port", "token"]), chrome.storage.session.get("pairCode")]);
  settings.port = parsePort(local.port) ?? ASSIST_DEFAULT_PORT;
  settings.token = typeof local.token === "string" && local.token !== "" ? local.token : null;
  if (isPairCode(session.pairCode)) settings.pairCode = session.pairCode;
  else await chrome.storage.session.set({ pairCode: settings.pairCode });
}
async function renewPairCode() {
  settings.pairCode = newPairCode();
  await chrome.storage.session.set({ pairCode: settings.pairCode });
}
var currentExt = () => extInfo(VERSION, link, settings.pairCode);
var popupInfo = () => ({ ext: currentExt(), port: settings.port, companionVersion, problem });
function post(port, msg) {
  try {
    port.postMessage(msg);
  } catch {
  }
}
function update() {
  const ext = currentExt();
  const json = JSON.stringify(ext);
  if (json !== lastExtJson) {
    lastExtJson = json;
    for (const port of tabs.values()) post(port, { type: "ext", ext });
  }
  for (const port of popups) post(port, { type: "info", info: popupInfo() });
}
function setLink(next) {
  link = next;
  update();
}
var wanted = () => tabs.size > 0 || popups.size > 0;
async function sync() {
  await ready;
  if (wanted()) {
    if (!ws && !retryTimer) open();
  } else {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    ws?.close(1e3);
  }
}
function reconnect() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  attempt = 0;
  const old = ws;
  ws = null;
  old?.close(1e3);
  companionVersion = null;
  setLink("disconnected");
  void sync();
}
function sendToCompanion(msg) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}
function open() {
  retryTimer = null;
  const sock = new WebSocket(`ws://127.0.0.1:${settings.port}/ext`);
  let ping;
  ws = sock;
  sock.onopen = () => {
    const hello = settings.token ? { type: "hello", proto: ASSIST_PROTOCOL, ext: VERSION, token: settings.token, pairCode: settings.pairCode } : { type: "hello", proto: ASSIST_PROTOCOL, ext: VERSION, pairCode: settings.pairCode };
    sock.send(JSON.stringify(hello));
    ping = setInterval(() => sock.send(JSON.stringify({ type: "ping" })), PING_MS);
  };
  sock.onmessage = (event) => {
    if (ws === sock) onCompanion(sock, event.data);
  };
  sock.onclose = () => {
    clearInterval(ping);
    if (ws !== sock) return;
    ws = null;
    companionVersion = null;
    setLink("disconnected");
    if (wanted()) retryTimer = setTimeout(open, backoffMs(attempt++));
  };
}
function onCompanion(sock, data) {
  const msg = companionMessage(data);
  if (!msg) return;
  switch (msg.type) {
    case "welcome":
      if (msg.proto !== ASSIST_PROTOCOL) {
        problem = `moe-mcp ${msg.companion} \u7684\u534F\u8BAE\u7248\u672C\uFF08${msg.proto}\uFF09\u4E0E\u63D2\u4EF6\uFF08${ASSIST_PROTOCOL}\uFF09\u4E0D\u4E00\u81F4\uFF1A\u8BF7\u628A\u4E24\u8005\u90FD\u66F4\u65B0\u5230\u6700\u65B0\u7248\u3002`;
        sock.close(1e3);
        return;
      }
      attempt = 0;
      problem = null;
      companionVersion = msg.companion;
      setLink(msg.paired ? "connected" : "unpaired");
      return;
    case "paired":
      settings.token = msg.token;
      void chrome.storage.local.set({ token: msg.token });
      void renewPairCode();
      setLink("connected");
      return;
    case "toPage": {
      const port = tabs.get(msg.tabId);
      if (port) post(port, { type: "toPage", msg: msg.msg });
      return;
    }
    case "pong":
      return;
  }
}
async function onPopup(msg) {
  await ready;
  if (msg.type === "setPort") {
    const port = parsePort(msg.port);
    if (port === null || port === settings.port) return;
    settings.port = port;
    await chrome.storage.local.set({ port });
    reconnect();
  } else if (msg.type === "unpair") {
    settings.token = null;
    await chrome.storage.local.remove("token");
    await renewPairCode();
    reconnect();
  }
}
chrome.runtime.onConnect.addListener((port) => {
  if (port.name === TAB_PORT) {
    const tabId = port.sender?.tab?.id;
    if (tabId === void 0 || port.sender?.frameId !== 0) {
      port.disconnect();
      return;
    }
    tabs.set(tabId, port);
    port.onMessage.addListener((msg) => {
      if (msg.type === "page" && link === "connected") sendToCompanion({ type: "fromPage", tabId, msg: msg.msg });
    });
    port.onDisconnect.addListener(() => {
      if (tabs.get(tabId) !== port) return;
      tabs.delete(tabId);
      if (link === "connected") sendToCompanion({ type: "pageGone", tabId });
      void sync();
    });
    void ready.then(() => post(port, { type: "ext", ext: currentExt() }));
  } else if (port.name === POPUP_PORT) {
    popups.add(port);
    port.onMessage.addListener((msg) => void onPopup(msg));
    port.onDisconnect.addListener(() => {
      popups.delete(port);
      void sync();
    });
    void ready.then(() => post(port, { type: "info", info: popupInfo() }));
  } else {
    port.disconnect();
    return;
  }
  void sync();
});
