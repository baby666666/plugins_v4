#!/usr/bin/env python3
"""Reproduce the x86 offline guest without installing or executing guest binaries."""
from pathlib import Path
import argparse
import gzip
import hashlib
import io
import re
import shutil
import stat
import subprocess
import tarfile
import tempfile
import urllib.request
import zlib


BASE = Path(__file__).resolve().parent
SOURCES = BASE / "sources"
CACHE = BASE / "cache"
OUT = BASE / "out"
ALPINE = "https://dl-cdn.alpinelinux.org/alpine/v3.23/main/x86/"
KEY = "alpine-devel@lists.alpinelinux.org-61666e3f.rsa.pub"
KEY_HASH = "128d34d4aec39b0daedea8163cd8dc24dff36fd3d848630ab97eeb1d3084bbb3"
KERNEL = "linux-6.18.tar.xz"
KERNEL_URL = "https://cdn.kernel.org/pub/linux/kernel/v6.x/" + KERNEL
KERNEL_DIGEST = "88599ffdec96d150c1feb9b261ba93bb0301a9d0e1ad6bef7aeab1f5372cbfc57d8b43c7e902bd8f76921d1dbd8189663c142ea869e51d0e2b483b150ee00fe0"
PACKAGES = (
    ("linux-virt", "6.18.68-r0", "3b3df12c3f396e00f30721c6a414a255af39b322",
     "065e5a4f67d1c081a22c2e884f2b9f26508ce5ccbcc7980e0761aafffd010d86",
     "boot/vmlinuz-virt", "336f7e84d83c053544c0e63fb86c15786afeadc0dc30087845549143ec8e30b0"),
    ("busybox-static", "1.37.0-r31", "8c52e01869b07e2731a88b5744d52829974d0fe9",
     "58789434a5dc114de3165dd4962c9f18365dc8c059ad2aec1953cec2be96045b",
     "bin/busybox.static", "ba73f82727e0b11dd6261541274e1f54144168467110aaa6ad4f710a723419c7"),
)


def digest(path, algorithm="sha256"):
    with path.open("rb") as fd:
        h = hashlib.new(algorithm)
        for block in iter(lambda: fd.read(1024 * 1024), b""):
            h.update(block)
        return h.hexdigest()


def check(condition, what):
    if not condition:
        raise SystemExit("Verification failed: " + str(what))


def obtain(url, path, checksum, offline):
    algo = "sha512" if len(checksum) == 128 else "sha256"
    if not path.exists():
        if offline:
            raise SystemExit("Missing local file: " + str(path))
        print("Downloading", url, flush=True)
        path.parent.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=path.parent) as tmp:
            temp = Path(tmp) / "download"
            with urllib.request.urlopen(url, timeout=90) as response, temp.open("wb") as dst:
                check(response.geturl().startswith("https://"), "non-HTTPS redirect")
                shutil.copyfileobj(response, dst)
            check(digest(temp, algo) == checksum, url)
            temp.replace(path)
    check(digest(path, algo) == checksum, path)
    print(algo, checksum, path.name)


def verify_sources(offline):
    for entry in (BASE / "SHA512SUMS").read_text().splitlines():
        sha, path = entry.split("  ", 1)
        check(digest(BASE / path, "sha512") == sha, path)
    obtain(KERNEL_URL, SOURCES / KERNEL, KERNEL_DIGEST, offline)
    for name, archive, count in (
            ("linux-lts", "aports-linux-lts-3b3df12c.tar.gz", 22),
            ("busybox", "aports-busybox-8c52e018.tar.gz", 76)):
        with tarfile.open(SOURCES / archive, "r:gz") as src:
            folder = "main/" + name + "/"
            build = src.extractfile(folder + "APKBUILD").read().decode()
            checks = re.findall(r"^([0-9a-f]{128})  (.+)$", build, re.MULTILINE)
            check(len(checks) == count, "APKBUILD " + name)
            for expected, filename in checks:
                if filename in {KERNEL, "patch-6.18.68.patch.xz", "busybox-1.37.0.tar.bz2"}:
                    sha = digest(SOURCES / filename, "sha512")
                else:
                    sha = hashlib.sha512(src.extractfile(folder + filename).read()).hexdigest()
                check(sha == expected, filename)
            print(name, count, "APKBUILD source checks passed")


def member(data):
    decoder = zlib.decompressobj(wbits=31)
    body = decoder.decompress(data)
    check(decoder.eof and body, "APK gzip member")
    part = data[:len(data) - len(decoder.unused_data)]
    return tarfile.open(mode="r:", fileobj=io.BytesIO(body)), part, decoder.unused_data


