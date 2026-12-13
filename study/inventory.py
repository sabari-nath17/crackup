"""Read public-facing inventory metadata from a supplied IPA without launching it."""
import hashlib
import json
import plistlib
import re
import sys
import zipfile
from pathlib import Path

path = Path(sys.argv[1])
if path.stat().st_size > 512 * 1024**2:
    raise ValueError("Unexpected package size")
with zipfile.ZipFile(path) as archive:
    root = "Payload/Mockup.app/"
    def read(name):
        info = archive.getinfo(root + name)
        if info.file_size > 16 * 1024**2:
            raise ValueError("Unexpected resource size")
        return plistlib.loads(archive.read(info))

    info = read("Info.plist")
    symbols = read("symbols.plist")
    kits = {}
    sketches = {}
    for entry in archive.namelist():
        name = entry.removeprefix(root)
        if re.fullmatch(r"ME\d+\.mckps", name):
            kit = read(name)
            kits[kit["id"]] = {
                "name": kit["name"],
                "count": len(kit["elements"]),
                "controls": [i["name"] for i in kit["elements"]],
            }
        if re.fullmatch(r"demo[\d-]+\.mckp", name):
            data = read(name)
            sketches[name] = {
                "fields": sorted(data),
                "rows": data["rows"], "columns": data["cols"],
                "group_records": len(data["groups"]),
                "start": data["prototypeStart"],
            }
    print(json.dumps({
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "entries_in_central_directory": len(archive.namelist()),
        "version": info["CFBundleShortVersionString"],
        "build": info["CFBundleVersion"],
        "types": [x["UTTypeTagSpecification"]["public.filename-extension"]
                  for x in info["UTExportedTypeDeclarations"]],
        "symbol_records": len(symbols),
        "unique_symbol_names": len(set(s["name"] for s in symbols)),
        "elements": sum(x["count"] for x in kits.values()),
        "kits": kits,
        "samples": sketches,
    }, ensure_ascii=False, indent=2))
