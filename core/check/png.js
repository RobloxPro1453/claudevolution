// PNG read, write and ICO packing with the standard library only (node:zlib), enough for app screenshots:
// 8- and 16-bit (16 kept to its high byte) grey, grey+alpha, RGB, RGBA and palette images, all five
// filters, non-interlaced. Output is always { width, height, rgba } with 4 bytes a pixel.
import zlib from "node:zlib";
import { Buffer } from "node:buffer";

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const MAX_PIXELS = 40e6; // bigger than any screen; refuses absurd headers before allocating

export function isPng(buf) { return Buffer.isBuffer(buf) && buf.length > 8 && buf.subarray(0, 8).equals(SIG); }

export function decodePng(input) {
    const buf = Buffer.from(input);
    if (!isPng(buf)) throw new Error("not a PNG (bad signature)");
    let off = 8, ihdr = null, palette = null, trns = null;
    const idat = [];
    while (off + 8 <= buf.length) {
        const len = buf.readUInt32BE(off), type = buf.toString("latin1", off + 4, off + 8);
        const data = buf.subarray(off + 8, off + 8 + len);
        if (data.length < len) throw new Error("PNG cut short");
        if (type === "IHDR") ihdr = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], color: data[9], interlace: data[12] };
        else if (type === "PLTE") palette = data;
        else if (type === "tRNS") trns = data;
        else if (type === "IDAT") idat.push(data);
        else if (type === "IEND") break;
        off += 12 + len;
    }
    if (!ihdr) throw new Error("PNG without IHDR");
    const { width, height, depth, color, interlace } = ihdr;
    if (!width || !height || width * height > MAX_PIXELS) throw new Error(`PNG size not supported (${width}x${height})`);
    if (interlace) throw new Error("interlaced PNG not supported (save without interlacing)");
    const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[color];
    if (!channels || !(depth === 8 || depth === 16 || (color === 3 && depth <= 8) || (color === 0 && depth < 8))) throw new Error(`PNG colour type ${color} / depth ${depth} not supported`);
    const bitsPerPixel = channels * depth, bpp = Math.max(1, bitsPerPixel >> 3), stride = Math.ceil((width * bitsPerPixel) / 8);
    const raw = zlib.inflateSync(Buffer.concat(idat));
    if (raw.length < (stride + 1) * height) throw new Error("PNG data cut short");
    const cur = Buffer.alloc(stride), prev = Buffer.alloc(stride);
    const rgba = new Uint8Array(width * height * 4);
    const sample = (row, i) => {
        if (depth === 16) return row[i * 2];
        if (depth === 8) return row[i];
        const perByte = 8 / depth, b = row[Math.floor(i / perByte)], shift = 8 - depth * (1 + (i % perByte));
        return (b >> shift) & ((1 << depth) - 1);
    };
    for (let y = 0; y < height; y++) {
        const at = y * (stride + 1), filter = raw[at];
        for (let x = 0; x < stride; x++) {
            const r = raw[at + 1 + x], a = x >= bpp ? cur[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
            let v;
            switch (filter) {
                case 0: v = r; break;
                case 1: v = r + a; break;
                case 2: v = r + b; break;
                case 3: v = r + ((a + b) >> 1); break;
                case 4: { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = r + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); break; }
                default: throw new Error(`PNG filter ${filter} unknown`);
            }
            cur[x] = v & 255;
        }
        for (let x = 0; x < width; x++) {
            const o = (y * width + x) * 4;
            if (color === 3) {
                const idx = sample(cur, x);
                rgba[o] = palette ? palette[idx * 3] : 0; rgba[o + 1] = palette ? palette[idx * 3 + 1] : 0; rgba[o + 2] = palette ? palette[idx * 3 + 2] : 0;
                rgba[o + 3] = trns && idx < trns.length ? trns[idx] : 255;
                continue;
            }
            const s = (k) => sample(cur, x * channels + k);
            const scale = depth < 8 ? 255 / ((1 << depth) - 1) : 1;
            if (channels === 1 || channels === 2) { const g = Math.round(s(0) * scale); rgba[o] = rgba[o + 1] = rgba[o + 2] = g; rgba[o + 3] = channels === 2 ? s(1) : 255; }
            else { rgba[o] = s(0); rgba[o + 1] = s(1); rgba[o + 2] = s(2); rgba[o + 3] = channels === 4 ? s(3) : 255; }
        }
        prev.set(cur);
    }
    return { width, height, rgba };
}

