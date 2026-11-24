/**
 * 最小自检：不依赖框架，直接断言核心逻辑。
 * 运行：node --experimental-strip-types scripts/self-check.mts
 */
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { DEFAULT_SKIN, isSkin, SKIN_BOOT, SKIN_STORAGE_KEY } from "../src/lib/skins.ts";
import { createToken, hashPassword, MAX_PASSWORD_LENGTH, verifyPassword, verifyToken } from "../src/lib/auth.ts";
import { createLoginGuard, resolveClientIp } from "../src/lib/loginGuard.ts";
import { detectImageType } from "../src/lib/imageMagic.ts";
import { openBody, sealBody } from "../src/lib/secret.ts";
import { dateParts, readingMinutes } from "../src/lib/format.ts";
import { plainExcerpt, renderMarkdown, renderPost, stripLeadingTitle } from "../src/lib/markdown.ts";

process.env.AUTH_SECRET = "self-check-secret-value";

// Markdown：代码高亮 + HTML 保留
const html = renderMarkdown("# 标题\n\n```js\nconst a = 1;\n```\n\n<div>raw</div>");
assert.match(html, /<h2 id="标题">/);
assert.match(html, /hljs/);
assert.match(html, /<div>raw<\/div>/);

// 正文首行同名 H1 去重；标题不同则保留
assert.equal(stripLeadingTitle("# WPF笔记\n正文", "WPF笔记"), "正文");
assert.equal(stripLeadingTitle("# 布局\n正文", "WPF笔记"), "# 布局\n正文");

// 标题降级 + 锚点：正文 h1 降成 h2，重复标题自动加序号，h4/h5 不进目录
const rendered = renderPost("# 布局\n\n## Grid\n\n# 布局\n\n### 细节", "无关");
assert.deepEqual(
  rendered.headings.map((h) => `${h.level}:${h.id}`),
  ["2:布局", "3:grid", "2:布局-2"],
);
assert.match(rendered.html, /<h2 id="布局">/);
assert.match(rendered.html, /class="heading-anchor"/);
assert.match(rendered.html, /<h4>细节<\/h4>/);

// 摘要：去掉标记，截断加省略号
assert.equal(plainExcerpt("## 标题\n\n![x](/a.png) 正文内容"), "标题 正文内容");
assert.ok(plainExcerpt("字".repeat(300)).endsWith("…"));

// 日期：固定东八区，permalink 不会因服务器时区漂移
assert.deepEqual(dateParts("2026-03-10T00:00:00.000Z"), { year: "2026", month: "03", day: "10" });
assert.equal(readingMinutes("中文".repeat(400)), 2);

// 密码哈希（异步 scrypt）：正确密码通过，错误/超长/畸形哈希拒绝
const stored = hashPassword("correct horse");
assert.equal(await verifyPassword("correct horse", stored), true);
assert.equal(await verifyPassword("wrong horse", stored), false);
assert.equal(await verifyPassword("x".repeat(MAX_PASSWORD_LENGTH + 1), stored), false);
assert.equal(await verifyPassword("correct horse", "scrypt:16384:zz:00"), false);
assert.equal(await verifyPassword("correct horse", "scrypt:1000:" + stored.split(":").slice(2).join(":")), false);

