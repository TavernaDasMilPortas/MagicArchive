"""Optional reproducible atlas packing; requires Pillow, not a runtime dependency."""
from PIL import Image
from io import BytesIO
from zipfile import ZipFile
from pathlib import Path
import sys
ids=[48,27,63,72,84,85,86,87,88,99,100,110,81,82]
out=Image.new('RGBA',(16*len(ids),16))
with ZipFile(sys.argv[1]) as z:
    for j,i in enumerate(ids):
        out.paste(Image.open(BytesIO(z.read(f'Tiles/tile_{i:04}.png'))).convert('RGBA'),(j*16,0))
out.save(Path(__file__).resolve().parents[2]/'apps/dashboard/atlas.png',optimize=True)
