#!/usr/bin/env python3
"""Tile images into one labelled sheet: contact-sheet.py OUT COLS WIDTH IMG [IMG ...]"""
import os
import sys

from PIL import Image, ImageDraw

out, cols, width, files = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4:]
tiles = []
for f in files:
    im = Image.open(f).convert("RGB")
    im = im.resize((width, round(im.height * width / im.width)))
    ImageDraw.Draw(im).text((8, im.height - 16), os.path.basename(f), fill="yellow")
    tiles.append(im)
h = max(t.height for t in tiles)
rows = -(-len(tiles) // cols)
sheet = Image.new("RGB", (cols * width, rows * h))
for i, t in enumerate(tiles):
    sheet.paste(t, ((i % cols) * width, (i // cols) * h))
sheet.save(out)
