import os, sys, uuid, html, hashlib

ROOT = r"[source-root]\osc-desktop"
ARCH = sys.argv[1].lower()
LANG = sys.argv[2].lower()
assert ARCH in ("x64", "x86")
assert LANG in ("zh", "en")
PAYLOAD = os.path.join(ROOT, "build", "msi_payload_" + ARCH)
VERSION = "0.1.17"
OUT = os.path.join(ROOT, "installer", "OpenStarCloud-%s-%s-%s.wxs" % (VERSION, ARCH, LANG))
LICENSE = os.path.join(ROOT, "installer", "License.zh-CN.rtf" if LANG == "zh" else "License.rtf")
WIN64 = ARCH == "x64"
PF = "ProgramFiles64Folder" if WIN64 else "ProgramFilesFolder"
W64 = ' Win64="yes"' if WIN64 else ""

NS = uuid.UUID("6f1f0f1e-0e8b-4a3d-9d2e-1a2b3c4d5e6f")
def gid(key): return "{" + str(uuid.uuid5(NS, ARCH + "/" + key)).upper() + "}"
def esc(s): return html.escape(s, quote=True)
def src(rel): return os.path.join(PAYLOAD, rel.replace("/", "\\"))

components = []
def comp(rel, fid):
    cid = "Cmp_" + fid
    components.append(cid)
    return ('        <Component Id="%s" Guid="%s"%s>\n'
            '          <File Id="%s" Source="%s" KeyPath="yes" />\n'
            '        </Component>\n' % (cid, gid(rel), W64, fid, esc(src(rel))))

root_files = [("OpenStarCloud.exe","File_OpenStarCloud"),("ndp40.exe","File_ndp40"),
              ("README.md","File_README"),("README.zh-CN.md","File_README_ZH"),
              ("app.ico","File_app_ico")]
root_xml = "".join(comp(n, f) for n, f in root_files)
backend_xml = comp("backend/bin/openlist.exe", "File_backend")

web_root = os.path.join(PAYLOAD, "web")
web=[]
for dp, dn, fn in os.walk(web_root):
    for f in sorted(fn):
        full=os.path.join(dp,f); rp=os.path.relpath(full,PAYLOAD).replace("\\","/")
        dd=os.path.relpath(dp,web_root).replace("\\","/")
        if dd==".": dd=""
        web.append((rp,"File_web_"+hashlib.sha1(rp.encode()).hexdigest()[:12],dd))
paths={""}
for rp,fid,dd in web:
    cur=""
    if dd:
        for p in dd.split("/"):
            cur=(cur+"/"+p) if cur else p; paths.add(cur)
def did(d): return "WebDir" if not d else "WebDir_"+"".join(c if c.isalnum() else "_" for c in d)
def wdir(d):
    out=[]
    for cd in sorted(paths):
        if cd==d or cd=="": continue
        parent=cd.rsplit("/",1)[0] if "/" in cd else ""
        if parent==d:
            inner=wdir(cd)
            out.append('          <Directory Id="%s" Name="%s">\n%s          </Directory>\n' % (did(cd),esc(cd.split("/")[-1]),"".join(inner)))
    for rp,fid,dd in web:
        if dd==d: out.append(comp(rp,fid))
    return "".join(out)
web_xml=wdir("")

shortcut_xml = (
    '        <Component Id="DesktopShortcut" Guid="%s"%s>\n'
    '          <Shortcut Id="DesktopShortcut" Directory="DesktopFolder" Name="OpenStarCloud"\n'
    '                    Target="[INSTALLFOLDER]OpenStarCloud.exe" WorkingDirectory="INSTALLFOLDER"\n'
    '                    Icon="AppIcon" Description="OpenStarCloud Desktop" />\n'
    '          <RegistryValue Root="HKCU" Key="Software\\OpenStarCloud" Name="DesktopShortcut" Type="integer" Value="1" KeyPath="yes" />\n'
    '        </Component>\n'
    '        <Component Id="StartMenuShortcut" Guid="%s"%s>\n'
    '          <Shortcut Id="StartMenuShortcut" Directory="ProgramMenuFolder" Name="OpenStarCloud"\n'
    '                    Target="[INSTALLFOLDER]OpenStarCloud.exe" WorkingDirectory="INSTALLFOLDER"\n'
    '                    Icon="AppIcon" Description="OpenStarCloud Desktop" />\n'
    '          <RegistryValue Root="HKCU" Key="Software\\OpenStarCloud" Name="StartMenuShortcut" Type="integer" Value="1" KeyPath="yes" />\n'
    '        </Component>\n' % (gid("desktop"),W64,gid("startmenu"),W64)
)
components += ["DesktopShortcut","StartMenuShortcut"]

