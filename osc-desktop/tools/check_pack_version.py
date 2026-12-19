import re
import struct
import sys
import zlib

path = sys.argv[1] if len(sys.argv) > 1 else "build/web.oscpack"
data = open(path, "rb").read()
count = struct.unpack_from("<I", data, 6)[0]
off = 10
for _ in range(count):
    name_len = struct.unpack_from("<H", data, off)[0]
    off += 2
    name = data[off:off + name_len].decode("utf-8")
    off += name_len
    raw_len, comp_len = struct.unpack_from("<QQ", data, off)
    off += 16
    comp = data[off:off + comp_len]
    off += comp_len
    if name in ("assets/compat/compat.js", "compat/compat.js"):
        text = zlib.decompress(comp, -15).decode("utf-8", "replace")
        match = re.search(r"OSC_VERSION\s*=\s*'([^']+)'", text)
        print(name, "raw=" + str(len(text)), "OSC_VERSION=" + (match.group(1) if match else "NOT FOUND"))
