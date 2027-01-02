"""Deploy a verified app release manually, or the latest tested master commit to the beta site."""

import hashlib
import json
import os
from pathlib import Path
import re
import secrets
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
CREATED = (b"<f+++++++++\n", b">f+++++++++\n")
# The test body is 64 hex digits and a newline. Check the same options before creating it.
PROOF_CLEANUP = ("--existing", "--remove-source-files", "--max-size=65")
AMBIGUOUS = f"Cannot distinguish this unmarked site. Check both sites or seed {MARKER} at a verified web root."
JS_PREFIX = b"window.Cockatrice = window.Cockatrice || {};\nwindow.Cockatrice.env = "
DISABLED = b'{"RR_GA_KEY":""}'
# Pre-worker releases never update an existing registration themselves.
# Retire it on the browser's next update without reloading any open tab.
RETIRE_SW = b"""self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      const prefix = 'webatrice:' + new URL(self.registration.scope).pathname + ':';
      const names = await caches.keys();
      await Promise.all(names.filter(name => name.startsWith(prefix)).map(name => caches.delete(name)));
    } finally {
      await self.registration.unregister();
    }
  })());
});
"""


class DeployError(Exception):
    pass


class Unavailable(DeployError):
    """An explicit upstream outage, never a redirect, TLS error or malformed response."""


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
        require(f"build/{MARKER}" not in names, "Release contains an environment marker")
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
    worker = Path("build/sw.js")
    if match[1] in ("5.1.0", "5.2.0", "5.3.0"):
        require(not worker.exists(), "Unexpected service worker in legacy release")
        worker.write_bytes(RETIRE_SW)
    else:
        require(worker.is_file() and worker.stat().st_size, "Missing service worker in release")
    report(f"Verified {tag} at {sha}")
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        print(f"sha={sha}", file=output)


def prepare_beta(archive, sha):
    """Extract the build of a tested master commit, passed between jobs of one workflow run."""
    require(SHA.fullmatch(sha), "Expected a full commit SHA")
    extract(archive, sha)
    worker = Path("build/sw.js")
    require(worker.is_file() and worker.stat().st_size, "Missing service worker in build")
    report(f"Checked the build of {sha}")


def serves_newer(live, sha):
    status = json.loads(run("gh", "api", f"repos/{REPO}/compare/{sha}...{live}"))["status"]
    require(status in ("ahead", "behind", "identical", "diverged"), "Cannot compare the live and tested commits")
    return status == "ahead"


def get(site, name, optional=False):
    reply = run("curl", "--disable", "--silent", "--max-time", "10", "--max-filesize", "1048576",
                "--header", "Cache-Control: no-cache", "--write-out", "%{http_code}", f"{site}/{name}")
    status = reply[-3:].decode() if reply[-3:].isdigit() else "invalid status"
    if status in ("502", "503", "504", "520", "521", "522", "523", "524"):
        raise Unavailable(f"Unavailable {site}/{name}, HTTP {status}")
    if optional and status == "404":
        return None
    require(status == "200" and reply[:-3], f"Expected nonempty {site}/{name}, got HTTP {status}")
    return reply[:-3]


def marker(site):
    return f"{site}\n".encode()


def public_files(site, version=None):
    if version is None:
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


def require_outage(name):
    try:
        get(SITES["prod"], name, optional=True)
    except Unavailable:
        return
    raise DeployError("Production responded during the staging check. Verify the web roots and preview again.")


def check_peer(site, files, release):
    """Return whether an unmarked staging root still needs a public challenge."""
    if site == SITES["prod"]:
        stage = SITES["stage"]
        require(public_files(stage) == {**release, MARKER: marker(stage)}
                and get(stage, "sw.js") == Path("build/sw.js").read_bytes(),
                "Verify this release on staging first")
        return False

    peer = SITES["prod"]
    try:
        version = get(peer, "version.txt")
    except Unavailable:
        # Mixed responses or a later failed request are not evidence of an outage.
        require_outage("index.html")
        require_outage(MARKER)
        return MARKER not in files

    other = public_files(peer, version)
    if MARKER not in files and MARKER not in other and version.strip() == files["version.txt"].strip():
        # Equal unmarked builds need distinct active settings, also checked over SSH.
        name = "env.js" if b'src="/env.js"' in files["index.html"] else "env.json"
        body = get(site, name)
        require(measurement_id(name, body) != measurement_id(name, get(peer, name)), AMBIGUOUS)
        files[name] = body
    return False


