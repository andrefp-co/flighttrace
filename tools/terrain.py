"""Build a coarse elevation grid with a full-resolution inset for the first run."""
import base64
import io
from pathlib import Path

from PIL import Image

data = Path("data")
encoded = (data / "tetons.js").read_text().split("base64,")[1].split("'")[0]
grid = Image.open(io.BytesIO(base64.b64decode(encoded)))
# Preserve both bytes of each integer elevation sample. Never interpolate RGB.
preview = Image.new("RGB", (192, 320))
preview.paste(grid.resize((128, 128), Image.Resampling.NEAREST))
preview.paste(grid.crop((464, 496, 656, 688)), (0, 128))
out = io.BytesIO()
preview.save(out, format="PNG", optimize=True)
uri = "data:image/png;base64," + base64.b64encode(out.getvalue()).decode()
(data / "overview.js").write_text(f"const overviewPNG='{uri}'\n")
