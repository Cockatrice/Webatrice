"""Deploy a verified Webatrice app release from the manual Deploy workflow."""

import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys
import tarfile
import tempfile
import time
from urllib.parse import quote

REPO = "Cockatrice/Webatrice"
SITES = {"stage": "https://webatrice.beta.cockatrice.us", "prod": "https://play.cockatrice.us"}
SHA = re.compile(r"[0-9a-f]{40}")
NUMBER = r"(?:0|[1-9][0-9]*)"
MARKER = "webatrice-environment.txt"
AMBIGUOUS = f"Cannot distinguish this unmarked site. Check both sites or seed {MARKER} at a verified web root."
JS_PREFIX = b"window.Cockatrice = window.Cockatrice || {};\nwindow.Cockatrice.env = "
DISABLED = b'{"RR_GA_KEY":""}'


class DeployError(Exception):
    pass


def require(condition, reason):
    if not condition:
        raise DeployError(reason)


def run(*args):
    # Never forward SSH/rsync diagnostics, the remote file list or site responses
    # into public logs. A command failure must stop before the next operation.
    child_env = {k: v for k, v in os.environ.items() if k not in ("DEPLOY_KEY", "KNOWN_HOSTS", "DEPLOY_USER", "DEPLOY_HOST")}
    result = subprocess.run(args, env=child_env, capture_output=True, stdin=subprocess.DEVNULL)
    if result.returncode:
        error = f"{args[0]} failed (exit {result.returncode})"
        if args[0] == "ssh-keygen":
            error += ". Check RR_KNOWN_HOSTS for the verified [host]:4924 entry."
        elif args[0] == "rsync":
            for marker, hint in [(b"Host key verification failed", "SSH host key verification failed"),
                                 (b"Permission denied (publickey", "SSH authentication failed"),
                                 (b"Connection timed out", "SSH connection timed out"),
                                 (b"Connection refused", "SSH connection refused")]:
                if marker in result.stderr:
                    error += f". {hint}."
                    break
        raise DeployError(error)
    return result.stdout


def report(message):
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
        print(message, file=summary)
    print(message)


def release_sha(tag):
    # A release's target_commitish can be a branch or ignored for an existing tag.
    ref = json.loads(run("gh", "api", f"repos/{REPO}/git/ref/tags/{tag}"))
    require(ref["ref"] == f"refs/tags/{tag}", "Wrong tag")
    obj = ref["object"]
    if obj["type"] == "tag" and SHA.fullmatch(obj["sha"]):
        obj = json.loads(run("gh", "api", f"repos/{REPO}/git/tags/{obj['sha']}"))["object"]
    require(obj["type"] == "commit" and SHA.fullmatch(obj["sha"]), "Expected an app tag pointing to a commit")
    return obj["sha"]


def extract(archive, sha):
    require(not Path("build").exists(), "Use a clean checkout")
    with tarfile.open(archive, "r:gz") as bundle:
        names = set()
        for entry in bundle:
            parts = entry.name.split("/")
            require(parts[0] == "build" and all(p and not p.startswith(".") for p in parts)
                    and (entry.isdir() or entry.isfile()) and entry.name not in names,
                    "Expected only unique app files and directories under build/")
            names.add(entry.name)
        require(not {"build/env.js", "build/env.json"} <= names, "Ambiguous runtime config in archive")
        bundle.extractall(filter="data")
    require(Path("build/version.txt").read_bytes() in (sha.encode(), f"{sha}\n".encode()),
            "Archive commit does not match the release tag")
    require(Path("build/index.html").is_file() and Path("build/index.html").stat().st_size,
            "Missing app index")


