using namespace System.Drawing
using namespace System.Drawing.Drawing2D
using namespace System.Drawing.Imaging
using namespace System.IO

param([Parameter(Mandatory)][string]$OutDir)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$target = [Directory]::CreateDirectory($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutDir)).FullName

# Use 32-bit DIB entries so both the Framework compiler and NSIS can read the icon.
function Write-PulseIcon([string]$Path) {
    $sizes = 16, 32, 48, 192
    $source = [Image]::FromFile((Join-Path $PSScriptRoot '..\frontend\public\pulse-192.png'))
    $writer = [BinaryWriter]::new([File]::Open($Path, [FileMode]::Create))
    try {
        $writer.Write([uint16]0)
        $writer.Write([uint16]1)
        $writer.Write([uint16]$sizes.Count)
        $offset = 6 + 16 * $sizes.Count
        foreach ($size in $sizes) {
            $bitmap = [Bitmap]::new($size, $size, [PixelFormat]::Format32bppArgb)
            $graphics = [Graphics]::FromImage($bitmap)
            $buffer = [MemoryStream]::new()
            try {
                $graphics.InterpolationMode = [InterpolationMode]::HighQualityBicubic
                $graphics.PixelOffsetMode = [PixelOffsetMode]::Half
                $graphics.Clear($source.GetPixel(0, 0))
                $graphics.DrawImage($source, 0, 0, $size, $size)
                $bitmap.Save($buffer, [ImageFormat]::Bmp)
                $data = $buffer.ToArray()
            } finally {
                $buffer.Dispose()
                $graphics.Dispose()
                $bitmap.Dispose()
            }
            # Strip the BMP file header. ICO includes the AND mask in the DIB height.
            $mask = [byte[]]::new(4 * [Math]::Ceiling($size / 32) * $size)
            [BitConverter]::GetBytes([int](2 * $size)).CopyTo($data, 22)
            $length = $data.Length - 14 + $mask.Length
            $writer.Write([byte]$size)
            $writer.Write([byte]$size)
            $writer.Write([uint16]0)
            $writer.Write([uint16]1)
            $writer.Write([uint16]32)
            $writer.Write([uint32]$length)
            $writer.Write([uint32]$offset)
            $entry = $writer.BaseStream.Position
            $writer.BaseStream.Position = $offset
            $writer.Write($data, 14, $data.Length - 14)
            $writer.Write($mask)
            $offset += $length
            $writer.BaseStream.Position = $entry
        }
    } finally {
        $writer.Dispose()
        $source.Dispose()
    }
}

# The MUI welcome and finish pages share a 164 x 314 panel. Draw at twice that size.
function Write-PulsePanel([string]$Path) {
    $image = [Bitmap]::new(328, 628, [PixelFormat]::Format24bppRgb)
    $g = [Graphics]::FromImage($image)
    $background = [LinearGradientBrush]::new([Rectangle]::new(0,0,328,628), [Color]::FromArgb(0,83,67), [Color]::FromArgb(4,27,38), 75.0)
    $title = [Font]::new('Segoe UI', 56, [FontStyle]::Bold, [GraphicsUnit]::Pixel)
    $label = [Font]::new('Segoe UI', 23, [FontStyle]::Regular, [GraphicsUnit]::Pixel)
    $mint = [SolidBrush]::new([Color]::FromArgb(162,248,207))
    $orbit = [Pen]::new([Color]::FromArgb(65,148,255,219), 1.5)
    $planet = [GraphicsPath]::new()
    $planet.AddEllipse(59,221,210,210)
    $sea = [PathGradientBrush]::new($planet)
    $sea.CenterPoint = [PointF]::new(130,266)
    $sea.CenterColor = [Color]::FromArgb(123,249,159)
    $sea.SurroundColors = [Color[]]@([Color]::FromArgb(0,149,109))
    $ring = [Pen]::new($mint, 8)
    $pulse = [Pen]::new([Color]::White, 13)
    $pulse.LineJoin = $pulse.StartCap = $pulse.EndCap = 'Round'
    try {
        $g.SmoothingMode = [SmoothingMode]::AntiAlias
        $g.TextRenderingHint = [Drawing.Text.TextRenderingHint]::AntiAliasGridFit
        $g.FillRectangle($background, 0, 0, 328, 628)
        $g.DrawString('Пульс', $title, [Brushes]::White, (328 - $g.MeasureString('Пульс', $title).Width)/2, 36)
        $g.DrawString('pulse-track.ru', $label, $mint, (328 - $g.MeasureString('pulse-track.ru', $label).Width)/2, 551)
        $g.TranslateTransform(164,326)
        $g.RotateTransform(-27)
        $g.DrawEllipse($orbit, -326,-140,652,280)
        $g.DrawEllipse($orbit, -360,-170,720,340)
        $g.DrawEllipse($ring, -152,-39,304,78)
        $g.ResetTransform()
        $g.FillPath($sea,$planet)
        $g.DrawEllipse($orbit,59,221,210,210)
        $g.DrawLines($pulse, [Point[]]@(
            [Point]::new(80,311), [Point]::new(113,311), [Point]::new(131,274),
            [Point]::new(156,324), [Point]::new(177,295), [Point]::new(196,295), [Point]::new(224,263)
        ))
        $g.TranslateTransform(164,326)
        $g.RotateTransform(-27)
        $g.DrawArc($ring, -152,-39,304,78,0,180)
        $g.ResetTransform()
        $g.FillEllipse($mint,244,197,25,25)
        $g.FillEllipse($mint,70,445,13,13)
        foreach ($star in @(@(40,232), @(273,407), @(110,166), @(195,505))) {
            $g.TranslateTransform($star[0],$star[1])
            $g.FillPolygon([Brushes]::White, [Point[]]@(
                [Point]::new(0,-11), [Point]::new(3,-3), [Point]::new(10,0), [Point]::new(3,3),
                [Point]::new(0,11), [Point]::new(-3,3), [Point]::new(-10,0), [Point]::new(-3,-3)
            ))
            $g.ResetTransform()
        }
        $image.Save($Path, [ImageFormat]::Bmp)
    } finally {
        foreach ($resource in @($g,$image,$background,$title,$label,$pulse,$ring,$mint,$orbit,$sea,$planet)) {
            $resource.Dispose()
        }
    }
}

Write-PulseIcon (Join-Path $target 'Pulse.ico')
Write-PulsePanel (Join-Path $target 'wizard.bmp')
