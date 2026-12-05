import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const pkg = resolve(process.argv[2]);
const load = (file) => import(pathToFileURL(join(pkg, file)).href);
const { readResourcesRuntime } = await load("lib/desktop-runtime.mjs");
const { describeHost } = await load("lib/host-descriptor.mjs");
const { apply } = await load("lib/desktop-entry.mjs");

function makeFixture(t) {
	const base = mkdtempSync(join(tmpdir(), "drydock-next-test-"));
	t.after(() => {
		if (resolve(dirname(base)) === resolve(tmpdir())) rmSync(base, { recursive: true, force: true });
	});
	return base;
}

function packed(resources, json, { nested = false, offset = "0" } = {}) {
	mkdirSync(resources, { recursive: true });
	const payload = Buffer.from(JSON.stringify(json));
	const entry = { "desktop-runtime.json": { size: payload.length, offset } };
	const tree = nested ? { dsh: { files: entry } } : entry;
	const header = Buffer.from(JSON.stringify({ files: tree }));
	const alignedSize = Math.ceil(header.length / 4) * 4;
	const prefix = Buffer.alloc(16 + alignedSize);
	prefix.writeUInt32LE(4, 0);
	prefix.writeUInt32LE(8 + alignedSize, 4);
	prefix.writeUInt32LE(4 + alignedSize, 8);
	prefix.writeUInt32LE(header.length, 12);
	header.copy(prefix, 16);
	writeFileSync(join(resources, "app.asar"), Buffer.concat([prefix, payload]));
}

const nextRelease = { version: "2.0.24-next", dshVersion: "0.2.2-rc.5" };

test("reads bounded root and legacy ASAR entries and rejects an out-of-bounds offset", (t) => {
	const base = makeFixture(t);
	const root = join(base, "root");
	const nested = join(base, "nested");
	const invalid = join(base, "invalid");
	const late = join(base, "late");
	packed(root, { release: nextRelease, files: ["x".repeat(400_000)] });
	packed(nested, { release: "0.2.2-rc.5" }, { nested: true });
	packed(invalid, { release: nextRelease }, { offset: "9007199254740995" });
	packed(late, { padding: "x".repeat(17_000), release: nextRelease, files: ["x".repeat(400_000)] });
	assert.deepEqual(readResourcesRuntime(root).release, nextRelease);
	assert.equal(readResourcesRuntime(root).readBytes, 16 * 1024);
	assert.equal(readResourcesRuntime(nested).release, "0.2.2-rc.5");
	assert.equal(readResourcesRuntime(invalid).release, null);
	assert.deepEqual(readResourcesRuntime(late).release, nextRelease);
	assert.equal(readResourcesRuntime(late).readBytes, 128 * 1024);
});

function hashes(dir) {
	return Object.fromEntries(readdirSync(dir, { withFileTypes: true, recursive: true })
		.filter((entry) => entry.isFile()).map((entry) => {
			const file = join(entry.parentPath, entry.name);
			return [file, createHash("sha256").update(readFileSync(file)).digest("hex")];
		}));
}

test("doctor selects NEXT when another desktop is installed and never writes profile files", (t) => {
	const base = makeFixture(t);
	const data = join(base, ".dsh");
	const profile = join(data, "profiles", "desktop");
	mkdirSync(profile, { recursive: true });
	writeFileSync(join(profile, "package.json"), '{"name":"sandbox-desktop","dsh":{"profile":{"bundles":[]}}}');
	writeFileSync(join(profile, "cordis.patch.yml"), "[]\n");
	const official = join(base, "Programs", "DeepSeek Harness", "resources");
	const next = join(base, "Programs", "DSH NEXT", "resources");
	packed(official, { release: { version: "0.2.3" } }, { nested: true });
	packed(next, { release: nextRelease, files: ["x".repeat(400_000)] });
	const env = {
		...process.env,
		LOCALAPPDATA: base,
		ProgramFiles: base,
		DSH_HOME: join(base, "wrong-home"),
		DSH_DESKTOP_NEXT_HOME: data,
		DSH_DESKTOP_RESOURCES_DIR: process.platform === "win32" ? "" : next,
		DSH_DRYDOCK_HOST: "desktop",
		DSH_DRYDOCK_FORCE_HOST: "1"
	};
	const before = hashes(base);
	const run = spawnSync(process.execPath, [join(pkg, "bin/drydock-doctor.mjs"), "--json"], { env, encoding: "utf8" });
	assert.equal(run.status, 0, run.stderr);
	const report = JSON.parse(run.stdout);
	const descriptor = report.hostDescriptor.descriptor;
	assert.equal(descriptor.product, "desktop-next");
	assert.equal(descriptor.vendor, "anywhere-labs");
	assert.equal(descriptor.readOnly, true);
	assert.equal(descriptor.shell.version, report.desktopHost.release.version);
	assert.equal(descriptor.kernel.version, report.desktopHost.release.dshVersion);
	assert.equal(report.compatGate.host.form, "unknown");
	assert.equal(report.compatGate.install.code, "unreviewed-host");
	assert.equal(report.compatGate.install.allowed, false);
	const out = spawnSync(process.execPath, [join(pkg, "bin/drydock-doctor.mjs"), "--out", join(profile, "report.json")], { env });
	assert.equal(out.status, 2);
	assert.deepEqual(hashes(base), before);
});

test("NEXT with missing kernel is still read-only and never gets a web kernel fallback", (t) => {
	const base = makeFixture(t);
	packed(base, { release: "2.0.24-next" });
	const descriptor = describeHost({ resourcesDirs: [base], probe: () => { throw new Error("probe ran"); } });
	assert.equal(descriptor.product, "desktop-next");
	assert.equal(descriptor.kernel.version, null);
	assert.equal(descriptor.readOnly, true);
});

test("desktop activation reads runtime metadata and emits the detected versions", (t) => {
	const base = makeFixture(t);
	packed(base, { release: nextRelease });
	const key = "DSH_DESKTOP_RESOURCES_DIR";
	const old = process.env[key];
	process.env[key] = base;
	t.after(() => {
		if (old === undefined) delete process.env[key];
		else process.env[key] = old;
	});
	const before = hashes(base);
	const messages = [];
	apply({ logger: () => ({ info: (message) => messages.push(message) }) });
	assert.equal(messages.length, 1);
	assert.match(messages[0], /2\.0\.24-next.*0\.2\.2-rc\.5/u);
	assert.deepEqual(hashes(base), before);
});
