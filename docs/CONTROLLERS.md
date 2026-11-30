# Controllers guide / دليل وحدات التحكم

Zaman Games (ألعاب زمان) reads your controller through the browser Gamepad API and ships per-model profiles (Xbox 360 / One / Series, DualShock 3, DualShock 4, DualSense, Switch Pro, generic). The first-run screen (or Settings → Gamepad) lets you test every button live and remap any action.

يقرأ التطبيق يد التحكم عبر واجهة Gamepad ويتعرف على موديلها تلقائياً (إكس بوكس 360/ون/سيريس، دوال شوك 3 و4، دوال سينس، سويتش برو، وأي يد عامة). شاشة الإعداد الأولى (أو الإعدادات ← يد التحكم) تتيح اختبار كل زر مباشرة وإعادة تعيين أي إجراء.

## Windows driver notes / ملاحظات تعريفات ويندوز

- **Xbox (360/One/Series)**: native, no driver needed. / تعمل مباشرة بدون تعريفات.
- **DualShock 4 / DualSense**: work over USB and Bluetooth natively. / تعمل عبر USB أو بلوتوث مباشرة.
- **DualShock 3**: needs a user-mode driver such as **DsHidMini** (free, open source). Without it, the pad reports a raw (non-standard) mapping; the app detects that and applies an alternate starting map, but remapping may still be needed. The DS3 raw report puts face buttons on indexes 12–15; the input layer detects the non-standard mapping when the pad connects and accepts those indexes, so the fallback map and remapping both work without opening the setup screen. DsHidMini's XInput (Xbox 360) emulation mode still gives the most standard experience in emulators. / دوال شوك 3 تحتاج تعريفاً مثل DsHidMini. بدونه تظهر بتعيين خام والتطبيق يطبق ملفاً بديلاً. الأفضل استخدام وضع XInput في التعريف.
- **Switch Pro**: pairs over Bluetooth; some stacks expose it with a raw mapping — the app applies an alternate map automatically. Steam Input also normalizes it if you use Steam. / قد تظهر بتعيين خام عبر البلوتوث والتطبيق يطبق الملف البديل تلقائياً.
- **Generic pads**: use the test screen and remap; the mapping is saved per app, not per device. / استخدم شاشة الاختبار وأعد التعيين.

## Automatic setup / الإعداد التلقائي

The moment you connect a pad, the app detects its family (Xbox, DualShock 3/4, DualSense, Switch Pro, generic) and presets the emulators that would otherwise start keyboard-only, **without overwriting anything you configured**:

