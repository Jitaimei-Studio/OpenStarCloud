import pefile, os
for p in [r"[workspace]\osc_desktop\backend\amd64\openlist.exe",
          r"[workspace]\osc_desktop\backend\386\openlist.exe"]:
    pe=pefile.PE(p, fast_load=True)
    print(p, "size=", os.path.getsize(p), "sections=", pe.FILE_HEADER.NumberOfSections)
    total=0
    for s in pe.sections:
        name=s.Name.rstrip(b"\x00").decode("latin1")
        sz=s.SizeOfRawData
        total+=sz
        print("  %-16s raw=%9d virt=%9d" % (name, sz, s.Misc_VirtualSize))
    print("  total raw sections=", total)
    pe.close()