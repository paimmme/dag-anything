"""Build and exercise offline release artifacts without contacting a registry."""
import argparse
import gzip
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import zipfile
import zlib

ROOT = Path(__file__).resolve().parents[1]
PREFIX = "DAG-Anything"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def source_files():
    listing = (ROOT / "tools/files.txt").read_text(encoding="utf-8").splitlines()
    require(listing == sorted(set(listing)) and len({x.casefold() for x in listing}) == len(listing), "Manifest collision")
    data = {}
    for name in [*listing, "SHA256SUMS"]:
        p = PurePosixPath(name)
        require(name and not p.is_absolute() and ".." not in p.parts and str(p) == name and
                "\\" not in name and ":" not in name and name not in data, "Invalid path in source list")
        item = ROOT / name
        require(item.resolve() == item and stat.S_ISREG(item.lstat().st_mode), f"Not a direct regular file: {name}")
        raw = item.read_bytes()
        raw.decode("utf-8")
        require(not raw.startswith(b"PK\x03\x04") and b"\x00" not in raw, "No nested archives or binary content")
        data[name] = raw
    actual = "".join(digest(data[n]) + "  " + n + "\n" for n in listing).encode()
    require(actual == data["SHA256SUMS"], "Review the diff before refreshing the source manifest")
    return data


