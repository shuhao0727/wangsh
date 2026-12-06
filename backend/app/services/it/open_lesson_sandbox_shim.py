"""公开课托管 HTML 的沙箱中转桥接脚本注入器。

托管 HTML 在浏览器中通过 `<iframe sandbox="allow-scripts allow-forms allow-downloads allow-modals">`
（刻意不授予 `allow-same-origin`）以不透明源（opaque origin）运行，从浏览器引擎层阻断恶意课件
读取主站 Cookie / localStorage 凭据或调用管理接口。

为保持既有 .zip 课件无需改写即可继续调用 `/api/v1/it/open-lessons/relay/*` 与本地存储，
仅在托管 HTML 入口内注入极简桥接脚本：
- 若直接顶层打开（`window.parent === window`）则完全不介入；
- 在沙箱内将目标为 `/api/v1/it/open-lessons/relay/*` 的 `fetch` 与 `EventSource`
  通过 `postMessage` 转发给受严格白名单约束的宿主壳页面代理；
- 在不透明源下若 `localStorage` / `sessionStorage` 抛 `SecurityError`，自动回退到页面内存存储。
"""

from __future__ import annotations

import re
from pathlib import Path

from fastapi.responses import FileResponse, Response

# 公开课托管 HTML 会被同源学习壳页面与后台双窗调试台 iframe 嵌入；
# 必须显式返回含 frame-ancestors 'self' 的 CSP，避免生产模式下被 SecurityHeadersMiddleware
# 注入默认的 frame-ancestors 'none' 而拦截同源嵌入。
HOSTED_CONTENT_SECURITY_POLICY = (
    "default-src 'self'; "
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https://cdn.jsdelivr.net https://unpkg.com; "
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com; "
    "font-src 'self' data: https://fonts.gstatic.com; "
    "img-src 'self' data: blob: https:; "
    "media-src 'self' data: blob:; "
    "connect-src 'self' blob: ws: wss:; "
    "worker-src 'self' blob:; "
    "frame-src 'self'; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "frame-ancestors 'self'; "
    "form-action 'self'"
)
HOSTED_FILE_HEADERS = {
    "Cache-Control": "no-store",
    "X-Frame-Options": "SAMEORIGIN",
    "Content-Security-Policy": HOSTED_CONTENT_SECURITY_POLICY,
}

_HEAD_OPEN_RE = re.compile(r"(<head\b[^>]*>)", re.IGNORECASE)

