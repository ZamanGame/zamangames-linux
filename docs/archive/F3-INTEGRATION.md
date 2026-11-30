# F3 integration note
1. index.html head: `<link rel="stylesheet" href="css/onboarding.css">`
2. index.html after app.js (order matters): `<script src="ui/settings-extra.js"></script>` then `<script src="ui/onboarding.js"></script>`
3. No handlers/index.js line needed (F3 has no backend). It calls B1 `backup:export|import|list` and B3 `doctor:run|fix` if present; if a channel is missing it falls back (basic client-side doctor, "not available" message for backup).
4. Settings used: existing `settings.theme` ('dark'|'light'|'contrast'), new `settings.f3 = { wizardDone }`.
5. E2E: `GH_USERDATA=<empty> USERPROFILE=<empty> GH_TEST_HOOK=scripts/shots-hook-f3.js xvfb-run -a electron --no-sandbox .`
Doctor report shape is read tolerantly (array or {systems}, per entry ok/pass + reasons/checks with codes like emulator_missing, core_missing, games_folder_not_set, bios_missing). B3 owner: if you use other codes, add a key to reasonKey() in settings-extra.js.
