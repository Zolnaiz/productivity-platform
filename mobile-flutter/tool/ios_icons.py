"""
Draws the iOS app icons from the store icon, so the iPhone shows the same mark as Android and Google Play.

store/icon-512.png is the one source (opaque, as Apple requires). Every file the asset catalog
ios/Runner/Assets.xcassets/AppIcon.appiconset/Contents.json names is resized from it; the 1024 px App Store icon is
scaled up, so replace store/icon-512.png with a larger original when there is one and run this again.

    python tool/ios_icons.py        (from mobile-flutter/)
"""
import json
import re
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'store' / 'icon-512.png'
ICONSET = ROOT / 'ios' / 'Runner' / 'Assets.xcassets' / 'AppIcon.appiconset'


def main() -> None:
    source = Image.open(SOURCE).convert('RGB')  # no alpha: App Store Connect rejects a transparent icon
    catalogue = json.loads((ICONSET / 'Contents.json').read_text(encoding='utf-8'))

    for name in sorted({image['filename'] for image in catalogue['images'] if 'filename' in image}):
        # Icon-App-83.5x83.5@2x.png -> 83.5 points at 2x = 167 pixels.
        points, scale = re.match(r'Icon-App-([\d.]+)x[\d.]+@(\d)x\.png', name).groups()
        pixels = round(float(points) * int(scale))
        source.resize((pixels, pixels), Image.LANCZOS).save(ICONSET / name, optimize=True)
        print(f'{name}: {pixels} px')


if __name__ == '__main__':
    main()
