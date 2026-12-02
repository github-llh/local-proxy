#!/usr/bin/env node
// check-version.mjs 的回归测试：node --test scripts/ 运行，零外部依赖。
//
// 重点覆盖 v0.1.5 CI 事故的回归用例：build-bundle.mjs 的第一个位置参数是
// target 三元组，期望版本解析绝不能把它当作版本号候选。

import assert from "node:assert/strict";
import {test} from "node:test";

import {normalizeVersion, resolveExpected, verifyVersions} from "./check-version.mjs";

test("normalizeVersion 剥离 v 前缀与 refs/tags/", () => {
    assert.equal(normalizeVersion("v0.1.5"), "0.1.5");
    assert.equal(normalizeVersion("V0.1.5"), "0.1.5");
    assert.equal(normalizeVersion("refs/tags/v0.1.5"), "0.1.5");
    assert.equal(normalizeVersion("0.1.5"), "0.1.5");
    assert.equal(normalizeVersion("  v0.1.5  "), "0.1.5");
    assert.equal(normalizeVersion(undefined), "");
    assert.equal(normalizeVersion(""), "");
});

test("resolveExpected：--version= 标志优先级最高", () => {
    const expected = resolveExpected({
        argv: ["--version=0.2.0"],
        positional: "0.1.9",
        env: {RELEASE_VERSION: "v0.1.8"},
    });
    assert.equal(expected, "0.2.0");
});

test("resolveExpected：显式 positional 次之（check-version.mjs CLI 用法）", () => {
    const expected = resolveExpected({
        argv: ["v0.1.5"],
        positional: "v0.1.5",
        env: {RELEASE_VERSION: "v0.1.4"},
    });
    assert.equal(expected, "0.1.5");
});

test("resolveExpected：无标志与 positional 时回退 RELEASE_VERSION", () => {
    const expected = resolveExpected({argv: [], env: {RELEASE_VERSION: "refs/tags/v0.1.5"}});
    assert.equal(expected, "0.1.5");
});

test("回归：build-bundle.mjs 的 target 位置参数不会被误当版本号（v0.1.5 CI 事故）", () => {
    for (const target of ["universal-apple-darwin", "x86_64-pc-windows-msvc"]) {
        // build-bundle.mjs 只传 argv 与 env，不传 positional——
        // CI 注入的 RELEASE_VERSION 必须生效，target 必须被忽略。
        const expected = resolveExpected({argv: [target], env: {RELEASE_VERSION: "v0.1.5"}});
        assert.equal(expected, "0.1.5");
    }
});

test("resolveExpected：无任何来源时返回空串（仅校验两处一致）", () => {
    const expected = resolveExpected({argv: ["universal-apple-darwin"], env: {}});
    assert.equal(expected, "");
});

test("verifyVersions：版本齐全且一致时无问题", () => {
    assert.deepEqual(verifyVersions({cargo: "0.1.5", tauri: "0.1.5", expected: "0.1.5"}), []);
    // 不提供期望版本时只校验两处一致
    assert.deepEqual(verifyVersions({cargo: "0.1.5", tauri: "0.1.5"}), []);
});

test("verifyVersions：两处不一致时报告", () => {
    const problems = verifyVersions({cargo: "0.1.5", tauri: "0.1.0", expected: "0.1.5"});
    // cargo≠tauri，且 tauri≠expected：两条都报告
    assert.equal(problems.length, 2);
    assert.match(problems[0], /tauri\.conf\.json=0\.1\.0/);
    assert.match(problems[1], /期望版本（tag）=0\.1\.5/);
});

test("verifyVersions：期望版本与代码版本不一致时报告", () => {
    const problems = verifyVersions({cargo: "0.1.5", tauri: "0.1.5", expected: "0.9.9"});
    assert.equal(problems.length, 1);
    assert.match(problems[0], /期望版本（tag）=0\.9\.9/);
});

test("verifyVersions：读取失败时分别报告", () => {
    const problems = verifyVersions({cargo: null, tauri: null, expected: ""});
    assert.equal(problems.length, 2);
});
