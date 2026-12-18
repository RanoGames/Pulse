#requires -Version 7.2
[CmdletBinding(DefaultParameterSetName = 'Release')]
param(
    [Parameter(Mandatory)][string]$OutDir,
    [Parameter(Mandatory, ParameterSetName = 'Release')][string]$Keystore,
    [Parameter(Mandatory, ParameterSetName = 'Check')][switch]$Unsigned,
    [string]$Sdk = "$env:LOCALAPPDATA\Android\Sdk",
    [string]$Jdk = "$env:ProgramFiles\Java\jdk-21"
)

$ErrorActionPreference = 'Stop'
$output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutDir)
$work = Join-Path $output 'work'
$tools = Join-Path (Resolve-Path -LiteralPath $Sdk).Path 'build-tools\36.1.0'
$platform = Join-Path (Resolve-Path -LiteralPath $Sdk).Path 'platforms\android-36.1\android.jar'
if (!$PSBoundParameters.ContainsKey('Jdk') -and !(Test-Path -LiteralPath "$Jdk\bin\javac.exe")) {
    $Jdk = "$env:ProgramFiles\Java\jdk-17"
}
$jdkBin = Join-Path (Resolve-Path -LiteralPath $Jdk).Path 'bin'
$manifest = "$PSScriptRoot\AndroidManifest.xml"
$icon = "$PSScriptRoot\..\frontend\public\pulse-192.png"
foreach ($path in @(
    $platform, $icon, $manifest, "$jdkBin\java.exe", "$jdkBin\javac.exe",
    "$tools\aapt2.exe", "$tools\zipalign.exe", "$tools\core-lambda-stubs.jar",
    "$tools\lib\d8.jar", "$tools\lib\apksigner.jar"
)) {
    if (!(Test-Path -LiteralPath $path -PathType Leaf)) { throw "Не найден файл $path" }
}
if (!$Unsigned) {
    $store = (Resolve-Path -LiteralPath $Keystore).Path
    if (!(Test-Path Env:PULSE_STORE_PASS)) { throw 'Для подписи задай переменную окружения PULSE_STORE_PASS.' }
}
if ((Test-Path -LiteralPath $output) -and (Get-ChildItem -LiteralPath $output -Force)) {
    throw 'Для сборки укажи новый или пустой каталог -OutDir.'
}

# Keep the build cache private to this run. Only apksigner sign receives the password.
function Invoke-PulseTool([string]$Program, [string[]]$Arguments, [switch]$Signing) {
    $start = [Diagnostics.ProcessStartInfo]::new($Program)
    $start.WorkingDirectory = $work
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.Environment['TEMP'] = $start.Environment['TMP'] = "$work\tmp"
    $start.Environment['ANDROID_USER_HOME'] = "$work\home\.android"
    if (!$Signing) { [void]$start.Environment.Remove('PULSE_STORE_PASS') }
    foreach ($arg in $Arguments) { $start.ArgumentList.Add($arg) }
    $process = [Diagnostics.Process]::Start($start)
    try {
        $process.WaitForExit()
        if ($process.ExitCode) { throw "Ошибка в $Program, код $($process.ExitCode)" }
    } finally { $process.Dispose() }
}

