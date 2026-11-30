# Builds data/emulator-defs.json from the vendored Playnite emulator definitions (MIT, see third-party/playnite/LICENSE.txt).
import yaml, json, glob, os
root = os.path.join(os.path.dirname(__file__), '..')
plats = {p['Id']: {'name': p['Name'], 'emulators': p.get('Emulators', [])} for p in yaml.safe_load(open(root + '/third-party/playnite/Platforms.yaml', encoding='utf-8-sig'))}
emus = {}
for f in sorted(glob.glob(root + '/third-party/playnite/Emulators/*/emulator.yaml')):
    d = yaml.safe_load(open(f, encoding='utf-8-sig'))
    emus[d['Id']] = {'name': d.get('Name', d['Id']), 'website': d.get('Website'), 'profiles': [
        {'name': p.get('Name'), 'args': p.get('StartupArguments'), 'platforms': p.get('Platforms', []), 'exts': p.get('ImageExtensions', []), 'exe': p.get('StartupExecutable')}
        for p in d.get('Profiles', [])]}
json.dump({'_source': 'Playnite (MIT) commit 8c08a305d68e287e71984ea691239212a6046cf7', 'platforms': plats, 'emulators': emus}, open(root + '/data/emulator-defs.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(plats), 'platforms', len(emus), 'emulators')
