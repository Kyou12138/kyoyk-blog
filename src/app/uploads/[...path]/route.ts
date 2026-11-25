import fs from "node:fs/promises";
import path from "node:path";

const DATA_DIR = process.env.DATA_DIR ?? path.join(process.cwd(), "data");

const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  avif: "image/avif",
};

export async function GET(_request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await context.params;
  const name = segments.join("/");

  // 只允许 <64位hex>.<扩展名>，杜绝路径穿越。
  const match = /^([a-f0-9]{64})\.([a-z0-9]{2,5})$/i.exec(name);
  const ext = match?.[2].toLowerCase();
  const mime = ext ? MIME[ext] : undefined;
  if (!match || !mime) {
    return new Response("Not found", { status: 404 });
  }

  try {
    const file = await fs.readFile(path.join(DATA_DIR, "uploads", name));
    const headers: Record<string, string> = {
      "content-type": mime,
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    };
    if (ext === "svg") {
      headers["content-security-policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
    }
    return new Response(new Uint8Array(file), { headers });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
