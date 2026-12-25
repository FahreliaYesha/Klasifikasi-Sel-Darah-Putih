$ErrorActionPreference = 'Stop'
$projectDirectory = $PSScriptRoot
$pythonExecutable = Join-Path $projectDirectory '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $pythonExecutable)) { throw 'Jalankan setup.ps1 terlebih dahulu.' }
if (-not (Test-Path -LiteralPath (Join-Path $projectDirectory 'laravel\vendor\autoload.php'))) { throw 'Jalankan setup.ps1 terlebih dahulu.' }
$pythonProcess = Start-Process -FilePath $pythonExecutable -ArgumentList 'app.py' -WorkingDirectory $projectDirectory -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $projectDirectory 'inference.log') -RedirectStandardError (Join-Path $projectDirectory 'inference-error.log')
Write-Host 'LeukoLab tersedia di http://127.0.0.1:8000. Tekan Ctrl+C untuk berhenti.'
try {
    Set-Location (Join-Path $projectDirectory 'laravel\public')
    php -d upload_max_filesize=8M -d post_max_size=10M -d max_execution_time=200 -S 127.0.0.1:8000 ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php
} finally {
    Stop-Process -Id $pythonProcess.Id -ErrorAction SilentlyContinue
    Set-Location $projectDirectory
}

