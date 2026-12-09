/**
 * 前端 Caddy 生产配置的目录入口契约（对应 51cf5c0 的回滚项）。
 *
 * 背景：`/games/ai-partner` 是独立的静态 HTML 应用，不是主站 SPA 的一条路由。
 * 只写 `/games/ai-partner/*` 时，带尾斜线的请求会命中目录分支返回 404；
 * 而如果改成回退到 `/index.html`，缺失的 JS 会拿到主站 HTML 并返回 200，
 * 浏览器会把 HTML 当模块脚本解析，报 MIME 错误。
 *
 * 这里只做**静态源码合同**：真实 Caddy HTTP 行为（200/404、cache header、MIME）
 * 需要用同一候选配置起容器验证，不能用手工推导代替。
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const config = readFileSync(new URL("../caddy/Caddyfile.prod", import.meta.url), "utf8");
const block = (name) => config.match(new RegExp(`handle\\s+${name}\\s*\\{([\\s\\S]*?)\\n\\t\\}`))?.[1] ?? "";
const aiPartner = block("@ai_partner");
const staticAssets = block("@static_assets");

test("AI Partner 的裸路径与目录都命中它自己的 index，不回退主站 SPA", () => {
  // 必须同时匹配裸路径与目录通配，否则 `/games/ai-partner/` 会 404
  assert.match(config, /@ai_partner\s+path\s+\/games\/ai-partner\s+\/games\/ai-partner\/\*/);
  assert.ok(aiPartner, "找不到 @ai_partner 的 handle 块");
  assert.match(aiPartner, /try_files\s+\{path\}\s+\{path\}\/index\.html\s+=404/);
  // 关键否定断言：独立入口里不能出现主站根 index.html
  assert.doesNotMatch(aiPartner, /try_files[^\n]*\s\/index\.html/);
  assert.match(aiPartner, /Cache-Control\s+"no-cache"/);
});

test("缺失的 AI Partner 资源保持显式 404，静态资源同样不回退", () => {
  assert.match(aiPartner, /try_files[^\n]*=404/);
  assert.ok(staticAssets, "找不到 @static_assets 的 handle 块");
  assert.match(staticAssets, /try_files\s+\{path\}\s+=404/);
  assert.doesNotMatch(staticAssets, /index\.html/);
});

test("主站 SPA 回退仍然保留，目录路由不被破坏", () => {
  const spa = config.match(/handle\s*\{([\s\S]*?)\n\t\}/)?.[1] ?? "";
  assert.ok(spa, "找不到 SPA 兜底 handle 块");
  assert.match(spa, /try_files\s+\{path\}\s+\{path\}\/index\.html\s+\/index\.html/);
});

test("CSP 仍允许内容运行时所需的 jsdelivr 脚本源与 blob 连接源", () => {
  // KaTeX / highlight.js / Mermaid / Markmap 由 contentRuntimeLoader 动态注入
  assert.match(config, /script-src[^;]*https:\/\/cdn\.jsdelivr\.net/);
  assert.match(config, /connect-src[^;]*blob:/);
  assert.match(config, /Permissions-Policy\s+"camera=\(\), microphone=\(self\), geolocation=\(\)"/);
  // 其他边界保持收紧
  assert.match(config, /frame-ancestors 'none';/);
  assert.match(config, /object-src 'none';/);
  assert.match(config, /base-uri 'self';/);
  assert.match(config, /form-action 'self';/);
});

test("网关生产 Caddyfile 对托管公开课互斥放行 SAMEORIGIN + frame-ancestors 'self' 且使用 defer", () => {
  const gatewayConfig = readFileSync(new URL("../../gateway/Caddyfile", import.meta.url), "utf8");
  const hostedBlock =
    gatewayConfig.match(/header\s+@open_lesson_hosted\s*\{([\s\S]*?)\n\t\}/)?.[1] ?? "";
  const defaultBlock =
    gatewayConfig.match(/header\s+@default_framing\s*\{([\s\S]*?)\n\t\}/)?.[1] ?? "";

  assert.match(gatewayConfig, /@open_lesson_hosted\s+path\s+\/api\/v1\/it\/open-lessons\/hosted\/\*/);
  assert.match(gatewayConfig, /@default_framing\s+not\s+path\s+\/api\/v1\/it\/open-lessons\/hosted\/\*/);
  assert.ok(hostedBlock, "找不到 header @open_lesson_hosted 块");
  assert.ok(defaultBlock, "找不到 header @default_framing 块");

  assert.match(hostedBlock, /\bdefer\b/);
  assert.match(hostedBlock, /X-Frame-Options\s+"SAMEORIGIN"/);
  assert.match(hostedBlock, /frame-ancestors 'self';/);
  assert.match(hostedBlock, /connect-src[^;]*blob:/);

  assert.match(defaultBlock, /\bdefer\b/);
  assert.match(defaultBlock, /X-Frame-Options\s+"DENY"/);
  assert.match(defaultBlock, /frame-ancestors 'none';/);
  assert.match(defaultBlock, /connect-src[^;]*blob:/);
  assert.match(gatewayConfig, /Permissions-Policy\s+"camera=\(\), microphone=\(self\), geolocation=\(\)"/);
});

