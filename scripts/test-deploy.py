"""Offline regression tests. No GitHub, SSH or site access."""

from contextlib import chdir
from io import BytesIO
import json
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile
import unittest
from unittest.mock import patch

import deploy


TAG = "@cockatrice/webatrice@5.3.0"
ARCHIVE = "webatrice-5.3.0.tar.gz"
OLD, NEW = "a" * 40, "b" * 40
LIVE = (f"{OLD}\n".encode(), b"<html>live</html>")
NEXT = (f"{NEW}\n".encode(), b"<html>next</html>")


class Deployment(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(chdir(directory))
        self.enterContext(patch.dict(os.environ, GITHUB_STEP_SUMMARY="summary", GITHUB_OUTPUT="output"))
        self.enterContext(patch("deploy.time.sleep"))
        self.run = self.enterContext(patch("deploy.run", side_effect=self.command))
        self.release = {"tag_name": TAG, "draft": False, "prerelease": False, "assets": [{"name": ARCHIVE}]}
        self.ref = {"ref": f"refs/tags/{TAG}", "object": {"type": "commit", "sha": NEW}}
        self.files = {"build/version.txt": NEXT[0], "build/index.html": NEXT[1], "build/env.json": b"{}"}
        self.env = dict(TARGET="stage", SITE_URL=deploy.SITES["stage"], EXPECTED_SHA=NEW, CURRENT_SHA="",
                        DEPLOY_USER="user", DEPLOY_HOST="target.invalid", DEPLOY_KEY="dummy", KNOWN_HOSTS="dummy")
        self.sites = {"stage": LIVE, "prod": LIVE}
        self.markers = {t: deploy.marker(site) for t, site in deploy.SITES.items()}
        self.config = {t: {"env.json": deploy.DISABLED} for t in deploy.SITES}
        self.offline = set()
        self.remote = None
        self.changes = b""
        self.probes = self.writes = 0

    def file(self, target, name):
        if name == deploy.MARKER:
            return self.markers[target]
        if name.startswith("env."):
            return self.config[target].get(name.split("?")[0])
        return self.sites[target][("version.txt", "index.html").index(name)]

    def command(self, *args):
        if args[:2] == ("gh", "api"):
            if "/releases/tags/" in args[2]:
                return json.dumps(self.release)
            if "/git/ref/tags/" in args[2]:
                return json.dumps(self.ref)
            if "/git/tags/" in args[2]:
                return json.dumps({"object": {"type": "commit", "sha": NEW}})
        if args[:3] == ("gh", "release", "download"):
            self.assertEqual(args[3:-1], (TAG, "--repo", deploy.REPO, "--pattern", ARCHIVE, "--dir"))
            with tarfile.open(Path(args[-1]) / ARCHIVE, "w:gz") as archive:
                for name, data in self.files.items():
                    entry = tarfile.TarInfo(name)
                    if data is None:
                        entry.type, entry.linkname = tarfile.SYMTYPE, "../outside"
                    else:
                        entry.size = len(data)
                    archive.addfile(entry, BytesIO(data))
            return b""
        if args[:3] == ("gh", "attestation", "verify"):
            self.assertEqual(args[4:], ("--repo", deploy.REPO,
                                        "--signer-workflow", f"{deploy.REPO}/.github/workflows/release.yml",
                                        "--source-ref", "refs/heads/master", "--source-digest", NEW))
            return b""
        if args[0] == "curl":
            site, name = args[-1].rsplit("/", 1)
            target = next(t for t in deploy.SITES if deploy.SITES[t] == site)
            if target in self.offline:
                return b"unavailable521"
            data = self.file(target, name)
            return b"404" if data is None else data + b"200"
        if args[0] == "ssh-keygen":
            self.assertEqual(args[1:4], ("-F", "[target.invalid]:4924", "-f"))
            return b""
        if args[0] == "rsync":
            self.assertIn("StrictHostKeyChecking=yes", args[2])
            self.assertIn("UserKnownHostsFile=", args[2])
            self.assertIn("--checksum", args)
            self.assertIn("--out-format=%i", args)
            self.assertNotIn("--delete", args)
            self.assertEqual(args[-1], "user@target.invalid:./")
            remote = self.remote or self.env["TARGET"]
            if "build/" not in args:
                self.assertIn("--dry-run", args)
                if "--ignore-existing" in args:
                    self.assertEqual(Path(args[-2]).name, deploy.MARKER)
                    return b"<f+++++++++\n" if self.markers[remote] is None else b""
                self.probes += 1
                paths = [Path(p) for p in args[args.index("--dry-run")+1:-1]]
                self.assertTrue({"version.txt", "index.html"} <= {p.name for p in paths})
                if any(p.read_bytes() != self.file(remote, p.name) for p in paths):
                    return b"<fc.T......\n"
                return self.changes
            if "--dry-run" in args:
                return b">fc.T......\n"
            self.writes += 1
            self.sites[remote] = NEXT
            self.markers[remote] = Path("build", deploy.MARKER).read_bytes()
            self.config[remote] = {n: Path("build", n).read_bytes() for n in ("env.js", "env.json")}
            return b""
        self.fail(f"Unexpected command: {args[0]}")

    def test_annotated_tag_and_legacy_config(self):
        self.ref["object"] = {"type": "tag", "sha": "c" * 40}
        del self.files["build/env.json"]
        self.files["build/env.js"] = b"legacy"
        deploy.prepare(TAG)
        self.assertEqual(Path("output").read_text(), f"sha={NEW}\n")
        self.assertEqual(Path("build/env.js").read_bytes(), b"legacy")
        self.env["CURRENT_SHA"] = OLD
        self.config["stage"]["env.json"] = b'{"RR_GA_KEY":"G-STALE"}'
        deploy.sync(self.env)
        self.assertEqual(self.config["stage"]["env.json"], deploy.DISABLED + b"\n")
        self.assertEqual(self.config["stage"]["env.js"], b"legacy")

    def test_invalid_release_or_provenance(self):
        for tag in ["", "@cockatrice/sockatrice@5.3.0", TAG + "-rc.1", TAG + "\ninjected"]:
            self.assertRaises(deploy.DeployError, deploy.prepare, tag)
        self.run.assert_not_called()
        for update in [{"draft": True}, {"prerelease": True}, {"tag_name": "wrong"},
                       {"assets": []}, {"assets": self.release["assets"] * 2}]:
            with patch.dict(self.release, update):
                self.assertRaises(deploy.DeployError, deploy.prepare, TAG)
        with patch.dict(self.release["assets"][0], digest="sha256:wrong"):
            self.assertRaisesRegex(deploy.DeployError, "bytes differ", deploy.prepare, TAG)
        self.run.side_effect = lambda *a: deploy.require(False, "Bad signature") if "attestation" in a else self.command(*a)
        self.assertRaisesRegex(deploy.DeployError, "signature", deploy.prepare, TAG)
        self.assertFalse(Path("build").exists())

    def test_unsafe_or_wrong_archive(self):
        for entry in [{"build/link": None}, {"build/../../bad": b""}, {"build/.ssh/key": b""}, {"other": b""}]:
            with patch.dict(self.files, entry):
                self.assertRaises(deploy.DeployError, deploy.prepare, TAG)
            self.assertFalse(Path("build").exists())
        self.files["build/version.txt"] = LIVE[0]
        self.assertRaisesRegex(deploy.DeployError, "commit", deploy.prepare, TAG)
        self.assertFalse(Path("output").exists())

    def test_preview_then_apply(self):
        deploy.prepare(TAG)
        deploy.sync(self.env)
        self.assertEqual(self.writes, 0)
        self.assertIn("Previewed changes: 1", Path("summary").read_text())
        self.env["CURRENT_SHA"] = OLD
        deploy.sync(self.env)
        self.assertEqual(self.writes, 1)
        self.assertIn("Verified https://", Path("summary").read_text())
        self.assertEqual(self.config["stage"]["env.js"], deploy.JS_PREFIX + deploy.DISABLED + b";\n")

    def test_same_build_swapped_account_is_rejected_by_marker(self):
        deploy.prepare(TAG)
        self.env["CURRENT_SHA"] = OLD
        self.remote = "prod"
        self.assertEqual(self.sites["stage"], self.sites["prod"])
        self.assertRaisesRegex(deploy.DeployError, "destination differs", deploy.sync, self.env)
        self.assertEqual(self.writes, 0)
        self.markers["stage"] = None
        self.assertRaisesRegex(deploy.DeployError, "Unexpected marker", deploy.sync, self.env)
        self.assertEqual(self.writes, 0)
        self.remote = "stage"
        deploy.sync(self.env)
        self.assertEqual(self.writes, 1)

    def test_wrong_public_marker_is_never_relabelled(self):
        deploy.prepare(TAG)
        self.markers["stage"] = self.markers["prod"]
        self.env["CURRENT_SHA"] = OLD
        self.assertRaisesRegex(deploy.DeployError, "Wrong environment marker", deploy.sync, self.env)
        self.assertEqual((self.probes, self.writes), (0, 0))

    def test_first_upload_requires_distinct_public_evidence(self):
        deploy.prepare(TAG)
        self.markers = {"stage": None, "prod": None}
        self.env["CURRENT_SHA"] = OLD
        self.assertRaisesRegex(deploy.DeployError, "Cannot distinguish", deploy.sync, self.env)
        self.assertEqual(self.writes, 0)
        self.sites["prod"] = NEXT
        deploy.sync(self.env | {"CURRENT_SHA": ""})
        self.assertIsNone(self.markers["stage"])
        deploy.sync(self.env)
        self.assertEqual(self.markers["stage"], deploy.marker(deploy.SITES["stage"]))
        self.assertEqual(self.writes, 1)

    def test_first_upload_with_same_version_needs_distinct_matching_config(self):
        deploy.prepare(TAG)
        self.markers = {"stage": None, "prod": None}
        self.sites["stage"] = self.sites["prod"] = (LIVE[0], b'<html><script src="/env.js"></script></html>')
        self.config["stage"]["env.js"] = deploy.JS_PREFIX + b'{ RR_GA_KEY: "G-A123" };\n'
        self.config["prod"]["env.js"] = deploy.JS_PREFIX + b'{ RR_GA_KEY: "" };\n'
        self.env["CURRENT_SHA"] = OLD
        self.remote = "prod"
        self.assertRaisesRegex(deploy.DeployError, "destination differs", deploy.sync, self.env)
        self.assertEqual(self.writes, 0)
        self.remote = "stage"
        deploy.sync(self.env)
        self.assertNotIn("G-A123", Path("summary").read_text())
        self.assertEqual(self.writes, 1)

    def test_missing_peer_allows_diagnostics_only_and_missing_target_skips_ssh(self):
        deploy.prepare(TAG)
        self.markers["stage"] = None
        self.offline = {"prod"}
        for current in ("", OLD):
            self.assertRaisesRegex(deploy.DeployError, "HTTP 521", deploy.sync, self.env | {"CURRENT_SHA": current})
        self.assertEqual(self.probes, 2)
        self.assertEqual(self.writes, 0)
        self.assertIn("Deployment blocked", Path("summary").read_text())
        self.offline = {"stage"}
        self.run.reset_mock()
        self.assertRaisesRegex(deploy.DeployError, "HTTP 521", deploy.sync, self.env)
        self.assertEqual([call.args[0] for call in self.run.call_args_list], ["curl"])
        self.offline.clear()
        self.sites["stage"] = (LIVE[0], b"error page")
        self.assertRaisesRegex(deploy.DeployError, "Invalid public index", deploy.sync, self.env)
        self.assertTrue(all(call.args[0] == "curl" for call in self.run.call_args_list))

    def test_marked_staging_can_recover_while_production_is_offline(self):
        deploy.prepare(TAG)
        self.offline = {"prod"}
        deploy.sync(self.env)
        self.assertEqual(self.writes, 0)
        deploy.sync(self.env | {"CURRENT_SHA": OLD})
        self.assertEqual(self.writes, 1)

    def test_stale_inactive_config_fails_public_verification(self):
        deploy.prepare(TAG)
        self.env["CURRENT_SHA"] = OLD
        self.run.side_effect = lambda *a: b"old200" if self.writes and a[-1].endswith("/env.js") else self.command(*a)
        self.assertRaisesRegex(deploy.DeployError, "public verification failed", deploy.sync, self.env)
        self.assertEqual(self.writes, 1)

    def test_wrong_target_or_stale_approval(self):
        deploy.prepare(TAG)
        self.env["CURRENT_SHA"] = OLD
        for update in [{"CURRENT_SHA": NEW}, {"CURRENT_SHA": "bad"}, {"SITE_URL": deploy.SITES["prod"]},
                       {"DEPLOY_HOST": "-bad"}, {"KNOWN_HOSTS": ""}, {"DEPLOY_KEY": ""}]:
            self.assertRaises(deploy.DeployError, deploy.sync, self.env | update)
        self.changes = b">fc........\n"
        self.assertRaisesRegex(deploy.DeployError, "destination", deploy.sync, self.env)
        self.run.side_effect = lambda *a: deploy.require(False, "Missing pin") if a[0] == "ssh-keygen" else self.command(*a)
        self.assertRaisesRegex(deploy.DeployError, "pin", deploy.sync, self.env)
        self.assertEqual(self.writes, 0)

    def test_production_requires_matching_stage_and_live_public_site(self):
        deploy.prepare(TAG)
        self.env.update(TARGET="prod", SITE_URL=deploy.SITES["prod"], CURRENT_SHA=OLD)
        for stage in [LIVE, (NEXT[0], LIVE[1])]:
            self.sites["stage"] = stage
            self.assertRaisesRegex(deploy.DeployError, "staging", deploy.sync, self.env)
        self.sites["stage"] = NEXT
        self.run.side_effect = lambda *a: b"unavailable521" if a[0] == "curl" else self.command(*a)
        self.assertRaisesRegex(deploy.DeployError, "HTTP 521", deploy.sync, self.env)
        self.assertEqual(self.writes, 0)
        self.run.side_effect = self.command
        deploy.sync(self.env)
        self.assertEqual(self.writes, 1)

    def test_failed_smoke_test_does_not_repeat_upload(self):
        deploy.prepare(TAG)
        self.env["CURRENT_SHA"] = OLD
        self.run.side_effect = lambda *a: b"unavailable521" if self.writes else self.command(*a)
        self.assertRaisesRegex(deploy.DeployError, "public verification failed", deploy.sync, self.env)
        self.assertEqual(self.writes, 1)


class PrivateDiagnostics(unittest.TestCase):
    def test_rsync_failure_reports_only_exit_code_and_safe_hints(self):
        with patch("deploy.subprocess.run", return_value=subprocess.CompletedProcess([], 255, b"", b"secret")):
            self.assertRaisesRegex(deploy.DeployError, r"^rsync failed \(exit 255\)$", deploy.run, "rsync", "secret")
        message = b"secret host: Permission denied (publickey)."
        with patch("deploy.subprocess.run", return_value=subprocess.CompletedProcess([], 255, b"", message)):
            self.assertRaisesRegex(deploy.DeployError, r"^rsync failed \(exit 255\). SSH authentication failed.$",
                                   deploy.run, "rsync", "secret")


if __name__ == "__main__":
    unittest.main()
