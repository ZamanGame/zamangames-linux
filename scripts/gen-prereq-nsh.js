// Generates build/prereqs.generated.nsh from build/prerequisites.json (one block per item). Run by `npm run setup:win`.
const fs = require('fs'); const path = require('path');
function gen(manifest) {
  const out = ['; GENERATED from build/prerequisites.json by scripts/gen-prereq-nsh.js. Do not edit by hand.',
    '; Each item: check registry -> (if missing) use bundled file or download from the vendor URL -> verify Authenticode signer -> run silently -> re-check.', '!macro zgPrereqs', '  SetRegView 64'];
  out.push('  Push $0', '  Push $1', '  Push $2');
  manifest.items.forEach((it, n) => {
    const p = 'zgp' + n + '_'; const k = it.registry.key; const v = it.registry.value;
    const tmp = '$TEMP\\zg_' + it.id + '.exe';
    out.push(
`  ReadRegDWORD $0 HKLM "${k}" "${v}"`,
`  IntCmp $0 ${it.registry.min} ${p}done ${p}need ${p}done`,
`  ${p}need:`,
`    DetailPrint "${it.name} not found"`,
`    StrCpy $1 "$INSTDIR\\${it.bundledPath}"`,
`    IfFileExists "$1" ${p}verify 0`,
`    StrCpy $1 "${tmp}"`,
`    nsExec::ExecToLog \`powershell -NoProfile -ExecutionPolicy Bypass -Command "try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing -Uri '${it.url}' -OutFile '$1' } catch { exit 1 }"\``,
`    Pop $2`,
`    IntCmp $2 0 ${p}verify ${p}fail ${p}fail`,
`  ${p}verify:`,
`    nsExec::ExecToLog \`powershell -NoProfile -ExecutionPolicy Bypass -Command "$$s = Get-AuthenticodeSignature -LiteralPath '$1'; if ($$s.Status -eq 'Valid' -and $$s.SignerCertificate.Subject -like '*${it.signer}*') { exit 0 } else { exit 1 }"\``,
`    Pop $2`,
`    IntCmp $2 0 ${p}run ${p}fail ${p}fail`,
`  ${p}run:`,
`    ExecShellWait "runas" "$1" "${it.args}" SW_HIDE`,
`    ReadRegDWORD $0 HKLM "${k}" "${v}"`,
`    IntCmp $0 ${it.registry.min} ${p}clean ${p}fail ${p}clean`,
`  ${p}fail:`,
`    DetailPrint "${it.name} was not installed"`,
`    MessageBox MB_OK|MB_ICONINFORMATION "${it.messageAr}$\\r$\\nهنفتحلك صفحة التحميل الرسمية. ثبّته وبعدين افتح ألعاب زمان." /SD IDOK`,
`    IfSilent ${p}clean 0`,
`    ExecShell "open" "${it.url}"`,
`  ${p}clean:`,
`    IfFileExists "${tmp}" 0 ${p}done`,
`    Delete "${tmp}"`,
`  ${p}done:`);
  });
  out.push('  Pop $2', '  Pop $1', '  Pop $0', '!macroend', '');
  return out.join('\n');
}
module.exports = { gen };
if (require.main === module) {
  const root = path.join(__dirname, '..', 'build');
  const m = JSON.parse(fs.readFileSync(path.join(root, 'prerequisites.json'), 'utf8'));
  fs.writeFileSync(path.join(root, 'prereqs.generated.nsh'), '\ufeff' + gen(m), 'utf8');
}
