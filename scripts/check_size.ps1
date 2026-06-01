# Temporary size analysis script
$srcRoot = "d:\googleanti\guwen4"

Write-Host "=== Directory size breakdown ==="
$dirs = @(".next", "src", "public", "prisma", "scripts", "node_modules")
foreach ($d in $dirs) {
    $path = Join-Path $srcRoot $d
    if (Test-Path $path) {
        $size = (Get-ChildItem $path -Recurse -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
        $mb = [math]::Round($size / 1MB, 1)
        Write-Host ("{0,-20} {1,8} MB" -f $d, $mb)
    }
}

Write-Host ""
Write-Host "=== .next subdirectory breakdown ==="
$nextDir = Join-Path $srcRoot ".next"
Get-ChildItem $nextDir -ErrorAction SilentlyContinue | ForEach-Object {
    $size = if ($_.PSIsContainer) {
        (Get-ChildItem $_.FullName -Recurse -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
    } else { $_.Length }
    $mb = [math]::Round($size / 1MB, 1)
    Write-Host ("{0,-30} {1,8} MB" -f $_.Name, $mb)
} | Sort-Object
