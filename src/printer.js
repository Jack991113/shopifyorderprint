import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const PAPER_PRESETS = {
  "30x40mm": { widthMm: 30, heightMm: 40 },
  "40x30mm": { widthMm: 40, heightMm: 30 },
  "100x100mm": { widthMm: 100, heightMm: 100 },
  "100x150mm": { widthMm: 100, heightMm: 150 },
  "150x100mm": { widthMm: 150, heightMm: 100 }
};

function runPowershell(script) {
  return new Promise((resolve, reject) => {
    const scriptDir = path.join(os.tmpdir(), "shopify-order-auto-printer");
    fs.mkdirSync(scriptDir, { recursive: true });
    const scriptPath = path.join(scriptDir, `print-script-${Date.now()}.ps1`);
    fs.writeFileSync(scriptPath, script, "utf8");

    const child = spawn(
      "powershell",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath],
      { stdio: ["ignore", "pipe", "pipe"] }
    );

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("close", (code) => {
      if (code === 0) {
        fs.rmSync(scriptPath, { force: true });
        resolve({ stdout, stderr });
        return;
      }

      fs.rmSync(scriptPath, { force: true });
      reject(new Error(`PowerShell print failed (${code}): ${stderr || stdout}`));
    });
  });
}

function escapeForSingleQuotes(value) {
  return String(value).replace(/'/g, "''");
}

function getPaperPreset(paperSize) {
  return PAPER_PRESETS[paperSize] || PAPER_PRESETS["100x150mm"];
}

export function savePrintJob({ printJobsDir, orderName, content, persist }) {
  const safeName = orderName.replace(/[^a-zA-Z0-9_-]/g, "_");
  const targetDir = persist ? printJobsDir : path.join(os.tmpdir(), "shopify-order-auto-printer");
  fs.mkdirSync(targetDir, { recursive: true });
  const filePath = path.join(targetDir, `${Date.now()}_${safeName}.txt`);
  fs.writeFileSync(filePath, `\uFEFF${content}`, "utf8");
  return filePath;
}

export async function printTextFile({
  printerName,
  filePath,
  dryRun,
  paperSize = "100x150mm",
  fontSize = 12,
  alignment = "left",
  lineSpacing = 2,
  letterSpacing = 0,
  documentModel = null
}) {
  if (dryRun) {
    return;
  }

  const preset = getPaperPreset(paperSize);
  const escapedFile = escapeForSingleQuotes(filePath);
  const escapedPrinter = escapeForSingleQuotes(printerName);
  const escapedAlignment = escapeForSingleQuotes(alignment);
  const printableDocument =
    documentModel && Array.isArray(documentModel.lines)
      ? {
          ...documentModel,
          fontFamily: documentModel.fontFamily || "Yu Gothic UI",
          preserveLines: Boolean(documentModel.preserveLines),
          alignment: documentModel.alignment || alignment,
          lineSpacing:
            Number.isFinite(Number(documentModel.lineSpacing)) && Number(documentModel.lineSpacing) >= 0
              ? Number(documentModel.lineSpacing)
              : lineSpacing,
          letterSpacing:
            Number.isFinite(Number(documentModel.letterSpacing)) && Number(documentModel.letterSpacing) >= 0
              ? Number(documentModel.letterSpacing)
              : letterSpacing,
          fieldGap:
            Number.isFinite(Number(documentModel.fieldGap)) && Number(documentModel.fieldGap) >= 0
              ? Number(documentModel.fieldGap)
              : 4,
          lines: documentModel.lines.map((line) => ({
            text: String(line.text || ""),
            fontSize:
              Number.isFinite(Number(line.fontSize)) && Number(line.fontSize) > 0
                ? Number(line.fontSize)
                : fontSize
          }))
        }
      : {
          fontFamily: "Yu Gothic UI",
          preserveLines: false,
          alignment,
          lineSpacing,
          letterSpacing,
          fieldGap: 4,
          lines: fs
            .readFileSync(filePath, "utf8")
            .replace(/^\uFEFF/, "")
            .split(/\r?\n/)
            .map((text) => ({ text, fontSize }))
        };
  const payloadPath = path.join(
    os.tmpdir(),
    "shopify-order-auto-printer",
    `${path.basename(filePath)}.json`
  );
  const previewImagePath = `${filePath}.png`;
  fs.mkdirSync(path.dirname(payloadPath), { recursive: true });
  fs.writeFileSync(payloadPath, JSON.stringify(printableDocument), "utf8");
  const escapedPayload = escapeForSingleQuotes(payloadPath);
  const escapedPreviewImage = escapeForSingleQuotes(previewImagePath);

  const script = `
Add-Type -AssemblyName System.Drawing
$payload = Get-Content -Raw -Encoding UTF8 '${escapedPayload}' | ConvertFrom-Json
$lines = @($payload.lines)
$doc = New-Object System.Drawing.Printing.PrintDocument
$doc.PrinterSettings.PrinterName = '${escapedPrinter}'
$margin = 2
$fontFamily = if ($payload.fontFamily) { [string]$payload.fontFamily } else { 'Yu Gothic UI' }
$preserveLines = if ($payload.preserveLines -ne $null) { [bool]$payload.preserveLines } else { $false }
$lineSpacing = if ($payload.lineSpacing -ne $null) { [float]$payload.lineSpacing } else { [float]${lineSpacing} }
$letterSpacing = if ($payload.letterSpacing -ne $null) { [float]$payload.letterSpacing } else { [float]${letterSpacing} }
$fieldGap = if ($payload.fieldGap -ne $null) { [float]$payload.fieldGap } else { 4.0 }
$resolvedAlignment = if ($payload.alignment) { [string]$payload.alignment } else { '${escapedAlignment}' }
$tableLayout = if ($payload.layout) { [string]$payload.layout } else { '' }
$rawSections = if ($payload.sections) { @($payload.sections) } else { @() }
$useTableRenderer = ($tableLayout -eq 'table-ja' -or $tableLayout -eq 'table-ja-v2') -and $rawSections.Count -gt 0
$paperWidth = [int]([Math]::Round(${preset.widthMm} / 25.4 * 100))
$paperHeightBase = [int]([Math]::Round(${preset.heightMm} / 25.4 * 100))
$renderDpi = if ($tableLayout -eq 'table-ja-v2') { 360.0 } elseif ($useTableRenderer) { 300.0 } else { 720.0 }
$renderMargin = [int]([Math]::Round(($margin / 100.0) * $renderDpi))
$renderPaperWidth = [int]([Math]::Round(${preset.widthMm} / 25.4 * $renderDpi))
$renderPaperHeightBase = [int]([Math]::Round(${preset.heightMm} / 25.4 * $renderDpi))
$availableWidth = [Math]::Max(120, $renderPaperWidth - ($renderMargin * 2))
$paper = New-Object System.Drawing.Printing.PaperSize('Custom', $paperWidth, $paperHeightBase)
$doc.DefaultPageSettings.PaperSize = $paper
$doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins($margin, $margin, $margin, $margin)
$doc.DefaultPageSettings.Landscape = ${preset.widthMm} -gt ${preset.heightMm}
$doc.OriginAtMargins = $true
$doc.DocumentName = 'Shopify Order Print'

function Get-LineRenderWidth($graphics, $text, $font, $letterSpacingValue) {
  if ([string]::IsNullOrEmpty($text)) {
    return 0
  }

  if ($letterSpacingValue -le 0.01) {
    return $graphics.MeasureString($text, $font).Width
  }

  $total = 0.0
  $chars = $text.ToCharArray()
  for ($i = 0; $i -lt $chars.Length; $i++) {
    $charWidth = $graphics.MeasureString([string]$chars[$i], $font).Width
    $total += $charWidth
    if ($i -lt $chars.Length - 1) {
      $total += $letterSpacingValue
    }
  }

  return $total
}

function Split-LineToFit($graphics, $text, $font, $maxWidth, $letterSpacingValue) {
  if ($text -eq $null) {
    return @("")
  }

  $input = [string]$text
  if ($input.Length -eq 0) {
    return @("")
  }

  $result = New-Object System.Collections.Generic.List[string]
  $current = ""
  foreach ($char in $input.ToCharArray()) {
    $candidate = if ($current.Length -eq 0) { [string]$char } else { $current + [string]$char }
    if ($current.Length -gt 0 -and (Get-LineRenderWidth $graphics $candidate $font $letterSpacingValue) -gt $maxWidth) {
      $result.Add($current)
      $current = [string]$char
    } else {
      $current = $candidate
    }
  }

  if ($current.Length -gt 0) {
    $result.Add($current)
  }

  if ($result.Count -eq 0) {
    $result.Add("")
  }

  return $result.ToArray()
}

function Draw-SpacedString($graphics, $text, $font, $brush, $x, $y, $letterSpacingValue) {
  if ([string]::IsNullOrEmpty($text)) {
    return
  }

  if ($letterSpacingValue -le 0.01) {
    $graphics.DrawString($text, $font, $brush, [float]$x, [float]$y)
    return
  }

  $currentX = [float]$x
  $chars = $text.ToCharArray()
  for ($i = 0; $i -lt $chars.Length; $i++) {
    $charText = [string]$chars[$i]
    $graphics.DrawString($charText, $font, $brush, $currentX, [float]$y)
    $charWidth = $graphics.MeasureString($charText, $font).Width
    $currentX += $charWidth
    if ($i -lt $chars.Length - 1) {
      $currentX += $letterSpacingValue
    }
  }
}

$tableSectionGap = [Math]::Max(0, [int]([Math]::Floor($lineSpacing)))
$preparedLines = New-Object System.Collections.Generic.List[object]
$preparedSections = New-Object System.Collections.Generic.List[object]

function New-AppFont($family, $size, $style = 'Regular') {
  $resolvedStyle = [System.Drawing.FontStyle]::$style
  return New-Object System.Drawing.Font($family, [float]$size, $resolvedStyle, [System.Drawing.GraphicsUnit]::Point)
}

function Get-CompactLineHeight($font, $graphics, $lineSpacingValue) {
  return [int]([Math]::Ceiling(($font.GetHeight($graphics) * 1.14) + $lineSpacingValue))
}

function Split-TextBlockToFit($graphics, $text, $font, $maxWidth, $letterSpacingValue) {
  $safeWidth = [Math]::Max(12, [int]$maxWidth)
  if ($text -eq $null) {
    return @('')
  }

  $paragraphs = [System.Text.RegularExpressions.Regex]::Split([string]$text, "\r?\n")
  $result = New-Object System.Collections.Generic.List[string]
  foreach ($paragraph in $paragraphs) {
    if ([string]::IsNullOrEmpty($paragraph)) {
      $result.Add('')
      continue
    }

    $wrapped = Split-LineToFit $graphics ([string]$paragraph) $font $safeWidth $letterSpacingValue
    foreach ($wrappedLine in $wrapped) {
      $result.Add([string]$wrappedLine)
    }
  }

  if ($result.Count -eq 0) {
    $result.Add('')
  }

  return $result.ToArray()
}

function Resolve-ColumnWidths($totalWidth, $columns, $minimumWidth = 34) {
  $columnArray = @($columns)
  if ($columnArray.Count -eq 0) {
    return @([int]$totalWidth)
  }

  $widths = New-Object System.Collections.Generic.List[int]
  $usedWidth = 0
  for ($index = 0; $index -lt $columnArray.Count; $index++) {
    if ($index -eq $columnArray.Count - 1) {
      $width = [int]$totalWidth - $usedWidth
    } else {
      $ratio = [double]$columnArray[$index].ratio
      if ($ratio -le 0) {
        $ratio = 1 / $columnArray.Count
      }

      $width = [int]([Math]::Round($totalWidth * $ratio))
      $remainingColumns = $columnArray.Count - $index - 1
      $remainingMinimum = $remainingColumns * $minimumWidth
      $remainingAvailable = [int]$totalWidth - $usedWidth - $remainingMinimum
      if ($width -gt $remainingAvailable) {
        $width = $remainingAvailable
      }
      if ($width -lt $minimumWidth) {
        $width = $minimumWidth
      }
    }

    $widths.Add($width)
    $usedWidth += $width
  }

  if ($widths.Count -gt 0 -and $usedWidth -ne $totalWidth) {
    $widths[$widths.Count - 1] += ([int]$totalWidth - $usedWidth)
  }

  return $widths.ToArray()
}

function Convert-ToRenderSections($sections) {
  $renderSections = New-Object System.Collections.Generic.List[object]
  $buffer = New-Object System.Collections.Generic.List[object]

  function Flush-LabeledRows {
    if ($buffer.Count -eq 0) {
      return
    }

    $firstOrder = ($buffer | Measure-Object -Property order -Minimum).Minimum
    $maxFontSize = ($buffer | Measure-Object -Property fontSize -Maximum).Maximum
    $renderSections.Add([PSCustomObject]@{
      kind = 'labeled-stack'
      order = $firstOrder
      fontSize = $maxFontSize
      rows = $buffer.ToArray()
    })
    $buffer.Clear()
  }

  foreach ($section in @($sections)) {
    if ([string]$section.kind -eq 'labeled-box') {
      $buffer.Add($section)
      continue
    }

    Flush-LabeledRows
    $renderSections.Add($section)
  }

  Flush-LabeledRows
  return $renderSections.ToArray()
}

function Measure-TitleSection($graphics, $section, $contentWidth) {
  $paddingX = [Math]::Max(2, [int]([Math]::Round($fieldGap)) + 4)
  $paddingY = [Math]::Max(2, [int]([Math]::Floor($fieldGap / 2)) + 2)
  $font = New-AppFont $fontFamily ([float]$section.fontSize) 'Bold'
  $textLines = Split-TextBlockToFit $graphics ([string]$section.title) $font ($contentWidth - ($paddingX * 2)) $letterSpacing
  $lineHeightValue = Get-CompactLineHeight $font $graphics $lineSpacing
  $height = [int]([Math]::Ceiling(($textLines.Count * $lineHeightValue) + ($paddingY * 2)))

  return [PSCustomObject]@{
    kind = 'title-box'
    font = $font
    textLines = $textLines
    lineHeight = $lineHeightValue
    paddingX = $paddingX
    paddingY = $paddingY
    height = [Math]::Max($height, $lineHeightValue + ($paddingY * 2) + 2)
  }
}

function Measure-TwoColumnSection($graphics, $section, $contentWidth) {
  $paddingX = [Math]::Max(1, [int]([Math]::Round($fieldGap)))
  $paddingY = [Math]::Max(1, [int]([Math]::Floor($fieldGap / 2)) + 1)
  $font = New-AppFont $fontFamily ([float]$section.fontSize)
  $columnWidths = Resolve-ColumnWidths $contentWidth $section.columns 46
  $headerPlans = New-Object System.Collections.Generic.List[object]
  $valuePlans = New-Object System.Collections.Generic.List[object]
  $headerHeight = 0
  $valueHeight = 0

  for ($index = 0; $index -lt $columnWidths.Count; $index++) {
    $column = $section.columns[$index]
    $cellWidth = [int]$columnWidths[$index]
    $innerWidth = [Math]::Max(12, $cellWidth - ($paddingX * 2))
    $headerLines = Split-TextBlockToFit $graphics ([string]$column.label) $font $innerWidth $letterSpacing
    $valueLines = Split-TextBlockToFit $graphics ([string]$column.value) $font $innerWidth $letterSpacing
    $lineHeightValue = Get-CompactLineHeight $font $graphics $lineSpacing
    $headerCellHeight = ($headerLines.Count * $lineHeightValue) + ($paddingY * 2)
    $valueCellHeight = ($valueLines.Count * $lineHeightValue) + ($paddingY * 2)
    if ($headerCellHeight -gt $headerHeight) {
      $headerHeight = $headerCellHeight
    }
    if ($valueCellHeight -gt $valueHeight) {
      $valueHeight = $valueCellHeight
    }

    $headerPlans.Add([PSCustomObject]@{
      lines = $headerLines
      lineHeight = $lineHeightValue
      font = $font
    })
    $valuePlans.Add([PSCustomObject]@{
      lines = $valueLines
      lineHeight = $lineHeightValue
      font = $font
    })
  }

  return [PSCustomObject]@{
    kind = 'two-column'
    font = $font
    columnWidths = $columnWidths
    headerPlans = $headerPlans.ToArray()
    valuePlans = $valuePlans.ToArray()
    headerHeight = [int]$headerHeight
    valueHeight = [int]$valueHeight
    paddingX = $paddingX
    paddingY = $paddingY
    height = [int]($headerHeight + $valueHeight)
  }
}

function Measure-LabeledStackSection($graphics, $section, $contentWidth) {
  $paddingX = [Math]::Max(1, [int]([Math]::Round($fieldGap)))
  $paddingY = [Math]::Max(1, [int]([Math]::Floor($fieldGap / 2)) + 1)
  $rows = @($section.rows)
  $rowPlans = New-Object System.Collections.Generic.List[object]
  $labelWidth = 0

  foreach ($row in $rows) {
    $font = New-AppFont $fontFamily ([float]$row.fontSize)
    $labelMeasure = [Math]::Ceiling((Get-LineRenderWidth $graphics ([string]$row.label) $font $letterSpacing) + ($paddingX * 2) + 4)
    if ($labelMeasure -gt $labelWidth) {
      $labelWidth = $labelMeasure
    }
  }

  $maxLabelWidth = [int]([Math]::Floor($contentWidth * 0.32))
  $labelWidth = [Math]::Max(64, [Math]::Min($labelWidth, [Math]::Max(76, $maxLabelWidth)))
  $valueWidth = [Math]::Max(64, $contentWidth - $labelWidth)
  $totalHeight = 0

  foreach ($row in $rows) {
    $font = New-AppFont $fontFamily ([float]$row.fontSize)
    $lineHeightValue = Get-CompactLineHeight $font $graphics $lineSpacing
    $labelLines = Split-TextBlockToFit $graphics ([string]$row.label) $font ($labelWidth - ($paddingX * 2)) $letterSpacing
    $valueLines = Split-TextBlockToFit $graphics ([string]$row.value) $font ($valueWidth - ($paddingX * 2)) $letterSpacing
    $contentHeight = [Math]::Max($labelLines.Count * $lineHeightValue, $valueLines.Count * $lineHeightValue)
    $rowHeight = [int]([Math]::Ceiling($contentHeight + ($paddingY * 2)))

    $rowPlans.Add([PSCustomObject]@{
      font = $font
      lineHeight = $lineHeightValue
      labelLines = $labelLines
      valueLines = $valueLines
      rowHeight = $rowHeight
    })
    $totalHeight += $rowHeight
  }

  return [PSCustomObject]@{
    kind = 'labeled-stack'
    rowPlans = $rowPlans.ToArray()
    labelWidth = [int]$labelWidth
    valueWidth = [int]$valueWidth
    paddingX = $paddingX
    paddingY = $paddingY
    height = [int]$totalHeight
  }
}

function Measure-MetaGridV2Section($graphics, $section, $contentWidth) {
  $paddingX = [Math]::Max(5, [int]([Math]::Round($fieldGap)) + 4)
  $paddingY = [Math]::Max(6, [int]([Math]::Floor($fieldGap / 2)) + 5)
  $valueFont = New-AppFont $fontFamily ([float]$section.fontSize) 'Bold'
  $labelFont = New-AppFont $fontFamily ([float]([Math]::Max(8, [float]$section.fontSize - 1)))
  $valueLineHeight = Get-CompactLineHeight $valueFont $graphics $lineSpacing
  $labelLineHeight = Get-CompactLineHeight $labelFont $graphics 0
  $columnWidths = Resolve-ColumnWidths $contentWidth $section.columns 120
  $rowPlans = New-Object System.Collections.Generic.List[object]
  $totalHeight = 0

  foreach ($row in @($section.rows)) {
    $cellPlans = New-Object System.Collections.Generic.List[object]
    $rowHeight = 0

    for ($index = 0; $index -lt $columnWidths.Count; $index++) {
      $cell = if ($row.cells[$index] -ne $null) { $row.cells[$index] } else { [PSCustomObject]@{ label = ''; value = ''; align = 'left' } }
      $innerWidth = [Math]::Max(36, [int]$columnWidths[$index] - ($paddingX * 2))
      $labelLines = Split-TextBlockToFit $graphics ([string]$cell.label) $labelFont $innerWidth 0
      $valueLines = Split-TextBlockToFit $graphics ([string]$cell.value) $valueFont $innerWidth $letterSpacing
      $labelHeight = [int]([Math]::Max($labelLineHeight, ($labelLines.Count * $labelLineHeight)))
      $valueHeight = [int]([Math]::Max($valueLineHeight, ($valueLines.Count * $valueLineHeight)))
      $cellHeight = [int]($paddingY + $labelHeight + 8 + $valueHeight + $paddingY + 2)
      if ($cellHeight -gt $rowHeight) {
        $rowHeight = $cellHeight
      }

      $cellPlans.Add([PSCustomObject]@{
        labelLines = $labelLines
        valueLines = $valueLines
        labelFont = $labelFont
        valueFont = $valueFont
        labelHeight = $labelHeight
        valueHeight = $valueHeight
        labelLineHeight = $labelLineHeight
        valueLineHeight = $valueLineHeight
        align = if ($cell.align) { [string]$cell.align } else { 'left' }
      })
    }

    $rowPlans.Add([PSCustomObject]@{
      cells = $cellPlans.ToArray()
      rowHeight = [int]$rowHeight
    })
    $totalHeight += [int]$rowHeight
  }

  return [PSCustomObject]@{
    kind = 'meta-grid-v2'
    columnWidths = $columnWidths
    rowPlans = $rowPlans.ToArray()
    paddingX = $paddingX
    paddingY = $paddingY
    height = [int]$totalHeight
  }
}

function Measure-ProductTableSection($graphics, $section, $contentWidth) {
  $paddingX = [Math]::Max(1, [int]([Math]::Round($fieldGap)))
  $paddingY = [Math]::Max(1, [int]([Math]::Floor($fieldGap / 2)) + 1)
  $font = New-AppFont $fontFamily ([float]$section.fontSize)
  $columnWidths = Resolve-ColumnWidths $contentWidth $section.columns 30
  $lineHeightValue = Get-CompactLineHeight $font $graphics $lineSpacing
  $headerPlans = New-Object System.Collections.Generic.List[object]
  $headerHeight = 0

  for ($index = 0; $index -lt $columnWidths.Count; $index++) {
    $column = $section.columns[$index]
    $innerWidth = [Math]::Max(12, [int]$columnWidths[$index] - ($paddingX * 2))
    $headerLines = Split-TextBlockToFit $graphics ([string]$column.label) $font $innerWidth $letterSpacing
    $headerCellHeight = ($headerLines.Count * $lineHeightValue) + ($paddingY * 2)
    if ($headerCellHeight -gt $headerHeight) {
      $headerHeight = $headerCellHeight
    }

    $headerPlans.Add([PSCustomObject]@{
      lines = $headerLines
      align = if ($column.align) { [string]$column.align } else { 'left' }
    })
  }

  $rowPlans = New-Object System.Collections.Generic.List[object]
  $totalHeight = [int]$headerHeight
  $rows = @($section.rows)
  if ($rows.Count -eq 0) {
    $rows = @([PSCustomObject]@{
      cells = @('商品なし', '-', '-')
    })
  }

  foreach ($row in $rows) {
    $cellPlans = New-Object System.Collections.Generic.List[object]
    $rowHeight = 0
    for ($index = 0; $index -lt $columnWidths.Count; $index++) {
      $column = $section.columns[$index]
      $cellText = if ($row.cells[$index] -ne $null) { [string]$row.cells[$index] } else { '' }
      $innerWidth = [Math]::Max(12, [int]$columnWidths[$index] - ($paddingX * 2))
      $cellLines = Split-TextBlockToFit $graphics $cellText $font $innerWidth $letterSpacing
      $cellHeight = ($cellLines.Count * $lineHeightValue) + ($paddingY * 2)
      if ($cellHeight -gt $rowHeight) {
        $rowHeight = $cellHeight
      }

      $cellPlans.Add([PSCustomObject]@{
        lines = $cellLines
        align = if ($column.align) { [string]$column.align } else { 'left' }
      })
    }

    $rowPlans.Add([PSCustomObject]@{
      cells = $cellPlans.ToArray()
      rowHeight = [int]$rowHeight
    })
    $totalHeight += [int]$rowHeight
  }

  return [PSCustomObject]@{
    kind = 'product-table'
    font = $font
    lineHeight = $lineHeightValue
    columnWidths = $columnWidths
    headerPlans = $headerPlans.ToArray()
    rowPlans = $rowPlans.ToArray()
    paddingX = $paddingX
    paddingY = $paddingY
    headerHeight = [int]$headerHeight
    height = [int]$totalHeight
  }
}

function Measure-ProductGridV2Section($graphics, $section, $contentWidth) {
  $paddingX = [Math]::Max(5, [int]([Math]::Round($fieldGap)) + 3)
  $paddingY = [Math]::Max(6, [int]([Math]::Floor($fieldGap / 2)) + 4)
  $font = New-AppFont $fontFamily ([float]$section.fontSize)
  $headerFont = New-AppFont $fontFamily ([float]([Math]::Max(9, [float]$section.fontSize - 0.5))) 'Bold'
  $titleFont = New-AppFont $fontFamily ([float]([Math]::Max(10, [float]$section.fontSize + 1))) 'Bold'
  $lineHeightValue = Get-CompactLineHeight $font $graphics $lineSpacing
  $headerLineHeight = Get-CompactLineHeight $headerFont $graphics 0
  $titleLineHeight = Get-CompactLineHeight $titleFont $graphics 0
  $columnWidths = Resolve-ColumnWidths $contentWidth $section.columns 80
  $titleLines = Split-TextBlockToFit $graphics ([string]$section.title) $titleFont ($contentWidth - ($paddingX * 2)) 0
  $titleHeight = [int](($titleLines.Count * $titleLineHeight) + ($paddingY * 2) + 2)

  $headerPlans = New-Object System.Collections.Generic.List[object]
  $headerHeight = 0
  for ($index = 0; $index -lt $columnWidths.Count; $index++) {
    $column = $section.columns[$index]
    $innerWidth = [Math]::Max(30, [int]$columnWidths[$index] - ($paddingX * 2))
    $headerLines = Split-TextBlockToFit $graphics ([string]$column.label) $headerFont $innerWidth 0
    $cellHeight = [int](($headerLines.Count * $headerLineHeight) + ($paddingY * 2) + 2)
    if ($cellHeight -gt $headerHeight) {
      $headerHeight = $cellHeight
    }

    $headerPlans.Add([PSCustomObject]@{
      lines = $headerLines
      align = if ($column.align) { [string]$column.align } else { 'center' }
    })
  }

  $rows = @($section.rows)
  if ($rows.Count -eq 0) {
    $rows = @([PSCustomObject]@{
      cells = @('商品なし', '指定なし', '-')
    })
  }

  $rowPlans = New-Object System.Collections.Generic.List[object]
  $totalHeight = $titleHeight + $headerHeight
  foreach ($row in $rows) {
    $cellPlans = New-Object System.Collections.Generic.List[object]
    $rowHeight = 0
    for ($index = 0; $index -lt $columnWidths.Count; $index++) {
      $column = $section.columns[$index]
      $cellText = if ($row.cells[$index] -ne $null) { [string]$row.cells[$index] } else { '' }
      $innerWidth = [Math]::Max(30, [int]$columnWidths[$index] - ($paddingX * 2))
      $cellLines = Split-TextBlockToFit $graphics $cellText $font $innerWidth $letterSpacing
      $cellHeight = [int](($cellLines.Count * $lineHeightValue) + ($paddingY * 2) + 2)
      if ($cellHeight -gt $rowHeight) {
        $rowHeight = $cellHeight
      }

      $cellPlans.Add([PSCustomObject]@{
        lines = $cellLines
        align = if ($column.align) { [string]$column.align } else { 'left' }
      })
    }

    $rowPlans.Add([PSCustomObject]@{
      cells = $cellPlans.ToArray()
      rowHeight = [int]$rowHeight
    })
    $totalHeight += [int]$rowHeight
  }

  return [PSCustomObject]@{
    kind = 'product-grid-v2'
    font = $font
    headerFont = $headerFont
    titleFont = $titleFont
    lineHeight = $lineHeightValue
    headerLineHeight = $headerLineHeight
    titleLineHeight = $titleLineHeight
    titleLines = $titleLines
    titleHeight = [int]$titleHeight
    headerPlans = $headerPlans.ToArray()
    headerHeight = [int]$headerHeight
    columnWidths = $columnWidths
    rowPlans = $rowPlans.ToArray()
    paddingX = $paddingX
    paddingY = $paddingY
    height = [int]$totalHeight
  }
}

function Measure-ProductListV2Section($graphics, $section, $contentWidth) {
  $paddingX = [Math]::Max(2, [int]([Math]::Round($fieldGap)) + 1)
  $paddingY = [Math]::Max(2, [int]([Math]::Floor($fieldGap / 2)) + 1)
  $font = New-AppFont $fontFamily ([float]$section.fontSize)
  $headerFont = New-AppFont $fontFamily ([float]$section.fontSize) 'Bold'
  $lineHeightValue = Get-CompactLineHeight $font $graphics $lineSpacing
  $headerLineHeight = Get-CompactLineHeight $headerFont $graphics $lineSpacing
  $headerLines = Split-TextBlockToFit $graphics ([string]$section.title) $headerFont ($contentWidth - ($paddingX * 2)) $letterSpacing
  $headerHeight = [int](($headerLines.Count * $headerLineHeight) + ($paddingY * 2))
  $qtyWidth = [Math]::Max(70, [int]([Math]::Floor($contentWidth * 0.2)))
  $detailWidth = [Math]::Max(80, $contentWidth - $qtyWidth)
  $rowPlans = New-Object System.Collections.Generic.List[object]
  $totalHeight = $headerHeight

  $rows = @($section.rows)
  if ($rows.Count -eq 0) {
    $rows = @([PSCustomObject]@{
      name = '商品なし'
      optionText = '指定なし'
      quantity = '-'
    })
  }

  foreach ($row in $rows) {
    $nameLines = Split-TextBlockToFit $graphics ([string]$row.name) $font ($contentWidth - ($paddingX * 2)) $letterSpacing
    $optionLines = Split-TextBlockToFit $graphics ([string]$row.optionText) $font ($detailWidth - ($paddingX * 2)) $letterSpacing
    $qtyLines = Split-TextBlockToFit $graphics ([string]$row.quantity) $font ($qtyWidth - ($paddingX * 2)) $letterSpacing
    $nameHeight = [int](($nameLines.Count * $lineHeightValue) + ($paddingY * 2))
    $detailHeight = [int](([Math]::Max($optionLines.Count, $qtyLines.Count) * $lineHeightValue) + ($paddingY * 2))
    $rowPlans.Add([PSCustomObject]@{
      nameLines = $nameLines
      optionLines = $optionLines
      qtyLines = $qtyLines
      nameHeight = $nameHeight
      detailHeight = $detailHeight
    })
    $totalHeight += $nameHeight + $detailHeight
  }

  return [PSCustomObject]@{
    kind = 'product-list-v2'
    font = $font
    headerFont = $headerFont
    lineHeight = $lineHeightValue
    headerLineHeight = $headerLineHeight
    headerLines = $headerLines
    headerHeight = $headerHeight
    qtyWidth = $qtyWidth
    detailWidth = $detailWidth
    paddingX = $paddingX
    paddingY = $paddingY
    rowPlans = $rowPlans.ToArray()
    height = [int]$totalHeight
  }
}

function Measure-RenderSection($graphics, $section, $contentWidth) {
  switch ([string]$section.kind) {
    'title-box' { return Measure-TitleSection $graphics $section $contentWidth }
    'two-column' { return Measure-TwoColumnSection $graphics $section $contentWidth }
    'labeled-stack' { return Measure-LabeledStackSection $graphics $section $contentWidth }
    'meta-grid-v2' { return Measure-MetaGridV2Section $graphics $section $contentWidth }
    'product-table' { return Measure-ProductTableSection $graphics $section $contentWidth }
    'product-grid-v2' { return Measure-ProductGridV2Section $graphics $section $contentWidth }
    'product-list-v2' { return Measure-ProductListV2Section $graphics $section $contentWidth }
    default { return $null }
  }
}

function Draw-TextBlock($graphics, $lines, $font, $brush, $x, $y, $width, $height, $align, $letterSpacingValue, $lineHeightValue, $verticalAlign) {
  $insetX = 1.0
  $insetY = 0.0
  $usableWidth = [Math]::Max(0, [float]$width - ($insetX * 2))
  $usableHeight = [Math]::Max(0, [float]$height - ($insetY * 2))
  $fontHeight = $font.GetHeight($graphics)
  $contentHeight = if ($lines.Count -gt 0) { (($lines.Count - 1) * $lineHeightValue) + $fontHeight } else { 0 }
  if ([string]::IsNullOrWhiteSpace($verticalAlign)) {
    $verticalAlign = 'center'
  }
  $drawY = switch ([string]$verticalAlign) {
    'top' { [float]$y + $insetY }
    'bottom' { [float]$y + $insetY + [Math]::Max(0, ($usableHeight - $contentHeight)) }
    default { [float]$y + $insetY + [Math]::Max(0, (($usableHeight - $contentHeight) / 2)) }
  }
  $clipRect = New-Object System.Drawing.RectangleF([float]($x + $insetX), [float]([Math]::Max(0, $y - 3)), [float]$usableWidth, [float]($usableHeight + 6))
  $graphicsState = $graphics.Save()
  $graphics.SetClip($clipRect)

  foreach ($line in $lines) {
    $text = [string]$line
    $textWidth = Get-LineRenderWidth $graphics $text $font $letterSpacingValue
    switch ($align) {
      'center' { $drawX = [float]($x + $insetX) + [Math]::Max(0, (($usableWidth - $textWidth) / 2)) }
      'right' { $drawX = [float]($x + $insetX) + [Math]::Max(0, ($usableWidth - $textWidth)) }
      default { $drawX = [float]($x + $insetX) }
    }

    if ($text.Length -gt 0) {
      Draw-SpacedString $graphics $text $font $brush $drawX $drawY $letterSpacingValue
    }
    $drawY += $lineHeightValue
  }

  $graphics.Restore($graphicsState)
}

function Draw-TitleSection($graphics, $sectionPlan, $x, $y, $width, $outerPen, $innerPen, $brush) {
  $graphics.DrawRectangle($outerPen, [float]$x, [float]$y, [float]$width, [float]$sectionPlan.height)
  Draw-TextBlock $graphics $sectionPlan.textLines $sectionPlan.font $brush ($x + $sectionPlan.paddingX) ($y + $sectionPlan.paddingY) ($width - ($sectionPlan.paddingX * 2)) ($sectionPlan.height - ($sectionPlan.paddingY * 2)) 'center' $letterSpacing $sectionPlan.lineHeight
}

function Draw-TwoColumnSection($graphics, $sectionPlan, $x, $y, $width, $outerPen, $innerPen, $brush) {
  $graphics.DrawRectangle($outerPen, [float]$x, [float]$y, [float]$width, [float]$sectionPlan.height)
  $dividerX = [float]$x + [float]$sectionPlan.columnWidths[0]
  $headerDividerY = [float]$y + [float]$sectionPlan.headerHeight
  $graphics.DrawLine($innerPen, $dividerX, [float]$y, $dividerX, [float]($y + $sectionPlan.height))
  $graphics.DrawLine($innerPen, [float]$x, $headerDividerY, [float]($x + $width), $headerDividerY)

  $columnOffset = 0
  for ($index = 0; $index -lt $sectionPlan.columnWidths.Count; $index++) {
    $columnWidth = [int]$sectionPlan.columnWidths[$index]
    $headerPlan = $sectionPlan.headerPlans[$index]
    $valuePlan = $sectionPlan.valuePlans[$index]
    $cellX = $x + $columnOffset

    Draw-TextBlock $graphics $headerPlan.lines $headerPlan.font $brush ($cellX + $sectionPlan.paddingX) ($y + $sectionPlan.paddingY) ($columnWidth - ($sectionPlan.paddingX * 2)) ($sectionPlan.headerHeight - ($sectionPlan.paddingY * 2)) 'center' $letterSpacing $headerPlan.lineHeight
    Draw-TextBlock $graphics $valuePlan.lines $valuePlan.font $brush ($cellX + $sectionPlan.paddingX) ($headerDividerY + $sectionPlan.paddingY) ($columnWidth - ($sectionPlan.paddingX * 2)) ($sectionPlan.valueHeight - ($sectionPlan.paddingY * 2)) 'center' $letterSpacing $valuePlan.lineHeight

    $columnOffset += $columnWidth
  }
}

function Draw-LabeledStackSection($graphics, $sectionPlan, $x, $y, $width, $outerPen, $innerPen, $brush) {
  $graphics.DrawRectangle($outerPen, [float]$x, [float]$y, [float]$width, [float]$sectionPlan.height)
  $dividerX = [float]$x + [float]$sectionPlan.labelWidth
  $graphics.DrawLine($innerPen, $dividerX, [float]$y, $dividerX, [float]($y + $sectionPlan.height))

  $rowY = [float]$y
  for ($index = 0; $index -lt $sectionPlan.rowPlans.Count; $index++) {
    $rowPlan = $sectionPlan.rowPlans[$index]
    if ($index -gt 0) {
      $graphics.DrawLine($innerPen, [float]$x, $rowY, [float]($x + $width), $rowY)
    }

    Draw-TextBlock $graphics $rowPlan.labelLines $rowPlan.font $brush ($x + $sectionPlan.paddingX) ($rowY + $sectionPlan.paddingY) ($sectionPlan.labelWidth - ($sectionPlan.paddingX * 2)) ($rowPlan.rowHeight - ($sectionPlan.paddingY * 2)) 'center' $letterSpacing $rowPlan.lineHeight
    Draw-TextBlock $graphics $rowPlan.valueLines $rowPlan.font $brush ($dividerX + $sectionPlan.paddingX) ($rowY + $sectionPlan.paddingY) ($sectionPlan.valueWidth - ($sectionPlan.paddingX * 2)) ($rowPlan.rowHeight - ($sectionPlan.paddingY * 2)) 'left' $letterSpacing $rowPlan.lineHeight

    $rowY += $rowPlan.rowHeight
  }
}

function Draw-MetaGridV2Section($graphics, $sectionPlan, $x, $y, $width, $outerPen, $innerPen, $brush) {
  $graphics.DrawRectangle($outerPen, [float]$x, [float]$y, [float]$width, [float]$sectionPlan.height)
  $dividerX = [float]($x + $sectionPlan.columnWidths[0])
  $graphics.DrawLine($innerPen, $dividerX, [float]$y, $dividerX, [float]($y + $sectionPlan.height))

  $rowY = [float]$y
  for ($rowIndex = 0; $rowIndex -lt $sectionPlan.rowPlans.Count; $rowIndex++) {
    $rowPlan = $sectionPlan.rowPlans[$rowIndex]
    if ($rowIndex -gt 0) {
      $graphics.DrawLine($innerPen, [float]$x, $rowY, [float]($x + $width), $rowY)
    }

    $columnOffset = 0
    for ($cellIndex = 0; $cellIndex -lt $sectionPlan.columnWidths.Count; $cellIndex++) {
      $cellWidth = [int]$sectionPlan.columnWidths[$cellIndex]
      $cellPlan = $rowPlan.cells[$cellIndex]
      $cellX = [float]($x + $columnOffset)
      $innerX = $cellX + $sectionPlan.paddingX
      $innerWidth = $cellWidth - ($sectionPlan.paddingX * 2)
      $labelY = $rowY + $sectionPlan.paddingY
      $valueY = $labelY + $cellPlan.labelHeight + 8
      $valueHeight = [Math]::Max(8, $rowPlan.rowHeight - (($valueY - $rowY)) - $sectionPlan.paddingY)

      Draw-TextBlock $graphics $cellPlan.labelLines $cellPlan.labelFont $brush $innerX $labelY $innerWidth $cellPlan.labelHeight $cellPlan.align 0 $cellPlan.labelLineHeight 'top'
      Draw-TextBlock $graphics $cellPlan.valueLines $cellPlan.valueFont $brush $innerX $valueY $innerWidth $valueHeight $cellPlan.align $letterSpacing $cellPlan.valueLineHeight 'top'
      $columnOffset += $cellWidth
    }

    $rowY += $rowPlan.rowHeight
  }
}

function Draw-ProductTableSection($graphics, $sectionPlan, $x, $y, $width, $outerPen, $innerPen, $brush) {
  $graphics.DrawRectangle($outerPen, [float]$x, [float]$y, [float]$width, [float]$sectionPlan.height)

  $columnOffset = 0
  for ($index = 0; $index -lt ($sectionPlan.columnWidths.Count - 1); $index++) {
    $columnOffset += [int]$sectionPlan.columnWidths[$index]
    $dividerX = [float]$x + $columnOffset
    $graphics.DrawLine($innerPen, $dividerX, [float]$y, $dividerX, [float]($y + $sectionPlan.height))
  }

  $headerDividerY = [float]$y + [float]$sectionPlan.headerHeight
  $graphics.DrawLine($innerPen, [float]$x, $headerDividerY, [float]($x + $width), $headerDividerY)

  $columnOffset = 0
  for ($index = 0; $index -lt $sectionPlan.columnWidths.Count; $index++) {
    $headerPlan = $sectionPlan.headerPlans[$index]
    $columnWidth = [int]$sectionPlan.columnWidths[$index]
    Draw-TextBlock $graphics $headerPlan.lines $sectionPlan.font $brush ($x + $columnOffset + $sectionPlan.paddingX) ($y + $sectionPlan.paddingY) ($columnWidth - ($sectionPlan.paddingX * 2)) ($sectionPlan.headerHeight - ($sectionPlan.paddingY * 2)) 'center' $letterSpacing $sectionPlan.lineHeight
    $columnOffset += $columnWidth
  }

  $rowY = $headerDividerY
  foreach ($rowPlan in $sectionPlan.rowPlans) {
    $columnOffset = 0
    $cellIndex = 0
    foreach ($cell in $rowPlan.cells) {
      $columnWidth = [int]$sectionPlan.columnWidths[$cellIndex]
      Draw-TextBlock $graphics $cell.lines $sectionPlan.font $brush ($x + $columnOffset + $sectionPlan.paddingX) ($rowY + $sectionPlan.paddingY) ($columnWidth - ($sectionPlan.paddingX * 2)) ($rowPlan.rowHeight - ($sectionPlan.paddingY * 2)) $cell.align $letterSpacing $sectionPlan.lineHeight
      $columnOffset += $columnWidth
      $cellIndex += 1
    }

    $rowY += $rowPlan.rowHeight
    if ($rowPlan -ne $sectionPlan.rowPlans[$sectionPlan.rowPlans.Count - 1]) {
      $graphics.DrawLine($innerPen, [float]$x, [float]$rowY, [float]($x + $width), [float]$rowY)
    }
  }
}

function Draw-ProductGridV2Section($graphics, $sectionPlan, $x, $y, $width, $outerPen, $innerPen, $brush) {
  $graphics.DrawRectangle($outerPen, [float]$x, [float]$y, [float]$width, [float]$sectionPlan.height)
  $titleBottomY = [float]($y + $sectionPlan.titleHeight)
  $headerBottomY = [float]($titleBottomY + $sectionPlan.headerHeight)

  $graphics.DrawLine($innerPen, [float]$x, $titleBottomY, [float]($x + $width), $titleBottomY)
  $graphics.DrawLine($innerPen, [float]$x, $headerBottomY, [float]($x + $width), $headerBottomY)

  Draw-TextBlock $graphics $sectionPlan.titleLines $sectionPlan.titleFont $brush ($x + $sectionPlan.paddingX) ($y + $sectionPlan.paddingY) ($width - ($sectionPlan.paddingX * 2)) ($sectionPlan.titleHeight - ($sectionPlan.paddingY * 2)) 'center' 0 $sectionPlan.titleLineHeight 'top'

  $columnOffset = 0
  for ($index = 0; $index -lt ($sectionPlan.columnWidths.Count - 1); $index++) {
    $columnOffset += [int]$sectionPlan.columnWidths[$index]
    $dividerX = [float]($x + $columnOffset)
    $graphics.DrawLine($innerPen, $dividerX, $titleBottomY, $dividerX, [float]($y + $sectionPlan.height))
  }

  $columnOffset = 0
  for ($index = 0; $index -lt $sectionPlan.columnWidths.Count; $index++) {
    $columnWidth = [int]$sectionPlan.columnWidths[$index]
    $headerPlan = $sectionPlan.headerPlans[$index]
    Draw-TextBlock $graphics $headerPlan.lines $sectionPlan.headerFont $brush ($x + $columnOffset + $sectionPlan.paddingX) ($titleBottomY + $sectionPlan.paddingY) ($columnWidth - ($sectionPlan.paddingX * 2)) ($sectionPlan.headerHeight - ($sectionPlan.paddingY * 2)) 'center' 0 $sectionPlan.headerLineHeight 'top'
    $columnOffset += $columnWidth
  }

  $rowY = $headerBottomY
  for ($rowIndex = 0; $rowIndex -lt $sectionPlan.rowPlans.Count; $rowIndex++) {
    $rowPlan = $sectionPlan.rowPlans[$rowIndex]
    if ($rowIndex -gt 0) {
      $graphics.DrawLine($innerPen, [float]$x, $rowY, [float]($x + $width), $rowY)
    }

    $columnOffset = 0
    for ($cellIndex = 0; $cellIndex -lt $sectionPlan.columnWidths.Count; $cellIndex++) {
      $columnWidth = [int]$sectionPlan.columnWidths[$cellIndex]
      $cellPlan = $rowPlan.cells[$cellIndex]
      Draw-TextBlock $graphics $cellPlan.lines $sectionPlan.font $brush ($x + $columnOffset + $sectionPlan.paddingX) ($rowY + $sectionPlan.paddingY) ($columnWidth - ($sectionPlan.paddingX * 2)) ($rowPlan.rowHeight - ($sectionPlan.paddingY * 2)) $cellPlan.align $letterSpacing $sectionPlan.lineHeight 'top'
      $columnOffset += $columnWidth
    }

    $rowY += $rowPlan.rowHeight
  }
}

function Draw-ProductListV2Section($graphics, $sectionPlan, $x, $y, $width, $outerPen, $innerPen, $brush) {
  $graphics.DrawRectangle($outerPen, [float]$x, [float]$y, [float]$width, [float]$sectionPlan.height)
  $headerDividerY = [float]$y + [float]$sectionPlan.headerHeight
  $graphics.DrawLine($innerPen, [float]$x, $headerDividerY, [float]($x + $width), $headerDividerY)

  Draw-TextBlock $graphics $sectionPlan.headerLines $sectionPlan.headerFont $brush ($x + $sectionPlan.paddingX) ($y + $sectionPlan.paddingY) ($width - ($sectionPlan.paddingX * 2)) ($sectionPlan.headerHeight - ($sectionPlan.paddingY * 2)) 'center' $letterSpacing $sectionPlan.headerLineHeight

  $rowY = $headerDividerY
  for ($index = 0; $index -lt $sectionPlan.rowPlans.Count; $index++) {
    $rowPlan = $sectionPlan.rowPlans[$index]
    if ($index -gt 0) {
      $graphics.DrawLine($innerPen, [float]$x, $rowY, [float]($x + $width), $rowY)
    }

    Draw-TextBlock $graphics $rowPlan.nameLines $sectionPlan.font $brush ($x + $sectionPlan.paddingX) ($rowY + $sectionPlan.paddingY) ($width - ($sectionPlan.paddingX * 2)) ($rowPlan.nameHeight - ($sectionPlan.paddingY * 2)) 'left' $letterSpacing $sectionPlan.lineHeight

    $detailDividerY = $rowY + $rowPlan.nameHeight
    $qtyDividerX = [float]($x + $width - $sectionPlan.qtyWidth)
    $graphics.DrawLine($innerPen, [float]$x, $detailDividerY, [float]($x + $width), $detailDividerY)
    $graphics.DrawLine($innerPen, $qtyDividerX, $detailDividerY, $qtyDividerX, [float]($detailDividerY + $rowPlan.detailHeight))

    Draw-TextBlock $graphics $rowPlan.optionLines $sectionPlan.font $brush ($x + $sectionPlan.paddingX) ($detailDividerY + $sectionPlan.paddingY) ($sectionPlan.detailWidth - ($sectionPlan.paddingX * 2)) ($rowPlan.detailHeight - ($sectionPlan.paddingY * 2)) 'left' $letterSpacing $sectionPlan.lineHeight
    Draw-TextBlock $graphics $rowPlan.qtyLines $sectionPlan.font $brush ($qtyDividerX + $sectionPlan.paddingX) ($detailDividerY + $sectionPlan.paddingY) ($sectionPlan.qtyWidth - ($sectionPlan.paddingX * 2)) ($rowPlan.detailHeight - ($sectionPlan.paddingY * 2)) 'center' $letterSpacing $sectionPlan.lineHeight

    $rowY += $rowPlan.nameHeight + $rowPlan.detailHeight
  }
}

$measureBitmap = New-Object System.Drawing.Bitmap 1, 1
$measureGraphics = [System.Drawing.Graphics]::FromImage($measureBitmap)
$measureGraphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$totalContentHeight = ($renderMargin * 2) + 8

if ($useTableRenderer) {
  $renderSections = Convert-ToRenderSections $rawSections
  foreach ($section in $renderSections) {
    $sectionPlan = Measure-RenderSection $measureGraphics $section $availableWidth
    if ($sectionPlan -eq $null) {
      continue
    }

    $preparedSections.Add($sectionPlan)
    $totalContentHeight += [int]$sectionPlan.height + $tableSectionGap
  }

  if ($preparedSections.Count -gt 0) {
    $totalContentHeight -= $tableSectionGap
  }
} else {
  foreach ($line in $lines) {
    $text = if ($line.text -ne $null) { [string]$line.text } else { "" }
    $lineFontSize = if ($line.fontSize) { [float]$line.fontSize } else { [float]${fontSize} }
    $lineFont = New-AppFont $fontFamily $lineFontSize
    $wrappedLines = if ($preserveLines) { @($text) } else { Split-LineToFit $measureGraphics $text $lineFont $availableWidth $letterSpacing }
    foreach ($wrappedLine in $wrappedLines) {
      $preparedLines.Add([PSCustomObject]@{
        text = [string]$wrappedLine
        fontSize = $lineFontSize
      })
      $totalContentHeight += [int]([Math]::Ceiling(($lineFont.GetHeight($measureGraphics) * 0.95) + $lineSpacing))
    }
    $lineFont.Dispose()
  }
}

$measureGraphics.Dispose()
$measureBitmap.Dispose()
$paperHeightNeeded = [Math]::Max($paperHeightBase, [int]([Math]::Ceiling(($totalContentHeight / $renderDpi) * 100)))
$paper = New-Object System.Drawing.Printing.PaperSize('Custom', $paperWidth, $paperHeightNeeded)
$doc.DefaultPageSettings.PaperSize = $paper

$renderWidth = [Math]::Max(160, $renderPaperWidth)
$renderHeight = [Math]::Max(160, [int]([Math]::Ceiling(($paperHeightNeeded / 100.0) * $renderDpi)))
$renderBitmap = New-Object System.Drawing.Bitmap($renderWidth, $renderHeight, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$renderBitmap.SetResolution($renderDpi, $renderDpi)
$renderGraphics = [System.Drawing.Graphics]::FromImage($renderBitmap)
$renderGraphics.Clear([System.Drawing.Color]::White)
$renderGraphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$renderGraphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$renderGraphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$renderGraphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$renderGraphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
$renderGraphics.TextContrast = if ($useTableRenderer) { 4 } else { 2 }
$renderOuterPen = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, 1.4)
$renderInnerPen = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, 1.0)
$renderBrush = [System.Drawing.Brushes]::Black
$renderY = $renderMargin

  if ($useTableRenderer -and $preparedSections.Count -gt 0) {
    foreach ($sectionPlan in $preparedSections) {
      switch ([string]$sectionPlan.kind) {
        'title-box' { Draw-TitleSection $renderGraphics $sectionPlan $renderMargin $renderY $availableWidth $renderOuterPen $renderInnerPen $renderBrush }
        'two-column' { Draw-TwoColumnSection $renderGraphics $sectionPlan $renderMargin $renderY $availableWidth $renderOuterPen $renderInnerPen $renderBrush }
        'labeled-stack' { Draw-LabeledStackSection $renderGraphics $sectionPlan $renderMargin $renderY $availableWidth $renderOuterPen $renderInnerPen $renderBrush }
        'meta-grid-v2' { Draw-MetaGridV2Section $renderGraphics $sectionPlan $renderMargin $renderY $availableWidth $renderOuterPen $renderInnerPen $renderBrush }
        'product-table' { Draw-ProductTableSection $renderGraphics $sectionPlan $renderMargin $renderY $availableWidth $renderOuterPen $renderInnerPen $renderBrush }
        'product-grid-v2' { Draw-ProductGridV2Section $renderGraphics $sectionPlan $renderMargin $renderY $availableWidth $renderOuterPen $renderInnerPen $renderBrush }
        'product-list-v2' { Draw-ProductListV2Section $renderGraphics $sectionPlan $renderMargin $renderY $availableWidth $renderOuterPen $renderInnerPen $renderBrush }
      }

    $renderY += [int]$sectionPlan.height + $tableSectionGap
  }
} else {
  foreach ($line in $preparedLines) {
    $text = [string]$line.text
    $lineFontSize = if ($line.fontSize) { [float]$line.fontSize } else { [float]${fontSize} }
    $lineFont = New-AppFont $fontFamily $lineFontSize
    $textWidth = Get-LineRenderWidth $renderGraphics $text $lineFont $letterSpacing
    switch ($resolvedAlignment) {
      'center' { $x = [Math]::Max(0, (($availableWidth - $textWidth) / 2)) }
      'right' { $x = [Math]::Max(0, ($availableWidth - $textWidth)) }
      default { $x = 0 }
    }
    if ($text.Length -gt 0) {
      Draw-SpacedString $renderGraphics $text $lineFont $renderBrush ($x + $renderMargin) $renderY $letterSpacing
    }
    $renderY += [int]([Math]::Ceiling(($lineFont.GetHeight($renderGraphics) * 0.95) + $lineSpacing))
    $lineFont.Dispose()
  }
}

$renderGraphics.Dispose()
$renderOuterPen.Dispose()
$renderInnerPen.Dispose()
$renderBitmap.Save('${escapedPreviewImage}', [System.Drawing.Imaging.ImageFormat]::Png)

$doc.add_PrintPage({
  param($sender, $e)
  $left = 0
  $top = 0
  $width = if ($e.MarginBounds.Width -gt 0) { $e.MarginBounds.Width } else { $availableWidth }
  $height = if ($e.MarginBounds.Height -gt 0) { $e.MarginBounds.Height } else { [Math]::Max(10, $paperHeightNeeded - ($margin * 2)) }
  $drawHeight = [Math]::Min($height, [Math]::Max(10, $paperHeightNeeded - ($margin * 2)))
  $e.Graphics.Clear([System.Drawing.Color]::White)
  $e.Graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $e.Graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $e.Graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $e.Graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $e.Graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $e.Graphics.TextContrast = if ($useTableRenderer) { 4 } else { 2 }
  $e.Graphics.DrawImage($renderBitmap, $left, $top, $width, $drawHeight)
  $e.HasMorePages = $false
})
$doc.Print()
$renderBitmap.Dispose()
$doc.Dispose()
`;

  try {
    await runPowershell(script);
  } finally {
    fs.rmSync(payloadPath, { force: true });
  }
}

export async function listPrinters() {
  const script = "Get-Printer | Select-Object Name, DriverName, PortName, PrinterStatus | ConvertTo-Json -Depth 3";
  const { stdout } = await runPowershell(script);
  if (!stdout.trim()) {
    return [];
  }

  const parsed = JSON.parse(stdout);
  return Array.isArray(parsed) ? parsed : [parsed];
}

export async function createSamplePrint({
  printerName,
  printJobsDir,
  dryRun,
  content,
  documentModel,
  paperSize,
  fontSize,
  alignment,
  lineSpacing = 2,
  letterSpacing = 0
}) {
  const sampleContent =
    content ||
    [
      "Shopify Order Printer Test",
      "===================",
      "Customer: Demo Customer",
      "Order No: #TEST-0001",
      "Amount: JPY 3980.00",
      "Products:",
      "1. Sample Product x1",
      "2. Sample Size Card x1"
    ].join("\r\n");

  const filePath = savePrintJob({
    printJobsDir,
    orderName: "TEST_PRINT",
    content: sampleContent,
    persist: true
  });

  await printTextFile({
    printerName,
    filePath,
    dryRun,
    paperSize,
    fontSize,
    alignment,
    lineSpacing,
    letterSpacing,
    documentModel
  });
  return filePath;
}