def prepare(tag):
    match = re.fullmatch(rf"@cockatrice/webatrice@({NUMBER}\.{NUMBER}\.{NUMBER})", tag)
    require(match, "Select an explicit stable @cockatrice/webatrice release tag")
    name = f"webatrice-{match[1]}.tar.gz"
    release = json.loads(run("gh", "api", f"repos/{REPO}/releases/tags/{quote(tag, safe='')}"))
    require(release["tag_name"] == tag and not release["draft"] and not release["prerelease"],
            "Expected a published stable app release")
    archives = [a for a in release["assets"] if re.fullmatch("webatrice-.*[.]tar[.]gz", a["name"])]
    require(len(archives) == 1 and archives[0]["name"] == name, "Expected one matching app archive")
    sha = release_sha(tag)
    with tempfile.TemporaryDirectory() as directory:
        archive = str(Path(directory) / name)
        run("gh", "release", "download", tag, "--repo", REPO, "--pattern", name, "--dir", directory)
        if digest := archives[0].get("digest"):
            with open(archive, "rb") as file:
                require(digest == "sha256:" + hashlib.file_digest(file, "sha256").hexdigest(),
                        "Downloaded bytes differ from the selected release asset")
        run("gh", "attestation", "verify", archive, "--repo", REPO,
            "--signer-workflow", f"{REPO}/.github/workflows/release.yml",
            "--source-ref", "refs/heads/master", "--source-digest", sha)
        extract(archive, sha)
    report(f"Verified {tag} at {sha}")
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        print(f"sha={sha}", file=output)


def get(site, name, optional=False):
    reply = run("curl", "--silent", "--max-time", "10", "--max-filesize", "1048576",
                "--header", "Cache-Control: no-cache", "--write-out", "%{http_code}", f"{site}/{name}")
    status = reply[-3:].decode() if reply[-3:].isdigit() else "invalid status"
    if optional and status == "404":
        return None
    require(status == "200" and reply[:-3], f"Expected nonempty {site}/{name}, got HTTP {status}")
    return reply[:-3]


def marker(site):
    return f"{site}\n".encode()


def public_files(site):
    version = get(site, "version.txt")
    require(re.fullmatch(rb"[0-9a-f]{40}\n?", version), f"Invalid public version at {site}")
    index = get(site, "index.html")
    require(re.search(rb"<html(?:\s|>)", index, re.I), f"Invalid public index at {site}")
    files = {"version.txt": version, "index.html": index}
    identity = get(site, MARKER, optional=True)
    # Some SPA hosts serve index.html for an unknown path.
    if identity is not None and identity != index:
        require(identity == marker(site), f"Wrong environment marker at {site}. Check the web root.")
        files[MARKER] = identity
    return files


def measurement_id(name, body):
    # Recognize only the deployed legacy JS assignment or the JSON config.
    if name == "env.js":
        require(body.startswith(JS_PREFIX) and body.rstrip().endswith(b";"), AMBIGUOUS)
        body = body[len(JS_PREFIX):].rstrip()[:-1].replace(b" RR_GA_KEY:", b' "RR_GA_KEY":')
    match = re.fullmatch(rb'\s*\{\s*"RR_GA_KEY"\s*:\s*"((?:G-[A-Z0-9]+)?)"\s*\}\s*', body)
    require(match, AMBIGUOUS)
    return match[1]


def check_peer(site, files, release):
    if site == SITES["stage"] and MARKER in files:
        return
    peer = SITES["stage"] if site == SITES["prod"] else SITES["prod"]
    other = public_files(peer)
    if peer == SITES["stage"]:
        require(all(other[k] == v for k, v in release.items()), "Verify this release on staging first")
    if MARKER in files or MARKER in other:
        return
    if files["version.txt"].strip() != other["version.txt"].strip():
        return
    # Equal unmarked builds need independent evidence. Compare the active
    # setting, then require the same public config bytes at the SSH root.
    name = "env.js" if b'src="/env.js"' in files["index.html"] else "env.json"
    body = get(site, name)
    require(measurement_id(name, body) != measurement_id(name, get(peer, name)), AMBIGUOUS)
    files[name] = body


def prepare_upload(site):
    # The workflow fills the format shipped by the archive. With no deletion
    # pass we must actively disable the other format on upgrade and rollback.
    config = {"env.json": DISABLED + b"\n", "env.js": JS_PREFIX + DISABLED + b";\n"}
    for name, disabled in config.items():
        path = Path("build", name)
        if not path.exists():
            path.write_bytes(disabled)
        config[name] = path.read_bytes()
    Path("build", MARKER).write_bytes(marker(site))
    return config


