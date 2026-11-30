#!/usr/bin/env node
// 版本一致性校验：Cargo workspace / tauri.conf.json / 期望版本（git tag）三者对齐。
//
// 为什么需要：v0.1.4 的 Release 里安装包叫 `LocalProxy_0.1.0_universal.dmg`——两处
// 版本号停在 0.1.0，tag 已经到 v0.1.4。产物名由 `tauri.conf.json.version` 决定，
// CI 只负责按 tag 建 Release、不校验版本，于是"发布成功、文件名错版本"只能靠人眼发现。
//
// 用法：
//   node scripts/check-version.mjs                 # 只校验两处代码版本一致
//   node scripts/check-version.mjs v0.1.5          # 再校验与期望版本（tag）一致
//   node scripts/check-version.mjs --version=0.1.5
//   RELEASE_VERSION=v0.1.5 node scripts/check-version.mjs
//
// CI 的 build-bundle.mjs 会调用同一套函数，版本不一致时在编译前直接失败。

import {existsSync, readFileSync} from "node:fs";
import {join, resolve} from "node:path";
import {fileURLToPath} from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

/** 读取 `Cargo.toml` 的 `[workspace.package] version`。 */
export function readCargoVersion(rootDir = root) {
    const path = join(rootDir, "Cargo.toml");
    if (!existsSync(path)) return null;
    const text = readFileSync(path, "utf8");
    const section = text.match(/\[workspace\.package\]([\s\S]*?)(?=\n\[|$)/);
    const scope = section ? section[1] : text;
    const match = scope.match(/^\s*version\s*=\s*"([^"]+)"/m);
    return match ? match[1] : null;
}

/** 读取 `src-tauri/tauri.conf.json` 的 `version`。 */
export function readTauriVersion(rootDir = root) {
    const path = join(rootDir, "src-tauri/tauri.conf.json");
    if (!existsSync(path)) return null;
    try {
        const config = JSON.parse(readFileSync(path, "utf8"));
        return typeof config.version === "string" ? config.version : null;
    } catch {
        return null;
    }
}

/** `v0.1.5` / `refs/tags/v0.1.5` / `0.1.5` → `0.1.5` */
export function normalizeVersion(raw) {
    return String(raw ?? "")
        .trim()
        .replace(/^refs\/tags\//, "")
        .replace(/^v/i, "");
}

/** 期望版本：`--version=` > 第一个位置参数 > `RELEASE_VERSION`。 */
export function resolveExpected(argv = [], env = {}) {
    const flag = argv.find((value) => value.startsWith("--version="));
    const positional = argv.find((value) => !value.startsWith("-"));
    return normalizeVersion(flag ? flag.slice("--version=".length) : positional ?? env.RELEASE_VERSION ?? "");
}

/**
 * 返回问题列表（空数组表示一致）。
 *
 * @param {{cargo: string|null, tauri: string|null, expected?: string}} input
 */
export function verifyVersions({cargo, tauri, expected = ""}) {
    const problems = [];
    if (!cargo) problems.push("无法读取 Cargo.toml 的 [workspace.package] version");
    if (!tauri) problems.push("无法读取 src-tauri/tauri.conf.json 的 version");
    if (cargo && tauri && cargo !== tauri) {
        problems.push(`Cargo.toml=${cargo} 与 tauri.conf.json=${tauri} 不一致`);
    }
    if (expected && cargo && tauri && (cargo !== expected || tauri !== expected)) {
        problems.push(`期望版本（tag）=${expected} 与代码版本不一致`);
    }
    return problems;
}

function main() {
    const expected = resolveExpected(process.argv.slice(2), process.env);
    const cargo = readCargoVersion();
    const tauri = readTauriVersion();
    const problems = verifyVersions({cargo, tauri, expected});

    if (problems.length === 0) {
        const suffix = expected ? `，与期望一致` : "（未提供期望版本，仅校验两处一致）";
        console.log(`[version] Cargo=${cargo} tauri.conf.json=${tauri}${suffix} ✓`);
        return;
    }

    console.error("[version] 版本号不一致：");
    console.error(`  Cargo.toml        : ${cargo ?? "未找到"}`);
    console.error(`  tauri.conf.json   : ${tauri ?? "未找到"}`);
    if (expected) console.error(`  期望（tag）       : ${expected}`);
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error("");
    console.error("修复方式（两处同步 + 更新 Cargo.lock，提交后再打 tag）：");
    console.error(`  Cargo.toml                 [workspace.package] version = "${expected || "<版本>"}"`);
    console.error(`  src-tauri/tauri.conf.json  "version": "${expected || "<版本>"}"`);
    console.error("  cargo check --workspace    # 刷新 Cargo.lock 里的 workspace 版本");
    process.exit(1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main();
}
