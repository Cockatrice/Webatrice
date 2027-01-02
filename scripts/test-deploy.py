"""Offline regression tests. No GitHub, SSH or site access."""

from contextlib import chdir
from io import BytesIO
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
import unittest
from unittest.mock import patch

import deploy


TAG = "@cockatrice/webatrice@5.4.0"
ARCHIVE = "webatrice-5.4.0.tar.gz"
WORKER = b"current service worker"
OLD, NEW = "a" * 40, "b" * 40
LIVE = (f"{OLD}\n".encode(), b"<html>live</html>")
NEXT = (f"{NEW}\n".encode(), b"<html>next</html>")


class Deployment(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(chdir(directory))
        self.enterContext(patch.dict(os.environ, GITHUB_STEP_SUMMARY="summary", GITHUB_OUTPUT="output"))
        self.enterContext(patch("deploy.time.sleep"))
        # Simulate a regular runner even in a root-owned test container.
        self.enterContext(patch("deploy.os.access", return_value=False))
        self.run = self.enterContext(patch("deploy.run", side_effect=self.command))
        self.release = {"tag_name": TAG, "draft": False, "prerelease": False, "assets": [{"name": ARCHIVE}]}
        self.ref = {"ref": f"refs/tags/{TAG}", "object": {"type": "commit", "sha": NEW}}
        self.files = {"build/version.txt": NEXT[0], "build/index.html": NEXT[1], "build/env.json": b"{}",
                      "build/sw.js": WORKER}
        self.env = dict(TARGET="stage", SITE_URL=deploy.SITES["stage"], EXPECTED_SHA=NEW, CURRENT_SHA="",
                        DEPLOY_USER="user", DEPLOY_HOST="target.invalid", DEPLOY_KEY="dummy", KNOWN_HOSTS="dummy")
        self.sites = {"stage": LIVE, "prod": LIVE}
        self.markers = {t: deploy.marker(site) for t, site in deploy.SITES.items()}
        self.config = {t: {"env.json": deploy.DISABLED} for t in deploy.SITES}
        self.offline = set()
        self.remote = None
        self.changes = b""
        self.probes = self.writes = 0
        self.transient = {}
        self.actions = []
        self.history = "behind"

    def live(self):
        return self.sites["stage"][0].decode().strip()

    def archive(self, **files):
        with tarfile.open("beta.tar.gz", "w:gz") as archive:
            for name, data in (self.files | files).items():
                entry = tarfile.TarInfo(name)
                entry.size = len(data)
                archive.addfile(entry, BytesIO(data))
        return "beta.tar.gz"

    def file(self, target, name):
        if name == deploy.MARKER:
            return self.markers[target]
        if name.startswith("webatrice-check-"):
            return self.transient.get((target, name))
        if name.startswith("env.") or name == "sw.js":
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
            if "/compare/" in args[2]:
                self.assertEqual(args[2], f"repos/{deploy.REPO}/compare/{NEW}...{self.live()}")
                return json.dumps({"status": self.history})
        if args[:3] == ("gh", "release", "download"):
            name = self.release["assets"][0]["name"]
            self.assertEqual(args[3:-1], (self.release["tag_name"], "--repo", deploy.REPO, "--pattern", name, "--dir"))
            with tarfile.open(Path(args[-1]) / name, "w:gz") as archive:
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
            self.assertEqual(args[1], "--disable")
            self.assertNotIn("--location", args)
            self.assertNotIn("-L", args)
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
            destination = "user@target.invalid:./"
            remote = self.remote or self.env["TARGET"]
            if "--remove-source-files" in args:
                if "--dry-run" in args:
                    self.assertEqual(args[6:-1], ("--dry-run", "--existing", "--remove-source-files",
                                                  "--max-size=65", destination))
                    self.assertEqual(list(Path(args[-1]).iterdir()), [])
                    return b"skipping directory .\n"
                self.assertIn("--existing", args)
                name = Path(args[-2]).name
                self.assertRegex(name, r"^webatrice-check-[a-f0-9]{32}\.txt$")
                self.assertEqual(args[-2], destination + name)
                self.assertFalse(os.access(args[-1], os.W_OK))
                self.assertEqual(Path(args[-1], name).read_bytes(), self.transient.pop((remote, name)))
                self.actions.append("cleanup")
                return b""
            self.assertEqual(args[-1], destination)
            if "build/" not in args:
                if "--ignore-existing" in args:
                    path = Path(args[-2])
                    if self.file(remote, path.name) is not None:
                        return b""
                    if "--dry-run" not in args:
                        if path.name == deploy.MARKER:
                            self.actions.append("marker")
                            self.markers[remote] = path.read_bytes()
                        else:
                            self.assertRegex(path.name, r"^webatrice-check-[a-f0-9]{32}\.txt$")
                            self.assertRegex(path.read_bytes(), rb"^[a-f0-9]{64}\n$")
                            self.actions.append("proof")
                            self.transient[remote, path.name] = path.read_bytes()
                    return b"<f+++++++++\n"
                self.assertIn("--dry-run", args)
                self.probes += 1
                paths = [Path(p) for p in args[args.index("--dry-run")+1:-1]]
                if not paths[0].name.startswith("webatrice-check-"):
                    self.assertTrue({"version.txt", "index.html"} <= {p.name for p in paths})
                if any(p.read_bytes() != self.file(remote, p.name) for p in paths):
                    return b"<fc.T......\n"
                return self.changes
            self.assertIn(f"--exclude=/{deploy.MARKER}", args)
            if "--dry-run" in args:
                return b">fc.T......\n"
            self.assertEqual(self.markers[remote], deploy.marker(deploy.SITES[remote]))
            self.actions.append("app")
            self.writes += 1
            self.sites[remote] = NEXT
            self.config[remote] = {n: Path("build", n).read_bytes() for n in ("env.js", "env.json", "sw.js")}
            return b""
        self.fail(f"Unexpected command: {args[0]}")

    def legacy(self, version):
        tag = f"@cockatrice/webatrice@{version}"
        self.release.update(tag_name=tag, assets=[{"name": f"webatrice-{version}.tar.gz"}])
        self.ref["ref"] = f"refs/tags/{tag}"
        del self.files["build/env.json"], self.files["build/sw.js"]
        if version != "5.1.0":
            self.files["build/env.js"] = b"legacy"
        deploy.prepare(tag)
        self.assertEqual(Path("build/sw.js").read_bytes(), deploy.RETIRE_SW)

    def test_annotated_tag_and_legacy_config(self):
        self.ref["object"] = {"type": "tag", "sha": "c" * 40}
        self.legacy("5.3.0")
        self.assertEqual(Path("output").read_text(), f"sha={NEW}\n")
        self.assertEqual(Path("build/env.js").read_bytes(), b"legacy")
        self.env["CURRENT_SHA"] = OLD
        self.config["stage"]["env.json"] = b'{"RR_GA_KEY":"G-STALE"}'
        deploy.sync(self.env)
        self.assertEqual(self.config["stage"]["env.json"], deploy.DISABLED + b"\n")
        self.assertEqual(self.config["stage"]["env.js"], b"legacy")

    def test_rollback_before_analytics_clears_both_keys_and_retires_worker(self):
        self.legacy("5.1.0")
        self.config["stage"] = {"env.js": b"old", "env.json": b"old", "sw.js": WORKER}
        deploy.sync(self.env | {"CURRENT_SHA": OLD})
        self.assertEqual(self.config["stage"], {
            "env.json": deploy.DISABLED + b"\n",
            "env.js": deploy.JS_PREFIX + deploy.DISABLED + b";\n",
            "sw.js": deploy.RETIRE_SW,
        })

    def test_modern_release_must_include_worker(self):
        del self.files["build/sw.js"]
        self.assertRaisesRegex(deploy.DeployError, "Missing service worker", deploy.prepare, TAG)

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
        for entry in [{"build/link": None}, {"build/../../bad": b""}, {"build/.ssh/key": b""},
                      {f"build/{deploy.MARKER}": b"bad"}, {"other": b""}]:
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

    def unmarked_stage(self):
        deploy.prepare(TAG)
        self.markers["stage"] = None
        self.offline = {"prod"}
        return self.env | {"CURRENT_SHA": OLD}

    def test_offline_peer_proof_only_during_apply(self):
        apply = self.unmarked_stage()
        self.markers["prod"] = None
        deploy.sync(self.env)
        self.assertIn("Current SHA", Path("summary").read_text())
        self.assertEqual(self.actions, [])
        self.assertTrue(all("--dry-run" in call.args for call in self.run.call_args_list if call.args[0] == "rsync"))
        self.assertRaisesRegex(deploy.DeployError, "changed", deploy.sync, apply | {"CURRENT_SHA": NEW})
        self.assertEqual(self.actions, [])
        self.remote = "prod"
        self.assertRaisesRegex(deploy.DeployError, "HTTP 404", deploy.sync, apply)
        self.assertEqual(self.actions, ["proof", "cleanup"])
        self.assertEqual(self.transient, {})
        self.remote = "stage"
        self.actions.clear()
        deploy.sync(apply)
        self.assertEqual(self.actions, ["proof", "cleanup", "marker", "app"])
        self.assertEqual(self.transient, {})
        # Once on preview and once on each apply with a matching SHA.
        self.assertEqual(sum("--dry-run" in c.args and "--remove-source-files" in c.args
                             for c in self.run.call_args_list), 3)

    def test_cleanup_preflight_refusal_blocks_preview_and_apply_before_writes(self):
        apply = self.unmarked_stage()

        def restricted(*args):
            if "--remove-source-files" in args:
                self.assertIn("--dry-run", args)
                raise deploy.DeployError("restricted account")
            return self.command(*args)

        self.run.side_effect = restricted
        for env in (self.env, apply):
            self.assertRaisesRegex(deploy.DeployError, "verify the staging root", deploy.sync, env)
        self.assertEqual(self.actions, [])
        self.assertTrue(all("--dry-run" in call.args for call in self.run.call_args_list if call.args[0] == "rsync"))

    def test_partial_outage_and_invalid_peer_never_allow_bootstrap(self):
        apply = self.unmarked_stage()
        for name, reply in [("index.html", b"valid200"), (deploy.MARKER, deploy.marker(deploy.SITES["stage"]) + b"200"),
                            ("version.txt", b"error200"), ("version.txt", b"redirect302")]:
            url = deploy.SITES["prod"] + "/" + name
            self.run.side_effect = lambda *a: reply if a[-1] == url else self.command(*a)
            self.assertRaises(deploy.DeployError, deploy.sync, apply)
        self.assertEqual(self.actions, [])

    def test_failed_or_shared_public_proof_only_cleans_our_file(self):
        apply = self.unmarked_stage()
        for reply in [b"unexpected200", b"redirect302", b"unavailable521", None]:
            def response(*args):
                if args[0] == "curl" and "/webatrice-check-" in args[-1]:
                    if reply is not None:
                        return reply
                    # Both hosts unexpectedly serve the same proof.
                    return next(iter(self.transient.values())) + b"200"
                return self.command(*args)
            self.run.side_effect = response
            self.assertRaises(deploy.DeployError, deploy.sync, apply)
            self.assertEqual(self.actions, ["proof", "cleanup"])
            self.assertEqual(self.transient, {})
            self.actions.clear()

    def test_uncertain_proof_never_removed_or_followed_by_upload(self):
        apply = self.unmarked_stage()
        for uncertain in ["creation", "replacement", "refused"]:
            def changed(*args):
                if uncertain == "refused" and "--remove-source-files" in args and "--dry-run" not in args:
                    raise deploy.DeployError("refused")
                result = self.command(*args)
                if self.actions == ["proof"] and args[0] == "rsync" and "--ignore-existing" in args:
                    if uncertain == "creation":
                        return b""
                    if uncertain == "replacement":
                        self.transient["stage", Path(args[-2]).name] = b"changed"
                return result
            self.run.side_effect = changed
            with self.assertRaises(deploy.DeployError) as error:
                deploy.sync(apply)
            self.assertEqual(self.actions, ["proof"])
            self.assertIn(next(iter(self.transient))[1], str(error.exception))
            self.actions.clear()
            self.transient.clear()

    def test_changed_target_after_proof_blocks_marker_and_upload(self):
        apply = self.unmarked_stage()
        def changed(*args):
            result = self.command(*args)
            if "--remove-source-files" in args and "--dry-run" not in args:
                self.sites["stage"] = NEXT
            return result
        self.run.side_effect = changed
        self.assertRaisesRegex(deploy.DeployError, "Public site changed", deploy.sync, apply)
        self.assertEqual(self.actions, ["proof", "cleanup"])

    def test_marker_race_or_failed_verification_never_overwrites_or_uploads(self):
        apply = self.unmarked_stage()
        self.offline.clear()
        for when in ["before", "after"]:
            self.markers["stage"] = None
            def race(*args):
                if "--ignore-existing" in args and "--dry-run" not in args:
                    if when == "after":
                        self.command(*args)
                    self.markers["stage"] = self.markers["prod"]
                    return b"" if when == "before" else b"<f+++++++++\n"
                return self.command(*args)
            self.run.side_effect = race
            self.assertRaises(deploy.DeployError, deploy.sync, apply)
            self.assertEqual(self.markers["stage"], self.markers["prod"])
        self.assertEqual(self.writes, 0)

    def test_missing_or_invalid_target_skips_ssh(self):
        deploy.prepare(TAG)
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
        self.assertEqual(self.actions, ["app"])

    def test_stale_inactive_config_fails_public_verification(self):
        deploy.prepare(TAG)
        self.env["CURRENT_SHA"] = OLD
        self.run.side_effect = lambda *a: b"old200" if self.writes and a[-1].endswith("/env.js") else self.command(*a)
        self.assertRaisesRegex(deploy.DeployError, "public verification failed", deploy.sync, self.env)
        self.assertEqual(self.writes, 1)

    def test_stale_worker_fails_legacy_rollback_verification(self):
        self.legacy("5.2.0")
        self.run.side_effect = lambda *a: WORKER + b"200" if self.writes and a[-1].endswith("/sw.js") else self.command(*a)
        self.assertRaisesRegex(deploy.DeployError, "public verification failed", deploy.sync, self.env | {"CURRENT_SHA": OLD})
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
        self.config["stage"]["sw.js"] = b"old"
        self.assertRaisesRegex(deploy.DeployError, "staging", deploy.sync, self.env)
        self.config["stage"]["sw.js"] = WORKER
        self.markers["stage"] = None
        self.assertRaisesRegex(deploy.DeployError, "staging", deploy.sync, self.env)
        self.assertEqual(self.actions, [])
        self.markers["stage"] = deploy.marker(deploy.SITES["stage"])
        deploy.sync(self.env)
        self.assertEqual(self.writes, 1)

    def test_failed_smoke_test_does_not_repeat_upload(self):
        deploy.prepare(TAG)
        self.env["CURRENT_SHA"] = OLD
        self.run.side_effect = lambda *a: b"unavailable521" if self.writes else self.command(*a)
        self.assertRaisesRegex(deploy.DeployError, "public verification failed", deploy.sync, self.env)
        self.assertEqual(self.writes, 1)

    def test_beta_deploys_without_a_current_sha(self):
        deploy.prepare_beta(self.archive(), NEW)
        self.offline = {"prod"}
        deploy.sync_beta(self.env)
        self.assertEqual(self.actions, ["app"])
        self.assertIn("Verified https://webatrice.beta", Path("summary").read_text())

    def test_beta_never_targets_production(self):
        deploy.prepare_beta(self.archive(), NEW)
        deploy.sync_beta(self.env | {"TARGET": "prod"})
        self.assertEqual((self.sites["stage"], self.sites["prod"]), (NEXT, LIVE))
        self.assertRaisesRegex(deploy.DeployError, "SITE_URL", deploy.sync_beta,
                               self.env | {"TARGET": "prod", "SITE_URL": deploy.SITES["prod"]})
        self.assertEqual(self.writes, 1)

    def test_beta_skips_an_older_commit_before_ssh(self):
        deploy.prepare_beta(self.archive(), NEW)
        self.history = "ahead"
        deploy.sync_beta(self.env)
        self.assertEqual((self.writes, self.probes), (0, 0))
        self.assertIn("already serves a newer commit", Path("summary").read_text())

    def test_beta_repeats_the_same_commit_and_replaces_a_diverged_one(self):
        deploy.prepare_beta(self.archive(), NEW)
        self.history = "diverged"
        deploy.sync_beta(self.env)
        self.history = "identical"
        deploy.sync_beta(self.env)
        self.assertEqual(self.writes, 2)

    def test_beta_rejects_an_unknown_history(self):
        deploy.prepare_beta(self.archive(), NEW)
        self.history = None
        self.assertRaisesRegex(deploy.DeployError, "compare", deploy.sync_beta, self.env)
        self.assertEqual(self.writes, 0)

    def test_beta_requires_an_existing_marker(self):
        deploy.prepare_beta(self.archive(), NEW)
        self.markers["stage"] = None
        self.assertRaisesRegex(deploy.DeployError, deploy.MARKER, deploy.sync_beta, self.env)
        self.assertEqual((self.actions, self.probes), ([], 0))

    def test_beta_rejects_a_bad_archive(self):
        for name, data, reason in [("build/version.txt", LIVE[0], "commit"), ("build/sw.js", b"", "service worker"),
                                   ("outside", b"x", "under build"), (f"build/{deploy.MARKER}", b"x", "marker")]:
            shutil.rmtree("build", ignore_errors=True)
            with self.subTest(name):
                self.assertRaisesRegex(deploy.DeployError, reason, deploy.prepare_beta,
                                       self.archive(**{name: data}), NEW)
        self.assertRaisesRegex(deploy.DeployError, "full commit SHA", deploy.prepare_beta, self.archive(), "master")

    def test_beta_reports_failed_public_verification(self):
        deploy.prepare_beta(self.archive(), NEW)
        self.run.side_effect = lambda *a: b"unavailable521" if self.writes else self.command(*a)
        self.assertRaisesRegex(deploy.DeployError, "public verification failed", deploy.sync_beta, self.env)
        self.assertEqual(self.writes, 1)


@unittest.skipUnless(shutil.which("rsync") and os.geteuid(), "Needs rsync and an unprivileged runner")
class LocalProof(unittest.TestCase):
    def test_real_rsync_cleanup_preserves_replacements(self):
        # Simulate the remote web root with an ordinary local directory.
        rsync = ("rsync", "--checksum", "--out-format=%i")
        run = deploy.run
        for case in ("normal", "replacement", "symlink", "collision"):
            with self.subTest(case=case), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                site = root / "site"
                site.mkdir()
                unrelated = site / "other"
                unrelated.write_bytes(b"keep")

                def command(*args):
                    if args[0] == "curl":
                        origin, name = args[-1].rsplit("/", 1)
                        return (site / name).read_bytes() + b"200" if origin == deploy.SITES["stage"] else b"521"
                    self.assertEqual(args[0], "rsync")
                    self.assertFalse(any(":" in a for a in args))
                    if "--remove-source-files" in args:
                        path = Path(args[-2])
                        if case == "replacement":
                            size = path.stat().st_size
                            path.unlink()
                            path.write_bytes(b"x" * size)
                        if case == "symlink":
                            path.unlink()
                            path.symlink_to(unrelated)
                    elif case == "collision" and "--dry-run" not in args:
                        (site / Path(args[-2]).name).write_bytes(b"existing")
                    return run(*args)

                with patch("deploy.run", side_effect=command), patch("deploy.report"):
                    if case == "normal":
                        deploy.prove_staging(root, rsync, str(site) + "/")
                        self.assertEqual(list(site.iterdir()), [unrelated])
                    else:
                        with self.assertRaisesRegex(deploy.DeployError, "webatrice-check-"):
                            deploy.prove_staging(root, rsync, str(site) + "/")
                        remaining, = site.glob("webatrice-check-*")
                        if case == "symlink":
                            self.assertTrue(remaining.is_symlink())
                        else:
                            self.assertEqual(remaining.read_bytes(), b"existing" if case == "collision" else b"x" * 65)
                    self.assertEqual(unrelated.read_bytes(), b"keep")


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
