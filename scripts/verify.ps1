[CmdletBinding()]
param([switch]$Quick)

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
. (Join-Path $PSScriptRoot "msvc-env.ps1")

$previousTargetDir = $env:CARGO_TARGET_DIR
Push-Location $repoRoot
try {
    # Rust 构建需要 MSVC C++ 环境，并且必须清除带空格的 CC/CXX 覆盖，
    # 否则 cc-rs 找不到编译器，整条验证链在开发机上跑不通。
    $vsDevCmdPath = Get-PnVsDevCmdPath
    if ($vsDevCmdPath) {
        Write-Host "已加载 Visual Studio x64 C++ 构建环境。"
    }

    # Cargo 与 Tauri CLI 的工作目录不同，统一使用 Cargo 解析的绝对目标目录。
    $env:CARGO_TARGET_DIR = Get-PnTargetDirectory $repoRoot
    Invoke-PnCommand "pnpm test"
    Invoke-PnCommand "pnpm --filter @partnest/domain build"
    # 普通验证运行 Rust 集成测试；快速检查仅编译检查/Clippy，不链接测试 EXE。
    if (-not $Quick) {
        Invoke-PnCommand "cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml" -VsDevCmdPath $vsDevCmdPath
    }
    Invoke-PnCommand "cargo clippy --locked --manifest-path apps/desktop/src-tauri/Cargo.toml --all-targets -- -D warnings" -VsDevCmdPath $vsDevCmdPath
    Invoke-PnCommand "cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml --check"
    Invoke-PnCommand ".\node_modules\.bin\tsc.CMD -p apps/desktop/tsconfig.json --noEmit"
    # 完整发布构建由 Tauri beforeBuildCommand 构建 Vite 一次，不重复运行 pnpm build。
    if ($Quick) {
        Invoke-PnCommand "pnpm --filter @partnest/desktop build"
    }
    else {
        Invoke-PnCommand "pnpm --filter @partnest/desktop tauri build --no-bundle -- --locked" -VsDevCmdPath $vsDevCmdPath
    }
    Invoke-PnCommand "git diff --check"
}
catch {
    Write-Error $_
    exit 1
}
finally {
    $env:CARGO_TARGET_DIR = $previousTargetDir
    Pop-Location
}