# A fixed ZIP timestamp makes the package independent of source file dates.
function Add-PulseEntry($Archive, [string]$Source, [string]$EntryName) {
    $entry = $Archive.CreateEntry($EntryName, [IO.Compression.CompressionLevel]::NoCompression)
    $entry.LastWriteTime = [DateTimeOffset]::new(2000, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
    $stream = $entry.Open()
    try { $stream.Write([IO.File]::ReadAllBytes($Source)) } finally { $stream.Dispose() }
}

foreach ($folder in 'tmp', 'home\.android', 'gen', 'classes', 'dex') {
    [void][IO.Directory]::CreateDirectory((Join-Path $work $folder))
}
Copy-Item -LiteralPath "$PSScriptRoot\res" -Destination "$work\res" -Recurse
[void][IO.Directory]::CreateDirectory("$work\res\drawable-nodpi")
Copy-Item -LiteralPath $icon -Destination "$work\res\drawable-nodpi\pulse.png"

Invoke-PulseTool "$tools\aapt2.exe" @('compile', '--dir', 'res', '-o', 'resources.zip')
Invoke-PulseTool "$tools\aapt2.exe" @(
    'link', '-I', $platform, '--manifest', $manifest, '--java', 'gen',
    '--min-sdk-version', '26', '--target-sdk-version', '36', '--version-code', '1',
    '--version-name', '0.1.0', '-o', 'package.apk', 'resources.zip'
)

$jvm = @("-Duser.home=$work\home", "-Djava.io.tmpdir=$work\tmp", '-Dfile.encoding=UTF-8',
         '-Duser.timezone=UTC', '-XX:-UsePerfData')
$javac = @($jvm | ForEach-Object { "-J$_" }) + @(
    '-source', '8', '-target', '8', '-Xlint:-options', '-encoding', 'UTF-8',
    '-proc:none', '-bootclasspath', "$platform;$tools\core-lambda-stubs.jar", '-d', 'classes'
)
$sources = Get-ChildItem -LiteralPath "$PSScriptRoot\src", "$work\gen" -Filter '*.java' -File -Recurse |
    Sort-Object FullName
Invoke-PulseTool "$jdkBin\javac.exe" ($javac + $sources.FullName)

$classes = [IO.Compression.ZipFile]::Open("$work\classes.jar", 'Create')
try {
    foreach ($file in (Get-ChildItem -LiteralPath "$work\classes" -Filter '*.class' -Recurse -File | Sort-Object FullName)) {
        $name = [IO.Path]::GetRelativePath("$work\classes", $file.FullName).Replace('\', '/')
        Add-PulseEntry $classes $file.FullName $name
    }
} finally { $classes.Dispose() }
Invoke-PulseTool "$jdkBin\java.exe" ($jvm + @(
    '-cp', "$tools\lib\d8.jar", 'com.android.tools.r8.D8', '--release', '--min-api', '26',
    '--lib', $platform, '--output', 'dex', 'classes.jar'
))
$archive = [IO.Compression.ZipFile]::Open("$work\package.apk", 'Update')
try {
    foreach ($file in (Get-ChildItem -LiteralPath "$work\dex" -Filter 'classes*.dex' -File | Sort-Object Name)) {
        Add-PulseEntry $archive $file.FullName $file.Name
    }
} finally { $archive.Dispose() }

$aligned = "$work\unsigned.apk"
Invoke-PulseTool "$tools\zipalign.exe" @('-P', '16', '4', 'package.apk', $aligned)
Invoke-PulseTool "$tools\zipalign.exe" @('-c', '-P', '16', '4', $aligned)
if ($Unsigned) {
    # Diagnostic build only. No installable release filename or checksum is emitted.
    Get-Item -LiteralPath $aligned
    return
}

$apk = "$output\Pulse-Android.apk"
$signer = $jvm + @('-jar', "$tools\lib\apksigner.jar")
Invoke-PulseTool "$jdkBin\java.exe" ($signer + @(
    'sign', '--ks', $store, '--ks-type', 'PKCS12', '--ks-key-alias', 'pulse',
    '--ks-pass', 'env:PULSE_STORE_PASS', '--key-pass', 'env:PULSE_STORE_PASS',
    '--v2-signing-enabled', 'true', '--v3-signing-enabled', 'true',
    '--v4-signing-enabled', 'false', '--out', $apk, $aligned
)) -Signing
Invoke-PulseTool "$jdkBin\java.exe" ($signer + @('verify', '--verbose', $apk))
Invoke-PulseTool "$tools\zipalign.exe" @('-c', '-P', '16', '4', $apk)
$hash = (Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText("$apk.sha256", "$hash  Pulse-Android.apk" + [char]10, [Text.UTF8Encoding]::new($false))
Get-Item -LiteralPath $apk, "$apk.sha256"
