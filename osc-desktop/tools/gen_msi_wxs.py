import os, uuid, html, hashlib

ROOT = r"[workspace]\osc_desktop"
PAYLOAD = os.path.join(ROOT, "build", "msi_payload")
OUT = os.path.join(ROOT, "installer", "OpenStarCloud.msi.wxs")
LICENSE = os.path.join(ROOT, "installer", "License.rtf")

NS = uuid.UUID("6f1f0f1e-0e8b-4a3d-9d2e-1a2b3c4d5e6f")
def gid(key):
    return "{" + str(uuid.uuid5(NS, key)).upper() + "}"

def esc(s):
    return html.escape(s, quote=True)

def abs_src(relpath):
    return os.path.join(PAYLOAD, relpath.replace("/", "\\"))

components = []
def component(relpath, file_id, directory_id=None, feature="MainFeature"):
    cid = "Cmp_" + file_id
    guid = gid(relpath)
    src = abs_src(relpath)
    xml = ('        <Component Id="%s" Guid="%s" Win64="yes">\n'
           '          <File Id="%s" Source="%s" KeyPath="yes" />\n'
           '        </Component>\n' % (cid, guid, file_id, esc(src)))
    components.append((feature, cid, directory_id))
    return xml

# root files
root_components = ""
for name, fid in [("OpenStarCloud.exe","File_OpenStarCloud"),("ndp40.exe","File_ndp40"),("README.md","File_README"),("README.zh-CN.md","File_README_ZH"),("app.ico","File_app_ico")]:
    root_components += component(name, fid, "INSTALLFOLDER")

# backend flat
backend_components = ""
for name, fid in [("backend/openlist-amd64.exe","File_backend_amd64"),("backend/openlist-386.exe","File_backend_386")]:
    backend_components += component(name, fid, "BackendDir")

# web tree
web_root = os.path.join(PAYLOAD, "web")
web_files = []
for dirpath, dirnames, filenames in os.walk(web_root):
    for fn in sorted(filenames):
        full = os.path.join(dirpath, fn)
        rp = os.path.relpath(full, PAYLOAD).replace("\\", "/")
        h = hashlib.sha1(rp.encode("utf-8")).hexdigest()[:12]
        dd = os.path.relpath(dirpath, web_root).replace("\\", "/")
        if dd == ".": dd = ""
        web_files.append((rp, "File_web_" + h, dd))

web_paths = set([""])
for rp, fid, d in web_files:
    cur = ""
    if d:
        for part in d.split("/"):
            cur = (cur + "/" + part) if cur else part
            web_paths.add(cur)

def dir_id(d):
    if not d: return "WebDir"
    clean = "".join(c if c.isalnum() else "_" for c in d)
    return "WebDir_" + clean

def web_dir_children(d):
    out = []
    # child dirs
    for cd in sorted(web_paths):
        if cd == d or cd == "": continue
        parent = cd.rsplit("/", 1)[0] if "/" in cd else ""
        if parent == d:
            ident = dir_id(cd)
            name = cd.split("/")[-1]
            inner = web_dir_children(cd)
            out.append('          <Directory Id="%s" Name="%s">\n%s          </Directory>\n' % (
                ident, esc(name), "".join(inner)))
    # files in this dir
    for rp, fid, dd in web_files:
        if dd == d:
            out.append(component(rp, fid, dir_id(d)))
    return "".join(out)

web_children = web_dir_children("")

