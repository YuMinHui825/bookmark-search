#!/usr/bin/env python3
"""
生成扩展图标：紫罗兰圆角方块 + 白色放大镜。

    python3 tools/make-icons.py

零依赖（只用标准库 zlib / struct）。4 倍超采样做抗锯齿，
输出 16 / 32 / 48 / 128 四个尺寸到 icons/。

相比最早那版，手柄是从圆环上长出来的（原来是一根悬空的胶囊），
镜头和内孔的直径也重新配过，16px 下笔画仍然分得开。
"""

import math
import os
import struct
import zlib

SS = 4  # 超采样倍数
SIZES = (16, 32, 48, 128)

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "icons")

# 渐变的起止色（左上 → 右下）
TOP = (99, 102, 241)
BOTTOM = (139, 92, 246)


def lerp(a, b, t):
    return a + (b - a) * t


def clamp01(v):
    return 0.0 if v < 0 else 1.0 if v > 1 else v


def dist_to_segment(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    length2 = vx * vx + vy * vy
    t = 0.0 if length2 == 0 else clamp01((wx * vx + wy * vy) / length2)
    dx, dy = wx - t * vx, wy - t * vy
    return math.hypot(dx, dy)


def inside_rounded_rect(x, y, s, radius):
    """点 (x, y) 是否在边长 s、圆角 radius 的方块内。"""
    cx = min(max(x, radius), s - radius)
    cy = min(max(y, radius), s - radius)
    dx = x - cx
    dy = y - cy
    return dx * dx + dy * dy <= radius * radius


def inside_glyph(x, y, s, boost=1.0):
    """放大镜：圆环 + 从环上长出来的手柄。boost 用于小尺寸时整体放大。"""
    if boost != 1.0:
        ox = oy = 0.505 * s  # 图标的视觉中心
        x = ox + (x - ox) / boost
        y = oy + (y - oy) / boost

    cx, cy = 0.415 * s, 0.415 * s
    r_out = 0.214 * s
    r_in = 0.132 * s

    d = math.hypot(x - cx, y - cy)
    if r_in <= d <= r_out:
        return True

    # 手柄沿 45° 伸出，起点埋进圆环内，不会出现断缝
    k = 0.70710678
    ax, ay = cx + 0.190 * s * k, cy + 0.190 * s * k
    bx, by = cx + 0.555 * s * k, cy + 0.555 * s * k
    return dist_to_segment(x, y, ax, ay, bx, by) <= 0.043 * s


def render(size):
    s = size * SS
    radius = 0.225 * s
    n = SS * SS
    # 16px 下笔画会被压细，整体放大一点保证可读
    boost = 1.10 if size <= 16 else 1.0

    acc = [[[0.0, 0.0, 0.0, 0] for _ in range(size)] for _ in range(size)]

    for sy in range(s):
        y = sy + 0.5
        for sx in range(s):
            x = sx + 0.5
            if not inside_rounded_rect(x, y, s, radius):
                continue

            t = (x + y) / (2.0 * s)
            r = lerp(TOP[0], BOTTOM[0], t)
            g = lerp(TOP[1], BOTTOM[1], t)
            b = lerp(TOP[2], BOTTOM[2], t)

            if inside_glyph(x, y, s, boost):
                r = g = b = 255.0

            cell = acc[sy // SS][sx // SS]
            cell[0] += r
            cell[1] += g
            cell[2] += b
            cell[3] += 1

    out = bytearray(size * size * 4)
    i = 0
    for row in acc:
        for cell in row:
            r, g, b, count = cell
            if count == 0:
                i += 4
                continue
            out[i] = int(round(r / count))
            out[i + 1] = int(round(g / count))
            out[i + 2] = int(round(b / count))
            out[i + 3] = int(round(255 * count / n))
            i += 4
    return out


def write_png(path, size, rgba):
    rows = bytearray()
    stride = size * 4
    for y in range(size):
        rows.append(0)  # filter: none
        rows.extend(rgba[y * stride:(y + 1) * stride])

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(rows), 9))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(png)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for size in SIZES:
        path = os.path.join(OUT_DIR, "icon%d.png" % size)
        write_png(path, size, render(size))
        print("wrote", path)


if __name__ == "__main__":
    main()
