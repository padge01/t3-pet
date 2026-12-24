# Installs or updates T3 Pet on Windows for the current user: downloads the latest release, adds it to the Start menu and opens it.
# $env:T3_PET_ZIP = "<file>" installs that zip instead. The pet runs this too, to update itself.
& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue' # the progress bar makes downloads many times slower
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

    $programs = Join-Path $env:LOCALAPPDATA 'Programs'
    $app = Join-Path $programs 'T3 Pet'
    $exe = Join-Path $app 't3-pet.exe'
    if ((Test-Path $app) -and -not (Test-Path $exe)) { throw "$app holds something else, so nothing was changed." }

    # Unpacked next to where it will live, so that putting it in place is quick and cannot stop halfway.
    $work = Join-Path $programs ('.t3-pet-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Force $work | Out-Null
    $stopped = $false
    $zip = if ($env:T3_PET_ZIP) { (Resolve-Path -LiteralPath $env:T3_PET_ZIP).Path }
    Push-Location $env:SystemRoot # PowerShell refuses to move a folder it is in
    try {
        if (-not $zip) {
            Write-Host 'Downloading T3 Pet...'
            $zip = Join-Path $work 'pet.zip'
            Invoke-WebRequest -UseBasicParsing 'https://github.com/padge01/t3-pet/releases/latest/download/T3-Pet-windows.zip' -OutFile $zip
        }
        Expand-Archive -LiteralPath $zip -DestinationPath (Join-Path $work 'new')
        $old = Join-Path $work 'old'
        if (Test-Path $app) {
            $stopped = (Start-Process -Wait -PassThru -WindowStyle Hidden $exe stop).ExitCode -eq 0
            Get-Process t3-pet, node -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$app\*" } | Wait-Process -Timeout 10
            Start-Sleep 1
            Move-Item -LiteralPath $app $old
        }
        try { Move-Item -LiteralPath (Join-Path $work 'new/T3 Pet') $app }
        catch {
            if (Test-Path $old) { Move-Item -LiteralPath $old $app }
            throw
        }
    } catch {
        # The old one was closed for this, so open it again.
        if ($stopped -and (Test-Path $exe)) { Start-Process $exe }
        throw
    } finally {
        Pop-Location
        Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
    }

    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Programs')) 'T3 Pet.lnk'))
    $shortcut.TargetPath = $exe
    $shortcut.WorkingDirectory = $app
    $shortcut.Description = 'See which T3 Code threads need you, are working or have finished'
    $shortcut.Save()
    if (-not $env:T3_PET_NO_START) { Start-Process $exe }
    Write-Host 'Installed. Open "T3 Pet" from the Start menu, and right-click the pet for its menu.'
}
