#!/usr/bin/env node
// check-bundle.mjs 的回归测试：node --test scripts/ 运行，零外部依赖。

import assert from "node:assert/strict";
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";

import {verifyBundleArtifacts} from "./check-bundle.mjs";

function createBundleRoot(t) {
    const root = mkdtempSync(join(tmpdir(), "localproxy-bundle-"));
    t.after(() => rmSync(root, {recursive: true, force: true}));
    return root;
}

function writeArtifact(root, kind, name) {
    const dir = join(root, kind);
    mkdirSync(dir, {recursive: true});
    writeFileSync(join(dir, name), "");
}

test("回归：DMG 与 bundle_dmg.sh 共存时通过（v0.1.5 CI 事故）", t => {
    const bundleRoot = createBundleRoot(t);
    writeArtifact(bundleRoot, "dmg", "LocalProxy_0.1.5_universal.dmg");
    writeArtifact(bundleRoot, "dmg", "bundle_dmg.sh");
    assert.deepEqual(verifyBundleArtifacts({bundleRoot, version: "0.1.5", bundles: "app,dmg"}), []);
});

test("DMG 文件名缺少当前版本时失败并给出路径", t => {
    const bundleRoot = createBundleRoot(t);
    writeArtifact(bundleRoot, "dmg", "LocalProxy_0.1.0_universal.dmg");
    const problems = verifyBundleArtifacts({bundleRoot, version: "0.1.5", bundles: "dmg"});
    assert.equal(problems.length, 1);
    assert.match(problems[0], /产物名不含版本 0\.1\.5/);
    assert.match(problems[0], /LocalProxy_0\.1\.0_universal\.dmg/);
});

test("请求 DMG 但目录不存在、目录为空或只有辅助脚本时失败", async t => {
    for (const fixture of ["missing", "empty", "script-only"]) {
        await t.test(fixture, t => {
            const bundleRoot = createBundleRoot(t);
            if (fixture !== "missing") mkdirSync(join(bundleRoot, "dmg"));
            if (fixture === "script-only") writeArtifact(bundleRoot, "dmg", "bundle_dmg.sh");
            const problems = verifyBundleArtifacts({bundleRoot, version: "0.1.5", bundles: "dmg"});
            assert.equal(problems.length, 1);
            assert.match(problems[0], fixture === "missing" ? /缺少 dmg 产物目录/ : /缺少 \.dmg 产物/);
        });
    }
});

test("同时存在正确版本与错误版本 DMG 时失败", t => {
    const bundleRoot = createBundleRoot(t);
    writeArtifact(bundleRoot, "dmg", "LocalProxy_0.1.5_universal.dmg");
    writeArtifact(bundleRoot, "dmg", "LocalProxy_0.1.0_universal.dmg");
    const problems = verifyBundleArtifacts({bundleRoot, version: "0.1.5", bundles: "dmg"});
    assert.equal(problems.length, 1);
    assert.match(problems[0], /LocalProxy_0\.1\.0_universal\.dmg/);
});

test("Windows MSI 与 NSIS 产物正常通过，错误版本分别失败", t => {
    const bundleRoot = createBundleRoot(t);
    writeArtifact(bundleRoot, "msi", "LocalProxy_0.1.5_x64-setup.msi");
    writeArtifact(bundleRoot, "nsis", "LocalProxy_0.1.5_x64-setup.exe");
    assert.deepEqual(verifyBundleArtifacts({bundleRoot, version: "0.1.5", bundles: "msi,nsis"}), []);

    writeArtifact(bundleRoot, "msi", "LocalProxy_0.1.0_x64-setup.msi");
    writeArtifact(bundleRoot, "nsis", "LocalProxy_0.1.0_x64-setup.exe");
    const problems = verifyBundleArtifacts({bundleRoot, version: "0.1.5", bundles: "msi,nsis"});
    assert.equal(problems.length, 2);
    assert.match(problems[0], /LocalProxy_0\.1\.0_x64-setup\.msi/);
    assert.match(problems[1], /LocalProxy_0\.1\.0_x64-setup\.exe/);
});

test("仅请求 app 时没有 DMG 也能通过", t => {
    const bundleRoot = createBundleRoot(t);
    assert.deepEqual(verifyBundleArtifacts({bundleRoot, version: "0.1.5", bundles: "app"}), []);
});

test("同名子目录不会被当作安装包文件", t => {
    const bundleRoot = createBundleRoot(t);
    mkdirSync(join(bundleRoot, "dmg", "LocalProxy_0.1.5_universal.dmg"), {recursive: true});
    const problems = verifyBundleArtifacts({bundleRoot, version: "0.1.5", bundles: "dmg"});
    assert.equal(problems.length, 1);
    assert.match(problems[0], /缺少 \.dmg 产物/);
});
