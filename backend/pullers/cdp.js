const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = process.platform === "darwin"
    ? [
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
      ]
    : process.platform === "win32"
      ? [
          path.join(process.env.PROGRAMFILES || "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
          path.join(process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"),
        ]
      : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  const executable = candidates.find((candidate) => fs.existsSync(candidate));
  if (!executable) {
    throw new Error("Google Chrome or Chromium was not found. Install Chrome or set CHROME_PATH to its executable.");
  }
  return executable;
}

class CdpConnection {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Map();
    socket.addEventListener("message", (event) => this.onMessage(event.data));
    socket.addEventListener("close", () => {
      for (const { reject } of this.pending.values()) reject(new Error("Chrome DevTools connection closed."));
      this.pending.clear();
    });
  }

  onMessage(raw) {
    const message = JSON.parse(raw);
    if (message.id !== undefined) {
      const request = this.pending.get(message.id);
      if (!request) return;
      this.pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error.message));
      else request.resolve(message.result || {});
      return;
    }
    const key = `${message.sessionId || ""}:${message.method}`;
    for (const listener of this.listeners.get(key) || []) listener(message.params || {});
  }

  send(method, params = {}, sessionId) {
    if (this.socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error("Chrome DevTools connection is not open."));
    }
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }

  on(method, sessionId, listener) {
    const key = `${sessionId || ""}:${method}`;
    const listeners = this.listeners.get(key) || new Set();
    listeners.add(listener);
    this.listeners.set(key, listeners);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.listeners.delete(key);
    };
  }

  close() {
    this.socket.close();
  }
}

async function connectToChrome(wsUrl) {
  if (typeof WebSocket !== "function") {
    throw new Error("This Node.js version does not provide WebSocket. Use Node.js 22 or newer.");
  }
  const socket = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Timed out connecting to Chrome.")), 10_000);
    socket.addEventListener("open", () => {
      clearTimeout(timeout);
      resolve();
    }, { once: true });
    socket.addEventListener("error", () => {
      clearTimeout(timeout);
      reject(new Error("Could not connect to Chrome DevTools."));
    }, { once: true });
  });
  return new CdpConnection(socket);
}

async function launchChrome() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "duely-pullers-"));
  const child = spawn(findChrome(), [
    "--no-first-run",
    "--no-default-browser-check",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  let spawnError;
  child.once("error", (error) => { spawnError = error; });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-4000); });

  try {
    const activePortFile = path.join(userDataDir, "DevToolsActivePort");
    const deadline = Date.now() + 20_000;
    let browserWsUrl;
    while (Date.now() < deadline) {
      if (spawnError) throw new Error(`Could not launch Chrome: ${spawnError.message}`);
      if (child.exitCode !== null) {
        throw new Error(`Chrome exited before starting.${stderr ? ` ${stderr.trim()}` : ""}`);
      }
      try {
        const [port] = (await fs.promises.readFile(activePortFile, "utf8")).trim().split(/\r?\n/);
        const response = await fetch(`http://127.0.0.1:${port}/json/version`);
        if (response.ok) browserWsUrl = (await response.json()).webSocketDebuggerUrl;
        if (browserWsUrl) break;
      } catch {
        // Chrome has not written its DevTools endpoint yet.
      }
      await delay(100);
    }
    if (!browserWsUrl) throw new Error("Timed out waiting for Chrome to start its DevTools endpoint.");
    const cdp = await connectToChrome(browserWsUrl);
    const { targetInfos } = await cdp.send("Target.getTargets");
    const initialTargetId = targetInfos.find((target) => target.type === "page" && target.url === "about:blank")?.targetId;
    return { cdp, child, userDataDir, initialTargetId };
  } catch (error) {
    child.kill();
    await fs.promises.rm(userDataDir, { recursive: true, force: true });
    throw error;
  }
}

class CdpPage {
  constructor(cdp, targetId, sessionId) {
    this.cdp = cdp;
    this.targetId = targetId;
    this.sessionId = sessionId;
    this.frameId = null;
    this.loaded = false;
    this.responses = [];
    this.cdp.on("Page.loadEventFired", this.sessionId, () => { this.loaded = true; });
    this.cdp.on("Network.responseReceived", this.sessionId, (event) => {
      if (event.type === "Document" && event.frameId === this.frameId) {
        this.responses.push({ ...event.response, requestId: event.requestId });
      }
    });
  }

  async initialize() {
    await this.cdp.send("Page.enable", {}, this.sessionId);
    await this.cdp.send("Network.enable", {}, this.sessionId);
    await this.cdp.send("Runtime.enable", {}, this.sessionId);
    const { frameTree } = await this.cdp.send("Page.getFrameTree", {}, this.sessionId);
    this.frameId = frameTree.frame.id;
  }