def run(args, cwd, env, *, stdin=None):
    proc = subprocess.run(args, cwd=cwd, env=env, input=stdin, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if proc.returncode:
        sys.stderr.buffer.write(proc.stdout + proc.stderr)
        raise RuntimeError(f"{Path(args[0]).name} failed with status {proc.returncode}")
    return proc.stdout.decode("utf-8")


def environment(stage):
    # Keep package-manager state and user configuration out of the checkout and the real home.
    keys = {"PATH", "SYSTEMROOT", "SYSTEMDRIVE", "COMSPEC", "PATHEXT", "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL"}
    env = {k: v for k, v in os.environ.items() if k.upper() in keys}
    home = stage / "home"
    home.mkdir()
    env.update(HOME=str(home), USERPROFILE=str(home), APPDATA=str(home), LOCALAPPDATA=str(home),
               npm_config_cache=str(stage / "cache"), npm_config_userconfig=str(home / "empty.npmrc"),
               npm_config_globalconfig=str(home / "global.npmrc"), npm_config_offline="true",
               npm_config_ignore_scripts="true", npm_config_audit="false", npm_config_fund="false",
               npm_config_update_notifier="false")
    return env


def zip_and_unpack(archive, contents, target):
    with zipfile.ZipFile(archive, "x") as z:
        for name, raw in contents.items():
            member = zipfile.ZipInfo(f"{PREFIX}/{name}", date_time=(1980, 1, 1, 0, 0, 0))
            member.create_system = 3
            member.external_attr = (0o100755 if name == "cli.mjs" else 0o100644) << 16
            z.writestr(member, raw, compress_type=zipfile.ZIP_STORED)
    with zipfile.ZipFile(archive) as z:
        require(z.namelist() == [f"{PREFIX}/{n}" for n in contents] and z.testzip() is None, "ZIP inventory mismatch")
        for name, raw in contents.items():
            entry = z.getinfo(f"{PREFIX}/{name}")
            require(z.read(entry) == raw and stat.S_ISREG(entry.external_attr >> 16), name)
            z.extract(entry, target)
    result = target / PREFIX
    if os.name != "nt":
        (result / "cli.mjs").chmod(0o755)
    return result


def check_tar(path, contents, normalized=False):
    with tarfile.open(path, "r:gz") as tar:
        names = [entry.name for entry in tar]
        require(len(names) == len(contents) and set(names) == {"package/" + n for n in contents},
                "npm package differs from the exact CLI file list")
        for entry in tar.getmembers():
            name = entry.name.removeprefix("package/")
            require(entry.isfile() and entry.size == len(contents[name]), f"Invalid tar member {name}")
            if normalized:
                require(entry.mode == (0o755 if name == "cli.mjs" else 0o644), f"Invalid tar mode: {name}")
            require(tar.extractfile(entry).read() == contents[name], f"Tar bytes differ for {name}")


def canonical_tar(path, members):
    # npm pack can emit different compressed bytes for the same files across Node versions.
    with path.open("xb") as sink, gzip.GzipFile(filename="", mode="wb", fileobj=sink, mtime=0, compresslevel=9) as stream:
        with tarfile.open(fileobj=stream, mode="w|", format=tarfile.USTAR_FORMAT) as tar:
            for name, raw in sorted(members.items()):
                entry = tarfile.TarInfo("package/" + name)
                entry.size = len(raw)
                entry.mode = 0o755 if name == "cli.mjs" else 0o644
                tar.addfile(entry, io.BytesIO(raw))


def package(stage, code, data, pkg, npm, env):
    # Pack from a clean projection, so even npm's implicit README and license patterns cannot add local files.
    working = stage / "npm-input"
    members = {name: data[name] for name in ["package.json", *pkg["files"]]}
    for name, raw in members.items():
        target = working / name
        target.parent.mkdir(exist_ok=True, parents=True)
        target.write_bytes(raw)
    if os.name != "nt":
        (working / "cli.mjs").chmod(0o755)
    info, = json.loads(run([npm, "pack", "--offline", "--ignore-scripts", "--json"], working, env))
    expected = f"{pkg['name']}-{pkg['version']}.tgz"
    require(info["filename"] == expected, "Unexpected package version")
    check_tar(working / expected, members)
    archive = stage / expected
    canonical_tar(archive, members)
    check_tar(archive, members, normalized=True)
    install_test(stage, code, archive, npm, env, pkg["version"])
    return archive, len(members)


def install_test(stage, code, archive, npm, env, version):
    cwd = stage / "consumer 演练 #"
    cwd.mkdir()
    (cwd / "package.json").write_bytes(b'{"name":"scratch-consumer","version":"1.0.0","private":true}\n')
    shutil.copyfile(archive, cwd / "local.tgz")
    policy = ["--prefix", ".", "--offline", "--ignore-scripts", "--no-audit", "--no-fund"]
    run([npm, "install", *policy, "--save-dev", "--save-exact", "./local.tgz"], cwd, env)
    binary = cwd / "node_modules/.bin/dag-anything"
    module = cwd / "node_modules/dag-anything"
    require(module.is_dir(), "Missing installed module")
    if os.name == "nt":
        # Only fixed arguments are passed to cmd. The workspace path is supplied as cwd.
        command = [env["COMSPEC"], "/d", "/c", r".\node_modules\.bin\dag-anything.cmd"]
        require(binary.with_suffix(".cmd").is_file(), "Missing Windows shim")
    else:
        command = [str(binary)]
        require(os.access(binary, os.X_OK), "Missing executable bin link")
    def cli(*args):
        return run([*command, *args], cwd, env)
    require(json.loads(cli("--version"))["version"] == version, "Wrong CLI on PATH")
    for name in ("answer.txt", "desk.txt"):
        shutil.copyfile(code / "examples/en" / name, cwd / name)
    cli("new", "answer.txt", "base", "--source", "desk.txt")
    cli("show", "base", "q2", "--out", "selection.json")
    cli("unknown", "base", "@selection.json", "next", "--reason", "pending")
    result = json.loads(cli("verify", "next", "--parent", "base"))
    require(result["integrity"] == "pass" and result["truth"] == "not_checked", "Invalid review result")
    cli("report", "next", "--lang", "en", "--out", "reader.html")
    require(b"connect-src 'none'" in (cwd / "reader.html").read_bytes(), "Incomplete reader")
    run(["node", "--input-type=module", "-"], cwd, env, stdin=(
        b"import {create} from 'dag-anything'; import {verify} from 'dag-anything/files';"
        b"await create('Local.'); await verify('next');"
    ))
    cache = module / "examples/cache/en/work.json"
    require(json.loads(cli("show", str(cache), "q2"))["effective"]["direction"] == "R", "Installed cache example failed")
    require(json.loads(cli("show", str(cache), "q2", "--without", "s1"))["effective"]["direction"] == "U",
            "Installed withdrawal failed")
    keep = (cwd / "next/state.json").read_bytes()
    run([npm, "uninstall", *policy, "dag-anything"], cwd, env)
    require(not module.exists() and not any(os.path.lexists(str(binary) + suffix) for suffix in ("", ".cmd", ".ps1")),
            "Package or shim survived uninstall")
    config = json.loads((cwd / "package.json").read_text(encoding="utf-8"))
    require("dag-anything" not in config.get("devDependencies", {}) and (cwd / "next/state.json").read_bytes() == keep,
            "Uninstall changed user data or retained the dependency")


def review_checkout(env):
    # A clean ZIP alone says nothing about the separately downloadable Git tree.
    if not os.path.lexists(ROOT / ".git"):
        return None
    run(["node", "tools/check.mjs", "--tracked"], ROOT, env)
    run([sys.executable, "-IB", "tools/review_tree.py"], ROOT, env)
    tree = run(["git", "rev-parse", "HEAD^{tree}"], ROOT, env).strip()
    run([sys.executable, "-IB", "tools/review_tree.py", "--tree", tree], ROOT, env)
    return tree


def release(destination):
    out = destination.resolve()
    require(out != ROOT and ROOT not in out.parents and not os.path.lexists(out), "Use a fresh directory outside the source tree")
    require(sys.version_info >= (3, 10), "Python 3.10+ required")
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    require(npm, "npm is required to test the local CLI package")
    data = source_files()
    with tempfile.TemporaryDirectory(prefix="dag-stage-") as scratch:
        stage = Path(scratch)
        env = environment(stage)
        tree = review_checkout(env)
        tools = {"node": run(["node", "--version"], stage, env).strip(),
                 "npm": run([npm, "--version"], stage, env).strip(), "python": sys.version.split()[0], "zlib": zlib.ZLIB_RUNTIME_VERSION}
        run(["node", "tools/check.mjs"], ROOT, env)
        pkg = json.loads(data["package.json"])
        base = f"{pkg['name']}-{pkg['version']}"
        source = stage / (base + "-source.zip")
        code = zip_and_unpack(source, data, stage / "unpacked")
        run(["node", "tools/check.mjs"], code, env)
        tests = sorted(n for n in data if n.startswith("tests/") and n.endswith(".test.mjs"))
        require(tests, "Missing tests")
        run(["node", "--test", *tests], code, env)
        run(["node", "examples/generate.mjs"], code, env)
        run(["node", "examples/cache/generate.mjs"], code, env)
        run(["node", "tools/figure.mjs"], code, env)
        run(["node", "build.mjs"], code, env)
        run(["node", "tools/check.mjs"], code, env)
        tar, count = package(stage, code, data, pkg, npm, env)
        require(source_files() == data, "Source changed during packaging")
        require(review_checkout(env) == tree, "Git tree changed during packaging")
        lock = {"schema": "dag-distribution/1", "files": {
            PREFIX + "/" + n: {"bytes": len(raw), "sha256": digest(raw)} for n, raw in data.items()}}
        receipt = {"schema":"dag-readback/2", "version":pkg["version"], "distribution":"GitHub Release",
                   "reader":{"file":"index.html","sha256":digest(data["index.html"])},
                   "tools":tools, "sourceFiles":len(data), "cliFiles":count, "tests":tests,
                   "rebuilt":True, "projectInstall":"passed", "uninstall":"passed",
                   "archives":{f.name:digest(f.read_bytes()) for f in [source,tar]}}
        out.mkdir(parents=True, exist_ok=False)
        (out/"index.html").write_bytes(data["index.html"])
        for archive in (source,tar):
            shutil.copyfile(archive, out / archive.name)
        records = {key:(json.dumps(value, indent=2, ensure_ascii=False)+"\n").encode()
                   for key,value in (("lock",lock),("receipt",receipt))}
        for suffix, raw in records.items():
            (out / f"{base}.{suffix}.json").write_bytes(raw)
        expected = {**receipt["archives"], "index.html":receipt["reader"]["sha256"],
                    **{f"{base}.{key}.json":digest(raw) for key,raw in records.items()}}
        actual = {p.name:digest(p.read_bytes()) for p in out.iterdir()}
        require(actual == expected, "Unexpected release contents")
        with (out/"SHA256SUMS").open("xb") as sums:
            sums.write("".join(expected[key]+"  "+key+"\n" for key in sorted(expected)).encode())
        print(json.dumps(receipt,ensure_ascii=False))


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("destination",type=Path)
    release(parser.parse_args().destination)
