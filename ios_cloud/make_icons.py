"""Generate raster PWA icons from the existing icon.svg design (stdlib only).

The SVG shows a dark tile, an accent ring, a white cross and an accent centre.
iOS Safari does not use SVG for apple-touch-icon, and Android install prompts
need PNG entries in the manifest, so equivalent PNGs are rendered here.
"""
import os
import struct
import zlib

ROOT = os.path.dirname(os.path.abspath(__file__))
BG = (11, 12, 16)
RING = (123, 140, 255)
FG = (242, 243, 247)
SIZES = [
    ('icon-180.png', 180, False),
    ('icon-192.png', 192, False),
    ('icon-512.png', 512, False),
    ('icon-maskable-512.png', 512, True),
]


def sample(px, py, size, maskable):
    """Colour at a sub-pixel position, in the geometry of the 180px SVG."""
    u = size / 180.0
    cx = cy = size / 2.0
    dx, dy = px - cx, py - cy
    dist = (dx * dx + dy * dy) ** 0.5
    radius = size * (0.30 if maskable else 62 / 180.0)
    band = 4.5 * u

    colour = BG
    if abs(dist - radius) <= band:
        colour = RING
    cross_half = 4.5 * u
    x0, x1 = 52 * u, 128 * u
    y0, y1 = 54 * u, 126 * u
    cross_x = x0 <= px <= x1 and abs(py - cy) <= cross_half
    cross_y = y0 <= py <= y1 and abs(px - cx) <= cross_half
    cap = ((px - x0) ** 2 + (py - cy) ** 2 <= cross_half ** 2 or
           (px - x1) ** 2 + (py - cy) ** 2 <= cross_half ** 2 or
           (px - cx) ** 2 + (py - y0) ** 2 <= cross_half ** 2 or
           (px - cx) ** 2 + (py - y1) ** 2 <= cross_half ** 2)
    if cross_x or cross_y or cap:
        colour = FG
    if dist <= 13 * u:
        colour = RING
    return colour


def png_bytes(size, maskable):
    raw = bytearray()
    for y in range(size):
        raw.append(0)  # PNG filter: none
        for x in range(size):
            acc = [0, 0, 0]
            for oy in (0.25, 0.75):
                for ox in (0.25, 0.75):
                    c = sample(x + ox, y + oy, size, maskable)
                    acc[0] += c[0]
                    acc[1] += c[1]
                    acc[2] += c[2]
            raw.extend((acc[0] // 4, acc[1] // 4, acc[2] // 4, 255))

    def chunk(tag, data):
        return (struct.pack('>I', len(data)) + tag + data +
                struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff))

    header = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) +
            chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + chunk(b'IEND', b''))


def main():
    for name, size, maskable in SIZES:
        path = os.path.join(ROOT, name)
        with open(path, 'wb') as f:
            f.write(png_bytes(size, maskable))
        print('wrote %s (%dx%d%s)' % (name, size, size,
              ', maskable' if maskable else ''))


if __name__ == '__main__':
    main()
