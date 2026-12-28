"""Check a proposed Git tree against the source and release inventories, without changing it."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
EXTRAS = "tools/repo-only.txt"
FILES = "tools/files.txt"


def need(ok, message):
    if not ok:
        raise ValueError(message)


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def approved(raw):
    lines=raw.decode().splitlines()
    need(bool(lines) and lines==sorted(set(lines)), "Inventory must be nonempty, sorted and unique.")
    for line in lines:
        name=PurePosixPath(line)
        need(not name.is_absolute() and str(name)==line and ".." not in name.parts and
             not re.search(r"[:\\\x00-\x1f]", line) and line.strip()==line and bool(line), "Invalid inventory path.")
    return set(lines)


def safe(text):
    return not re.search(r"(?i)(/(users|home)/[^/\s]+/|[A-Z]:\\Users\\[^\\]+\\|[/]var[/]folders[/]|ghp_[A-Za-z0-9_]{20,}|sk-proj-[A-Za-z0-9_-]{20,}|-----BEGIN (?:RSA )?PRIVATE KEY-----)",text)


EXAMPLE_WORK = re.compile(r"examples/(?:cache/)?(?:en|zh)/work\.json")
LOCAL_OUTPUT = re.compile(
    r".*\.local|README\.local\..*|\.env(?:\..*)?|focus-.*\.json|"
    r"(?:review(?:\.(?:studio|desk))?|request|handoff|state|receipt|work)(?:[ ._(-].*)?\.json|"
    r"review(?:[ ._(-].*)?\.html", re.I)


def private_path(name):
    return not EXAMPLE_WORK.fullmatch(name) and any(LOCAL_OUTPUT.fullmatch(p) for p in name.split("/"))


def inventory(paths,read):
    bundled=approved(read(FILES))
    separate=approved(read(EXTRAS))
    need(not (bundled & separate) and FILES in bundled and EXTRAS in separate and
         "SHA256SUMS" not in bundled|separate, "Overlapping or incomplete policy.")
    allowed=bundled|separate|{"SHA256SUMS"}
    need(not any(map(private_path, allowed)), "Local review inputs are private.")
    package = json.loads(read("package.json"))
    npm = package.get("files") if isinstance(package, dict) else None
    need(isinstance(npm, list) and all(isinstance(n, str) for n in npm), "Invalid npm inventory.")
    need(package.get("private") is True and package.get("license")=="MIT" and package.get("author")=="paimmme",
         "Unexpected licensing or registry policy.")
    need(not any(map(private_path, npm)), "Local review inputs are private.")
    need(set(npm) <= bundled, "npm inventory exceeds source inventory.")
    need("tools/review_tree.py" in separate and "cli.mjs" in bundled,"Incomplete inventory.")
    need(paths==allowed,f"Unexpected paths: {len(paths-allowed)}. Missing paths: {len(allowed-paths)}. Review the local inventory.")
    need(len(allowed)==len({unicodedata.normalize("NFC",n).casefold() for n in allowed}),"Filename collision.")
    manifest=[]
    for path in sorted(allowed-{"SHA256SUMS"}):
        raw=read(path)
        need(not raw.startswith((b"PK\x03\x04",b"\xef\xbb\xbf")) and b"\x00" not in raw and b"\r" not in raw and safe(path+"\n"+raw.decode('utf8')),"Review binary, credential or local path in the source tree.")
        if path in bundled:
            manifest.append(hashlib.sha256(raw).hexdigest()+"  "+path+"\n")
    return "".join(manifest).encode(),{"gitFiles":len(paths),"releaseFiles":len(bundled)+1,"repositoryOnly":len(separate)}


def snapshot(ref):
    if ref:
        need(re.fullmatch(r"HEAD|[a-f0-9]{40}|[a-f0-9]{64}",ref),"Pass HEAD or an object ID.")
        lines=git("ls-tree","--full-tree","-rz",ref)
    else:
        lines=git("ls-files","--stage","-z")
    objects={}
    for line in lines.split(b"\x00"):
        if not line:continue
        meta,name=line.split(b"\t",1)
        mode,kind,tail=meta.decode().split()
        path=name.decode()
        want="100755" if path=="cli.mjs" else "100644"
        need(mode==want and ((ref and kind=="blob") or (not ref and tail=="0")),"Unexpected mode, link or merge conflict.")
        need(path not in objects, "Repeated path.")
        objects[path]=tail if ref else kind
    def read(name):
        need(name in objects,"Missing required file.")
        return git("cat-file","blob",objects[name])
    data,counts=inventory(set(objects),read)
    need(data==read("SHA256SUMS"),"The reviewed manifest does not match the Git bytes.")
    return counts


def proposal(output):
    def read(name):
        path=ROOT/name
        need(path.is_file() and path.resolve()==path,"Missing or indirect source file.")
        return path.read_bytes()
    names=approved(read(FILES))|approved(read(EXTRAS))|{"SHA256SUMS"}
    data,counts=inventory(names,read)
    need(not output.resolve().is_relative_to(ROOT),"Use a fresh file outside the project.")
    with output.open("xb") as f:
        f.write(data)
    return {**counts,"mode":"proposed manifest for listed worktree files only"}


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    group=parser.add_mutually_exclusive_group()
    group.add_argument("--tree",help="Check HEAD or a full object ID instead of the Git index.")
    group.add_argument("--manifest-to",type=Path,help="Propose a new release manifest without changing tracked files.")
    a=parser.parse_args()
    try:
        print(json.dumps(proposal(a.manifest_to) if a.manifest_to else snapshot(a.tree)))
    except (ValueError,OSError,subprocess.CalledProcessError) as e:
        print(str(e),file=sys.stderr)
        sys.exit(1)