// 登录防爆破限流与并发闸门
const mockHeaders = (map: Record<string, string>) => ({ get: (k: string) => map[k.toLowerCase()] ?? null });
assert.equal(resolveClientIp(mockHeaders({ "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "1.1.1.1" }), true), "203.0.113.9");
assert.equal(resolveClientIp(mockHeaders({ "x-forwarded-for": "198.51.100.7, 10.0.0.1" }), true), "unknown");
assert.equal(resolveClientIp(mockHeaders({ "x-forwarded-for": "198.51.100.7, 10.0.0.1" }), false), "198.51.100.7");

const guard = createLoginGuard({ windowMs: 1000, lockMs: 2000, maxFailures: 3, maxConcurrent: 2, maxBuckets: 4 });
const c1 = guard.acquire("10.0.0.1", 100);
const c2 = guard.acquire("10.0.0.2", 100);
const c3 = guard.acquire("10.0.0.3", 100);
assert.equal(c1.ok, true);
assert.equal(c2.ok, true);
assert.deepEqual(c3, { ok: false, reason: "busy" });
if (c1.ok) { c1.release(false, 110); c1.release(false, 110); } // 幂等释放守卫
if (c2.ok) c2.release(true, 110);
assert.equal(guard.activeCount(), 0);

for (const ts of [120, 130]) {
  const t = guard.acquire("10.0.0.1", ts);
  assert.equal(t.ok, true);
  if (t.ok) t.release(false, ts);
}
const locked = guard.acquire("10.0.0.1", 500);
assert.equal(locked.ok, false);
if (!locked.ok) assert.equal(locked.reason, "rate");
const unlocked = guard.acquire("10.0.0.1", 2200);
assert.equal(unlocked.ok, true);
if (unlocked.ok) unlocked.release(true, 2200);

for (let i = 0; i < 10; i++) {
  const t = guard.acquire(`192.0.2.${i}`, 3000 + i);
  if (t.ok) t.release(false, 3000 + i);
}
assert.ok(guard.size() <= 4, "限流桶数量必须受上限约束");

// 图片文件头二进制魔数校验（拦截 SVG 与伪装载荷）
assert.deepEqual(detectImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])), { ext: "png", mime: "image/png" });
assert.deepEqual(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), { ext: "jpg", mime: "image/jpeg" });
assert.deepEqual(detectImageType(Buffer.from("GIF89a\x01\x00")), { ext: "gif", mime: "image/gif" });
assert.deepEqual(detectImageType(Buffer.from("RIFF\x24\x00\x00\x00WEBPVP8 ")), { ext: "webp", mime: "image/webp" });
assert.deepEqual(detectImageType(new Uint8Array([0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66, 0, 0, 0, 0])), { ext: "avif", mime: "image/avif" });
assert.equal(detectImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')), null);
assert.equal(detectImageType(Buffer.from("<!DOCTYPE html><html></html>")), null);
assert.equal(detectImageType(new Uint8Array([])), null);

// 会话 token：有效、过期、篡改
const token = createToken(60_000);
assert.equal(verifyToken(token), true);
assert.equal(verifyToken(createToken(-1000)), false);
assert.equal(verifyToken(token.slice(0, -2) + "aa"), false);

// 私有笔记：单密码方案，服务端密钥往返；密文被改动返回 null
const secret = sealBody("抢票脚本正文");
assert.equal(openBody(secret), "抢票脚本正文");
assert.equal(openBody({ ...secret, ct: secret.ct.slice(0, -4) + "AAAA" }), null);
assert.deepEqual(Object.keys(secret).sort(), ["ct", "iv", "tag"]);

import { existsSync, readFileSync } from "node:fs";

// 基础资产与 SEO 守卫
assert.ok(existsSync("public/favicon.ico"), "public/favicon.ico 必须存在");

const robotsSource = readFileSync("src/app/robots.ts", "utf8");
assert.match(robotsSource, /disallow:\s*\["/);
assert.match(robotsSource, /\/admin\//);
assert.match(robotsSource, /\/api\//);
assert.match(robotsSource, /sitemap:\s*`\$\{SITE_URL\}\/sitemap\.xml`/);

const layoutSource = readFileSync("src/app/layout.tsx", "utf8");
assert.match(layoutSource, /icons:\s*\{/);
assert.match(layoutSource, /kyou-social-card\.png/);
const shareImage = readFileSync("public/img/kyou-social-card.png");
assert.deepEqual([shareImage.readUInt32BE(16), shareImage.readUInt32BE(20)], [1200, 630]);
assert.ok(shareImage.length < 200_000, "分享图应小于 200 KB");
assert.match(layoutSource, /summary_large_image/);

// 404 兜底页守卫
const notFoundSource = readFileSync("src/app/not-found.tsx", "utf8");
assert.match(notFoundSource, /href="\/"/);
assert.match(notFoundSource, /href="\/blog"/);
assert.doesNotMatch(notFoundSource, /文章/);
assert.match(notFoundSource, /笔记/);

// 平台自适应快捷键提示守卫
const headerSource = readFileSync("src/components/SiteHeader.tsx", "utf8");
assert.match(headerSource, /⌘/);
assert.match(headerSource, /Ctrl/);

// 移动端手势与节能调度守卫
const heroCss = readFileSync("src/components/home-hero.module.css", "utf8");
assert.match(heroCss, /touch-action:\s*pan-y/);

const kgraphFile = readFileSync("src/components/KnowledgeGraph.tsx", "utf8");
assert.match(kgraphFile, /new IntersectionObserver/);
assert.match(kgraphFile, /observer\.disconnect/);

// Existing readers keep their choice; an invalid preference must not select a template.
assert.equal(DEFAULT_SKIN, "ink");
assert.equal(isSkin("__proto__"), false);
const editorialCss = readFileSync("public/skins/editorial.css", "utf8");
const obsidianCss = readFileSync("public/skins/obsidian.css", "utf8");
assert.match(editorialCss, /html\[data-skin="gold"\]/);
assert.match(obsidianCss, /--bg: #08090c/);
assert.match(obsidianCss, /Theme: GitHub Dark/);
assert.match(headerSource, /className="skin-toggle"/);
assert.match(layoutSource, /SKIN_BOOT/);
assert.match(layoutSource, /skinStylesheet\(ink\)/);
assert.match(readFileSync("src/lib/skinCss.ts", "utf8"), /obsidian\.css\?v=/);
assert.match(readFileSync("src/lib/skinPreference.ts", "utf8"), /cookies\(\)/);
assert.match(kgraphFile, /attributeFilter: \["data-skin"\]/);
const legacyGraph = readFileSync("src/components/obsidian/KnowledgeGraph.tsx", "utf8");
assert.match(legacyGraph, /KNOWLEDGE MATRIX/);
assert.match(legacyGraph, /observer\.disconnect/);
for (const [stored, cookie, expectedReloads] of [
  ["paper", "", 1], ["gold", "", 1], ["ink", "", 0], ["invalid", "", 0], ["gold", "kyou-skin=paper", 0],
] as const) {
  const document = { cookie: String(cookie), documentElement: { dataset: { skin: DEFAULT_SKIN } } };
  let reloads = 0;
  runInNewContext(SKIN_BOOT, { document, localStorage: { getItem: () => stored }, location: { reload: () => reloads++ } });
  assert.equal(reloads, expectedReloads);
  if (cookie || !isSkin(stored)) assert.equal(document.cookie, cookie);
  else assert.equal(document.cookie.split("; ")[0], `${SKIN_STORAGE_KEY}=${stored}`);
}

// 数据库连接层握手优化守卫
const dbSource = readFileSync("src/lib/db.ts", "utf8");
assert.match(dbSource, /sslVerified/);
assert.match(dbSource, /if\s*\(sslVerified\s*&&\s*state\.pgPool\)/);

// 领域术语守卫：防止 UI 出现 GLOSSARY.md 禁用的「文章」「分类」同义词漂移
const tocSource = readFileSync("src/components/TableOfContents.tsx", "utf8");
assert.doesNotMatch(tocSource, /aria-label="文章目录"/);
assert.match(tocSource, /aria-label="笔记目录"/);

const kgraphSource = readFileSync("src/components/KnowledgeGraph.tsx", "utf8");
assert.doesNotMatch(kgraphSource, /查看分类/);
assert.match(kgraphSource, /查看标签/);

// 安全底座与专业交互增强守卫
const uploadRouteSource = readFileSync("src/app/api/admin/upload/route.ts", "utf8");
assert.match(uploadRouteSource, /detectImageType/);
assert.doesNotMatch(uploadRouteSource, /file\.name\.split/);

const uploadsServeSource = readFileSync("src/app/uploads/[...path]/route.ts", "utf8");
assert.match(uploadsServeSource, /nosniff/);
assert.match(uploadsServeSource, /sandbox/);

const actionsSource = readFileSync("src/app/admin/actions.ts", "utf8");
assert.match(actionsSource, /loginGuard\.acquire/);
assert.match(actionsSource, /text\(formData,\s*"confirm"\)\s*===\s*"yes"/);

const editorSource = readFileSync("src/components/PostEditor.tsx", "utf8");
assert.match(editorSource, /confirmDelete/);
assert.match(editorSource, /beforeunload/);
assert.match(editorSource, /requestSubmit/);

assert.match(headerSource, /startViewTransition/);
assert.match(readFileSync("src/components/obsidian/SpotlightEffect.tsx", "utf8"), /\[data-spotlight\]/);
assert.match(tocSource, /toc__rail/);
assert.match(readFileSync("src/components/ReadingTools.tsx", "utf8"), /to-top__ring/);
assert.match(readFileSync("src/app/blog/[...slug]/page.tsx", "utf8"), /ImageLightbox/);
assert.match(readFileSync("src/components/SwarmLauncher.tsx", "utf8"), /import\("@\/lib\/blueprintSwarm"\)/);
assert.match(readFileSync("src/lib/blueprintSwarm.ts", "utf8"), /attachShadow/);

console.log("self-check: 全部通过");
