$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $PSScriptRoot).Path
$port = 4176
$address = [Net.IPAddress]::Loopback
$listener = [Net.Sockets.TcpListener]::new($address, $port)
$mimeTypes = @{
    '.html' = 'text/html; charset=utf-8'
    '.css' = 'text/css; charset=utf-8'
    '.js' = 'text/javascript; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'
    '.wasm' = 'application/wasm'
    '.png' = 'image/png'
    '.jpg' = 'image/jpeg'
    '.jpeg' = 'image/jpeg'
    '.webp' = 'image/webp'
    '.traineddata' = 'application/octet-stream'
    '.gz' = 'application/octet-stream'
}

try {
    $listener.Start(10)
} catch {
    Write-Host "Could not start the local preview: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Port $port may already be in use. Close that server, then try again."
    exit 1
}

Write-Host "NEST preview: http://127.0.0.1:$port/" -ForegroundColor Green
Write-Host 'Keep this PowerShell window open. Press Ctrl+C to stop the server.'

try {
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $stream = $client.GetStream()
            $reader = [IO.StreamReader]::new($stream, [Text.Encoding]::ASCII, $false, 4096, $true)
            $requestLine = $reader.ReadLine()
            if ([string]::IsNullOrWhiteSpace($requestLine)) { continue }
            while (-not [string]::IsNullOrEmpty($reader.ReadLine())) { }
            $parts = $requestLine.Split(' ')
            $method = $parts[0]
            if ($method -notin @('GET', 'HEAD')) {
                $status = '405 Method Not Allowed'
                $body = [Text.Encoding]::UTF8.GetBytes('Method not allowed')
                $type = 'text/plain; charset=utf-8'
            } else {
                $urlPath = ($parts[1] -split '\?')[0]
                $relativePath = [Uri]::UnescapeDataString($urlPath.TrimStart('/'))
                if ([string]::IsNullOrWhiteSpace($relativePath)) { $relativePath = 'index.html' }
                $fullPath = [IO.Path]::GetFullPath((Join-Path $root $relativePath))
                $rootPrefix = $root.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
                if (-not $fullPath.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) {
                    $status = '403 Forbidden'
                    $body = [byte[]]@()
                    $type = 'text/plain; charset=utf-8'
                } elseif (-not [IO.File]::Exists($fullPath)) {
                    if ([IO.Path]::GetFileName($fullPath) -eq 'favicon.ico') {
                        $status = '204 No Content'
                        $body = [byte[]]@()
                    } else {
                        $status = '404 Not Found'
                        $body = [Text.Encoding]::UTF8.GetBytes('Not found')
                    }
                    $type = 'text/plain; charset=utf-8'
                } else {
                    $status = '200 OK'
                    $body = [IO.File]::ReadAllBytes($fullPath)
                    $extension = [IO.Path]::GetExtension($fullPath).ToLowerInvariant()
                    $type = $mimeTypes[$extension]
                    if (-not $type) { $type = 'application/octet-stream' }
                }
            }

            $header = "HTTP/1.1 $status`r`nContent-Type: $type`r`nContent-Length: $($body.Length)`r`nConnection: close`r`nCache-Control: no-store`r`nX-Content-Type-Options: nosniff`r`n`r`n"
            $headerBytes = [Text.Encoding]::ASCII.GetBytes($header)
            $stream.Write($headerBytes, 0, $headerBytes.Length)
            if ($method -ne 'HEAD' -and $body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
            $stream.Flush()
        } catch {
            Write-Host "Request error: $($_.Exception.Message)"
        } finally {
            $client.Close()
        }
    }
} finally {
    $listener.Stop()
}