def sync(env):
    target = env["TARGET"]
    site = SITES.get(target)
    require(site and env["SITE_URL"] in (site, site + "/"), "Check SITE_URL for the selected environment")
    expected, current = env["EXPECTED_SHA"], env["CURRENT_SHA"]
    require(SHA.fullmatch(expected) and (not current or SHA.fullmatch(current)), "Expected a full commit SHA")
    release = {name: Path("build", name).read_bytes() for name in ("version.txt", "index.html")}
    require(release["version.txt"].decode().strip() == expected, "Release changed after verification")
    files = public_files(site)
    live = files["version.txt"].decode().strip()
    require(not current or current == live, "The live commit changed. Preview again.")
    # A failed peer check must prevent uploads, but still allow a diagnostic
    # comparison of this site's public files and its pinned SSH destination.
    blocker = None
    try:
        check_peer(site, files, release)
    except DeployError as error:
        blocker = str(error)
    config = prepare_upload(site)

    user, host = env["DEPLOY_USER"], env["DEPLOY_HOST"]
    require(re.fullmatch(r"[a-zA-Z0-9_][a-zA-Z0-9_.-]*", user)
            and re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]*", host)
            and env["DEPLOY_KEY"] and env["KNOWN_HOSTS"], "Check the environment's SSH settings")

    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        key, pins = root / "key", root / "known_hosts"
        key.touch(mode=0o600)
        key.write_text(env["DEPLOY_KEY"].rstrip() + "\n")
        pins.write_text(env["KNOWN_HOSTS"].rstrip() + "\n")
        run("ssh-keygen", "-F", f"[{host}]:4924", "-f", str(pins))
        ssh = shlex.join(["ssh", "-F", "/dev/null", "-p", "4924", "-i", str(key),
                          "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes", "-o", "ConnectTimeout=15",
                          "-o", "StrictHostKeyChecking=yes", "-o", "UpdateHostKeys=no",
                          "-o", "GlobalKnownHostsFile=/dev/null",
                          "-o", f"UserKnownHostsFile={pins}"])

        def rsync(*args):
            return run("rsync", "-e", ssh, "--checksum", "--out-format=%i", "--timeout=60",
                       *args, f"{user}@{host}:./")

        # No remote shell or listing. Compare only known public files.
        for name, body in files.items():
            (root / name).write_bytes(body)
        changes = rsync("--dry-run", *(str(root / name) for name in files))
        require(not changes, "The SSH destination differs from the public site. Check the account and web root.")
        if MARKER not in files:
            # --ignore-existing skips *any* existing marker, including an
            # unexpected link. Only a new regular file is safe to bootstrap.
            change = rsync("--dry-run", "--ignore-existing", f"build/{MARKER}")
            require(change in (b"<f+++++++++\n", b">f+++++++++\n"), "Unexpected marker at the SSH destination")
        if blocker:
            report("SSH authentication and public file comparison passed. Deployment blocked. No files uploaded.")
            if target == "stage" and blocker != AMBIGUOUS:
                report(AMBIGUOUS)
            raise DeployError(blocker)
        if MARKER not in files:
            report(f"First deployment will add {MARKER} for {site}.")
        options = ("--recursive", "--delay-updates", "build/")
        preview = rsync("--dry-run", *options)
        report(f"Current SHA for {site} is {live}. Previewed changes: {len(preview.splitlines())}.")
        if not current:
            report("Dry run complete. No files uploaded.")
            return
        rsync(*options)

    for attempt in range(10):
        try:
            if (public_files(site) == {**release, MARKER: marker(site)}
                    and all(get(site, name) == body for name, body in config.items())
                    and get(site, "env.json?sw-disable") == config["env.json"]):
                report(f"Verified {site} serving {expected}")
                return
        except DeployError:
            pass
        if attempt < 9:
            time.sleep(5)
    raise DeployError("Upload completed but public verification failed. Check the site, marker and config caches.")


if __name__ == "__main__":
    try:
        if sys.argv[1] == "prepare":
            prepare(os.environ["RELEASE_TAG"])
        elif sys.argv[1] == "sync":
            sync(os.environ)
        else:
            raise DeployError("Expected prepare or sync")
    except DeployError as error:
        sys.exit(str(error))
