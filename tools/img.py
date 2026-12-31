# usage: python3 tools/img.py out.png size background "prompt"
import json, os, sys, base64, urllib.request
out, size, bg, prompt = sys.argv[1:5]
body = {"model": os.environ.get("IMG_MODEL","gpt-image-2.6-flare"), "prompt": prompt, "size": size, "n": 1, "quality": "high"}
if bg != "-": body["background"] = bg
req = urllib.request.Request("https://api.openai.com/v1/images/generations", data=json.dumps(body).encode(),
    headers={"Authorization": "Bearer " + os.environ["OPENAI_API_KEY"], "Content-Type": "application/json"})
try:
    r = json.load(urllib.request.urlopen(req, timeout=300))
except urllib.error.HTTPError as e:
    print("ERR", e.code, e.read()[:400]); sys.exit(1)
open(out, "wb").write(base64.b64decode(r["data"][0]["b64_json"]))
print("ok", out)
