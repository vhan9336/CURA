"""Add classes.dex to a linked APK. Usage: add-dex.py base.apk classes.dex out.apk"""
import shutil
import sys
import zipfile

base, dex, out = sys.argv[1], sys.argv[2], sys.argv[3]
shutil.copyfile(base, out)
with zipfile.ZipFile(out, "a", zipfile.ZIP_DEFLATED) as archive:
    archive.write(dex, "classes.dex")
print("Added classes.dex to", out)
