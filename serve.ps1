param(
    [int]$StartPort = 4173,
    [int]$MaxTries = 50
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$scriptDir = $PSScriptRoot
if ([string]::IsNullOrEmpty($scriptDir)) {
    $scriptDir = (Get-Location).Path
}
$root = [System.IO.Path]::GetFullPath($scriptDir)
$sepStr = [string][System.IO.Path]::DirectorySeparatorChar
$rootWithSep = if ($root.EndsWith($sepStr)) { $root } else { $root + $sepStr }

$mimeTypes = @{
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
}

function Test-PortFree {
    param([int]$Port)
    $probe = $null
    try {
        $probe = New-Object System.Net.Sockets.TcpListener -ArgumentList @([System.Net.IPAddress]::Loopback, $Port)
        $probe.Start()
        return $true
    } catch {
        return $false
    } finally {
        if ($null -ne $probe) {
            try { $probe.Stop() } catch {}
        }
    }
}

function Send-TextResponse {
    param(
        [System.Net.HttpListenerResponse]$Response,
        [int]$StatusCode,
        [string]$Body,
        [bool]$SendBody = $true
    )
    $buffer = [System.Text.Encoding]::UTF8.GetBytes($Body)
    $Response.StatusCode = $StatusCode
    $Response.ContentType = 'text/plain; charset=utf-8'
    $Response.AddHeader('Cache-Control', 'no-cache')
    $Response.ContentLength64 = $buffer.LongLength
    if ($SendBody -and $buffer.Length -gt 0) {
        $Response.OutputStream.Write($buffer, 0, $buffer.Length)
    }
}

$listener = $null
$url = $null

for ($port = $StartPort; $port -lt ($StartPort + $MaxTries); $port++) {
    if (-not (Test-PortFree -Port $port)) {
        continue
    }

    foreach ($hostName in @('127.0.0.1', 'localhost')) {
        $candidateUrl = "http://${hostName}:${port}/"
        $candidate = New-Object System.Net.HttpListener
        $candidate.Prefixes.Add($candidateUrl)
        try {
            $candidate.Start()
            $listener = $candidate
            $url = $candidateUrl
            break
        } catch [System.Net.HttpListenerException] {
            $errCode = $_.Exception.ErrorCode
            try { $candidate.Close() } catch {}
            if ($errCode -eq 5 -and $hostName -eq '127.0.0.1') {
                continue
            }
            break
        } catch {
            try { $candidate.Close() } catch {}
            break
        }
    }

    if ($null -ne $listener) {
        break
    }
}

if ($null -eq $listener) {
    [Console]::Error.WriteLine("Could not start local server on ports $StartPort..$($StartPort + $MaxTries - 1). If Python is installed, run: python -m http.server $StartPort")
    exit 1
}

try {
    Write-Host "Whoop Sim serving at $url (Press Ctrl-C to stop)"
    try {
        Start-Process $url
    } catch {
        Write-Host "Open $url in your browser."
    }

    while ($listener.IsListening) {
        $asyncResult = $listener.BeginGetContext($null, $null)
        while (-not $asyncResult.AsyncWaitHandle.WaitOne(200)) {
            if (-not $listener.IsListening) {
                break
            }
        }
        if (-not $listener.IsListening) {
            break
        }

        $context = $null
        try {
            $context = $listener.EndGetContext($asyncResult)
        } catch {
            if (-not $listener.IsListening) {
                break
            }
            continue
        }

        $request = $context.Request
        $response = $context.Response
        try {
            $method = $request.HttpMethod
            $sendBody = ($method -ne 'HEAD')
            if ($method -ne 'GET' -and $method -ne 'HEAD') {
                Send-TextResponse -Response $response -StatusCode 405 -Body 'Method Not Allowed' -SendBody $sendBody
                continue
            }

            $rawPath = $request.Url.AbsolutePath
            try {
                $decodedPath = [System.Uri]::UnescapeDataString($rawPath)
            } catch {
                Send-TextResponse -Response $response -StatusCode 400 -Body 'Bad Request' -SendBody $sendBody
                continue
            }

            if ([string]::IsNullOrEmpty($decodedPath) -or $decodedPath -eq '/') {
                $relativePath = 'index.html'
            } else {
                $relativePath = $decodedPath.TrimStart([char[]]@('/', '\'))
                if ([string]::IsNullOrEmpty($relativePath) -or $relativePath.EndsWith('/')) {
                    $relativePath = $relativePath + 'index.html'
                }
            }

            $relativeNative = $relativePath.Replace('/', $sepStr)
            $candidatePath = [System.IO.Path]::Combine($root, $relativeNative)
            $fullPath = [System.IO.Path]::GetFullPath($candidatePath)

            if (-not $fullPath.StartsWith($rootWithSep, [System.StringComparison]::OrdinalIgnoreCase)) {
                Send-TextResponse -Response $response -StatusCode 403 -Body 'Forbidden' -SendBody $sendBody
                continue
            }

            if ([System.IO.Directory]::Exists($fullPath)) {
                $fullPath = [System.IO.Path]::Combine($fullPath, 'index.html')
            }

            if (-not [System.IO.File]::Exists($fullPath)) {
                Send-TextResponse -Response $response -StatusCode 404 -Body 'Not Found' -SendBody $sendBody
                continue
            }

            $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
            $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }
            $bytes = [System.IO.File]::ReadAllBytes($fullPath)

            $response.StatusCode = 200
            $response.ContentType = $contentType
            $response.AddHeader('Cache-Control', 'no-cache')
            $response.AddHeader('X-Content-Type-Options', 'nosniff')
            $response.ContentLength64 = $bytes.LongLength

            if ($sendBody -and $bytes.Length -gt 0) {
                $response.OutputStream.Write($bytes, 0, $bytes.Length)
            }
        } catch {
            # Ignore client disconnects and keep serving.
        } finally {
            try { $response.OutputStream.Close() } catch {}
        }
    }
} finally {
    if ($null -ne $listener) {
        try {
            if ($listener.IsListening) {
                $listener.Stop()
            }
        } catch {}
        try { $listener.Close() } catch {}
    }
    Write-Host "Whoop Sim server stopped."
}
