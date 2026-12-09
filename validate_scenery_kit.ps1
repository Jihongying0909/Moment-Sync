$ErrorActionPreference = 'Stop'
$kitRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$jsonPath = Join-Path $kitRoot 'data\szu_campus_knowledge_pack.json'
$sqlPath = Join-Path $kitRoot 'database\week3_scenery_migration_and_seed.sql'
$assetRoot = Join-Path $kitRoot 'uploads\scenery'

$pack = Get-Content -LiteralPath $jsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
$errors = [System.Collections.Generic.List[string]]::new()
$warnings = [System.Collections.Generic.List[string]]::new()

if ($pack.spots.Count -ne 20) { $errors.Add("Expected 20 spots, got $($pack.spots.Count)") }
if ($pack.monthlyCalendar.Count -ne 12) { $errors.Add("Expected 12 calendar months, got $($pack.monthlyCalendar.Count)") }
if (($pack.spots.code | Sort-Object -Unique).Count -ne $pack.spots.Count) { $errors.Add('Duplicate spot code detected') }

foreach ($spot in $pack.spots) {
  if ($spot.mapX -lt 0 -or $spot.mapX -gt 100 -or $spot.mapY -lt 0 -or $spot.mapY -gt 100) {
    $errors.Add("$($spot.code): map coordinates must be within 0-100")
  }
  if ($spot.fallbackQuotes.Count -ne 3) { $errors.Add("$($spot.code): expected 3 fallback quotes") }
  $fileName = [IO.Path]::GetFileName($spot.coverUrl)
  $asset = Join-Path $assetRoot $fileName
  if (-not (Test-Path -LiteralPath $asset)) { $errors.Add("Missing cover asset: $fileName") }
  elseif ((Get-Item -LiteralPath $asset).Length -gt 80KB) { $warnings.Add("$fileName exceeds 80KB") }
}

foreach ($map in 'map-yuehai.jpg','map-lihu.jpg') {
  $path = Join-Path $assetRoot $map
  if (-not (Test-Path -LiteralPath $path)) { $errors.Add("Missing map asset: $map") }
  elseif ((Get-Item -LiteralPath $path).Length -gt 900KB) { $warnings.Add("$map exceeds 900KB") }
}

$sql = Get-Content -LiteralPath $sqlPath -Raw -Encoding UTF8
foreach ($code in $pack.spots.code) {
  if (-not $sql.Contains("'$code'")) { $errors.Add("SQL missing spot: $code") }
}
if (-not $sql.Contains('SET FOREIGN_KEY_CHECKS = 1;')) { $errors.Add('SQL does not restore FOREIGN_KEY_CHECKS') }

Write-Host "Spots: $($pack.spots.Count); months: $($pack.monthlyCalendar.Count); assets: $((Get-ChildItem -LiteralPath $assetRoot -File).Count)" -ForegroundColor Cyan
foreach ($warning in $warnings) { Write-Warning $warning }
if ($errors.Count) {
  foreach ($item in $errors) { Write-Error $item }
  exit 1
}
Write-Host 'Scenery kit validation passed.' -ForegroundColor Green
