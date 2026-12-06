from pathlib import Path
import re

src = Path(r"f:/tututool/test-assets/crop-rotate-matrix-test.mjs").read_text(encoding="utf-8")
m = re.search(r"String\.raw`(.*)`\s*;?\s*$", src, re.S)
if not m:
    raise SystemExit("extract failed")
body = m.group(1)
# unescape the only intentional escapes we used for regex in the template
# In the source we had \\\\s which became \\s in the raw string content for the browser.
out = Path(r"f:/tututool/public/crop-rotate-matrix-test.js")
out.write_text(body, encoding="utf-8")
print(f"wrote {out} ({len(body)} chars)")
