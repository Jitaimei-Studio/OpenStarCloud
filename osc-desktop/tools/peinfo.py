import struct, sys
for p in [r"[workspace]\osc_desktop\build\openlist-amd64.exe",
          r"[workspace]\osc_desktop\build\openlist-386.exe",
          r"[workspace]\osc_desktop\backend\amd64\openlist.exe"]:
    d=open(p,'rb').read()
    e=struct.unpack_from('<I',d,0x3C)[0]
    coff=e+4
    machine=struct.unpack_from('<H',d,coff)[0]
    opt=coff+20
    magic=struct.unpack_from('<H',d,opt)[0]
    osv=struct.unpack_from('<HHHHHH',d,opt+40)
    print(p)
    print("  machine=%04x magic=%04x os=%d.%d image=%d.%d subsystem=%d.%d" % (machine,magic,osv[0],osv[1],osv[2],osv[3],osv[4],osv[5]))
    for needle in [b'api-ms-win-core', b'K32GetModuleInformation', b'vcruntime', b'msvcp', b'kernel32.dll', b'ws2_32.dll']:
        print("  %-28s %s" % (needle.decode(), needle in d))