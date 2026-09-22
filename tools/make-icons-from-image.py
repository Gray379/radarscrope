# -*- coding: utf-8 -*-
"""把一张生成图变成 Chrome 扩展要的 4 个尺寸图标，并输出一张对比预览图。

用法:
    python tools/make-icons-from-image.py assets/icon-source.png
    python tools/make-icons-from-image.py <图> --trim          # 自动去掉四周纯色留白
    python tools/make-icons-from-image.py <图> --pad 0.06      # 图标四周留白比例（默认 0.06）
"""
import os
import sys
from PIL import Image, ImageChops, ImageDraw

SIZES = [16, 32, 48, 128]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'extension', 'assets', 'icons')
PREVIEW = os.path.join(ROOT, 'tools', 'shots', 'icons-preview.png')


def arg_value(flag, default=None):
    if flag in sys.argv:
        i = sys.argv.index(flag)
        if i + 1 < len(sys.argv) and not sys.argv[i + 1].startswith('--'):
            return sys.argv[i + 1]
        return True
    return default


def trim_uniform(img, tol=12):
    """把四周接近角部颜色的边框裁掉（生成图常带大块纯色留白）"""
    rgb = img.convert('RGBA')
    w, h = rgb.size
    corners = [rgb.getpixel((0, 0)), rgb.getpixel((w - 1, 0)), rgb.getpixel((0, h - 1)), rgb.getpixel((w - 1, h - 1))]
    base = tuple(sum(c[i] for c in corners) // 4 for i in range(4))
    px = rgb.load()
    left, top, right, bottom = w, h, 0, 0
    for y in range(h):
        for x in range(w):
            p = px[x, y]
            if abs(p[0] - base[0]) + abs(p[1] - base[1]) + abs(p[2] - base[2]) > tol or abs(p[3] - base[3]) > tol:
                if x < left:
                    left = x
                if x > right:
                    right = x
                if y < top:
                    top = y
                if y > bottom:
                    bottom = y
    if right <= left or bottom <= top:
        return rgb
    return rgb.crop((left, top, right + 1, bottom + 1))


def flatten_bg(img, tol=18):
    """把四周的纯色底（生成图常见的白底）变成透明，让图标在深浅主题下都干净。"""
    rgb = img.convert('RGB')
    w, h = rgb.size
    px = rgb.load()
    corners = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
    base = tuple(sum(c[i] for c in corners) // 4 for i in range(3))
    diff = ImageChops.difference(rgb, Image.new('RGB', (w, h), base)).convert('L')
    mask = diff.point(lambda v: 0 if v <= tol else 255)
    out = img.convert('RGBA')
    out.putalpha(mask)
    return out


def square(img):
    w, h = img.size
    side = min(w, h)
    return img.crop(((w - side) // 2, (h - side) // 2, (w - side) // 2 + side, (h - side) // 2 + side))


def resize_with_pad(img, size, pad_ratio):
    inner = max(1, int(round(size * (1 - 2 * pad_ratio))))
    small = img.resize((inner, inner), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    off = (size - inner) // 2
    out.alpha_composite(small, (off, off))
    return out


def main():
    src = arg_value('--src', None) or (sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else None)
    if not src:
        src = os.path.join(ROOT, 'assets', 'icon-source.png')
    if not os.path.exists(src):
        print('找不到图: ' + src)
        print('把生成图保存为 assets/icon-source.png，或把路径作为第一个参数传入')
        sys.exit(2)

    pad = float(arg_value('--pad', 0.06) or 0.06)
    img = Image.open(src).convert('RGBA')
    print('源图: %s  %dx%d' % (os.path.basename(src), img.width, img.height))
    if arg_value('--flat-bg', False):
        img = flatten_bg(img, int(arg_value('--tol', 18)))
        print('去纯色底: 四角颜色已转为透明')
    if arg_value('--trim', False):
        before = img.size
        img = trim_uniform(img)
        print('去留白: %dx%d -> %dx%d' % (before[0], before[1], img.width, img.height))
    img = square(img)

    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(PREVIEW), exist_ok=True)
    made = []
    for s in SIZES:
        icon = resize_with_pad(img, s, pad)
        path = os.path.join(OUT_DIR, 'icon%d.png' % s)
        icon.save(path, optimize=True)
        made.append((s, icon))
        print('  写入 icon%d.png  (%d bytes)' % (s, os.path.getsize(path)))

    # 预览：深色/浅色两种底，实际尺寸 + 4 倍放大，方便肉眼检查 16px 是否还认得出
    zoom_src = [(s, resize_with_pad(img, s * 4, pad)) for s in SIZES]
    cell_w = sum(z.width for _, z in zoom_src) + 40
    row_h = max(z.height for _, z in zoom_src) + 30
    board = Image.new('RGB', (cell_w, row_h * 2), (11, 14, 20))
    draw = ImageDraw.Draw(board)
    for row, bg in enumerate([(11, 14, 20), (246, 247, 249)]):
        y0 = row * row_h
        draw.rectangle([0, y0, cell_w, y0 + row_h], fill=bg)
        x = 20
        for s, z in zoom_src:
            board.paste(z, (x, y0 + 15), z)
            x += z.width + 10
    board.save(PREVIEW)
    print('预览图: %s（上排深色底、下排浅色底，从左到右 16/32/48/128 各放大 4 倍）' % os.path.relpath(PREVIEW, ROOT))
    print('完成：%d 个尺寸已替换到 extension/assets/icons/' % len(SIZES))


main()
