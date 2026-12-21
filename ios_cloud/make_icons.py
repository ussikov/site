"""Generate raster PWA icons from the existing icon.svg design (stdlib only).

The SVG shows a black tile with a white Revolut-style letter R: a rounded
vertical stem, a half-annulus bowl on its right and a diagonal leg.
iOS Safari does not use SVG for apple-touch-icon, and Android install prompts
need PNG entries in the manifest, so equivalent PNGs are rendered here.
"""
import os
import struct
import zlib

ROOT = os.path.dirname(os.path.abspath(__file__))
BG = (0, 0, 0)
FG = (255, 255, 255)

# Geometry of the 180x180 SVG, mirrored below in icon.svg.
STEM_R = 11.5
BOWL_CX, BOWL_CY = 78.0, 67.5
BOWL_RO = 34.5
LEG = (80.0, 95.0, 119.0, 123.5)
MASKABLE_SCALE = 0.88
SIZES = [
    ('icon-180.png', 180, False),
    ('icon-192.png', 192, False),
    ('icon-512.png', 512, False),
    ('icon-maskable-512.png', 512, True),
]


def seg_dist(px, py, ax, ay, bx, by):
    """Distance from a point to a segment (capsule test for strokes)."""
    abx, aby = bx - ax, by - ay
    t = ((px - ax) * abx + (py - ay) * aby) / (abx * abx + aby * aby)
    t = max(0.0, min(1.0, t))
    dx, dy = px - (ax + t * abx), py - (ay + t * aby)
    return (dx * dx + dy * dy) ** 0.5


def in_glyph(x, y):
    """True if a point of the 180x180 design space is inside the white R."""
    if seg_dist(x, y, 66.5, 45.0, 66.5, 135.0) <= STEM_R:
        return True  # stem
    if seg_dist(x, y, *LEG) <= STEM_R:
        return True  # diagonal leg
    dx, dy = x - BOWL_CX, y - BOWL_CY
    d = (dx * dx + dy * dy) ** 0.5
    if dx >= 0 and STEM_R <= d <= BOWL_RO:
        return True  # bowl: right half of the annulus
    return False


def sample(px, py, size, maskable):
    """Colour at a sub-pixel position, mapped into the 180px design space."""
    u = size / 180.0
    s = MASKABLE_SCALE if maskable else 1.0
    x = 90.0 + (px - size / 2.0) / (u * s)
    y = 90.0 + (py - size / 2.0) / (u * s)
    return FG if in_glyph(x, y) else BG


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
