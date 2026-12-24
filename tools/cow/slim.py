# python3 tools/cow/slim.py <sheets folder> <out folder>
# Cuts the drawn sheets to 256 colours each, which looks the same and takes a fifth of the space. Run it between render.mjs and pack.mjs.
# Needs: pip install pillow imagequant pyoxipng
import io, os, shutil, sys
from concurrent.futures import ProcessPoolExecutor

import imagequant, oxipng
from PIL import Image

src, out = sys.argv[1:3]


def slim(name):
    image = Image.open(os.path.join(src, name)).convert("RGBA")
    small = imagequant.quantize_pil_image(image, dithering_level=0.6, max_colors=256, min_quality=0, max_quality=100)
    data = io.BytesIO()
    small.save(data, "PNG")
    with open(os.path.join(out, name), "wb") as file:
        file.write(oxipng.optimize_from_memory(data.getvalue(), level=4, strip=oxipng.StripChunks.all()))


if __name__ == "__main__":
    os.makedirs(out, exist_ok=True)
    with ProcessPoolExecutor() as pool:
        list(pool.map(slim, [name for name in os.listdir(src) if name.endswith(".png")]))
    if os.path.exists(os.path.join(src, "anims.json")):
        shutil.copy(os.path.join(src, "anims.json"), out)