- **RPCS3**: writes a Player 1 profile for your pad type (XInput, DualShock 3/4, DualSense or SDL) when no profile exists yet, and replaces RPCS3's untouched keyboard-only factory default. A profile where any player has a real pad configured is kept exactly as the user set it. After this the pad works on first boot.
- **RetroArch**: PS / Nintendo / generic pads get the SDL input driver (it sees those pads; Windows' XInput default does not). Xbox pads keep XInput, which is already correct. For multiple pads the app also seeds `input_autodetect_enable = "true"` (the RetroArch default, official retroarch.cfg) so every pad maps itself on plug-in; it never writes per-port `input_playerN_joypad_index` keys, because those pin pads to Windows enumeration order and break on replug.
- **melonDS**: ships with every pad button unmapped and reads raw button indexes, so the app looks up YOUR pad model in the bundled SDL controller database and writes the correct 12 bindings (position-matched to the real DS layout: A on the right, B on the bottom). A pad the database doesn't know is left alone.
- **PCSX2, DuckStation, PPSSPP, Flycast, Xenia, mGBA, Stella**: these detect pads by themselves; nothing is changed there.

بمجرد توصيل اليد يتعرف التطبيق على نوعها ويجهز المحاكيات التي تبدأ بلوحة مفاتيح فقط (RPCS3 وريتروآرش وmelonDS) دون المساس بأي إعدادات موجودة. بقية المحاكيات تتعرف على اليد ذاتياً.

## Emulator hints / تلميحات المحاكيات

The launcher starts the emulator; the controller is configured **inside each emulator**. / المحاكي هو من يقرأ اليد أثناء اللعب، فاضبطها داخل كل محاكٍ.

### RetroArch (NES/SNES/Genesis/GBA and many more)
- Input → **Autoconfig**: RetroArch ships community autoconfig profiles for Xbox, DS4, DualSense and Switch Pro pads; with *Settings → Input → Autoconfig* enabled the pad works on first plug.
- If a pad is not recognized: *Settings → Input → RetroPad Binds → Port 1* and bind manually; save an autoconfig profile from the same menu.
- Hotkey tip: set *Menu Toggle* to L3+R3 or Select+Start so you can exit with the pad.
- بالعربي: فعّل التعيين التلقائي (Autoconfig) من إعدادات الإدخال، وعيّن زر الخروج للقائمة حتى تخرج باليد بدون لوحة المفاتيح.

### DuckStation (PS1)
- *Settings → Controllers → Port 1*: pick the pad from the list; **Automatic Mapping** binds Xbox, PlayStation and Switch layouts correctly.
- Analog: switch the controller type to **Analog Controller (DualShock)** for games that support it.
- بالعربي: اختر اليد من قائمة المنفذ الأول واضغط التعيين التلقائي، وفعّل وضع الأنالوج للألعاب الداعمة.

### PCSX2 (PS2)
- Use a recent PCSX2 (1.7+/2.x): *Settings → Controllers → USB Port 1*, then **Automatic Mapping** (SDL backend) detects Xbox/PS/Switch pads.
- Pressure-sensitive face buttons need SDL raw mode; DS3 pressure requires DsHidMini with PCSX2's DInput support.
- بالعربي: استخدم نسخة حديثة من PCSX2 واضغط التعيين التلقائي من إعدادات أذرع التحكم.

### PPSSPP (PSP)
- *Settings → Controls → Control Mapping*: press **Auto Configure** (or map manually). XInput pads are detected by name.
- Analog stick: bind "Analog" axes under the same screen; raise the deadzone slightly for worn sticks.
- بالعربي: من إعدادات التحكم اضغط التعيين التلقائي، واربط عصا الأنالوج من نفس الشاشة.

### DeSmuME (Nintendo DS)
- DeSmuME ships keyboard-only defaults, so map the pad once: *Config → Control Config*, click each field, press the pad button, then **OK**.
- بالعربي: من Config ← Control Config دوس على كل خانة وبعدين دوس الزرار على الدراع، وبعدين OK.

### Play! (PlayStation 2)
- *Settings → Controllers*: pick **Player 1** and map the buttons one by one (no autoconfig).
- بالعربي: من Settings ← Controllers اختار اللاعب الأول وعيّن الأزرار زرار زرار.

### Azahar (Nintendo 3DS)
- *Emulation → Configure → Controls*: map **Player 1**. SDL detects Xbox/PS/Switch pads once mapped.
- بالعربي: من Emulation ← Configure ← Controls عيّن أزرار اللاعب الأول.

### Eden (Switch)
- *Emulation → Configure → Controls*: choose your pad under **Player 1 → Handheld** or **Pro Controller**; SDL mapping handles Xbox/PS/Switch pads.
- Motion: DualShock 4 / DualSense / Switch Pro expose motion over SDL for games that need it.
- Reminder: Eden needs keys and firmware dumped **from your own console** — the app and this guide do not provide them.
- بالعربي: من إعدادات التحكم اختر يدك للاعب الأول. تذكير: المحاكي يحتاج مفاتيح ونظاماً مستخرجين من جهازك أنت فقط.

## Troubleshooting / حل المشاكل

- Pad not seen at all: press any button after plugging in (browsers wake pads on input), then open Settings → Gamepad. / اضغط أي زر بعد توصيل اليد.
- Wrong buttons: open the test screen; if the banner says "non-standard mapping", remap the actions you use. / افتح شاشة الاختبار وأعد التعيين.
- Double input in Big Picture: only one driver layer should be active (avoid Steam Input + DS4Windows at once). / فعّل طبقة تعريف واحدة فقط.
