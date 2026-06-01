# pack_release.ps1
# OpenTick v1.0.0 - Production Package Builder
# Usage: Run from project root:  .\scripts\pack_release.ps1

$ErrorActionPreference = "Stop"

$version  = "v1.0.0"
$projName = "OpenTick"
$srcRoot  = Resolve-Path "$PSScriptRoot\.."
$outDir   = Join-Path $srcRoot "dist"
$outZip   = Join-Path $outDir "${projName}_${version}_production.zip"

Write-Host ""
Write-Host "[START] Building production package: $projName $version" -ForegroundColor Cyan
Write-Host ""

# ---------------------------------------------------------------------------
# Step 1: next build
# ---------------------------------------------------------------------------
Write-Host "[1/4] Running next build..." -ForegroundColor Yellow
Set-Location $srcRoot
npm run build
if ($LASTEXITCODE -ne 0) {
    throw "[ERROR] next build failed. Please fix errors and retry."
}
Write-Host "[OK] Build succeeded." -ForegroundColor Green
Write-Host ""

# ---------------------------------------------------------------------------
# Step 2: Prepare output directory
# ---------------------------------------------------------------------------
if (!(Test-Path $outDir)) {
    New-Item -ItemType Directory -Path $outDir | Out-Null
}
if (Test-Path $outZip) {
    Remove-Item $outZip -Force
}

# ---------------------------------------------------------------------------
# Step 3: Define whitelist - only production-required files are packaged.
#         node_modules is excluded; server runs "npm ci" to install.
# ---------------------------------------------------------------------------
$includeItems = @(
    ".next",
    "public",
    "prisma",
    "src",
    "scripts",
    "package.json",
    "package-lock.json",
    "next.config.ts",
    "postcss.config.mjs",
    "tsconfig.json",
    "ecosystem.config.js",
    ".env.production.example"
)

Write-Host "[2/4] Collecting files into staging area..." -ForegroundColor Yellow

$stagingDir = Join-Path $outDir "staging_$version"
if (Test-Path $stagingDir) {
    Remove-Item $stagingDir -Recurse -Force
}
New-Item -ItemType Directory -Path $stagingDir | Out-Null

foreach ($item in $includeItems) {
    $srcPath = Join-Path $srcRoot $item
    if (!(Test-Path $srcPath)) {
        Write-Host "  [SKIP] Not found: $item" -ForegroundColor DarkYellow
        continue
    }
    $dstPath = Join-Path $stagingDir $item
    if ((Get-Item $srcPath).PSIsContainer) {
        Copy-Item -Path $srcPath -Destination $dstPath -Recurse -Force
    } else {
        # Ensure parent directory exists before copying a single file
        $parentDir = Split-Path $dstPath -Parent
        if (!(Test-Path $parentDir)) {
            New-Item -ItemType Directory -Path $parentDir | Out-Null
        }
        Copy-Item -Path $srcPath -Destination $dstPath -Force
    }
    Write-Host "  [COPIED] $item" -ForegroundColor DarkGreen
}

# Remove dev database files from prisma dir (all .db files)
Get-ChildItem (Join-Path $stagingDir "prisma") -Filter "*.db" -ErrorAction SilentlyContinue | ForEach-Object {
    Remove-Item $_.FullName -Force
    Write-Host ("  [REMOVED] prisma\" + $_.Name + " (dev database)") -ForegroundColor DarkYellow
}

# Remove .next/dev - Turbopack development-mode cache (~2.6GB), NOT needed at runtime.
$nextDev = Join-Path $stagingDir ".next\dev"
if (Test-Path $nextDev) {
    Remove-Item $nextDev -Recurse -Force
    Write-Host "  [REMOVED] .next/dev (Turbopack dev cache, ~2.6GB)" -ForegroundColor DarkYellow
}

# Remove .next/cache - webpack/Turbopack build cache, also NOT needed at runtime.
$nextCache = Join-Path $stagingDir ".next\cache"
if (Test-Path $nextCache) {
    Remove-Item $nextCache -Recurse -Force
    Write-Host "  [REMOVED] .next/cache (build cache)" -ForegroundColor DarkYellow
}

Write-Host ""

# ---------------------------------------------------------------------------
# Step 4: Compress staging area into a ZIP archive
# ---------------------------------------------------------------------------
Write-Host "[3/4] Compressing package..." -ForegroundColor Yellow
Compress-Archive -Path "$stagingDir\*" -DestinationPath $outZip -CompressionLevel Optimal
Remove-Item $stagingDir -Recurse -Force

Write-Host ""
Write-Host "[4/4] Done!" -ForegroundColor Cyan
Write-Host "  Output : $outZip" -ForegroundColor White

$zipSizeMB = [math]::Round((Get-Item $outZip).Length / 1MB, 2)
Write-Host "  Size   : $zipSizeMB MB" -ForegroundColor White
Write-Host ""
