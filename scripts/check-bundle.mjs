import {existsSync, readdirSync} from "node:fs";
import {extname, join} from "node:path";

const artifactKinds = {
    dmg: ".dmg",
    msi: ".msi",
    nsis: ".exe",
};

/**
 * 校验本次请求的安装包存在且文件名包含当前版本。
 * 打包目录中的辅助脚本与子目录不属于分发包，不参与版本校验。
 *
 * @param {{bundleRoot: string, version: string, bundles: string}} input
 * @returns {string[]} 问题列表，空数组表示通过
 */
export function verifyBundleArtifacts({bundleRoot, version, bundles}) {
    const problems = [];
    for (const kind of new Set(bundles.split(","))) {
        const extension = artifactKinds[kind];
        if (!extension) continue;
        const dir = join(bundleRoot, kind);
        if (!existsSync(dir)) {
            problems.push(`缺少 ${kind} 产物目录：${dir}`);
            continue;
        }
        const artifacts = readdirSync(dir, {withFileTypes: true})
            .filter(entry => entry.isFile() && extname(entry.name) === extension);
        if (artifacts.length === 0) {
            problems.push(`缺少 ${extension} 产物：${dir}`);
            continue;
        }
        for (const artifact of artifacts) {
            if (!artifact.name.includes(version)) {
                problems.push(`产物名不含版本 ${version}：${join(dir, artifact.name)}（检查 src-tauri/tauri.conf.json 的 version）`);
            }
        }
    }
    return problems;
}
