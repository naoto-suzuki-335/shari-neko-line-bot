"""Fetch a reviewed NASA image and prepare the daily GitHub Pages exhibit."""

import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import urllib.request

JST = timezone(timedelta(hours=9))
API = "https://images-api.nasa.gov/asset/"
ASSETS = "https://images-assets.nasa.gov/image/"
MAX_IMAGE_BYTES = 1024 * 1024

# The official Photojournal pages supply the individual credits and dates.
ROUTES = (
    {
        "id": "PIA08206",
        "destination": "saturn",
        "title": "土星の雲の流れ",
        "note": "カッシーニがとらえた、細長く波打つ土星の雲。",
        "alt": "土星の大気に細長い帯状の雲が広がる白黒画像",
        "credit": "NASA/JPL/Space Science Institute",
        "publicationDate": "2006年6月23日（NASA Photojournal追加日）",
        "source": "https://science.nasa.gov/photojournal/saturns-streamers/",
    },
    {
        "id": "PIA16032",
        "destination": "mars",
        "title": "火星の地平線にシャープ山",
        "note": "キュリオシティが見渡した、ゲール・クレーターの風景。",
        "alt": "赤茶色の火星の地表と地平線に見えるシャープ山",
        "credit": "NASA/JPL-Caltech/MSSS",
        "publicationDate": "2012年8月9日（NASA Photojournal追加日）",
        "source": "https://science.nasa.gov/photojournal/mount-sharp-on-the-horizon/",
    },
)


def read_url(url, limit):
    with urllib.request.urlopen(url, timeout=8) as response:
        if response.geturl() != url:
            raise ValueError("Unexpected NASA redirect")
        body = response.read(limit + 1)
        if len(body) > limit:
            raise ValueError("NASA response exceeded size limit")
        return body


def prepare(output):
    date = datetime.now(JST).date()
    route = dict(ROUTES[date.toordinal() % len(ROUTES)])
    destination = route.pop("destination")
    image_id = route["id"]
    manifest = json.loads(read_url(API + image_id, 64 * 1024))
    image_url = f"{ASSETS}{image_id}/{image_id}~orig.jpg"
    # The API sometimes lists the exact asset under an HTTP URL. Download over HTTPS.
    asset_links = {item.get("href") for item in manifest["collection"]["items"]}
    if not asset_links.intersection({image_url, image_url.replace("https://", "http://", 1)}):
        raise ValueError(f"Original JPEG is unavailable for {image_id}")
    image = read_url(image_url, MAX_IMAGE_BYTES)
    if not image.startswith(b"\xff\xd8\xff") or not image.endswith(b"\xff\xd9"):
        raise ValueError(f"NASA asset is not a complete JPEG for {image_id}")
    if datetime.now(JST).date() != date:
        raise ValueError("Japan date changed while preparing the route")

    filename = f"{image_id}.jpg"
    images = output / "daily-images"
    images.mkdir(parents=True, exist_ok=True)
    (images / filename).write_bytes(image)
    data = {
        "date": date.isoformat(),
        "destination": destination,
        "image": {
            **route,
            "image": f"./daily-images/{filename}",
            "displayModification": "なし（配布JPEG）",
            "terms": "JPL Image Use Policy",
            "termsUrl": "https://www.jpl.nasa.gov/jpl-image-use-policy/",
        },
    }
    temporary = output / "daily-trip.json.tmp"
    temporary.write_text(json.dumps(data, ensure_ascii=False) + "\n", encoding="utf-8")
    temporary.replace(output / "daily-trip.json")
    print(f"Prepared {date} JST: {image_id}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Observatory folder in the staged Pages site")
    prepare(parser.parse_args().output)
