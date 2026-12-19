# Railway: Access API (активация кодов доступа)

Мини-сервер (чистый Node, без npm-зависимостей), который делает коды доступа
**одноразовыми на устройство**: код можно активировать только один раз,
повторная активация с другого устройства отклоняется.

## Деплой (5 минут)

1. Откройте railway.app → **New Project** → **Deploy from GitHub repo** →
   выберите `ussikov/site` (разрешите Railway доступ к репозиторию).
2. В сервисе: **Settings → Build/Deploy → Root Directory = `railway`** → Deploy.
3. **Variables** → добавьте:
   - `ADMIN_TOKEN` — любой длинный секрет (ваш ключ выдачи/отзыва кодов;
     хранится локально в `C:\apkwork\railway_admin_token.txt`).
   - `SITE_ORIGIN` — необязательно, по умолчанию `https://ussikov.github.io/site/`.
4. **Settings → Networking → Generate Domain** → получите адрес вида
   `https://xxx.up.railway.app`.
5. **Чтобы активации переживали редеплои**: Settings → **Volumes** → Add Volume,
   mount path `/data` (сервер сам подхватит `DATA_DIR=/data`? если нет — добавьте
   переменную `DATA_DIR=/data`).
6. Скажите домен из п.4 — он будет прописан в `ios_cloud/api.json` на сайте.

## Проверка после деплоя

- `https://<домен>/api/health` → `{"ok":true,...}`

## API

- `POST /api/activate {"h":"<sha256 кода>","device":"<id устройства>","name":"ФИО"}`
  → `200 {ok:true,label}` или `409 {error:"Code already activated on another device"}`.
- `GET /api/check?h=<sha256>` → `{active:true|false, reason}`.
- `POST /api/admin {"token":"...","action":"add|revoke|unrevoke|list", "h":..., "label":..., "exp":...}`
  → выдача/отзыв кодов **без правки репозитория и без пуша**.

Хэш кода считается как `SHA-256(code + ':revo-access')` — тот же алгоритм, что
в `make_access_codes.py`.