refs="\n".join('      <ComponentRef Id="%s" />' % c for c in components)
product_name = "OpenStarCloud 桌面版" if LANG=="zh" else "OpenStarCloud Desktop"
language = "2052" if LANG=="zh" else "1033"
desc = "OpenStarCloud 桌面版安装程序" if LANG=="zh" else "OpenStarCloud Desktop installer"
fw_cmd_old = '"[SystemFolder]netsh.exe" advfirewall firewall delete rule name="OpenStarCloud"'
fw_cmd_add = '"[SystemFolder]netsh.exe" advfirewall firewall add rule name="OpenStarCloud" dir=in action=allow program="[INSTALLFOLDER]backend\\bin\\openlist.exe" enable=yes profile=any'

gate_condition = "VersionNT >= 601 AND (OSC_BUILD_NUMBER >= 7601 OR VersionNT > 601 OR ServicePackLevel >= 1)"
gate_message = ("当前系统版本过低（低于 Windows 7 SP1），请改用兼容版安装包。"
                if LANG == "zh" else
                "This system is too old (older than Windows 7 SP1). Please use the compatible installer package.")


wxs = """<?xml version="1.0" encoding="UTF-8"?>
<Wix xmlns="http://schemas.microsoft.com/wix/2006/wi">
  <Product Id="*" Name="%s" Language="%s" Codepage="%s" Version="%s"
           Manufacturer="OpenStarCloud" UpgradeCode="{6C2E4B7A-9A61-4E3B-9A4C-6F2E9D7A1B10}">
    <Package InstallerVersion="500" Compressed="yes" InstallScope="perMachine" Platform="%s" Description="%s" />
    <MajorUpgrade DowngradeErrorMessage="A newer version of OpenStarCloud is already installed." />
    <MediaTemplate EmbedCab="yes" CompressionLevel="high" />
    <Property Id="WIXUI_INSTALLDIR" Value="INSTALLFOLDER" />
    <Property Id="ARPPRODUCTICON" Value="AppIcon" />
    <Property Id="NETFRAMEWORK45">
      <RegistrySearch Id="NetFx45Release" Root="HKLM"
                      Key="SOFTWARE\\Microsoft\\NET Framework Setup\\NDP\\v4\\Full"
                      Name="Release" Type="raw" Win64="%s" />
    </Property>
    <Property Id="OSC_BUILD_NUMBER">
      <RegistrySearch Id="OSCBuildNumber" Root="HKLM"
                      Key="SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion"
                      Name="CurrentBuildNumber" Type="raw" Win64="%s" />
    </Property>
    <Directory Id="TARGETDIR" Name="SourceDir">
      <Directory Id="%s">
        <Directory Id="INSTALLFOLDER" Name="OpenStarCloud">
          <Directory Id="BackendDir" Name="backend">
            <Directory Id="BackendBinDir" Name="bin" />
          </Directory>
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
    </DirectoryRef>
    <DirectoryRef Id="BackendBinDir">
%s
    </DirectoryRef>
    <Feature Id="MainFeature" Title="OpenStarCloud Desktop" Level="1" Display="expand">
%s
    </Feature>
    <Icon Id="AppIcon" SourceFile="%s" />
    <WixVariable Id="WixUILicenseRtf" Value="%s" />
    <UIRef Id="WixUI_InstallDir" />
    <CustomAction Id="InstallNetFx" Directory="INSTALLFOLDER"
                  ExeCommand='"[SystemFolder]cmd.exe" /c ""[INSTALLFOLDER]ndp40.exe" /q /norestart &amp; exit /b 0"'
                  Execute="deferred" Impersonate="no" Return="check" />
    <CustomAction Id="DelFwOld" Directory="INSTALLFOLDER"
                  ExeCommand='%s' Execute="deferred" Impersonate="no" Return="ignore" />
    <CustomAction Id="AddFw" Directory="INSTALLFOLDER"
                  ExeCommand='%s' Execute="deferred" Impersonate="no" Return="ignore" />
    <CustomAction Id="DelFw" Directory="INSTALLFOLDER"
                  ExeCommand='%s' Execute="deferred" Impersonate="no" Return="ignore" />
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
      <Custom Action="AddFw" After="DelFwOld">NOT REMOVE</Custom>
      <Custom Action="SetHkcuRun" After="InstallFinalize">NOT REMOVE</Custom>
      <Custom Action="DelFw" Before="RemoveFiles">REMOVE~="ALL"</Custom>
      <Custom Action="RemoveHkcuRun" After="InstallFinalize">REMOVE~="ALL"</Custom>
    </InstallExecuteSequence>
    <Condition Message="%s">%s</Condition>
  </Product>
</Wix>
""" % (esc(product_name), language, ("936" if LANG == "zh" else "1252"), VERSION, ARCH, esc(desc), "yes" if WIN64 else "no",
       "yes" if WIN64 else "no",
       PF, web_xml, shortcut_xml, root_xml, backend_xml, refs,
       esc(src("app.ico")), esc(LICENSE), fw_cmd_old, fw_cmd_add, fw_cmd_old,
       esc(gate_message), esc(gate_condition))

open(OUT,"w",encoding="utf-8").write(wxs)
print("wrote",OUT,"components",len(components),"web",len(web))