test("网关生产 Caddyfile 前端反代不重复设置 Cache-Control，由 frontend Caddyfile 单源控制", () => {
  const gatewayConfig = readFileSync(new URL("../../gateway/Caddyfile", import.meta.url), "utf8");
  const frontendProxyBlock =
    gatewayConfig.match(/handle\s*\{([\s\S]*?reverse_proxy frontend:80[\s\S]*?\n\t\})/)?.[1] ?? "";

  assert.ok(frontendProxyBlock, "找不到 frontend:80 兜底反代 handle 块");
  assert.doesNotMatch(frontendProxyBlock, /@static\b|@spa\b/);
  assert.doesNotMatch(frontendProxyBlock, /\bCache-Control\b|\bPragma\b|\bExpires\b/);
});

test("网关与前端生产 Caddyfile 跳过本地探活日志，网关全局与站点日志均脱敏 token 查询参数", () => {
  const gatewayConfig = readFileSync(new URL("../../gateway/Caddyfile", import.meta.url), "utf8");
  const frontendConfig = readFileSync(new URL("../caddy/Caddyfile.prod", import.meta.url), "utf8");

  assert.match(gatewayConfig, /@healthcheck\s*\{[\s\S]*?path \/\s*\}/);
  assert.match(gatewayConfig, /\blog_skip\s+@healthcheck\b/);

  const globalLogBlock = gatewayConfig.match(/log default\s*\{([\s\S]*?)\n\t\}/)?.[1] ?? "";
  const siteLogBlock = gatewayConfig.match(/\n\tlog\s*\{([\s\S]*?)\n\t\}/)?.[1] ?? "";
  assert.ok(globalLogBlock, "找不到 gateway 全局 log default 块");
  assert.ok(siteLogBlock, "找不到 gateway 站点 log 块");
  for (const blockText of [globalLogBlock, siteLogBlock]) {
    assert.match(blockText, /request>uri\s+query\s*\{/);
    assert.match(blockText, /replace\s+token\s+REDACTED/);
    assert.match(blockText, /replace\s+access_token\s+REDACTED/);
    assert.match(blockText, /replace\s+refresh_token\s+REDACTED/);
  }

  assert.match(frontendConfig, /@healthcheck\s*\{[\s\S]*?host localhost[\s\S]*?path \/\s*\}/);
  assert.match(frontendConfig, /\blog_skip\s+@healthcheck\b/);
});

test("静态资源仅对带哈希或版本号目录启用 immutable，无版本固定文件一律走 no-cache", () => {
  assert.match(staticAssets, /header\s+Cache-Control\s+"no-cache"/);
  assert.match(
    staticAssets,
    /@immutable_hashed_assets\s*\{[\s\S]*?path\s+\/assets\/\*\s+\/static\/\*[\s\S]*?not\s+path\s+\/assets\/pdf\.worker\.min\.mjs[\s\S]*?\}/,
  );
  assert.match(
    staticAssets,
    /@immutable_versioned_pyodide\s+path_regexp\s+\^\/pyodide\/\[0-9\]\+\\\.\[0-9\]\+\\\.\[0-9\]\+\(\?:-\[0-9A-Za-z\.-\]\+\)\?\/\.\+\$/,
  );
  const routeBlock = staticAssets.match(/route\s*\{([\s\S]*?)\n\t\t\}/)?.[1] ?? "";
  assert.ok(routeBlock, "找不到 @static_assets 内的 route 块");
  const noCacheIdx = routeBlock.indexOf('header Cache-Control "no-cache"');
  const hashedImmutableIdx = routeBlock.indexOf(
    'header @immutable_hashed_assets Cache-Control "public, max-age=31536000, immutable"',
  );
  const pyodideImmutableIdx = routeBlock.indexOf(
    'header @immutable_versioned_pyodide Cache-Control "public, max-age=31536000, immutable"',
  );
  assert.ok(noCacheIdx >= 0, "route 中必须声明默认 Cache-Control no-cache");
  assert.ok(hashedImmutableIdx > noCacheIdx, "@immutable_hashed_assets 必须在默认 no-cache 之后覆盖");
  assert.ok(pyodideImmutableIdx > noCacheIdx, "@immutable_versioned_pyodide 必须在默认 no-cache 之后覆盖");
});
