# Reproducible SVG/PNG assets using Windows' existing graphics API; no downloads.
# Only the rect/polyline primitives in the editable mark.svg are supported.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = if ($PSScriptRoot) { Split-Path $PSScriptRoot -Parent } else { (Get-Location).Path }
$source = Join-Path $root 'assets/brand/mark.svg'
$destination = Join-Path $root 'assets/images'
[xml]$mark = Get-Content -LiteralPath $source -Raw
$culture = [Globalization.CultureInfo]::InvariantCulture

function Number($value) { [float]::Parse([string]$value, $culture) }
function Render-Mark($name, [int]$size, $background, $ink, $accent, [float]$scale = 1) {
    # Supersampling preserves the rounded strokes at favicon/launcher sizes.
    $working = [Math]::Max(1024, $size * 2)
    $bitmap = New-Object Drawing.Bitmap($working, $working)
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = 'AntiAlias'
    $graphics.Clear([Drawing.Color]::Transparent)
    if ($background) { $graphics.Clear([Drawing.ColorTranslator]::FromHtml($background)) }
    $factor = $working / 108.0
    $graphics.TranslateTransform($working / 2, $working / 2)
    $graphics.ScaleTransform($factor * $scale, $factor * $scale)
    $graphics.TranslateTransform(-54, -54)
    foreach ($element in $mark.DocumentElement.ChildNodes) {
        if ($element.LocalName -eq 'polyline') {
            $pen = New-Object Drawing.Pen([Drawing.ColorTranslator]::FromHtml($ink), (Number $element.'stroke-width'))
            $pen.StartCap = 'Round'; $pen.EndCap = 'Round'; $pen.LineJoin = 'Round'
            [Drawing.PointF[]]$points = $element.points.Split(' ') | ForEach-Object {
                $pair = $_.Split(','); New-Object Drawing.PointF((Number $pair[0]), (Number $pair[1]))
            }
            $graphics.DrawLines($pen, $points)
            $pen.Dispose()
        } elseif ($element.LocalName -eq 'rect') {
            $x = Number $element.x; $y = Number $element.y
            $width = Number $element.width; $height = Number $element.height; $d = 2 * (Number $element.rx)
            $path = New-Object Drawing.Drawing2D.GraphicsPath
            $path.AddArc($x, $y, $d, $d, 180, 90)
            $path.AddArc($x + $width - $d, $y, $d, $d, 270, 90)
            $path.AddArc($x + $width - $d, $y + $height - $d, $d, $d, 0, 90)
            $path.AddArc($x, $y + $height - $d, $d, $d, 90, 90)
            $path.CloseFigure()
            $brush = New-Object Drawing.SolidBrush([Drawing.ColorTranslator]::FromHtml($accent))
            $graphics.FillPath($brush, $path)
            $brush.Dispose(); $path.Dispose()
        } elseif ($element.LocalName -notin @('title', 'desc')) { throw "Unsupported brand primitive: $($element.LocalName)" }
    }
    $result = New-Object Drawing.Bitmap($size, $size)
    $output = [Drawing.Graphics]::FromImage($result)
    $output.CompositingMode = 'SourceCopy'
    $output.InterpolationMode = 'HighQualityBicubic'
    $output.DrawImage($bitmap, 0, 0, $size, $size)
    $result.Save((Join-Path $destination $name), [Drawing.Imaging.ImageFormat]::Png)
    $output.Dispose(); $result.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
}

Render-Mark 'icon.png' 1024 '#0F172A' '#F1F5F9' '#14B8A6' 1.25
Render-Mark 'android-icon-foreground.png' 1024 $null '#F1F5F9' '#14B8A6'
Render-Mark 'android-icon-monochrome.png' 1024 $null '#FFFFFF' '#FFFFFF'
Render-Mark 'splash-icon.png' 512 $null '#0F172A' '#0F766E' 1.25
Render-Mark 'splash-icon-dark.png' 512 $null '#F1F5F9' '#14B8A6' 1.25
Render-Mark 'favicon.png' 64 '#0F172A' '#F1F5F9' '#14B8A6' 1.25

# SVG variants remain editable and share the same geometry as the installed PNGs.
$svg = Get-Content -LiteralPath $source -Raw
$utf8 = New-Object Text.UTF8Encoding($false)
[IO.File]::WriteAllText((Join-Path $root 'assets/brand/mark-light.svg'), $svg.Replace('#F1F5F9', '#0F172A').Replace('#14B8A6', '#0F766E'), $utf8)
[IO.File]::WriteAllText((Join-Path $root 'assets/brand/mark-monochrome.svg'), $svg.Replace('#F1F5F9', '#FFFFFF').Replace('#14B8A6', '#FFFFFF'), $utf8)
Write-Output 'Generated six PNG assets and two editable SVG variants from mark.svg.'
