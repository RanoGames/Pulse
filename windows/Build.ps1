param(
    [Parameter(Mandatory)][string]$Tools,
    [Parameter(Mandatory)][string]$OutDir
)

$ErrorActionPreference = 'Stop'
$toolsPath = (Resolve-Path -LiteralPath $Tools).Path
$outPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutDir)
$payload = Join-Path $outPath 'payload'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$nsis = Join-Path $toolsPath 'nsis-3.13\makensis.exe'
$setup = Join-Path $outPath 'Pulse-Setup.exe'

foreach ($tool in @($compiler, $nsis)) {
    if (-not (Test-Path -LiteralPath $tool -PathType Leaf)) {
        throw "Отсутствует инструмент сборки $tool"
    }
}
if ((Test-Path -LiteralPath $outPath) -and (Get-ChildItem -LiteralPath $outPath -Force)) {
    throw 'Для сборки укажи новую или пустую папку -OutDir.'
}

$oldTemp = $env:TEMP
$oldTmp = $env:TMP
try {
    $env:TEMP = [IO.Directory]::CreateDirectory((Join-Path $outPath 'temp')).FullName
    $env:TMP = $env:TEMP
    & "$PSScriptRoot\Brand.ps1" -OutDir $payload
    Copy-Item -LiteralPath "$PSScriptRoot\Pulse.exe.config" -Destination $payload
    foreach ($assembly in 'Core', 'WinForms') {
        Copy-Item -LiteralPath "$toolsPath\lib\net462\Microsoft.Web.WebView2.$assembly.dll" -Destination $payload
    }
    foreach ($name in 'LICENSE.txt', 'NOTICE.txt') {
        Copy-Item -LiteralPath "$toolsPath\$name" -Destination "$payload\WebView2-$name"
    }
    foreach ($arch in 'arm64', 'x64', 'x86') {
        $dest = [IO.Directory]::CreateDirectory((Join-Path $payload $arch))
        Copy-Item -LiteralPath "$toolsPath\runtimes\win-$arch\native\WebView2Loader.dll" -Destination $dest.FullName
    }

    $options = @(
        '/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/codepage:65001',
        "/win32manifest:$PSScriptRoot\app.manifest", "/win32icon:$payload\Pulse.ico",
        '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/r:System.Core.dll',
        "/r:$payload\Microsoft.Web.WebView2.Core.dll", "/r:$payload\Microsoft.Web.WebView2.WinForms.dll",
        "/out:$payload\Pulse.exe", "$PSScriptRoot\Pulse.cs", "$PSScriptRoot\DirectConnection.cs"
    )
    & $compiler @options
    if ($LASTEXITCODE -ne 0) { throw "Ошибка компиляции Pulse.exe ($LASTEXITCODE)" }

    & $nsis /V2 /INPUTCHARSET UTF8 "/DOUTDIR=$outPath" "/DPAYLOAD=$payload" "$PSScriptRoot\installer.nsi"
    if ($LASTEXITCODE -ne 0) { throw "Ошибка сборки установщика ($LASTEXITCODE)" }

    $hash = (Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash.ToLowerInvariant()
    [IO.File]::WriteAllText("$setup.sha256", "$hash  Pulse-Setup.exe" + [char]10, [Text.UTF8Encoding]::new($false))
    Get-Item -LiteralPath $setup, "$setup.sha256"
} finally {
    $env:TEMP = $oldTemp
    $env:TMP = $oldTmp
}
