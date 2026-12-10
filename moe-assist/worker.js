// shared/assist/protocol.ts
var ASSIST_PROTOCOL = 1;
var ASSIST_DEFAULT_PORT = 47615;

// extension/src/common.ts
var TAB_PORT = "moe-assist-tab";
var POPUP_PORT = "moe-assist-popup";
var PING_MS = 2e4;
var PROBE_MS = 15e3;
var PROBE_TIMEOUT_MS = 3e3;
var PROBE_SOON_MS = 2e3;
var TAKEN_BACK_MS = 5e3;
var CLOSE_REPLACED = 4001;
function backoffMs(attempt) {
  return Math.min(1e4, 1e3 * 2 ** Math.max(0, attempt));
}
function closeAction(code) {
  return code === CLOSE_REPLACED ? "park" : "retry";
}
function linkHolder(body) {
  if (!isObj(body) || body.name !== "moe-mcp") return null;
  return body.extension === true ? "taken" : "free";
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

// extension/src/link.ts
var realTimers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id),
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (id) => clearInterval(id)
};
var TabIntent = class {
  status = null;
  matches = /* @__PURE__ */ new Set();
  task = null;
  /** true when this page message is the player asking for AI 辅助 now */
  see(msg) {
    if (msg.type === "hello" || msg.type === "status") {
      const enabled = msg.status.enabled === true;
      const matchId = typeof msg.status.match?.matchId === "string" ? msg.status.match.matchId : null;
      const newMatch = matchId !== null && !this.matches.has(matchId);
      if (matchId !== null) this.matches.add(matchId);
      const prev = this.status;
      this.status = { enabled };
      return prev !== null && enabled && (!prev.enabled || newMatch);
    }
    if (msg.type === "task") {
      const id = msg.task?.id ?? null;
      const prev = this.task;
      this.task = { id };
      return prev !== null && msg.task?.kind === "hint" && id !== prev.id;
    }
    return false;
  }
};
var LinkController = class {
  constructor(opts) {
    this.opts = opts;
    this.timers = opts.timers ?? realTimers;
    this.settings = { port: ASSIST_DEFAULT_PORT, token: null, pairCode: (opts.newPairCode ?? newPairCode)() };
    this.ready = this.load();
  }
  opts;
  /** resolves once the settings are loaded; every entry point waits for it */
  ready;
  timers;
  settings;
  parked = false;
  wanted = false;
  ws = null;
  ping = null;
  link = "disconnected";
  companionVersion = null;
  problem = null;
  attempt = 0;
  retryTimer = null;
  /** the next probe while parked */
  probeTimer = null;
  /** the /health request in flight (checking or parked; stop() drops its answer) */
  probe = null;
  /** when takeover() last connected (now()), and whether a 4001 came within TAKEN_BACK_MS of it (cleared on un-park) */
  takeoverAt = null;
  takenBack = false;
  tabs = /* @__PURE__ */ new Map();
  stopped = false;
  get state() {
    if (this.parked) return "parked";
    if (this.ws) return this.link === "disconnected" ? "connecting" : this.link;
    if (this.probe) return "checking";
    return this.retryTimer !== null ? "retry" : "idle";
  }
  ext() {
    return extInfo(this.opts.version, this.link, this.settings.pairCode);
  }
  popupInfo() {
    return {
      ext: this.ext(),
      port: this.settings.port,
      companionVersion: this.companionVersion,
      problem: this.problem,
      parked: this.parked,
      takenBack: this.parked && this.takenBack
    };
  }
  /** somebody needs moe-mcp (a game tab whose page said hello, an open popup): check and connect / probe; nobody: let go */
  async setWanted(wanted) {
    await this.ready;
    this.wanted = wanted;
    this.sync();
  }
  /** a tab's (new) port: its next status and task are a baseline */
  tabOpened(tabId) {
    this.tabs.set(tabId, new TabIntent());
  }
  /** a page message of one tab: to moe-mcp while connected (paired); a player's intent takes over while parked */
  fromPage(tabId, msg) {
    let tab = this.tabs.get(tabId);
    if (!tab) this.tabs.set(tabId, tab = new TabIntent());
    const intent = tab.see(msg);
    if (this.link === "connected") this.send({ type: "fromPage", tabId, msg });
    else if (intent && this.parked) void this.takeover();
  }
  tabGone(tabId) {
    this.tabs.delete(tabId);
    if (this.link === "connected") this.send({ type: "pageGone", tabId });
  }
  async popup(msg) {
    await this.ready;
    if (msg.type === "setPort") {
      const port = parsePort(msg.port);
      if (port === null || port === this.settings.port) return;
      this.settings.port = port;
      await this.opts.local.set({ port });
      this.connectNow();
    } else if (msg.type === "unpair") {
      this.settings.token = null;
      await this.opts.local.remove(["token"]);
      await this.renewPairCode();
      this.connectNow();
    } else if (msg.type === "takeover") {
      await this.takeover();
    }
  }
  /**
   * 「改用这里」, a click on the page's 「AI 辅助」 / 「AI 提示」 (worker.ts: the content script's 'intent'), a tab's
   * TabIntent: un-park and connect at once (moe-mcp replaces the other install). Not parked: nothing.
   */
  async takeover() {
    await this.ready;
    if (!this.parked || this.stopped) return;
    this.takeoverAt = this.now();
    this.connectNow();
  }
  /** tests: drop the socket and every timer for good */
  stop() {
    this.stopped = true;
    this.wanted = false;
    this.clearRetry();
    this.stopProbe();
    this.drop();
  }
  // ---- internals ----------------------------------------------------------------------------------------------------
  async load() {
    const [local, session] = await Promise.all([this.opts.local.get(["port", "token"]), this.opts.session.get(["pairCode", "parked"])]);
    this.settings.port = parsePort(local.port) ?? ASSIST_DEFAULT_PORT;
    this.settings.token = typeof local.token === "string" && local.token !== "" ? local.token : null;
    this.parked = session.parked === true;
    if (isPairCode(session.pairCode)) this.settings.pairCode = session.pairCode;
    else await this.opts.session.set({ pairCode: this.settings.pairCode });
  }
  async renewPairCode() {
    this.settings.pairCode = (this.opts.newPairCode ?? newPairCode)();
    await this.opts.session.set({ pairCode: this.settings.pairCode });
  }
  changed() {
    this.opts.onChange?.();
  }
  now() {
    return (this.opts.now ?? Date.now)();
  }
  /** check and connect / probe when wanted, let go when not */
  sync() {
    if (this.stopped) return;
    if (this.wanted) {
      if (this.parked) {
        if (this.probeTimer === null && !this.probe) this.probeNow();
      } else if (!this.ws && this.retryTimer === null && !this.probe) {
        this.probeNow();
      }
    } else {
      this.clearRetry();
      this.stopProbe();
      if (this.ws) {
        this.drop();
        this.changed();
      }
    }
  }
  /**
   * a player's action in this profile — takeover() while parked, setPort, unpair (a new port, a new pairing state): drop
   * the socket and connect again at once, no /health first, parked or not (while wanted)
   */
  connectNow() {
    this.clearRetry();
    this.stopProbe();
    if (this.parked) this.unpark();
    this.attempt = 0;
    this.drop();
    if (this.wanted && !this.stopped) this.open();
    this.changed();
  }
  /** close the current socket (its close event is then ignored) */
  drop() {
    const old = this.ws;
    this.ws = null;
    this.clearPing();
    old?.close(1e3);
    this.companionVersion = null;
    this.link = "disconnected";
  }
  clearPing() {
    if (this.ping !== null) this.timers.clearInterval(this.ping);
    this.ping = null;
  }
  clearRetry() {
    if (this.retryTimer !== null) this.timers.clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }
  send(msg) {
    if (this.ws?.isOpen()) this.ws.send(JSON.stringify(msg));
  }
  open() {
    let sock = null;
    const on = {
      open: () => {
        if (!sock || this.ws !== sock) return;
        const { token, pairCode } = this.settings;
        const hello = token ? { type: "hello", proto: ASSIST_PROTOCOL, ext: this.opts.version, token, pairCode } : { type: "hello", proto: ASSIST_PROTOCOL, ext: this.opts.version, pairCode };
        sock.send(JSON.stringify(hello));
        this.clearPing();
        this.ping = this.timers.setInterval(() => this.send({ type: "ping" }), this.opts.pingMs ?? PING_MS);
      },
      message: (data) => {
        if (sock && this.ws === sock) this.onCompanion(sock, data);
      },
      close: (code) => {
        if (!sock || this.ws !== sock) return;
        this.onClose(code);
      }
    };
    try {
      sock = this.opts.openSocket(`ws://127.0.0.1:${this.settings.port}/ext`, on);
    } catch {
      this.ws = null;
      this.retryLater();
      return;
    }
    this.ws = sock;
  }
  onClose(code) {
    this.ws = null;
    this.clearPing();
    this.companionVersion = null;
    this.link = "disconnected";
    if (closeAction(code) === "park") {
      const takenBack = this.takeoverAt !== null && this.now() - this.takeoverAt < (this.opts.takenBackMs ?? TAKEN_BACK_MS);
      this.park(0);
      this.takenBack = takenBack;
    } else {
      this.retryLater();
    }
    this.changed();
  }
  /** check (/health, then connect) after the backoff */
  retryLater() {
    if (!this.wanted || this.stopped) return;
    this.retryTimer = this.timers.setTimeout(() => {
      this.retryTimer = null;
      this.probeNow();
    }, (this.opts.backoffMs ?? backoffMs)(this.attempt++));
  }
  /** another install holds the link: leave it (see the header); the first probe after firstProbeMs (0: at once) */
  park(firstProbeMs) {
    this.parked = true;
    this.takenBack = false;
    this.attempt = 0;
    this.clearRetry();
    for (const tabId of this.tabs.keys()) this.tabs.set(tabId, new TabIntent());
    void this.opts.session.set({ parked: true });
    if (!this.wanted || this.stopped) return;
    if (firstProbeMs <= 0) this.probeNow();
    else this.probeTimer = this.timers.setTimeout(() => this.probeNow(), firstProbeMs);
  }
  unpark() {
    this.parked = false;
    this.takenBack = false;
    this.stopProbe();
    void this.opts.session.remove(["parked"]);
  }
  stopProbe() {
    if (this.probeTimer !== null) this.timers.clearTimeout(this.probeTimer);
    this.probeTimer = null;
    this.probe?.stop();
    this.probe = null;
  }
  /** ask /health who holds the link — the check before a connect (not parked) or a parked probe; onProbe acts on it */
  probeNow() {
    this.probeTimer = null;
    if (!this.wanted || this.probe || this.ws || this.stopped) return;
    const abort = new AbortController();
    const timeout = this.timers.setTimeout(() => abort.abort(), this.opts.probeTimeoutMs ?? PROBE_TIMEOUT_MS);
    const probe = {
      stop: () => {
        this.timers.clearTimeout(timeout);
        abort.abort();
      }
    };
    this.probe = probe;
    const done = (holder) => {
      this.timers.clearTimeout(timeout);
      if (this.probe !== probe) return;
      this.probe = null;
      if (!this.wanted || this.stopped) return;
      this.onProbe(holder);
    };
    let request;
    try {
      request = this.opts.fetch(`http://127.0.0.1:${this.settings.port}/health`, { signal: abort.signal });
    } catch {
      request = Promise.reject(new Error("fetch failed"));
    }
    request.then((res) => res.ok ? res.json() : null).then(linkHolder, () => null).then(done);
  }
  /** the /health answer (see the header): taken → park / stay parked; free → connect; no moe-mcp → retry (un-parked) */
  onProbe(holder) {
    if (holder === "taken") {
      if (this.parked) {
        this.probeTimer = this.timers.setTimeout(() => this.probeNow(), this.opts.probeMs ?? PROBE_MS);
        return;
      }
      this.park(this.opts.probeSoonMs ?? PROBE_SOON_MS);
    } else {
      if (this.parked) this.unpark();
      if (holder === "free") this.open();
      else this.retryLater();
    }
    this.changed();
  }
  onCompanion(sock, data) {
    const msg = companionMessage(data);
    if (!msg) return;
    switch (msg.type) {
      case "welcome":
        if (msg.proto !== ASSIST_PROTOCOL) {
          this.problem = `moe-mcp ${msg.companion} \u7684\u534F\u8BAE\u7248\u672C\uFF08${msg.proto}\uFF09\u4E0E\u63D2\u4EF6\uFF08${ASSIST_PROTOCOL}\uFF09\u4E0D\u4E00\u81F4\uFF1A\u8BF7\u628A\u4E24\u8005\u90FD\u66F4\u65B0\u5230\u6700\u65B0\u7248\u3002`;
          sock.close(1e3);
          this.changed();
          return;
        }
        this.attempt = 0;
        this.problem = null;
        this.companionVersion = msg.companion;
        this.link = msg.paired ? "connected" : "unpaired";
        this.changed();
        return;
      case "paired":
        this.settings.token = msg.token;
        void this.opts.local.set({ token: msg.token });
        void this.renewPairCode().then(() => this.changed());
        this.link = "connected";
        this.changed();
        return;
      case "toPage":
        this.opts.onToPage?.(msg.tabId, msg.msg);
        return;
      case "pong":
        return;
    }
  }
};

