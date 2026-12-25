"""Verify the actual signed artifact against the shared web source before browser tests."""
import hashlib
import re
from pathlib import Path
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
web = root / "web"
version = re.search(r'APP_VERSION = "([\d.]+)"', (web/"sw.js").read_text("utf8"))[1]
apk = root / "apk" / f"time-calculator-{version}-release.apk"
digest = Path(str(apk)+".sha256").read_text("ascii").split()[0]
if hashlib.sha256(apk.read_bytes()).hexdigest().lower() != digest.lower():
    raise ValueError("APK digest mismatch")
policy = (root/"android/app/offline-policy.html").read_text("utf8").strip()
files = [web/"index.html", *web.glob("js/**/*.js"), *web.glob("css/**/*.css")]
expected = {"assets/www/"+p.relative_to(web).as_posix():p for p in files}
with ZipFile(apk) as z:
    actual = [n for n in z.namelist() if n.startswith("assets/")]
    if sorted(actual) != sorted(expected) or z.testzip() is not None:
        raise ValueError("Unexpected APK files or invalid ZIP")
    for name, path in expected.items():
        lines = path.read_text("utf8").splitlines()
        wanted = [policy if l.strip()=="<!-- android-policy -->" else l for l in lines
                  if not l.endswith(("<!-- web-only -->","// web-only"))]
        if z.read(name).decode("utf8").splitlines() != wanted:
            raise ValueError(f"Shared source mismatch in {name}")
        z.extract(name, root/"reports/packaged")
print(f"PASS {apk.name}: digest, ZIP and {len(expected)} shared assets")
