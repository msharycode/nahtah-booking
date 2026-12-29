import base64
from html import escape
import json
import mimetypes
from pathlib import Path
import re

project = Path(__file__).parent
typography = project / "typography"
brand_labels = json.loads((typography / "brand-labels.json").read_text())
label_classes = {label: f"ink-{index}" for index, label in enumerate(brand_labels)}
ink_styles = []
for label, (width, height, baseline, payload) in brand_labels.items():
    ink_styles.append(
        f'.{label_classes[label]}{{--label-width:{width}em;--label-ratio:{width}/{height};'
        f'--label-baseline:{-baseline}em;--label-art:url("data:image/webp;base64,{payload}")}}'
    )


def label_markup(match):
    label = match.group(1)
    return (f'<span class="brand-ink {label_classes[label]}">'
            f'<span class="brand-ink-text">{escape(label)}</span><span aria-hidden="true" class="brand-ink-image"></span></span>')


font_payload = base64.b64encode((typography / "noto-sans-arabic.woff2").read_bytes()).decode("ascii")
fonts = f"""
@font-face {{
  font-family: "Noto Sans Arabic";
  src: url("data:font/woff2;base64,{font_payload}") format("woff2");
  font-weight: 400 900;
  font-style: normal;
  font-display: swap;
}}
"""
source = re.sub(r"INK\{([^{}]+)\}", label_markup, (project / "page.html").read_text())
styles = (project / "booking.css").read_text().replace("/* FONT */", fonts + "\n".join(ink_styles))
license_text = (typography / "OFL-Noto-Sans-Arabic.txt").read_text()
script = "\n".join((
    "const brandLabels = " + json.dumps(label_classes, ensure_ascii=False) + ";",
    (project / "catalog.js").read_text(),
    (project / "home-location.js").read_text(),
    (project / "booking.js").read_text(),
))
output = source.replace("/* STYLES */", styles).replace("/* SCRIPT */", script)
output = output.replace("</head>", f"<!--\n{license_text}\n-->\n</head>", 1)
for name in ("logo", "hero", "south", "royal", "beard"):
    files = list((project / "media").glob(name + ".*"))
    if len(files) != 1:
        raise ValueError(f"Expected one asset for {name}")
    image = files[0]
    media_type = mimetypes.guess_type(image.name)[0]
    url = f"data:{media_type};base64," + base64.b64encode(image.read_bytes()).decode()
    output = output.replace("ASSET_" + name, url)
(project / "dist" / "index.html").write_text(output)
