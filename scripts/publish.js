#!/usr/bin/env node
/* Publish posts dropped into the inbox/ folder.
 *
 * For each markdown file in inbox/:
 *   1. validate and read frontmatter
 *   2. move it to src/content/posts/<slug>/index.md
 *   3. build the site (Astro + Pagefind)
 *   4. commit the new posts and push to origin
 */

import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INBOX_DIR = path.join(ROOT, "inbox");
const POSTS_DIR = path.join(ROOT, "src", "content", "posts");

const args = process.argv.slice(2);
const noPush = args.includes("--no-push");

function today() {
	const d = new Date();
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}

/** Minimal frontmatter parser: returns { frontmatter, body, raw } */
function parseFrontmatter(content) {
	const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(content);
	if (!match) {
		throw new Error("missing frontmatter block (must start with --- and end with ---)");
	}
	const raw = match[1];
	const frontmatter = {};
	for (const line of raw.split(/\r?\n/)) {
		const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*?)\s*$/.exec(line);
		if (!m) continue;
		let value = m[2].trim();
		if (
			(value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'"))
		) {
			value = value.slice(1, -1);
		} else if (value.startsWith("[") && value.endsWith("]")) {
			value = value
				.slice(1, -1)
				.split(",")
				.map((v) => v.trim().replace(/^["']|["']$/g, ""))
				.filter(Boolean);
		}
		frontmatter[m[1]] = value;
	}
	return { frontmatter, body: match[2], raw };
}

function normalizeSlug(value) {
	const slug = value
		.trim()
		.replace(/\s+/g, "-")
		.replace(/[\\/:*?"<>|]/g, "-")
		.replace(/-+/g, "-");
	return slug;
}

function collectInboxFiles() {
	if (!fs.existsSync(INBOX_DIR)) return [];
	return fs
		.readdirSync(INBOX_DIR)
		.filter(
			(f) =>
				/\.(md|mdx)$/i.test(f) &&
				!f.startsWith(".") &&
				f.toLowerCase() !== "readme.md",
		)
		.map((f) => path.join(INBOX_DIR, f));
}

function run(cmd) {
	console.log(`\n$ ${cmd}`);
	execSync(cmd, { cwd: ROOT, stdio: "inherit" });
}

const inboxFiles = collectInboxFiles();
if (inboxFiles.length === 0) {
	console.log("inbox/ is empty, nothing to publish.");
	process.exit(0);
}

console.log(`Found ${inboxFiles.length} file(s) in inbox/:`);
const moved = [];
const failed = [];

for (const file of inboxFiles) {
	const baseName = path.basename(file);
	try {
		const content = fs.readFileSync(file, "utf8");
		const { frontmatter } = parseFrontmatter(content);
		const title = frontmatter.title;
		if (!title) {
			throw new Error("frontmatter is missing required field: title");
		}

		const stem = path.basename(file, path.extname(file));
		const slug = normalizeSlug(frontmatter.slug ?? stem);
		const targetDir = path.join(POSTS_DIR, slug);
		if (fs.existsSync(targetDir)) {
			throw new Error(`target already exists: src/content/posts/${slug}/`);
		}

		fs.mkdirSync(targetDir, { recursive: true });
		fs.copyFileSync(file, path.join(targetDir, "index.md"));
		fs.unlinkSync(file);
		moved.push({ file: baseName, slug, title: String(title) });
		console.log(`  moved ${baseName} -> src/content/posts/${slug}/index.md`);
	} catch (err) {
		failed.push({ file: baseName, error: err.message });
		console.error(`  FAILED ${baseName}: ${err.message}`);
	}
}

if (moved.length === 0) {
	console.error("\nNo files were moved; nothing to build or push.");
	process.exit(1);
}

if (failed.length > 0) {
	console.error(`\n${failed.length} file(s) failed and were left in inbox/:`);
	for (const f of failed) console.error(`  - ${f.file}: ${f.error}`);
}

// Build the site (Astro build + Pagefind search index)
run("node node_modules/astro/astro.js build");
run("node node_modules/pagefind/lib/runner/bin.cjs --site dist");

// Stage and commit only the new posts
const paths = moved.map((m) => `"src/content/posts/${m.slug}"`).join(" ");
const summary =
	moved.length === 1 ? `publish: ${moved[0].title}` : `publish ${moved.length} posts from inbox`;
run(`git add ${paths}`);
run(`git commit -m "${summary}"`);

// Push to trigger the GitHub Pages deployment
if (noPush) {
	console.log("\nSkipped git push (--no-push).");
} else {
	run("git push");
}

console.log("\nDone. GitHub Actions will deploy the site in a few minutes.");
if (failed.length > 0) {
	console.log(`Reminder: ${failed.length} file(s) still need fixing in inbox/.`);
	process.exitCode = 1;
}
