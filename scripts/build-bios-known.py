#!/usr/bin/env python3
"""Builds data/bios-known.json (hash -> description) from third-party/retrobios/*.yml (MIT metadata)."""
import yaml, json, os
root = os.path.join(os.path.dirname(__file__), '..')
src = [('duckstation', None), ('pcsx2', None), ('beetle_psx', 'ps1')]
out = {}
for name, forced in src:
    d = yaml.safe_load(open(os.path.join(root, 'third-party/retrobios', name + '.yml')))
    for f in d.get('files') or []:
        md5 = (f.get('md5') or '').lower()
        if len(md5) != 32:
            continue
        size = f.get('size')
        desc = f.get('description') or ''
        if forced:
            system = forced
        elif name == 'pcsx2' or (f.get('name') or '').lower().startswith('ps2') or desc.startswith('PS2') or (size or 0) >= 4000000:
            system = 'ps2'
        else:
            system = 'ps1'
        rec = out.setdefault(md5, {'system': system, 'name': f.get('name'), 'desc': f.get('description') or f.get('note') or '', 'sha1': f.get('sha1'), 'size': size})
        if size and not rec.get('size'):
            rec['size'] = size
json.dump({'source': 'Abdess/retrobios f51802ab (MIT, Copyright (c) 2020 Abdess)', 'entries': out}, open(os.path.join(root, 'data/bios-known.json'), 'w'), ensure_ascii=False, indent=1, sort_keys=True)
print(len(out))
