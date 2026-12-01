$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath($PSScriptRoot)
$listener = [System.Net.HttpListener]::new()
$listener.Prefixes.Add('http://127.0.0.1:8765/')
try {
  $listener.Start()
} catch {
  Write-Host 'Hindi masimulan ang BASITODA local server sa 127.0.0.1:8765.'
  Write-Host 'Isara muna ang ibang BASITODA server window at subukan ulit.'
  Read-Host 'Pindutin ang Enter para magsara'
  exit 1
}
Write-Host 'BASITODA local server ay tumatakbo. Huwag isara ang window habang ginagamit.'
Start-Process 'http://127.0.0.1:8765/index.html'
$types = @{
  '.html'='text/html; charset=utf-8'; '.css'='text/css; charset=utf-8'
  '.js'='text/javascript; charset=utf-8'; '.json'='application/json; charset=utf-8'
  '.webmanifest'='application/manifest+json'; '.svg'='image/svg+xml'
  '.jpg'='image/jpeg'; '.jpeg'='image/jpeg'; '.png'='image/png'
  '.ico'='image/x-icon'; '.sql'='text/plain; charset=utf-8'
}
while ($listener.IsListening) {
  $context = $null
  try {
    $context = $listener.GetContext()
    $relative = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath.TrimStart('/'))
    if ([string]::IsNullOrWhiteSpace($relative)) { $relative = 'index.html' }
    $target = [System.IO.Path]::GetFullPath((Join-Path $root $relative))
    if (-not $target.StartsWith($root + [System.IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
      $context.Response.StatusCode = 403
      $context.Response.Close()
      continue
    }
    if (Test-Path -LiteralPath $target -PathType Container) { $target = Join-Path $target 'index.html' }
    if (-not (Test-Path -LiteralPath $target -PathType Leaf)) {
      $context.Response.StatusCode = 404
      $context.Response.Close()
      continue
    }
    $bytes = [System.IO.File]::ReadAllBytes($target)
    $ext = [System.IO.Path]::GetExtension($target).ToLowerInvariant()
    if ($types.ContainsKey($ext)) { $context.Response.ContentType = $types[$ext] }
    else { $context.Response.ContentType = 'application/octet-stream' }
    $context.Response.Headers['Cache-Control'] = 'no-store'
    $context.Response.ContentLength64 = $bytes.Length
    $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $context.Response.Close()
  } catch {
    if ($context -and $context.Response) { try { $context.Response.StatusCode = 500; $context.Response.Close() } catch {} }
  }
}
