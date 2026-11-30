/**
 * Skill version SSOT helpers (release-eng).
 * Authority: `_meta/manifest.yaml` → `version`.
 * Regex-only — no yaml dependency (portable copy-skill-dir).
 */
import fs from "fs";
import path from "path";

/** Allow 0.3.19 and 0.3.19-dev style pins. */
const SEMVER_RE = /^\d+\.\d+\.\d+([.-][0-9A-Za-z.-]+)?$/;

/**
 * 解析 skill 根：源码仓是 scripts/..；消费仓快照是 scripts/release-eng 本身（只带 VERSION）。
 * @param {string} scriptsDir 脚本所在目录（`.../scripts` 或 `.../scripts/release-eng`）
 * @returns {string}
 */
export function resolveSkillRoot(scriptsDir) {
  const parent = path.resolve(scriptsDir, "..");
  if (fs.existsSync(path.join(parent, "_meta", "manifest.yaml"))) return parent;
  if (fs.existsSync(path.join(scriptsDir, "VERSION"))) return scriptsDir;
  return parent;
}

/** 当前是否运行在消费仓 `scripts/release-eng/` 快照里（无 `_meta/manifest.yaml`）。 */
export function isConsumerSnapshot(scriptsDir) {
  const parent = path.resolve(scriptsDir, "..");
  return (
    !fs.existsSync(path.join(parent, "_meta", "manifest.yaml")) &&
    fs.existsSync(path.join(scriptsDir, "VERSION"))
  );
}

/**
 * @param {string} skillRoot
 * @returns {string}
 */
export function readSkillVersion(skillRoot) {
  const manifestPath = path.join(skillRoot, "_meta", "manifest.yaml");
  if (!fs.existsSync(manifestPath)) {
    // 消费仓快照没有 _meta；VERSION 是唯一的版本真相
    const versionPath = path.join(skillRoot, "VERSION");
    if (!fs.existsSync(versionPath)) {
      throw new Error(`skill version SSOT missing: ${manifestPath}`);
    }
    const snapshotVersion = fs.readFileSync(versionPath, "utf8").trim();
    if (!SEMVER_RE.test(snapshotVersion)) {
      throw new Error(`invalid snapshot version "${snapshotVersion}" in ${versionPath}`);
    }
    return snapshotVersion;
  }
  const text = fs.readFileSync(manifestPath, "utf8");
  const m = text.match(/^version:\s*"([^"]+)"/m);
  const version = m ? m[1].trim() : "";
  if (!version) {
    throw new Error(`skill version missing in ${manifestPath}`);
  }
  if (!SEMVER_RE.test(version)) {
    throw new Error(`invalid skill version "${version}" in ${manifestPath}`);
  }
  return version;
}

/**
 * @param {string} v
 * @returns {string}
 */
export function escapeSemverRe(v) {
  return String(v).replace(/\./g, "\\.");
}

/**
 * Infer previous pin from known doc headers (for sync replace-from).
 * @param {string} skillRoot
 * @returns {string|null}
 */
export function inferPinnedVersionFromDocs(skillRoot) {
  const verify = path.join(skillRoot, "VERIFY.md");
  if (fs.existsSync(verify)) {
    const t = fs.readFileSync(verify, "utf8");
    const m = t.match(/当前 \*\*([^*]+)\*\*/);
    if (m && SEMVER_RE.test(m[1].trim())) return m[1].trim();
  }
  const readme = path.join(skillRoot, "README.md");
  if (fs.existsSync(readme)) {
    const t = fs.readFileSync(readme, "utf8");
    const m = t.match(/当前 \*\*([^*]+)\*\*/);
    if (m && SEMVER_RE.test(m[1].trim())) return m[1].trim();
  }
  const skill = path.join(skillRoot, "SKILL.md");
  if (fs.existsSync(skill)) {
    const t = fs.readFileSync(skill, "utf8");
    const m = t.match(/（\*\*([^*]+)\*\*；/);
    if (m && SEMVER_RE.test(m[1].trim())) return m[1].trim();
  }
  return null;
}