# shortcuts
shortcut_components = (
    '        <Component Id="DesktopShortcut" Guid="%s" Win64="yes">\n'
    '          <Shortcut Id="DesktopShortcut" Directory="DesktopFolder" Name="OpenStarCloud"\n'
    '                    Target="[INSTALLFOLDER]OpenStarCloud.exe" WorkingDirectory="INSTALLFOLDER"\n'
    '                    Icon="AppIcon" Description="OpenStarCloud Desktop" />\n'
    '          <RegistryValue Root="HKCU" Key="Software\\OpenStarCloud" Name="DesktopShortcut" Type="integer" Value="1" KeyPath="yes" />\n'
    '        </Component>\n'
    '        <Component Id="StartMenuShortcut" Guid="%s" Win64="yes">\n'
    '          <Shortcut Id="StartMenuShortcut" Directory="ProgramMenuFolder" Name="OpenStarCloud"\n'
    '                    Target="[INSTALLFOLDER]OpenStarCloud.exe" WorkingDirectory="INSTALLFOLDER"\n'
    '                    Icon="AppIcon" Description="OpenStarCloud Desktop" />\n'
    '          <RegistryValue Root="HKCU" Key="Software\\OpenStarCloud" Name="StartMenuShortcut" Type="integer" Value="1" KeyPath="yes" />\n'
    '        </Component>\n' % (gid("desktop-shortcut"), gid("startmenu-shortcut"))
)
components.append(("MainFeature", "DesktopShortcut", "INSTALLFOLDER"))
components.append(("StartMenuFeature", "StartMenuShortcut", "INSTALLFOLDER"))

main_refs = "\n".join('      <ComponentRef Id="%s" />' % c for f, c, d in components if f == "MainFeature")
start_refs = "\n".join('      <ComponentRef Id="%s" />' % c for f, c, d in components if f == "StartMenuFeature")

