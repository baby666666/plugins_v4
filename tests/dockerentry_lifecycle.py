"""Exercise Docker helper UI migration on temporary copies of 4.0.318 pages.

python3 tests/dockerentry_lifecycle.py <vendor-web> <custom-www>
Only the repository's relocated installer runs. No device or network is used.
"""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import subprocess
import tempfile


HELPER = Path(__file__).resolve().parents[1] / "plugins/dockerentry"
STORE = "plugins/02.pgstore/index.html"


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def snapshot(root):
    return {f.relative_to(root): os.readlink(f) if f.is_symlink() else digest(f)
            for f in root.rglob("*") if f.is_symlink() or f.is_file()}


def fixture(root, vendor, custom):
    www = root / "usr/ikuai/www"
    base = root / "tmp/iktmp/plugins/dockerentry"
    config = root / "etc/mnt/plugins/configs/config.sh"
    api = root / "usr/ikuai/function/plugin_dockerentry"
    cache = root / "etc/log/plugins/dockerentry.ipk"
    for p in (config, api, cache):
        p.parent.mkdir(parents=True)
    cache.touch()
    config.write_text(f"EXT_PLUGIN_INSTALL_DIR={shlex.quote(str(base.parent))}\n"
                      f"EXT_PLUGIN_IPK_DIR={shlex.quote(str(cache.parent))}\n")
    shutil.copytree(HELPER / "script", base / "script")
    (base / "html").mkdir()
    (base / "script/preflight.sh").chmod(0o755)
    (base / "script/requirements").write_text("1 1\n")
    (base / "script/paths.sh").touch()
    # Redirect every absolute device path before the shell sees the installer.
    assert re.fullmatch(r"[/a-zA-Z0-9_.+-]+", str(root)), root
    shell = (HELPER / "install.sh").read_text()
    shell = re.sub(r"/(?:tmp|etc/mnt|usr/ikuai)/", lambda m: str(root) + m[0], shell)
    (base / "install.sh").write_text(shell)
    for name in ("index.html", STORE, "static/js/index-2ztdbKrk.js",
                 "static/js/index-2yfFesDs.js", "static/js/index-CbzABIpD.js"):
        src = (custom if (custom / name).exists() else vendor) / name
        dst = www / name
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dst)
        compressed = Path(str(src) + ".gz")
        assert gzip.decompress(compressed.read_bytes()) == src.read_bytes()
        shutil.copyfile(compressed, Path(str(dst) + ".gz"))
    return www, base, api, cache


def prior_page(path, restore, backup, expected):
    # Reverse the historical literal restore substitutions to reconstruct
    # exactly the old page. Check its published digest before testing.
    text = path.read_text()
    for line in restore.read_text().splitlines():
        op, old, original, flags = line.split("@")
        assert op == "s" and flags in ("g", "") and text.count(original) == 1
        text = text.replace(original, re.sub(r"\\(.)", r"\1", old))
    gz = Path(str(path) + ".gz")
    backup.parent.mkdir(mode=0o700, exist_ok=True)
    shutil.copyfile(gz, backup)
    path.write_text(text)
    assert digest(path) == expected
    gz.write_bytes(gzip.compress(path.read_bytes(), mtime=0))


def exercise(root, vendor, custom, generation, market, direct_remove=False):
    www, base, api, cache = fixture(root, vendor, custom)
    parts = base / "script"
    page = www / "index.html"
    store = www / STORE
    saved = root / "tmp/ikplugin-dockerentry-318"
    initial = snapshot(www)
    if generation:
        prior_page(page, parts / (generation + "-restore.sed"), saved / "index.html.gz",
                   (parts / (generation + "-page")).read_text().split()[1])
        (base / "uninstall.sh").symlink_to("./install.sh")
        (www / "plugins/dockerentry").symlink_to(base / "html")
        api.symlink_to(parts / "preflight.sh")
    if market:
        rule, expected = market
        prior_page(store, parts / rule, saved / "pgstore.html.gz", expected)

    def invoke(action):
        cmd = "uninstall.sh" if action == "remove" else "install.sh"
        subprocess.run(["bash", str(base / cmd), action], cwd=root, timeout=15, check=True,
                       env={"PATH": os.environ["PATH"], "LC_ALL": "C", "TMPDIR": str(root / "tmp")})

    if not direct_remove:
        invoke("upgrade" if generation else "new")
        assert json.loads((base / "html/entry-state.json").read_text()) == {"linked": True, "store": True}
        for path, info in ((page, "page"), (store, "store-page")):
            assert digest(path) == (parts / info).read_text().split()[1]
            assert gzip.decompress(Path(str(path) + ".gz").read_bytes()) == path.read_bytes()
        for line in (parts / "modules").read_text().splitlines():
            _, _, _, name, checksum = line.split()
            assert name in page.read_text() and digest(www / "static/js" / name) == checksum
        installed = snapshot(www)
        invoke("boot")
        assert snapshot(www) == installed
    invoke("remove")
    assert snapshot(www) == initial, "Management and store pages must be restored byte for byte"
    assert not any(os.path.lexists(p) for p in (base, api, cache, saved))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("vendor_web", type=Path)
    parser.add_argument("custom_www", type=Path)
    args = parser.parse_args()
    button25 = ("legacy-restore.sed", "774f63d8a99efd9ecd876650f9c40f10c26d1e60fa9435b401d1c4b5706cf627")
    button26 = ("store-126-restore.sed", "e2b173a9253b536ea5bdcaab751260da841c445c08bac5aacea85ef86953d2e5")
    button27 = ("store-restore.sed", (HELPER / "script/store-page").read_text().split()[1])
    cases = [(None, None), ("previous", None), ("previous", button25), ("previous", button26),
             ("legacy-103", button26), ("legacy-103", button27)]
    for family, store in cases:
        for direct in ([False, True] if family else [False]):
            with tempfile.TemporaryDirectory() as tmp:
                exercise(Path(tmp).resolve(), args.vendor_web, args.custom_www, family, store, direct)
    print("Passed 11 fresh, upgrade, repeat and uninstall scenarios")


if __name__ == "__main__":
    main()