def prove_staging(root, rsync, destination):
    name = f"webatrice-check-{secrets.token_hex(16)}.txt"
    body = secrets.token_hex(32).encode() + b"\n"
    directory = root / "proof"
    directory.mkdir()
    path = directory / name
    path.write_bytes(body)
    path.chmod(0o444)
    # A changed source must never be accepted by the cleanup transfer.
    directory.chmod(0o500)
    require(not os.access(directory, os.W_OK), "Staging proof requires an unprivileged runner")
    report(f"Testing staging with {name}. If interrupted, ask the host administrator to inspect this file.")
    try:
        created = run(*rsync, "--ignore-existing", str(path), destination)
        require(created in CREATED, "No confirmation of a new file")
    except DeployError as error:
        raise DeployError(f"Creation uncertain. Have the host administrator inspect {name}. {error}") from error
    try:
        require(get(SITES["stage"], name) == body, "Staging did not serve the exact test file")
        require_outage(name)
    finally:
        try:
            require(not run(*rsync, "--dry-run", str(path), destination), "Test file changed")
            # Pull exactly our file into its read-only directory. An equal checksum
            # acknowledges it without writing. A replacement cannot be copied, so
            # --remove-source-files won't remove it. Confirm absence afterwards.
            result = run(*rsync, *PROOF_CLEANUP, destination + name, str(directory) + "/")
            require(not result and run(*rsync, "--dry-run", "--ignore-existing", str(path), destination)
                    in CREATED, "Test file removal was not confirmed")
        except DeployError as error:
            raise DeployError(f"Cleanup uncertain. Have the host administrator inspect {name}. {error}") from error


def prepare_upload():
    # The workflow fills the format shipped by the archive. With no deletion
    # pass we must actively disable the other format on upgrade and rollback.
    config = {"env.json": DISABLED + b"\n", "env.js": JS_PREFIX + DISABLED + b";\n"}
    for name, disabled in config.items():
        path = Path("build", name)
        if not path.exists():
            path.write_bytes(disabled)
        config[name] = path.read_bytes()
    return {**config, "sw.js": Path("build/sw.js").read_bytes()}


def sync_beta(env):
    """Deploy to staging without a preview. It can't select production or set up a new site."""
    sync({**env, "TARGET": "stage", "CURRENT_SHA": ""}, automatic=True)


def sync(env, automatic=False):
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
    if automatic:
        require(MARKER in files, f"Missing {MARKER}. Set up staging with the manual Deploy workflow first.")
        # CI runs can finish out of order. Equal commits upload again to repair a partial deployment.
        if serves_newer(live, expected):
            report(f"Skipped {expected}. {site} already serves a newer commit, {live}.")
            return
        current = live
    config = prepare_upload()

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

        rsync = ("rsync", "-e", ssh, "--checksum", "--out-format=%i", "--timeout=60")
        destination = f"{user}@{host}:./"
        identity = root / MARKER
        identity.write_bytes(marker(site))
        identity.chmod(0o644)

        def check_destination():
            require(public_files(site) == files, "Public site changed. Preview again.")
            compare = files.copy()
            challenge = check_peer(site, compare, release)
            for name, body in compare.items():
                (root / name).write_bytes(body)
            changes = run(*rsync, "--dry-run", *(str(root / name) for name in compare), destination)
            require(not changes, "The SSH destination differs from the public site. Check the account and web root.")
            if MARKER not in files:
                change = run(*rsync, "--dry-run", "--ignore-existing", str(identity), destination)
                require(change in CREATED, "Unexpected marker at the SSH destination")
            return challenge

        challenge = check_destination()
        if MARKER not in files:
            report(f"First deployment will add {MARKER} for {site}.")
        if challenge:
            # A non-recursive pull skips the directory. Restricted accounts can
            # reject readback or removal here, before we create a file.
            empty = root / "empty"
            empty.mkdir()
            try:
                run(*rsync, "--dry-run", *PROOF_CLEANUP, destination, str(empty) + "/")
            except DeployError as error:
                raise DeployError(
                    f"Cannot confirm staging cleanup permissions. Have the host administrator "
                    f"verify the staging root and create the missing {MARKER}. {error}"
                ) from error
            report("Production is unavailable. Applying will first create, verify and remove one staging test file.")
        options = ("--recursive", "--delay-updates", f"--exclude=/{MARKER}", "build/", destination)
        preview = run(*rsync, "--dry-run", *options)
        report(f"Current SHA for {site} is {live}. Previewed changes: {len(preview.splitlines())}.")
        if not current:
            report("Dry run complete. No files uploaded.")
            return
        require(check_destination() == challenge, "Peer status changed. Preview again.")
        if challenge:
            prove_staging(root, rsync, destination)
            require(check_destination(), "Peer status changed. Preview again.")
        if MARKER not in files:
            created = run(*rsync, "--ignore-existing", str(identity), destination)
            require(created in CREATED, "Marker creation was not confirmed. Inspect the destination.")
            files[MARKER] = marker(site)
            check_destination()
        run(*rsync, *options)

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
    raise DeployError("Upload completed but public verification failed. Check the site, marker, worker and config caches.")


if __name__ == "__main__":
    try:
        if sys.argv[1] == "prepare":
            prepare(os.environ["RELEASE_TAG"])
        elif sys.argv[1] == "sync":
            sync(os.environ)
        elif sys.argv[1] == "prepare-beta":
            prepare_beta(os.environ["ARCHIVE"], os.environ["EXPECTED_SHA"])
        elif sys.argv[1] == "sync-beta":
            sync_beta(os.environ)
        else:
            raise DeployError("Expected prepare, sync, prepare-beta, or sync-beta")
    except DeployError as error:
        sys.exit(str(error))
