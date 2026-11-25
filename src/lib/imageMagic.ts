export type DetectedImage = {
  ext: "png" | "jpg" | "gif" | "webp" | "avif";
  mime: string;
};

const ascii = (bytes: Uint8Array, offset: number, length: number): string => {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
};

/**
 * 仅依据文件头二进制魔数判定光栅图片格式，不信任客户端上报的 MIME 与文件名后缀。
 * 拒绝 SVG、HTML 及多态伪装载荷，阻断同源存储型脚本执行风险。
 */
export const detectImageType = (bytes: Uint8Array): DetectedImage | null => {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }

  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }

  if (bytes.length >= 6) {
    const sig = ascii(bytes, 0, 6);
    if (sig === "GIF87a" || sig === "GIF89a") {
      return { ext: "gif", mime: "image/gif" };
    }
  }

  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    return { ext: "webp", mime: "image/webp" };
  }

  if (bytes.length >= 12 && ascii(bytes, 4, 4) === "ftyp") {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const boxSize = view.getUint32(0, false);
    const limit = Math.min(bytes.length, boxSize >= 12 ? boxSize : 32, 64);
    const major = ascii(bytes, 8, 4);
    if (major === "avif" || major === "avis") {
      return { ext: "avif", mime: "image/avif" };
    }
    for (let pos = 16; pos + 4 <= limit; pos += 4) {
      const brand = ascii(bytes, pos, 4);
      if (brand === "avif" || brand === "avis") {
        return { ext: "avif", mime: "image/avif" };
      }
    }
  }

  return null;
};