// extension/src/worker.ts
var VERSION = chrome.runtime.getManifest().version;
var TITLE = chrome.runtime.getManifest().name;
var PARKED_BADGE = "\u8BA9";
var PARKED_BADGE_COLOR = "#a8701a";
var PARKED_TITLE = "\u767E\u6A21\u5927\u6218 \xB7 AI \u8F85\u52A9\uFF1A\u5DF2\u8BA9\u7ED9\u53E6\u4E00\u4E2A Chrome \u7528\u6237\uFF0C\u70B9\u5F00\u53EF\u300C\u6539\u7528\u8FD9\u91CC\u300D";
var tabs = /* @__PURE__ */ new Map();
var popups = /* @__PURE__ */ new Set();
var lastExtJson = "";
var badgeParked = null;
var store = (area) => ({
  get: (keys) => area.get(keys),
  set: (items) => area.set(items),
  remove: (keys) => area.remove(keys)
});
function openSocket(url, on) {
  const ws = new WebSocket(url);
  ws.onopen = () => on.open();
  ws.onmessage = (event) => on.message(event.data);
  ws.onclose = (event) => on.close(event.code);
  return { send: (data) => ws.send(data), close: (code) => ws.close(code), isOpen: () => ws.readyState === WebSocket.OPEN };
}
var link = new LinkController({
  version: VERSION,
  local: store(chrome.storage.local),
  session: store(chrome.storage.session),
  openSocket,
  fetch: (url, init) => fetch(url, { ...init, cache: "no-store" }),
  onChange: update,
  onToPage: (tabId, msg) => {
    const port = tabs.get(tabId);
    if (port) post(port, { type: "toPage", msg });
  }
});
function post(port, msg) {
  try {
    port.postMessage(msg);
  } catch {
  }
}
function update() {
  const ext = link.ext();
  const json = JSON.stringify(ext);
  if (json !== lastExtJson) {
    lastExtJson = json;
    for (const port of tabs.values()) post(port, { type: "ext", ext });
  }
  for (const port of popups) post(port, { type: "info", info: link.popupInfo() });
  syncBadge();
}
function syncBadge() {
  const parked = link.state === "parked";
  if (parked === badgeParked) return;
  badgeParked = parked;
  const quiet = (p) => void p.catch(() => {
  });
  if (parked) quiet(chrome.action.setBadgeBackgroundColor({ color: PARKED_BADGE_COLOR }));
  quiet(chrome.action.setBadgeText({ text: parked ? PARKED_BADGE : "" }));
  quiet(chrome.action.setTitle({ title: parked ? PARKED_TITLE : TITLE }));
}
void link.ready.then(syncBadge);
var sync = () => link.setWanted(tabs.size > 0 || popups.size > 0);
chrome.runtime.onConnect.addListener((port) => {
  if (port.name === TAB_PORT) {
    const tabId = port.sender?.tab?.id;
    if (tabId === void 0 || port.sender?.frameId !== 0) {
      port.disconnect();
      return;
    }
    tabs.set(tabId, port);
    link.tabOpened(tabId);
    port.onMessage.addListener((msg) => {
      if (msg.type === "page") link.fromPage(tabId, msg.msg);
      else if (msg.type === "intent") void link.takeover();
    });
    port.onDisconnect.addListener(() => {
      if (tabs.get(tabId) !== port) return;
      tabs.delete(tabId);
      link.tabGone(tabId);
      void sync();
    });
    void link.ready.then(() => post(port, { type: "ext", ext: link.ext() }));
  } else if (port.name === POPUP_PORT) {
    popups.add(port);
    port.onMessage.addListener((msg) => void link.popup(msg));
    port.onDisconnect.addListener(() => {
      popups.delete(port);
      void sync();
    });
    void link.ready.then(() => post(port, { type: "info", info: link.popupInfo() }));
  } else {
    port.disconnect();
    return;
  }
  void sync();
});