wxs = """<?xml version="1.0" encoding="UTF-8"?>
<Wix xmlns="http://schemas.microsoft.com/wix/2006/wi">
  <Product Id="*" Name="OpenStarCloud Desktop" Language="1033" Version="0.1.8"
           Manufacturer="OpenStarCloud" UpgradeCode="{6C2E4B7A-9A61-4E3B-9A4C-6F2E9D7A1B10}">
    <Package InstallerVersion="500" Compressed="yes" InstallScope="perMachine" Platform="x64" />
    <MajorUpgrade DowngradeErrorMessage="A newer version of OpenStarCloud is already installed." />
    <MediaTemplate EmbedCab="yes" CompressionLevel="high" />

    <Property Id="WIXUI_INSTALLDIR" Value="INSTALLFOLDER" />
    <Property Id="ARPPRODUCTICON" Value="AppIcon" />
    <Property Id="NETFRAMEWORK45">
      <RegistrySearch Id="NetFx45Release" Root="HKLM"
                      Key="SOFTWARE\\Microsoft\\NET Framework Setup\\NDP\\v4\\Full"
                      Name="Release" Type="raw" Win64="yes" />
    </Property>

    <Directory Id="TARGETDIR" Name="SourceDir">
      <Directory Id="ProgramFiles64Folder">
        <Directory Id="INSTALLFOLDER" Name="OpenStarCloud">
          <Directory Id="BackendDir" Name="backend" />
          <Directory Id="WebDir" Name="web">
%s
          </Directory>
%s
        </Directory>
      </Directory>
      <Directory Id="DesktopFolder" />
      <Directory Id="ProgramMenuFolder" />
    </Directory>

    <DirectoryRef Id="INSTALLFOLDER">
%s
%s
    </DirectoryRef>
    <DirectoryRef Id="BackendDir">
%s
    </DirectoryRef>

    <Feature Id="MainFeature" Title="OpenStarCloud Desktop" Level="1" Display="expand">
%s
    </Feature>
    <Feature Id="StartMenuFeature" Title="Start menu shortcut" Level="0" Display="hidden">
%s
    </Feature>

    <Icon Id="AppIcon" SourceFile="%s" />
    <WixVariable Id="WixUILicenseRtf" Value="%s" />
    <UIRef Id="WixUI_InstallDir" />

    <CustomAction Id="InstallNetFx" Directory="INSTALLFOLDER"
                  ExeCommand='"[SystemFolder]cmd.exe" /c ""[INSTALLFOLDER]ndp40.exe" /q /norestart &amp; exit /b 0"'
                  Execute="deferred" Impersonate="no" Return="check" />
    <CustomAction Id="DelFwOld" Directory="INSTALLFOLDER"
                  ExeCommand='"[SystemFolder]netsh.exe" advfirewall firewall delete rule name="OpenStarCloud"'
                  Execute="deferred" Impersonate="no" Return="ignore" />
    <CustomAction Id="DelFw386Old" Directory="INSTALLFOLDER"
                  ExeCommand='"[SystemFolder]netsh.exe" advfirewall firewall delete rule name="OpenStarCloud-386"'
                  Execute="deferred" Impersonate="no" Return="ignore" />
    <CustomAction Id="AddFw" Directory="INSTALLFOLDER"
                  ExeCommand='"[SystemFolder]netsh.exe" advfirewall firewall add rule name="OpenStarCloud" dir=in action=allow program="[INSTALLFOLDER]backend\\openlist-amd64.exe" enable=yes profile=any'
                  Execute="deferred" Impersonate="no" Return="ignore" />
    <CustomAction Id="AddFw386" Directory="INSTALLFOLDER"
                  ExeCommand='"[SystemFolder]netsh.exe" advfirewall firewall add rule name="OpenStarCloud-386" dir=in action=allow program="[INSTALLFOLDER]backend\\openlist-386.exe" enable=yes profile=any'
                  Execute="deferred" Impersonate="no" Return="ignore" />
    <CustomAction Id="DelFw" Directory="INSTALLFOLDER"
                  ExeCommand='"[SystemFolder]netsh.exe" advfirewall firewall delete rule name="OpenStarCloud"'
                  Execute="deferred" Impersonate="no" Return="ignore" />
    <CustomAction Id="DelFw386" Directory="INSTALLFOLDER"
                  ExeCommand='"[SystemFolder]netsh.exe" advfirewall firewall delete rule name="OpenStarCloud-386"'
                  Execute="deferred" Impersonate="no" Return="ignore" />
    <CustomAction Id="SetHkcuRun" Script="vbscript" Execute="immediate" Impersonate="yes" Return="ignore">
      <![CDATA[
Set sh = CreateObject("WScript.Shell")
sh.RegWrite "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\\OpenStarCloud", Chr(34) & Session.Property("INSTALLFOLDER") & "OpenStarCloud.exe" & Chr(34) & " --minimized", "REG_SZ"
]]>
    </CustomAction>
    <CustomAction Id="RemoveHkcuRun" Script="vbscript" Execute="immediate" Impersonate="yes" Return="ignore">
      <![CDATA[
Set sh = CreateObject("WScript.Shell")
sh.RegDelete "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\\OpenStarCloud"
]]>
    </CustomAction>

    <InstallExecuteSequence>
      <Custom Action="InstallNetFx" After="InstallFiles">NOT NETFRAMEWORK45</Custom>
      <Custom Action="DelFwOld" After="InstallNetFx">NOT REMOVE</Custom>
      <Custom Action="DelFw386Old" After="DelFwOld">NOT REMOVE</Custom>
      <Custom Action="AddFw" After="DelFw386Old">NOT REMOVE</Custom>
      <Custom Action="AddFw386" After="AddFw">NOT REMOVE</Custom>
      <Custom Action="SetHkcuRun" After="InstallFinalize">NOT REMOVE</Custom>
      <Custom Action="DelFw" Before="RemoveFiles">REMOVE~="ALL"</Custom>
      <Custom Action="DelFw386" After="DelFw">REMOVE~="ALL"</Custom>
      <Custom Action="RemoveHkcuRun" After="InstallFinalize">REMOVE~="ALL"</Custom>
    </InstallExecuteSequence>
  </Product>
</Wix>
""" % (web_children, shortcut_components, root_components, "", backend_components,
       main_refs, start_refs, esc(abs_src("app.ico")), esc(LICENSE))

with open(OUT, "w", encoding="utf-8") as f:
    f.write(wxs)
print("wrote", OUT, len(wxs), "components", len(components), "web", len(web_files))