def extract_apk(pkg, offline):
    name, version, commit, expected, artifact, artifact_sha = pkg
    filename = name + "-" + version + ".apk"
    path = CACHE / filename
    obtain(ALPINE + filename, path, expected, offline)
    signature, _, raw = member(path.read_bytes())
    control, signed, data = member(raw)
    key = BASE / "alpine-pub.pem"
    check(digest(key) == KEY_HASH, key)
    with tempfile.TemporaryDirectory(dir=CACHE) as folder:
        sig = Path(folder) / "signature"
        sig.write_bytes(signature.extractfile(".SIGN.RSA." + KEY).read())
        subprocess.run(["openssl", "dgst", "-sha1", "-verify", str(key),
                        "-signature", str(sig)], input=signed, check=True)
    lines = control.extractfile(".PKGINFO").read().decode().splitlines()
    info = dict(s.split(" = ", 1) for s in lines if " = " in s)
    check((info["pkgname"], info["pkgver"], info["arch"], info["commit"]) ==
          (name, version, "x86", commit), filename + " metadata")
    check(hashlib.sha256(data).hexdigest() == info["datahash"], filename + " data")
    body, _, rest = member(data)
    check(not rest, filename + " trailing content")
    if name == "linux-virt":
        config = "config-6.18.68-0-virt"
        check(body.extractfile("boot/" + config).read() == (SOURCES / config).read_bytes(), config)
    result = body.extractfile(artifact).read()
    check(hashlib.sha256(result).hexdigest() == artifact_sha, artifact)
    return result


def initramfs(busybox):
    """Emit Linux newc using fixed UID, GID, device IDs, file order and timestamps."""
    data = io.BytesIO()
    ino = 0

    def align():
        data.write(bytes((-data.tell()) & 3))

    def add(name, mode, file=b"", uid=0, gid=0, major=0, minor=0):
        nonlocal ino
        ino += 1
        if isinstance(file, str):
            file = file.encode()
        name = name.encode() + bytes(1)
        fields = [ino, mode, uid, gid, 2 if stat.S_ISDIR(mode) else 1, 0, len(file),
                  0, 0, major, minor, len(name), 0]
        data.write(b"070701" + b"".join(f"{v:08x}".encode() for v in fields))
        data.write(name)
        align()
        data.write(file)
        align()

    for path in ["bin", "sbin", "usr", "usr/bin", "usr/sbin", "proc", "sys",
                 "dev", "etc", "home", "root", "run", "var", "var/tmp"]:
        add(path, stat.S_IFDIR | 0o755)
    for path in ["home/guest", "work"]:
        add(path, stat.S_IFDIR | 0o755, uid=1000, gid=1000)
    add("tmp", stat.S_IFDIR | 0o1777)
    for k, a, b in [("console", 5, 1), ("null", 1, 3), ("ttyS0", 4, 64)]:
        add("dev/" + k, stat.S_IFCHR | 0o600, major=a, minor=b)
    add("etc/passwd", stat.S_IFREG | 0o644,
        "root:!:0:0:Guest init:/root:/bin/false\nguest:!:1000:1000:Offline Linux:/home/guest:/bin/sh\n")
    add("etc/group", stat.S_IFREG | 0o644, "root:x:0:\nguest:x:1000:\n")
    add("etc/shells", stat.S_IFREG | 0o644, "/bin/sh\n")
    add("etc/guest-alpine", stat.S_IFREG | 0o444)
    add("etc/os-release", stat.S_IFREG | 0o644,
        'NAME="Offline Linux"\nID=offline-linux\nPRETTY_NAME="Offline Linux (Alpine 3.23 kernel and BusyBox)"\n')
    add("bin/busybox", stat.S_IFREG | 0o755, busybox)
    add("bin/sh", stat.S_IFLNK | 0o777, "busybox")
    add("init", stat.S_IFREG | 0o755, (BASE / "init").read_bytes())
    add("TRAILER!!!", 0)
    data.write(bytes((-data.tell()) % 512))
    buf = io.BytesIO()
    with gzip.GzipFile(mode="wb", filename="", fileobj=buf, mtime=0, compresslevel=9) as g:
        g.write(data.getvalue())
    return buf.getvalue()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("sources", "guest", "pack"))
    parser.add_argument("--offline", action="store_true", help="Do not download anything")
    parser.add_argument("--kernel", type=Path, help="Local x86 kernel for pack")
    parser.add_argument("--busybox", type=Path, help="Local x86 static BusyBox for pack")
    opts = parser.parse_args()
    if opts.action == "sources":
        verify_sources(opts.offline)
        return
    if opts.action == "guest":
        kernel, busybox = [extract_apk(pkg, opts.offline) for pkg in PACKAGES]
    else:
        if not (opts.kernel and opts.busybox):
            parser.error("pack requires --kernel and --busybox")
        kernel, busybox = opts.kernel.read_bytes(), opts.busybox.read_bytes()
    check(kernel[0x202:0x206] == b"HdrS", "Linux bzImage")
    check(busybox.startswith(b"\x7fELF\x01\x01") and busybox[18:20] == b"\x03\x00",
          "x86 32-bit BusyBox")
    OUT.mkdir(exist_ok=True)
    for filename, data in [("vmlinuz-virt", kernel), ("initramfs.cpio.gz", initramfs(busybox))]:
        path = OUT / filename
        path.write_bytes(data)
        print(digest(path), " out/" + filename)


if __name__ == "__main__":
    main()