const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC_TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0); out.write(type, 4, "latin1"); data.copy(out, 8);
    out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "latin1"), data])), 8 + data.length);
    return out;
}
// RGBA PNG, filter 0 (tests, contact sheets, diff pictures).
export function encodePng({ width, height, rgba }) {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
    const raw = Buffer.alloc((width * 4 + 1) * height);
    for (let y = 0; y < height; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
    return Buffer.concat([SIG, chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

// --- PNG -> ICO packing (H27) -------------------------------------------------
// An .ico is a tiny container (ICONDIR + one 16-byte directory entry per image + the image bytes).
// Since Windows Vista an entry's image may be a whole PNG instead of the old BMP/DIB form, so packing
// needs no pixel re-encode: each entry carries its PNG verbatim (bit count 32, one plane). That is the
// path taken here. Icon sizes are square and within 16..256 (256 is written as the byte 0, per spec).
export const ICON_MIN_SIZE = 16;
export const ICON_MAX_SIZE = 256;

const iconSizeError = (width, height, where) => new Error(`icon size ${width}x${height} outside ${ICON_MIN_SIZE}..${ICON_MAX_SIZE} (${where})`);

// Fully validate one icon PNG (signature, chunks, inflate, filters via decodePng) and return its size.
// A broken PNG fails here with the reason named, never as a silently bad .ico.
export function validateIconPng(input, where = "icon PNG") {
    const buf = Buffer.isBuffer(input) ? input : Buffer.from(input ?? []);
    let img;
    try { img = decodePng(buf); } catch (e) { throw new Error(`broken PNG (${where}): ${e.message}`); }
    if (img.width !== img.height) throw new Error(`icon PNG (${where}) must be square, got ${img.width}x${img.height}`);
    if (img.width < ICON_MIN_SIZE || img.width > ICON_MAX_SIZE) throw iconSizeError(img.width, img.height, where);
    return { width: img.width, height: img.height };
}

function iconEntry(item, index) {
    const where = `icon PNG ${index + 1}`;
    let buf = item;
    if (item && typeof item === "object" && !Buffer.isBuffer(item) && !(item instanceof Uint8Array)) {
        if (item.rgba && Number.isFinite(item.width) && Number.isFinite(item.height)) {
            if (item.width !== item.height) throw new Error(`icon PNG (${where}) must be square, got ${item.width}x${item.height}`);
            if (item.width < ICON_MIN_SIZE || item.width > ICON_MAX_SIZE) throw iconSizeError(item.width, item.height, where);
            buf = encodePng(item);
        } else buf = item.png ?? item.buffer ?? item.data;
    }
    if (buf === undefined || buf === null) throw new Error(`${where}: no PNG bytes given`);
    const png = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
    return { ...validateIconPng(png, where), png };
}

// Pack one or more icon PNGs (Buffers/Uint8Arrays, { png } wrappers, or { width, height, rgba } images)
// into a valid PNG-compressed .ico. Entries are written smallest first; duplicate sizes are an error.
export function pngsToIco(items) {
    if (!Array.isArray(items) || !items.length) throw new Error("PNG->ICO: at least one icon PNG is required");
    const entries = items.map(iconEntry);
    const seen = new Set();
    for (const e of entries) {
        if (seen.has(e.width)) throw new Error(`PNG->ICO: duplicate icon size ${e.width} (each size once)`);
        seen.add(e.width);
    }
    entries.sort((a, b) => a.width - b.width);
    const head = 6 + 16 * entries.length;
    const total = head + entries.reduce((n, e) => n + e.png.length, 0);
    const out = Buffer.alloc(total);
    out.writeUInt16LE(0, 0); out.writeUInt16LE(1, 2); out.writeUInt16LE(entries.length, 4); // ICONDIR: reserved, type icon, count
    let off = head;
    entries.forEach((e, i) => {
        const at = 6 + 16 * i;
        out[at] = e.width === 256 ? 0 : e.width; out[at + 1] = e.height === 256 ? 0 : e.height;
        out[at + 2] = 0; out[at + 3] = 0; // colour count, reserved
        out.writeUInt16LE(1, at + 4); out.writeUInt16LE(32, at + 6); // planes, bit count (PNG entries are 32bpp)
        out.writeUInt32LE(e.png.length, at + 8); out.writeUInt32LE(off, at + 12);
        e.png.copy(out, off); off += e.png.length;
    });
    return out;
}

// Pack a single icon PNG into a one-image .ico.
export function pngToIco(png) { return pngsToIco([png]); }

// Read an .ico back: header checks, then per entry the size (byte 0 means 256), planes/bit count and the
// image bytes (a Buffer slice of the input; `isPng` says whether the entry is PNG-compressed).
export function parseIco(input) {
    const buf = Buffer.isBuffer(input) ? input : Buffer.from(input ?? []);
    if (buf.length < 6) throw new Error("not an ICO (too short for the header)");
    const reserved = buf.readUInt16LE(0), type = buf.readUInt16LE(2), count = buf.readUInt16LE(4);
    if (reserved !== 0) throw new Error(`not an ICO (reserved field is ${reserved}, not 0)`);
    if (type !== 1) throw new Error(`not an ICO (type ${type}, not 1 for an icon)`);
    if (!count) throw new Error("not an ICO (no images)");
    if (buf.length < 6 + 16 * count) throw new Error("ICO cut short (directory does not fit)");
    const entries = [];
    for (let i = 0; i < count; i++) {
        const at = 6 + 16 * i;
        const bytesInRes = buf.readUInt32LE(at + 8), imageOffset = buf.readUInt32LE(at + 12);
        if (!bytesInRes || imageOffset < 6 + 16 * count || imageOffset + bytesInRes > buf.length) throw new Error(`ICO entry ${i + 1} points outside the file`);
        const data = buf.subarray(imageOffset, imageOffset + bytesInRes);
        entries.push({
            width: buf[at] || 256, height: buf[at + 1] || 256, colorCount: buf[at + 2], reserved: buf[at + 3],
            planes: buf.readUInt16LE(at + 4), bitCount: buf.readUInt16LE(at + 6),
            bytesInRes, imageOffset, data, isPng: isPng(data),
        });
    }
    return { type, count, entries };
}
