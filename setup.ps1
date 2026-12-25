$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
python -m venv .venv
if ($LASTEXITCODE -ne 0) { throw 'Gagal membuat virtual environment.' }
& .\.venv\Scripts\python.exe -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Instalasi dependensi Python gagal.' }
Set-Location laravel
composer install --no-interaction
if ($LASTEXITCODE -ne 0) { throw 'Composer gagal. Pastikan ekstensi PHP zip, fileinfo, mbstring, openssl, curl dan dom aktif.' }
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
$configText = Get-Content .env -Raw
$configText = $configText -replace 'APP_NAME=Laravel','APP_NAME=LeukoLab' -replace 'APP_DEBUG=true','APP_DEBUG=false' -replace 'SESSION_DRIVER=database','SESSION_DRIVER=file' -replace 'CACHE_STORE=database','CACHE_STORE=file' -replace 'QUEUE_CONNECTION=database','QUEUE_CONNECTION=sync'
Set-Content .env $configText -Encoding ascii
php artisan key:generate
php artisan optimize:clear
Set-Location $PSScriptRoot
Write-Host 'Setup selesai. Jalankan .\start.ps1'
