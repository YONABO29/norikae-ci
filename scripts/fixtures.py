"""Optional regeneration of the two example archives (Python standard library)."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1] / 'examples'
for folder, method in [('before', ZIP_STORED), ('after', ZIP_DEFLATED)]:
    with ZipFile(root / (folder+'.zip'), 'w') as out:
        for item in sorted((root / folder).glob('*.txt')):
            member = ZipInfo(item.name, (2026, 1, 1, 0, 0, 0))
            member.create_system = 3
            member.compress_type = method
            out.writestr(member, item.read_bytes())
