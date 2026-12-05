import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const upstream = JSON.parse(readFileSync(join(root, "upstream.json"), "utf8"));
const manifest = JSON.parse(readFileSync(join(root, "port", "package.json"), "utf8"));
const dependencyFiles = [
	"bin/drydock-doctor.mjs",
	"compat/reviewed-hosts.json",
	"lib/compat.mjs",
	"lib/desktop-entry.mjs",
	"lib/desktop-runtime.mjs",
	"lib/diagnostics.mjs",
	"lib/enginectl.mjs",
	"lib/envprobe.mjs",
	"lib/host-descriptor.mjs",
	"lib/host-profile.mjs",
	"lib/next-runtime.mjs",
	"lib/patch-inventory.mjs",
	"lib/ports.mjs",
	"lib/rescue-profile.mjs",
	"lib/watchdog.mjs",
	"schema",
	"LICENSE"
];

const [mode, candidateRef] = process.argv.slice(2);
if (!["build", "test", "check"].includes(mode) || (candidateRef && mode !== "check")) {
	throw new Error("Usage: npm run build | npm test | npm run sync:check -- [upstream-tag]");
}
if (candidateRef && !/^v[0-9][0-9a-z.-]*$/iu.test(candidateRef)) throw new Error("Expected an upstream release tag");
const source = process.env.DRYDOCK_UPSTREAM_SOURCE || ("https://github.com/" + upstream.repo + ".git");
const ref = candidateRef ? "refs/tags/" + candidateRef : upstream.commit;
const temporary = mkdtempSync(join(tmpdir(), "dsh-next-drydock-"));
const checkout = join(temporary, "upstream");
const staging = join(temporary, "package");

function git(args, cwd = checkout) {
	return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function npm(args, cwd) {
	const npmCli = process.env.npm_execpath;
	if (!npmCli) throw new Error("Invoke this task through npm");
	execFileSync(process.execPath, [npmCli, ...args], { cwd, stdio: "inherit" });
}

function copyFileFrom(sourceRoot, name, destination) {
	const target = join(destination, name);
	mkdirSync(dirname(target), { recursive: true });
	cpSync(join(sourceRoot, name), target, { recursive: true });
}

try {
	mkdirSync(checkout);
	git(["init", "-q"]);
	git(["fetch", "-q", "--depth=1", "--", source, ref]);
	git(["-c", "core.autocrlf=false", "checkout", "-q", "--detach", "FETCH_HEAD"]);
	const revision = git(["rev-parse", "HEAD"]);
	if (!candidateRef && revision !== upstream.commit) throw new Error("Unexpected upstream commit");
	console.log("Upstream revision " + revision);
	for (const [index, patch] of upstream.patches.entries()) {
		const file = join(root, "patches", patch);
		git(["apply", "--check", "--index", file]);
		git(["apply", "--index", file]);
		console.log("Applied " + patch);
		if (mode === "test" && index === 0) {
			npm(["ci", "--no-audit", "--no-fund"], checkout);
			npm(["test"], checkout);
			npm(["run", "gate:check"], checkout);
		}
	}
	if (mode !== "check") {
		for (const name of dependencyFiles) copyFileFrom(checkout, name, staging);
		for (const name of ["package.json", "README.md", "cordis.patch.yml"]) {
			copyFileFrom(join(root, "port"), name, staging);
		}
		if (mode === "test") {
			npm(["install", "--ignore-scripts", "--no-package-lock", "--no-audit", "--no-fund"], staging);
			execFileSync(process.execPath, [join(root, "tools", "test-next.mjs"), staging], { stdio: "inherit" });
		} else {
			const destination = resolve(root, "dist");
			mkdirSync(destination, { recursive: true });
			npm(["pack", "--ignore-scripts", "--pack-destination", temporary], staging);
			const prefix = manifest.name + "-" + manifest.version;
			const output = join(destination, prefix + "-desktop-local.tgz");
			copyFileSync(join(temporary, prefix + ".tgz"), output);
			console.log(output);
		}
	}
} finally {
	if (resolve(dirname(temporary)) === resolve(tmpdir())) rmSync(temporary, { recursive: true, force: true });
}
