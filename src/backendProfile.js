'use strict';

/**
 * Cross-platform backend profiling shared by runtime detection, release
 * asset ranking, and server launch. Pure functions (no Electron/fs
 * access beyond what callers pass in) so the same logic can be unit
 * tested on any OS.
 */

function platformInfo(platform = process.platform, arch = process.arch) {
    const isWindows = platform === 'win32';
    const isMacOS = platform === 'darwin';
    return {
        os: isWindows ? 'windows' : isMacOS ? 'macos' : 'linux',
        osShort: isWindows ? 'win' : isMacOS ? 'mac' : 'linux',
        arch: arch === 'arm64' ? 'arm64' : 'x64',
        isWindows,
        isMacOS,
        isLinux: platform === 'linux',
        serverExeName: isWindows ? 'sd-server.exe' : 'sd-server',
        libPathEnv: isWindows ? 'PATH' : isMacOS ? 'DYLD_LIBRARY_PATH' : 'LD_LIBRARY_PATH',
    };
}

function detectVariantFromFiles(fileNames) {
    const files = (fileNames || []).map((f) => String(f).toLowerCase());
    const has = (re) => files.some((f) => re.test(f));
    if (has(/ggml-cuda\.(dll|so|dylib)$/)) return 'cuda';
    if (has(/ggml-vulkan\.(dll|so|dylib)$/)) return 'vulkan';
    if (has(/ggml-hip\.(dll|so|dylib)$/) || has(/ggml-rocm/) || has(/libhipblas/)) return 'rocm';
    if (has(/ggml-metal\.(dll|so|dylib)$/) || has(/ggml-metal\.metal$/)) return 'metal';
    if (has(/ggml-sycl\.(dll|so|dylib)$/)) return 'sycl';
    if (has(/ggml-opencl\.(dll|so|dylib)$/)) return 'opencl';
    return null;
}

function detectVariantFromPath(p) {
    const hay = String(p || '').toLowerCase();
    if (!hay) return null;
    if (hay.includes('cuda')) return 'cuda';
    if (hay.includes('vulkan')) return 'vulkan';
    if (hay.includes('rocm') || hay.includes('hip')) return 'rocm';
    if (hay.includes('metal')) return 'metal';
    if (hay.includes('sycl')) return 'sycl';
    if (hay.includes('opencl')) return 'opencl';
    return null;
}

/**
 * Variant for a backend folder: file evidence first, then folder-name
 * tokens (covers a bundle whose variant module itself is missing).
 */
function classifyBackendDir(backendDir, fileNames = null) {
    const fromFiles = detectVariantFromFiles(fileNames);
    if (fromFiles) return fromFiles;
    return detectVariantFromPath(backendDir) || 'cpu';
}

const ALL_VARIANTS = ['cuda', 'vulkan', 'rocm', 'metal', 'sycl', 'opencl', 'cpu'];

function preferredVariantOrder(gpuVendor, osShort) {
    const vendor = String(gpuVendor || '').toLowerCase();
    const rest = (preferred) => ALL_VARIANTS.filter((v) => !preferred.includes(v));
    switch (vendor) {
        case 'nvidia': return [...['cuda', 'vulkan', 'cpu'], ...rest(['cuda', 'vulkan', 'cpu'])];
        case 'amd': return osShort === 'linux'
            ? [...['rocm', 'vulkan', 'opencl', 'cpu'], ...rest(['rocm', 'vulkan', 'opencl', 'cpu'])]
            : [...['vulkan', 'rocm', 'sycl', 'opencl', 'cpu'], ...rest(['vulkan', 'rocm', 'sycl', 'opencl', 'cpu'])];
        case 'intel': return [...['vulkan', 'sycl', 'opencl', 'cpu'], ...rest(['vulkan', 'sycl', 'opencl', 'cpu'])];
        case 'apple': return [...['metal', 'cpu'], ...rest(['metal', 'cpu'])];
        default:
            if (osShort === 'mac') return [...['metal', 'cpu'], ...rest(['metal', 'cpu'])];
            return [...['vulkan', 'cuda', 'rocm', 'sycl', 'opencl', 'cpu'], ...rest(['vulkan', 'cuda', 'rocm', 'sycl', 'opencl', 'cpu'])];
    }
}

/**
 * Short, honest notes shown in the Performance tab for the detected
 * backend variant. Advisory only — options stay available and saved
 * values are preserved.
 */
function performanceHints(variant) {
    switch (variant) {
        case 'vulkan':
            return ['SageAttention targets CUDA/ROCm — leave it off on Vulkan builds.'];
        case 'metal':
            return ['SageAttention and Direct Convolution target CUDA/Vulkan — leave them off on Metal builds.'];
        case 'cpu':
            return ['GPU-oriented options are auto-handled on CPU-only builds; offload toggles have no effect.'];
        case 'rocm':
            return ['Flash Attention and SageAttention use the HIP paths on ROCm builds.'];
        default:
            return [];
    }
}

module.exports = {
    platformInfo,
    detectVariantFromFiles,
    detectVariantFromPath,
    classifyBackendDir,
    preferredVariantOrder,
    performanceHints,
};
