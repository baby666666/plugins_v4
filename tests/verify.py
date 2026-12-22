"""Validate a plugin source without installing or running any bundled programs."""
from pathlib import Path
import argparse
import gzip
import hashlib
import json
import lzma
import re
import tarfile


def check(ok, message):
    if not ok:
        raise ValueError(message)


def digest(path, unpack=False):
    with (gzip.open if unpack else open)(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def validate_files(tar):
    found = {}
    for member in tar:
        path = member.name.removeprefix("./")
        check(member.isfile() and path and not path.startswith("/") and "\\" not in path
              and not {"", ".", ".."}.intersection(path.split("/")), member.name)
        check(path not in found, "Duplicate " + path)
        check(member.mode in (0o644, 0o755), path)
        found[path] = member
    return found


def verify(out, arch=None):
    rows = json.loads((out / "plugins.json").read_text())
    expected = {"img.tar.gz", "plugins.json", "index.html"}
    catalog = {r["name"]: r for r in rows}
    source = Path(__file__).resolve().parents[1] / "plugins"
    metadata = [json.loads(p.read_text()) for p in source.glob("*/metadata.json")]
    source_names = {m["name"] for m in metadata if not arch or not m.get("arch")
                    or arch in m["arch"] or "all" in m["arch"]}
    check(len(rows) == len(catalog) and set(catalog) == source_names, "Missing or duplicate plugin")
    if arch in (None, "x86_64"):
        check(len(rows) == 31 and "ikbind" in catalog, "The 4.0.318 x64 catalog must include all 31 plugins")
    with tarfile.open(out / "img.tar.gz", "r:gz") as t:
        icons = validate_files(t)
        check(set(icons) == {n + ".png" for n in catalog}, "Missing icons")
        images = {n: t.extractfile(m).read() for n, m in icons.items()}
    payloads = {}
    docker_size = {}
    machines = {"x86_64": (2, 62), "arm64": (2, 183), "mipsle": (1, 8)}
    for row in rows:
        name = row["name"]
        check(re.fullmatch(r"[A-Za-z0-9_-]+", name), name)
        check(re.fullmatch(r"\d+\.\d+\.\d+", row["version"]), name)
        check(re.fullmatch(r"\d{12}", row["build"]), name)
        meta = next(m for m in metadata if m["name"] == name)
        cpus = meta.get("arch") or ["all"]
        if arch and "all" not in cpus:
            cpus = [arch]
        check(cpus == row["compatibility"] and len(cpus) == len(set(cpus)), name)
        for cpu in cpus:
            suffix = "" if cpu == "all" else "-" + cpu
            rel = f"ipk/plugin-{name}{suffix}-v{row['version']}-Build{row['build']}.ipk"
            check(rel not in expected and (out / rel).is_file(), rel)
            expected.add(rel)
            with tarfile.open(out / rel, "r:gz") as tar:
                members = validate_files(tar)
                check({"install.sh", "html/metadata.json", "html/index.html", "html/logo.png"}
                      <= members.keys(), rel)
                check(members["install.sh"].mode == 0o755, rel)
                check(any(k.startswith("script/") for k in members), rel)
                def read(k):
                    return tar.extractfile(members[k]).read()
                internal = json.loads(read("html/metadata.json"))
                for field in ("name", "version", "alias", "type", "manufacturer", "description"):
                    check(internal[field] == row[field] == meta[field], rel + " " + field)
                for member in members:
                    if not member.endswith(".html"):
                        continue
                    page = read(member)
                    check(page.count(b'id="ikuai-v4-frame"') == 1 and
                          page.count(b'name="viewport"') == 1 and
                          b'width=device-width, initial-scale=1' in page and
                          b'font-size: 16px !important' in page and
                          b'(any-pointer: coarse)' in page,
                          f"Missing responsive controls in {rel}/{member}")
                    check(not re.search(rb'(maximum-scale|minimum-scale|user-scalable)\s*=', page, re.I),
                          f"Restricted viewport in {rel}/{member}")
                check(images[name + ".png"] == read("html/logo.png"), rel)
                if name == "ikbind":
                    check(cpus == ["x86_64"] and {"bin/ikbind", "script/service.sh", "uninstall.sh",
                          "html/app.js", "html/style.css", "LICENSE", "COPYING", "NOTICE"} <= members.keys(), rel)
                    for part in ("bin/ikbind", "script/service.sh", "uninstall.sh"):
                        check(read(part) == (source / name / part).read_bytes()
                              and members[part].mode == 0o755, "Mismatched IKBind file " + part)
                    check(read("bin/ikbind").startswith(b"\x7fELF"), "Missing IKBind ELF")
                if name == "dockerentry":
                    version = catalog["docker"]["version"]
                    engine = f"plugin-docker-{cpu}-v{version}-Build{catalog['docker']['build']}.ipk"
                    binary = out / "ipk" / engine
                    check(cpu == "x86_64" and json.loads(read("html/docker-package.json")) ==
                          dict(file=engine, version=version, bytes=binary.stat().st_size,
                               sha256=digest(binary)), "Mismatched Docker installer")
                    check(read("script/download").decode().split() ==
                          [engine, version, str(binary.stat().st_size), digest(binary)],
                          "Router download does not match the pinned Docker IPK")
                    check(read("script/online.sh") == (source / name / "script/online.sh").read_bytes()
                          and members["script/online.sh"].mode == 0o755, "Missing router installer")
                    check(read("script/paths.sh") == (source / "docker/script/paths.sh").read_bytes(),
                          "Different installation and assistant detection rules")
                    check(read("script/requirements").decode().strip() ==
                          f"{binary.stat().st_size} {docker_size[cpu]}", "Mismatched installation estimates")
                    check(("item.version==='" + version + "'").encode() in read("script/store.sed") and
                          "script/store-restore.sed" in members and "script/store-page" in members,
                          "Regenerate Docker plugin-market links with make_store.py")
                    check(members["script/preflight.sh"].mode == 0o755, "Preflight not executable")
                    check({"html/direct.js", "script/previous-page", "script/previous-modules",
                           "script/previous-restore.sed", "script/legacy-103-page",
                           "script/legacy-103-modules", "script/legacy-103-restore.sed"} <= members.keys(), "Missing Docker routing or upgrade files")
                    module = b'/plugins/dockerentry/direct.js?v=' + hashlib.sha256(read("html/direct.js")).hexdigest()[:12].encode()
                    for page in ("market", "install", "engine"):
                        check(module in read("script/" + page + ".sed"), "Run dockerentry/make_ui.py to update " + page)
                    check(("install.js?v=" + row["version"]).encode() in read("html/index.html"),
                          "Refresh the installation script version")
                if name == "docker":
                    page = read("html/index.html")
                    check(b"/#/diskManagementDiskPartition" in page and
                          b"window.top.location.assign(url)" in page and
                          page.count(b"/#/diskManagementFileManagement") == 2 and
                          b"/#/system-setting/" not in page, "Stale Docker links for 4.0.318")
                    expected_parts = {"docker", "containerd", "dockerd", "docker-compose", "docker-init",
                                      "docker-proxy", "containerd-shim-runc-v2", "runc"}
                    check({"script/storage_guard.sh", "script/prepare_engine.sh", "script/paths.sh",
                           "script/install_guard.sh"} <= members.keys(), "Incomplete Docker installer")
                    sums = [line.split() for line in read("script/engine.sha256").decode().splitlines()]
                    sizes = [line.split() for line in read("script/engine.sizes").decode().splitlines()]
                    check(len(sums) == len(sizes) == 8 and {k for h,k in sums} ==
                          {"bin/" + n for n in expected_parts}, "Invalid component list")
                    docker_size[cpu] = 0
                    for (sha, part), (length, key) in zip(sums, sizes):
                        check(part == key, "Docker component order")
                        packed = part + (".xz" if cpu == "x86_64" else "")
                        data = read(packed)
                        if packed.endswith(".xz"):
                            data = lzma.decompress(data, memlimit=32 * 1024 * 1024)
                        check(data[:4] == b"\x7fELF" and data[5] == 1 and
                              (data[4],int.from_bytes(data[18:20], "little")) == machines[cpu],
                              "Wrong Docker architecture " + part)
                        check(len(data) == int(length) and hashlib.sha256(data).hexdigest() == sha,
                              "Incomplete Docker component " + part)
                        docker_size[cpu] += len(data)
                for k, member in members.items():
                    data = tar.extractfile(member).read(20)
                    if data[:4] == b"\x7fELF":
                        check(cpu in machines and data[5] == 1 and
                              (data[4], int.from_bytes(data[18:20], "little")) == machines[cpu],
                              rel + " " + k)
                        check(member.mode == 0o755, rel + " " + k)
            payloads[rel] = digest(out / rel, True)
    links = re.findall(r'href="(ipk/[^"]+)"', (out / "index.html").read_text())
    check(len(links) == len(payloads) and set(links) == set(payloads), "Download links")
    lines = (out / "SHA256SUMS").read_text().splitlines()
    checksums = {s.split("  ", 1)[1]: s[:64] for s in lines}
    check(set(checksums) == expected and len(lines) == len(expected), "Incomplete checksums")
    check({f.relative_to(out).as_posix() for f in out.rglob("*") if f.is_file()}
          == expected | {"SHA256SUMS"}, "Unexpected files")
    for rel, sha in checksums.items():
        check(digest(out / rel) == sha, rel)
    print(f"Verified {len(rows)} plugins, {len(images)} icons and {len(payloads)} IPKs.")
    return payloads


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--arch", choices=["x86_64", "arm64", "mipsle"])
    p.add_argument("--lock", type=Path, help="Compare uncompressed TARs with tested contents")
    p.add_argument("--record", type=Path, help="Save the payload digests after testing")
    args = p.parse_args()
    digests = verify(args.directory, args.arch)
    if args.lock:
        saved = json.loads(args.lock.read_text())
        check(saved == digests, "Package contents differ from the verified build")
    if args.record:
        args.record.write_text(json.dumps(digests, indent=2, sort_keys=True) + "\n")
