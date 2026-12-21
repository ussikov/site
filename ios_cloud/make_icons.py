"""Generate PWA icons from the owner-supplied source PNG (stdlib only).

The source `icon_src.png` (the real Revolut launcher art, 1024x1024 RGBA) is
resampled into the sizes iOS/Android need:

- icon-180.png / icon-192.png / icon-512.png  — "any" purpose;
- icon-maskable-512.png — content scaled to 78% on a white canvas so it fits
  the maskable safe zone (inner 80% circle);
- icon.svg — favicon wrapper with the 180px PNG embedded as base64.

The source is composited onto an opaque white background before resizing:
iOS renders transparent corners of apple-touch-icon black, which looks bad.
Pure stdlib: the PNG is decoded manually (zlib + unfilter), resizing uses
box filtering over an integral image, so CI needs no Pillow.
"""
import base64
import os
import struct
import zlib
from array import array

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'icon_src.png')
WHITE = (255, 255, 255)
SIZES = [
    ('icon-180.png', 180, 1.0),
    ('icon-192.png', 192, 1.0),
    ('icon-512.png', 512, 1.0),
    ('icon-maskable-512.png', 512, 0.78),
]


def decode_png(path):
    """Decode a non-interlaced 8-bit RGBA PNG into (w, h, bytearray RGBA)."""
    data = open(path, 'rb').read()
    assert data[:8] == b'\x89PNG\r\n\x1a\n', 'not a PNG file'
    pos, idat, meta = 8, b'', None
    while pos < len(data):
        ln = struct.unpack('>I', data[pos:pos + 4])[0]
        tag = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + ln]
        if tag == b'IHDR':
            meta = struct.unpack('>IIBBBBB', chunk)
        elif tag == b'IDAT':
            idat += chunk
        elif tag == b'IEND':
            break
        pos += 12 + ln
    w, h, depth, ctype = meta[0], meta[1], meta[2], meta[3]
    assert depth == 8 and ctype == 6 and meta[6] == 0, \
        'expected 8-bit RGBA non-interlaced PNG, got %r' % (meta,)
    bpp, raw = 4, zlib.decompress(idat)
    stride = w * bpp
    px = bytearray(w * h * bpp)
    prev = bytearray(stride)
    src = 0
    for y in range(h):
        ftype = raw[src]
        src += 1
        line = bytearray(raw[src:src + stride])
        src += stride
        if ftype == 1:  # Sub
            for i in range(bpp, stride):
                line[i] = (line[i] + line[i - bpp]) & 0xFF
        elif ftype == 2:  # Up
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 0xFF
        elif ftype == 3:  # Average
            for i in range(stride):
                left = line[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + (left + prev[i]) // 2) & 0xFF
        elif ftype == 4:  # Paeth
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                b = prev[i]
                c = prev[i - bpp] if i >= bpp else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pr) & 0xFF
        px[y * stride:(y + 1) * stride] = line
        prev = line
    return w, h, px


def composite_white(w, h, px):
    """Flatten onto an opaque white background, in place."""
    for i in range(0, len(px), 4):
        a = px[i + 3]
        if a != 255:
            for k in range(3):
                px[i + k] = (px[i + k] * a + WHITE[k] * (255 - a) + 127) // 255
            px[i + 3] = 255
    return px
def integral(w, h, px):
    """Channel-wise integral image, flat arrays of size (w+1)*(h+1)."""
    n = w + 1
    acc = []
    for _ in range(4):
        acc.append(array('q', bytes(8 * n * (h + 1))))
    for y in range(h):
        row = y * w * 4
        base = (y + 1) * n
        prev = y * n
        run = [0, 0, 0, 0]
        for x in range(w):
            i = row + x * 4
            run[0] += px[i]
            run[1] += px[i + 1]
            run[2] += px[i + 2]
            run[3] += px[i + 3]
            for k in range(4):
                acc[k][base + x + 1] = acc[k][prev + x + 1] + run[k]
    return acc


def box_sum(acc, x0, y0, x1, y1, n):
    """Sum of a rectangle for each channel; n = width of the integral image."""
    return [acc[k][y1 * n + x1] - acc[k][y0 * n + x1] -
            acc[k][y1 * n + x0] + acc[k][y0 * n + x0] for k in range(4)]


def resize(w, h, px, tw, th):
    """Area-average downscale (box filter) of an opaque RGBA image."""
    n = w + 1
    acc = integral(w, h, px)
    out = bytearray(tw * th * 4)
    for ty in range(th):
        y0 = (ty * h + th - 1) // th
        y1 = max(y0 + 1, ((ty + 1) * h) // th)
        for tx in range(tw):
            x0 = (tx * w + tw - 1) // tw
            x1 = max(x0 + 1, ((tx + 1) * w) // tw)
            s = box_sum(acc, x0, y0, x1, y1, n)
            cnt = (x1 - x0) * (y1 - y0)
            i = (ty * tw + tx) * 4
            for k in range(4):
                out[i + k] = (s[k] + cnt // 2) // cnt
    return tw, th, out


def png_bytes(w, h, px):
    def chunk(tag, payload):
        return (struct.pack('>I', len(payload)) + tag + payload +
                struct.pack('>I', zlib.crc32(tag + payload) & 0xFFFFFFFF))

    raw = bytearray()
    stride = w * 4
    for y in range(h):
        raw.append(0)  # filter: none
        raw += px[y * stride:(y + 1) * stride]
    header = struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) +
            chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + chunk(b'IEND', b''))


def write_svg(size, px_bytes):
    """Favicon wrapper: icon.svg with the raster embedded as base64."""
    b64 = base64.b64encode(px_bytes).decode('ascii')
    svg = ('<svg xmlns="http://www.w3.org/2000/svg"'
           ' xmlns:xlink="http://www.w3.org/1999/xlink"'
           ' viewBox="0 0 %d %d" width="%d" height="%d">'
           '<image width="%d" height="%d" xlink:href="data:image/png;base64,%s"/>'
           '</svg>\n' % (size, size, size, size, size, size, b64))
    with open(os.path.join(ROOT, 'icon.svg'), 'w', encoding='utf-8') as f:
        f.write(svg)


def main():
    w, h, px = decode_png(SRC)
    composite_white(w, h, px)
    print('source %dx%d, flattened on white' % (w, h))
    small = None
    for name, size, scale in SIZES:
        if scale == 1.0:
            tw, th, out = resize(w, h, px, size, size)
        else:
            # maskable: scaled copy centred on an opaque white canvas
            if small is None:
                inner = max(1, round(size * scale))
                small = resize(w, h, px, inner, inner)[2]
            inner = round(size * scale)
            off = (size - inner) // 2
            out = bytearray(b'\xff' * size * size * 4)
            stride, istride = size * 4, inner * 4
            for y in range(inner):
                dst = (off + y) * stride + off * 4
                out[dst:dst + istride] = small[y * istride:(y + 1) * istride]
            tw = th = size
        with open(os.path.join(ROOT, name), 'wb') as f:
            f.write(png_bytes(tw, th, out))
        print('wrote %s (%dx%d%s)' % (name, tw, th,
              ', maskable scale %.2f' % scale if scale != 1.0 else ''))
        if name == 'icon-180.png':
            write_svg(tw, out)


if __name__ == '__main__':
    main()

