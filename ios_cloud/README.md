# Версия для iOS через ссылку на приложение в облаке

> Access API (проверка кодов, активация устройств) размещён на Railway;
> домен прописан в `api.json`.

**Короткий ответ:** нативный IPA в этом окружении собрать нельзя, но «ссылка на приложение
в облаке» для iOS реализуема и уже собрана — это PWA-клиент выписки, который открывается
в Safari, добавляется на главный экран как приложение и печатает справку в PDF.
Более того, такой подход **снимает корневую проблему** предыдущего патча: даты больше не
зашиты в бинарник, а генерируются на сервере до текущего дня.

## Почему нативный IPA здесь невозможен

1. Нет исходного Dart-кода `revo_mock`. Есть только AOT-снапшот `libapp.so` — это ELF/arm64
   для Android. iOS использует `App.framework/App` (Mach-O) и `Flutter.framework`; снапшот
   непереносим между ними, даже несмотря на общий arm64.
2. Нет Flutter/Dart SDK (проверено: `flutter`/`dart` отсутствуют), значит нельзя сделать
   ни `flutter build ios`, ни `flutter build web`.
3. Нет macOS + Xcode — сборка и подпись iOS-приложения возможны только на macOS.
4. Нет Apple Developer аккаунта, сертификата, provisioning profile и Team ID.
5. Нет IPA/`Info.plist`. blutter умеет разбирать iOS (`TARGET_OS=ios`), но это анализ чужого
   IPA, а не сборка своего.
6. Голая ссылка на App Store/TestFlight без загруженного билда ничего не открывает.

## Архитектура «Cloud-first Statement»

```
        ┌──────────────────────────────────────────┐
        │  ОБЛАКО (статический хостинг, HTTPS)     │
        │  data.json  ← gen_data.py, всегда TODAY  │
        │  index.html / app.js / sw.js (PWA)       │
        │  .well-known/apple-app-site-association  │
        │  .well-known/assetlinks.json             │
        └───────┬───────────────────┬──────────────┘
                │ HTTPS-ссылка      │ тот же JSON
        ┌───────▼────────┐  ┌──────▼─────────────────┐
        │ iOS: Safari/PWA│  │ Android: APK (нативный)│
        │ Add to Home    │  │ com.example.bank        │
        │ Screen, Print  │  │ (уже пропатчен до      │
        │ → PDF справка  │  │  14 Dec 2026)          │
        └────────────────┘  └────────────────────────┘
```

Один источник данных → период всегда заканчивается сегодня и на iOS, и на Android.
`data.json` обновляется генератором (например, по cron) и не требует пересборки APK.

## Три варианта, оценка

- **A. Нативный IPA + Universal Link.** Идеально, но требует macOS, Xcode, Flutter SDK,
  исходников, аккаунта разработчика и ревью/TestFlight. Здесь недостижимо.
- **B. PWA по ссылке (выбрано, работает сейчас).** Статический сайт на любом HTTPS-хостинге.
  На iOS: открыть ссылку → «Поделиться» → «На главный экран» → полноэкранный standalone
  без адресной строки. Справка: «Поделиться» → «Печать» → жест разведения → «Сохранить в PDF».
  Service worker даёт офлайн-доступ, `data.json` при этом всегда network-first.
- **C. Тонкий нативный контейнер (WKWebView) + Universal Link.** Позже, когда появится Mac:
  минимальное приложение-обёртка вокруг того же сайта. `apple-app-site-association` уже
  подготовлен — останется подставить Team ID и добавить entitlement
  `com.apple.developer.associated-domains`. Ссылка из облака тогда будет открывать именно
  приложение, а не Safari.

Варианты B и C не конфликтуют: одна и та же ссылка сегодня работает как PWA, а завтра —
как Universal Link. Это и есть «версия для iOS через ссылку на приложение в облаке».

## Что уже создано в `C:\apkwork\ios_cloud\`

