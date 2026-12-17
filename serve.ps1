# Local static HTTP server for Whoop Sim on Windows (PowerShell 5.1+, no modules, no admin).
# Binds 127.0.0.1 on the first free port starting at 4173 and sends Cache-Control: no-store on every response.

param(
  [int]$StartPort = 4173
)

$ErrorActionPreference = 'Stop'
$RootDir = (Resolve-Path -LiteralPath $PSScriptRoot).Path

$MimeTypes = @{
  '.html'  = 'text/html; charset=utf-8'
  '.htm'   = 'text/html; charset=utf-8'
  '.css'   = 'text/css; charset=utf-8'
  '.js'    = 'text/javascript; charset=utf-8'
  '.mjs'   = 'text/javascript; charset=utf-8'
  '.json'  = 'application/json; charset=utf-8'
  '.png'   = 'image/png'
  '.jpg'   = 'image/jpeg'
  '.jpeg'  = 'image/jpeg'
  '.svg'   = 'image/svg+xml'
  '.ico'   = 'image/x-icon'
  '.woff2' = 'font/woff2'
  '.md'    = 'text/markdown; charset=utf-8'
  '.txt'   = 'text/plain; charset=utf-8'
}

function Find-OpenPort {
  param([int]$FromPort)
  for ($p = $FromPort; $p -lt ($FromPort + 50); $p++) {
    $tcp = $null
    try {
      $tcp = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $p)
      $tcp.Start()
      $tcp.Stop()
      return $p
    } catch {
      if ($tcp) { try { $tcp.Stop() } catch {} }
    }
  }
  return $FromPort
}

$Port = Find-OpenPort -FromPort $StartPort
$Prefix = "http://127.0.0.1:$Port/"
$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add($Prefix)
$Listener.Start()

Write-Host "Whoop Sim serving at $Prefix (Ctrl-C to stop)"
try {
  Start-Process $Prefix | Out-Null
} catch {
  Write-Host "Open $Prefix in your browser."
}

try {
  while ($Listener.IsListening) {
    $async = $Listener.BeginGetContext($null, $null)
    while (-not $async.AsyncWaitHandle.WaitOne(200)) {
      if (-not $Listener.IsListening) { break }
    }
    if (-not $Listener.IsListening) { break }

    $ctx = $Listener.EndGetContext($async)
    $req = $ctx.Request
    $res = $ctx.Response

    try {
      $res.Headers['Cache-Control'] = 'no-store'
      $res.Headers['Pragma'] = 'no-cache'
      $res.Headers['Expires'] = '0'

      $rawPath = [System.Uri]::UnescapeDataString($req.Url.AbsolutePath)
      if ([string]::IsNullOrEmpty($rawPath) -or $rawPath -eq '/') {
        $rawPath = '/index.html'
      }

      $relPath = $rawPath.TrimStart('/').Replace('/', [System.IO.Path]::DirectorySeparatorChar)
      $fullPath = [System.IO.Path]::GetFullPath((Join-Path $RootDir $relPath))

      if (-not $fullPath.StartsWith($RootDir, [System.StringComparison]::OrdinalIgnoreCase)) {
        $res.StatusCode = 403
        $res.Close()
        continue
      }

      if (Test-Path -LiteralPath $fullPath -PathType Container) {
        $fullPath = Join-Path $fullPath 'index.html'
      }

      if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
        $res.StatusCode = 404
        $res.ContentType = 'text/plain; charset=utf-8'
        if ($req.HttpMethod -ne 'HEAD') {
          $msg = [System.Text.Encoding]::UTF8.GetBytes('404 Not Found')
          $res.ContentLength64 = $msg.Length
          $res.OutputStream.Write($msg, 0, $msg.Length)
        }
        $res.Close()
        continue
      }

      $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
      if ($MimeTypes.ContainsKey($ext)) {
        $res.ContentType = $MimeTypes[$ext]
      } else {
        $res.ContentType = 'application/octet-stream'
      }

      $bytes = [System.IO.File]::ReadAllBytes($fullPath)
      $res.StatusCode = 200
      $res.ContentLength64 = $bytes.Length
      if ($req.HttpMethod -ne 'HEAD') {
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
      }
      $res.Close()
    } catch {
      try {
        $res.StatusCode = 500
        $res.Close()
      } catch {}
    }
  }
} finally {
  if ($Listener.IsListening) {
    $Listener.Stop()
  }
  $Listener.Close()
}