  async goto(url, { waitUntil = "load" } = {}) {
    this.loaded = false;
    this.responses = [];
    const eventName = waitUntil === "domcontentloaded" ? "Page.domContentEventFired" : "Page.loadEventFired";
    let removeListener;
    const loaded = new Promise((resolve) => {
      removeListener = this.cdp.on(eventName, this.sessionId, resolve);
    });
    const navigation = await this.cdp.send("Page.navigate", { url }, this.sessionId);
    if (navigation.errorText) {
      removeListener();
      throw new Error(navigation.errorText);
    }
    this.frameId = navigation.frameId || this.frameId;
    try {
      await Promise.race([
        loaded,
        delay(30_000).then(() => { throw new Error(`Timed out loading ${url}`); }),
      ]);
    } finally {
      removeListener();
    }
    const response = this.responses.at(-1);
    return response ? new CdpResponse(this.cdp, this.sessionId, response) : null;
  }

  async waitForLoadState(state, { timeout = 30_000 } = {}) {
    if (state === "networkidle") {
      await delay(500);
      return;
    }
    if (state === "domcontentloaded" || (state === "load" && this.loaded)) return;
    await new Promise((resolve, reject) => {
      let removeListener;
      const timer = setTimeout(() => {
        removeListener();
        reject(new Error(`Timed out waiting for page ${state}.`));
      }, timeout);
      removeListener = this.cdp.on("Page.loadEventFired", this.sessionId, () => {
        clearTimeout(timer);
        removeListener();
        this.loaded = true;
        resolve();
      });
    });
  }

  async evaluate(fn, ...args) {
    const expression = `(${fn.toString()})(...${JSON.stringify(args)})`;
    return this.evaluateExpression(expression);
  }

  async evaluateExpression(expression) {
    const result = await this.cdp.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    }, this.sessionId);
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    }
    return result.result.value;
  }

  async $$eval(selector, fn, ...args) {
    const expression = `(() => {
      const callback = (${fn.toString()});
      return callback(Array.from(document.querySelectorAll(${JSON.stringify(selector)})), ...${JSON.stringify(args)});
    })()`;
    return this.evaluateExpression(expression);
  }

  content() {
    return this.evaluate(() => document.documentElement.outerHTML);
  }

  async close() {
    await this.cdp.send("Target.closeTarget", { targetId: this.targetId });
  }
}

class CdpResponse {
  constructor(cdp, sessionId, response) {
    this.cdp = cdp;
    this.sessionId = sessionId;
    this.response = response;
    this.requestId = response.requestId;
  }

  status() { return this.response.status; }
  ok() { return this.status() >= 200 && this.status() < 300; }
  url() { return this.response.url; }

  headers() {
    return Object.fromEntries(
      Object.entries(this.response.headers || {}).map(([key, value]) => [key.toLowerCase(), String(value)]),
    );
  }

  async cacheBody() {
    if (this.body !== undefined) return;
    const result = await this.cdp.send("Network.getResponseBody", { requestId: this.requestId }, this.sessionId);
    this.body = result.base64Encoded ? Buffer.from(result.body, "base64").toString("utf8") : result.body;
  }

  async text() {
    await this.cacheBody();
    return this.body;
  }

  async json() {
    return JSON.parse(await this.text());
  }
}

class CdpContext {
  constructor(cdp, initialTargetId = null) {
    this.cdp = cdp;
    this.initialTargetId = initialTargetId;
    this.request = {
      get: async (url, options = {}) => {
        const page = await this.newPage();
        try {
          const targetUrl = new URL(url);
          for (const [key, value] of Object.entries(options.params || {})) {
            targetUrl.searchParams.set(key, String(value));
          }
          const response = await page.goto(targetUrl.toString(), { waitUntil: "load" });
          if (!response) throw new Error(`No HTTP response received for ${url}`);
          await response.cacheBody();
          return response;
        } finally {
          await page.close();
        }
      },
    };
  }

  async initialPage() {
    if (!this.initialTargetId) return this.newPage();
    const targetId = this.initialTargetId;
    this.initialTargetId = null;
    return this.attachPage(targetId);
  }

  async newPage() {
    const { targetId } = await this.cdp.send("Target.createTarget", { url: "about:blank" });
    return this.attachPage(targetId);
  }

  async attachPage(targetId) {
    const { sessionId } = await this.cdp.send("Target.attachToTarget", { targetId, flatten: true });
    const page = new CdpPage(this.cdp, targetId, sessionId);
    await page.initialize();
    return page;
  }
}

class CdpBrowser {
  constructor(cdp, child, userDataDir) {
    this.cdp = cdp;
    this.child = child;
    this.userDataDir = userDataDir;
    this.closed = false;
  }

  newContext() {
    return new CdpContext(this.cdp);
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    this.cdp.close();
    if (this.child.exitCode === null) {
      this.child.kill();
      await Promise.race([
        new Promise((resolve) => this.child.once("exit", resolve)),
        delay(3000),
      ]);
    }
    await fs.promises.rm(this.userDataDir, { recursive: true, force: true });
  }
}

async function openBrowser() {
  if (typeof WebSocket !== "function") {
    throw new Error("This Node.js version does not provide WebSocket. Use Node.js 22 or newer.");
  }
  const { cdp, child, userDataDir, initialTargetId } = await launchChrome();
  return {
    browser: new CdpBrowser(cdp, child, userDataDir),
    ctx: new CdpContext(cdp, initialTargetId),
  };
}

module.exports = { openBrowser };