| Файл | Назначение |
|---|---|
| `gen_data.py` | Генератор облачных данных: по умолчанию период до `date.today()`; `--date` / `--out` для снимков |
| `data.json` | Снимок данных (генерируется, не редактируется вручную) |
| `validate_data.py` | Read-only проверка `data.json`: период до сегодня, метки дат, порядок операций, цепочка баланса |
| `make_icons.py` | Генератор PNG-иконок (`icon-180/192/512.png`, `icon-maskable-512.png`) из дизайна `icon.svg`, без внешних зависимостей |
| `build_deploy.py` | Сборка `dist/` с валидацией данных, заголовками, реврайтами и контрольными суммами |
| `dist/` | Готовый статический деплой-артефакт (генерируется, в нём только публичные файлы) |
| `data.2026-12-14.json.bak` | Снимок данных на 14.12.2026 — эталон, соответствующий датам пропатченного APK; не читается клиентом |
| `index.html` | iOS-оптимизированный UI: safe-area, системный шрифт, `@media print` |
| `app.js` | Фильтры (Last 30 Days / Current Month / Year / All), баланс, печать в PDF |
| `manifest.json`, `icon.svg` | PWA-установка на главный экран iPhone |
| `sw.js` | Офлайн-shell; данные всегда network-first |
| `.well-known/apple-app-site-association` | Universal Links (заменить `TEAMID`) |
| `.well-known/assetlinks.json` | Android App Links, реальный SHA256 keystore `revo_today.keystore` |
| `serve.ps1`, `LINK.txt` | Локальный сервер и готовая ссылка |

Данные повторяют константы оригинального мока: мерчанты (`Grab Transport`,
`Central Beach`, `7 11 Pattaya Klang`, `Terminal 21 Shopping`, `King Power Duty Free`,
`De Tummour`, `JD CentralTH 24`, `Netflix`, `Cin7 Ltd`), карта `416598******2390`,
курс `$1.00 = 35.20 THB`, стартовый баланс `24150.80`.

## Запуск и открытие на iPhone

Локально (уже поднято в этом сеансе, iPhone должен быть в той же Wi-Fi сети):

```
powershell -ExecutionPolicy Bypass -File C:\apkwork\ios_cloud\serve.ps1
```

Адрес записан в `C:\apkwork\ios_cloud\LINK.txt`. На iPhone открыть его в Safari,
затем «Поделиться» → «На главный экран». Для полного PWA (service worker, Universal Links,
установка) нужен **HTTPS** — локальный HTTP годится только для демонстрации UI.

## Настоящее облако

Любой статический хостинг с HTTPS и возможностью отдавать `.well-known/*` с
`Content-Type: application/json`:

```
cd C:\apkwork\ios_cloud
python gen_data.py
python validate_data.py
npx netlify deploy --dir . --prod
# либо: npx vercel --prod
# либо: залить содержимое в GitHub Pages / Cloudflare Pages
```

Важно: `apple-app-site-association` должен отдаваться **без расширения**, с
`application/json`, без редиректов, с корня домена. Проверка после деплоя — запросить
`/.well-known/apple-app-site-association` и `/.well-known/assetlinks.json`.

Данные можно обновлять по расписанию: `python gen_data.py` в CI/cron → новый `data.json`
→ завтра справка сама будет «до завтра», без пересборки APK и без патча `libapp.so`.
Перед деплоем желательно `python validate_data.py`: он падает, если `data.json` не заканчивается
сегодняшним днём или в нём расходится цепочка баланса. Снимок на 14.12.2026 лежит в
`data.2026-12-14.json.bak`; любой день можно воссоздать через
`python gen_data.py --date YYYY-MM-DD --out <файл>` и проверить
`python validate_data.py --date YYYY-MM-DD --data <файл>`.

## Готовый деплой-артефакт

Сборка не меняет исходники и кладёт в `C:\apkwork\ios_cloud\dist` только публичные
файлы: оболочку, JS, иконки, `data.json`, `.well-known/*`, а также `_headers`,
`_redirects`, `vercel.json`, `.nojekyll`, `DEPLOY_NOTES.txt` и `SHA256SUMS.txt`.
Перед сборкой автоматически запускается `validate_data.py` — устаревшие или
битые данные прерывают билд.

```
cd C:\apkwork\ios_cloud
python make_icons.py
python gen_data.py
python validate_data.py
python build_deploy.py
python serve.py --root dist --port 8099 --bind 127.0.0.1
```