_SANDBOX_RELAY_SHIM = """<script data-ws-open-lesson-bridge="1">
(function () {
  if (window.parent === window) return;
  var CHANNEL = "__ws_open_lesson_relay_bridge_v1__";
  var RELAY_PREFIX = "/api/v1/it/open-lessons/relay/";

  function makeMemoryStorage() {
    var store = Object.create(null);
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function (k, v) { store[String(k)] = String(v); },
      removeItem: function (k) { delete store[String(k)]; },
      clear: function () { store = Object.create(null); },
      key: function (i) { return Object.keys(store)[i] || null; },
      get length() { return Object.keys(store).length; }
    };
  }
  ["localStorage", "sessionStorage"].forEach(function (name) {
    try {
      var probe = window[name];
      void probe.length;
    } catch (_err) {
      try {
        Object.defineProperty(window, name, { configurable: true, value: makeMemoryStorage() });
      } catch (_ignore) {}
    }
  });

  function resolveRelayPath(rawUrl) {
    var str = typeof rawUrl === "string" ? rawUrl : (rawUrl && typeof rawUrl.url === "string" ? rawUrl.url : "");
    if (!str) return null;
    if (str.indexOf(RELAY_PREFIX) === 0) return str;
    try {
      var u = new URL(str, document.baseURI);
      if (u.pathname.indexOf(RELAY_PREFIX) === 0) return u.pathname + u.search;
    } catch (_err) {}
    return null;
  }

  var seq = 0;
  var pendingFetch = Object.create(null);
  var activeSse = Object.create(null);

  window.addEventListener("message", function (evt) {
    if (evt.source !== window.parent) return;
    var msg = evt.data;
    if (!msg || msg.channel !== CHANNEL) return;
    if (msg.kind === "fetch:res" && pendingFetch[msg.id]) {
      var entry = pendingFetch[msg.id];
      delete pendingFetch[msg.id];
      if (msg.error) {
        entry.reject(new TypeError(msg.error));
      } else {
        var status = msg.status || 200;
        var resBody = (status === 204 || status === 205 || status === 304) ? null : (msg.body || "");
        entry.resolve(new Response(resBody, {
          status: status,
          headers: msg.headers || {}
        }));
      }
      return;
    }
    if (msg.kind === "sse:opened" && activeSse[msg.id]) {
      activeSse[msg.id]._emitOpen();
      return;
    }
    if (msg.kind === "sse:message" && activeSse[msg.id]) {
      activeSse[msg.id]._emitMessage(msg.data);
      return;
    }
    if (msg.kind === "sse:error" && activeSse[msg.id]) {
      activeSse[msg.id]._emitError();
    }
  });

  var nativeFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function (input, init) {
    var relayPath = resolveRelayPath(input);
    if (!relayPath) {
      return nativeFetch ? nativeFetch(input, init) : Promise.reject(new TypeError("fetch unavailable"));
    }
    var reqInit = init || {};
    var method = String(reqInit.method || (input && input.method) || "GET").toUpperCase();
    var headers = {};
    if (reqInit.headers) {
      if (typeof Headers !== "undefined" && reqInit.headers instanceof Headers) {
        reqInit.headers.forEach(function (v, k) { headers[k] = v; });
      } else if (Array.isArray(reqInit.headers)) {
        reqInit.headers.forEach(function (pair) { if (pair && pair.length >= 2) headers[pair[0]] = pair[1]; });
      } else {
        Object.keys(reqInit.headers).forEach(function (k) { headers[k] = reqInit.headers[k]; });
      }
    }
    var body = typeof reqInit.body === "string" ? reqInit.body : (reqInit.body != null ? String(reqInit.body) : undefined);
    var id = "f_" + (++seq);
    return new Promise(function (resolve, reject) {
      pendingFetch[id] = { resolve: resolve, reject: reject };
      window.parent.postMessage({ channel: CHANNEL, kind: "fetch", id: id, url: relayPath, method: method, headers: headers, body: body }, "*");
    });
  };

  var NativeEventSource = window.EventSource;
  function BridgedEventSource(url, init) {
    var relayPath = resolveRelayPath(url);
    if (!relayPath && NativeEventSource) {
      return new NativeEventSource(url, init);
    }
    this.url = relayPath || String(url);
    this.readyState = 0;
    this.onmessage = null;
    this.onerror = null;
    this.onopen = null;
    this._listeners = Object.create(null);
    this._id = "s_" + (++seq);
    activeSse[this._id] = this;
    window.parent.postMessage({ channel: CHANNEL, kind: "sse:open", id: this._id, url: this.url }, "*");
  }
  BridgedEventSource.CONNECTING = 0;
  BridgedEventSource.OPEN = 1;
  BridgedEventSource.CLOSED = 2;
  BridgedEventSource.prototype.addEventListener = function (type, fn) {
    if (!this._listeners[type]) this._listeners[type] = [];
    this._listeners[type].push(fn);
  };
  BridgedEventSource.prototype.removeEventListener = function (type, fn) {
    if (!this._listeners[type]) return;
    this._listeners[type] = this._listeners[type].filter(function (f) { return f !== fn; });
  };
  BridgedEventSource.prototype._emitOpen = function () {
    this.readyState = 1;
    var ev = { type: "open" };
    if (typeof this.onopen === "function") this.onopen(ev);
    (this._listeners.open || []).forEach(function (fn) { fn(ev); });
  };
  BridgedEventSource.prototype._emitMessage = function (data) {
    var ev = { type: "message", data: data };
    if (typeof this.onmessage === "function") this.onmessage(ev);
    (this._listeners.message || []).forEach(function (fn) { fn(ev); });
  };
  BridgedEventSource.prototype._emitError = function () {
    var ev = { type: "error" };
    if (typeof this.onerror === "function") this.onerror(ev);
    (this._listeners.error || []).forEach(function (fn) { fn(ev); });
  };
  BridgedEventSource.prototype.close = function () {
    this.readyState = 2;
    delete activeSse[this._id];
    window.parent.postMessage({ channel: CHANNEL, kind: "sse:close", id: this._id }, "*");
  };
  window.addEventListener("pagehide", function () {
    Object.keys(activeSse).forEach(function (id) {
      window.parent.postMessage({ channel: CHANNEL, kind: "sse:close", id: id }, "*");
    });
    activeSse = Object.create(null);
  });
  window.EventSource = BridgedEventSource;
})();
</script>"""


def inject_sandbox_relay_shim(html_bytes: bytes) -> bytes:
    """将公开课沙箱中转桥接脚本安全注入 HTML 文档头部（非破坏性，仅注入一次）。"""
    text = html_bytes.decode("utf-8", errors="replace")
    if 'data-ws-open-lesson-bridge="1"' in text:
        return html_bytes
    if _HEAD_OPEN_RE.search(text):
        injected = _HEAD_OPEN_RE.sub(lambda m: f"{m.group(1)}\n{_SANDBOX_RELAY_SHIM}", text, count=1)
    else:
        injected = f"{_SANDBOX_RELAY_SHIM}\n{text}"
    return injected.encode("utf-8")


def build_hosted_response(
    file_path: Path,
    media_type: str,
    *,
    allow_public_cors: bool,
) -> Response:
    """构建公开课托管文件响应：HTML 自动注入沙箱桥接脚本，非教师公开静态资源放行无凭据 CORS。"""
    headers = dict(HOSTED_FILE_HEADERS)
    if allow_public_cors:
        # 沙箱内（不透明源 Origin: null）加载公开课件自身的 ES Module / JSON 资源需要显式 CORS 放行；
        # 仅用于非教师端公开静态文件，绝不返回 Access-Control-Allow-Credentials。
        headers["Access-Control-Allow-Origin"] = "*"
    if file_path.suffix.lower() in (".html", ".htm"):
        raw = file_path.read_bytes()
        return Response(
            content=inject_sandbox_relay_shim(raw),
            media_type=media_type,
            headers=headers,
        )
    return FileResponse(path=file_path, media_type=media_type, headers=headers)
