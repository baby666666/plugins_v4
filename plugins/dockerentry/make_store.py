"""Generate reversible Docker button routing for the matching 4.0.318 plugin market."""
from pathlib import Path
import hashlib, json, subprocess, sys

here = Path(__file__).resolve().parent
out = here / "script"
src = Path(sys.argv[1]) / "plugins/02.pgstore/index.html"
digest = lambda s: hashlib.sha256(s.encode()).hexdigest()
original = src.read_text()
assert digest(original) == "bf58196e2a61ca14143892457b8bc6fa6a59233f4af393a8bf705d19fd33abcd"
version = json.loads((here.parent / "docker/metadata.json").read_text())["version"]
goto = "return window.location.assign('/plugins/dockerentry/index.html?from=pluginmarket');"
tests = {
    "installOnline(repo_id, item){": "item.version==='" + version + "'&&item.onlyOfflineInstall!=='true'",
    "upgradePlugin(item){": "item.type==='external'&&item.newversion==='" + version + "'",
}
def literal(text):
    for ch in "\\[.*^$@":
        text = text.replace(ch, "\\" + ch)
    return text
updated = original
add, remove = [], []
for find, check in tests.items():
    assert original.count(find) == 1
    dest = find + "if(item.name==='docker'&&item.manufacturer==='plugins_v4'&&" + check + "){" + goto + "}"
    updated = updated.replace(find, dest)
    add.append("s@" + literal(find) + "@" + dest.replace("&", "\\&") + "@")
    remove.append("s@" + literal(dest) + "@" + find + "@")
js = json.JSONDecoder().raw_decode(updated.split("readyScript.textContent=",1)[1])[0]
subprocess.run(["node","--check"], input=js, text=True, check=True)
for script, lines, before, after in [("store",add,original,updated),("store-restore",remove,updated,original)]:
    p = out / (script + ".sed")
    p.write_text("\n".join(lines) + "\n")
    assert subprocess.check_output(["sed","-f",str(p)],text=True,input=before)==after
(out / "store-page").write_text(digest(original) + " " + digest(updated) + "\n")