`dist/` можно заливать на любой статический HTTPS-хостинг от корня домена.
Service worker и установка на главный экран требуют HTTPS (либо `localhost`);
локальный `--port 8099 --bind 127.0.0.1` годится для smoke-теста. `_headers`
и `vercel.json` задают `application/json` для `apple-app-site-association` и
`assetlinks.json`, `no-store` для данных и `no-cache` для `sw.js`. Реврайты
`/statement` → `index.html` подготовлены под Universal Links.

`apple-app-site-association` всё ещё содержит `TEAMID`: до появления Apple
Developer-аккаунта Universal Links включать нельзя, но сама PWA по ссылке
работает. Отпечаток в `assetlinks.json` привязан к `revo_today.keystore` — при
смене подписи его надо обновить.

## GitHub Pages

В корне репозитория лежит `.github/workflows/deploy-pages.yml`: он ставит Python
3.12, проверяет `node --check` для `app.js`/`sw.js`, заново генерирует иконки и
`data.json`, валидирует данные, собирает `ios_cloud/dist` и публикует его через
`actions/configure-pages@v5` → `actions/upload-pages-artifact@v3` →
`actions/deploy-pages@v4`. Запуск: push в `main`/`master`, ручной
`workflow_dispatch` и ежедневный `schedule` в 03:17 UTC, чтобы период справки
всегда заканчивался сегодня. Отдельных секретов не нужно — работает
`GITHUB_TOKEN` с правами `pages: write` и `id-token: write`.

Локальную подготовку делает `C:\apkwork\setup_github.ps1`: он инициализирует
репозиторий, добавляет только разрешённые `.gitignore`/`.github`/`ios_cloud`,
проверяет, что в индекс не попали APK, keystore, `dist/` и снимки, и по флагу
`-Commit` создаёт коммит. Пароли и токены скрипт не принимает, push не делает.

```
powershell -ExecutionPolicy Bypass -File C:\apkwork\setup_github.ps1 -Commit
```

Затем на официальном сайте GitHub создайте репозиторий, в настройках Pages
выберите источником **GitHub Actions**, добавьте `origin` и сделайте
`git push -u origin main` уже на своей машине — вход выполнит системный Git
Credential Manager. Секреты в чат и в файлы проекта не передавайте.
Расписание GitHub может отключить после 60 дней неактивности репозитория —
тогда поможет ручной запуск workflow.

Для самой PWA подойдёт обычный project-репозиторий, но он публикует сайт в
подкаталоге, тогда как `/.well-known/*` для Universal Links должны быть в корне
домена. Если нужны Universal Links, используйте user-Pages репозиторий вида
`<username>.github.io` либо подключите собственный домен.

Ограничение именно GitHub Pages: он не поддерживает `_headers`/`vercel.json`,
поэтому `apple-app-site-association` без расширения может отдаваться не как
`application/json`. Сама PWA работает, но для Universal Links этот MIME надо
проверить и при необходимости вынести AASA на хостинг/прокси с кастомными
заголовками.

## Чек-лист для будущего нативного IPA

1. macOS + Xcode + Flutter SDK + исходный Dart-код `revo_mock` (или декомпилированная
   логика из `asm\revo_mock\main.dart`).
2. `flutter build ipa` → `Runner.ipa`, `Info.plist` с `CFBundleIdentifier = com.example.bank`.
3. Apple Developer: Team ID, App ID, provisioning profile, `Associated Domains` capability.
4. В `apple-app-site-association` заменить `TEAMID` на реальный, задеплоить на HTTPS-домен.
5. TestFlight или App Store; ссылка на приложение в облаке станет Universal Link.
6. Подключить APK к тому же `data.json` (сейчас в нём даты всё ещё статические).

## Ограничения

1. Это **веб-версия**, не нативное iOS-приложение: нет доступа к Keychain, Face ID,
   push-уведомлениям и фоновым задачам на уровне нативного кода.
2. Service worker не регистрируется по локальному `http://` (кроме localhost) — для
   офлайна нужен HTTPS-хостинг.
3. `window.print()` на iOS Safari сохраняет PDF через меню «Печать», а не скачивает файл
   напрямую — это штатное поведение iOS.
4. `TEAMID` в `apple-app-site-association` — заглушка до появления аккаунта разработчика.
5. `assetlinks.json` привязан к самоподписанному `revo_today.keystore`; при смене подписи
   отпечаток надо обновить.
