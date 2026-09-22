import struct, zlib, os

def png(path, size, color, accent):
    px = []
    c = size / 2.0
    r_outer = size * 0.46
    r_inner = size * 0.30
    for y in range(size):
        row = []
        for x in range(size):
            dx, dy = x + 0.5 - c, y + 0.5 - c
            d = (dx * dx + dy * dy) ** 0.5
            a = 255
            if d > r_outer:
                a = 0
                col = color
            elif d > r_inner:
                col = color
            else:
                col = accent
            row.append((col[0], col[1], col[2], a))
        px.append(row)
    raw = b''
    for row in px:
        raw += b'\x00' + b''.join(struct.pack('BBBB', *p) for p in row)
    def chunk(tag, data):
        c2 = struct.pack('>I', len(data)) + tag + data
        return c2 + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    ihdr = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    out = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(out)

base = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(base, '..', 'extension', 'assets', 'icons')
os.makedirs(out, exist_ok=True)
for s in (16, 32, 48, 128):
    png(os.path.join(out, 'icon%d.png' % s), s, (79, 140, 255), (11, 14, 20))
print('icons:', sorted(os.listdir(out)))
