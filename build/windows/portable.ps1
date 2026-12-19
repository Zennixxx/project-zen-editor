$ErrorActionPreference = "Stop"

$RootDir = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Set-Location $RootDir

$OutDir = Join-Path $RootDir "bin\portable"
if (-not (Test-Path $OutDir)) {
    New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
}

Write-Host "Building portable zen-editor.exe..."
$ExePath = Join-Path $OutDir "zen-editor.exe"

if (Get-Command wails3 -ErrorAction SilentlyContinue) {
    wails3 generate syso -arch amd64 -icon build/windows/icon.ico -manifest build/windows/wails.exe.manifest -info build/windows/info.json -out wails_windows_amd64.syso
}

go build -tags production -trimpath -buildvcs=false -ldflags="-w -s -H windowsgui" -o $ExePath .
if ($LASTEXITCODE -ne 0) {
    throw "Go build failed with exit code $LASTEXITCODE"
}

if (Test-Path "wails_windows_amd64.syso") {
    Remove-Item "wails_windows_amd64.syso" -Force -ErrorAction SilentlyContinue
}

# Locate and copy rg.exe
$RgSources = @(
    $env:RG_PATH,
    (Join-Path $RootDir "frontend\node_modules\@vscode\ripgrep\bin\rg.exe"),
    (Join-Path $RootDir "bin\rg.exe")
)

$RgFound = $null
foreach ($src in $RgSources) {
    if ($src -and (Test-Path $src)) {
        $RgFound = $src
        break
    }
}

if (-not $RgFound) {
    $Cmd = Get-Command rg.exe -ErrorAction SilentlyContinue
    if ($Cmd) {
        $RgFound = $Cmd.Source
    }
}

if ($RgFound) {
    Write-Host "Copying ripgrep from $RgFound to $OutDir..."
    Copy-Item $RgFound (Join-Path $OutDir "rg.exe") -Force
} else {
    Write-Warning "rg.exe not found; skipping ripgrep copy"
}

# Copy THIRD_PARTY_NOTICES
$NoticePath = Join-Path $RootDir "THIRD_PARTY_NOTICES"
if (Test-Path $NoticePath) {
    Write-Host "Copying THIRD_PARTY_NOTICES to $OutDir..."
    Copy-Item $NoticePath (Join-Path $OutDir "THIRD_PARTY_NOTICES") -Force
}

Write-Host "Portable build complete at $OutDir"
