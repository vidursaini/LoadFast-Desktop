# Windows

After installing the prerequisites, you are ready to compile LoadFast on Windows.

LoadFast supports multiple targets on Windows: plain executable, installer and portable mode. The following sections explain how to build LoadFast for these configurations.

#### Plain executable

If you only want to build the "plain" LoadFast executable, you can do so by running:

```console
cargo build --no-default-features --features modulo,native-tls --release
```

This will create an `loadfast` executable in the `target/release` directory.

##### Build the resources

There is a setup step you need to make before building the installer and portable
versions of loadfast. After compiling a binary (Release for example)

```powershell
$env:EXEC_PATH = "target\release\loadfast.exe"
scripts\build_windows_resources.ps1
```

The variable `$env:EXEC_PATH` can be load of your OS environment variables, and
the alterntive path of release, would be:

```powershell
$env:EXEC_PATH = "target\debug\loadfast.exe"
```

##### Installer

If you want to build the Installer (the executable that installs LoadFast on a
machine), first build the executable as per above. Afterwards, you can run:

```powershell
Install-Module -Name 'PSTOML' -Force # just needed once
scripts\build_windows_installer.ps1
```

This will generate the installer in the `target/windows` directory.

##### Portable mode bundle

You can also generate a portable-mode bundle (a self-contained ZIP archive that
does not require installation) by first building the executable as per above, and
then running:

```powershell
scripts\build_windows_portable.ps1
```

This will generate the zip file in the `target/windows` directory.
There are README instructions inside!.
