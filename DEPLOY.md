# Пускане на сайта онлайн (Vercel)

Сайтът се хоства във **Vercel**. Базата данни е в **Turso**, а снимките на продуктите във **Vercel Blob**.
Всичко се настройва от сайта на Vercel, без команди на компютъра. Отнема около 15 минути.

След като е настроено, всяка промяна, която влезе в `main` в GitHub, се качва онлайн сама.

---

## 1. Създай проекта във Vercel

1. Отиди на <https://vercel.com> и натисни **Sign Up** (или **Log In**) → **Continue with GitHub**.
2. Натисни **Add New… → Project**.
3. Намери репото **malkiigolemi** и натисни **Import**.
   Ако не се вижда, натисни **Adjust GitHub App Permissions** и разреши достъп до него.
4. Отвори **Environment Variables** и добави тези три настройки:

   | Name | Value |
   |---|---|
   | `SESSION_SECRET` | дълъг случаен текст, поне 40 знака (виж по-долу) |
   | `ADMIN_EMAIL` | имейлът, с който ще влизаш в админ панела |
   | `ADMIN_PASSWORD` | паролата за админ панела (поне 8 знака) |

   Случаен `SESSION_SECRET` получаваш с тази команда в терминал, в папката на проекта:

   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

5. Натисни **Deploy**.

> **Първото пускане ще се провали с грешка „No database configured“.** Това е нормално:
> базата се добавя в следващата стъпка, след като проектът вече съществува.

## 2. Свържи базата данни (Turso)

1. В проекта отвори раздела **Storage** → **Create Database**.
2. Избери **Turso Cloud** → **Continue**. Приеми условията и избери безплатния план.
3. За регион избери най-близкия до България (например **Frankfurt**).
4. Свържи базата с проекта за всички среди (Production, Preview, Development).

Vercel сам добавя настройките `TURSO_DATABASE_URL` и `TURSO_AUTH_TOKEN`. Сайтът ги чете директно.

> **Важно: изключи „branch“ за Production.** По подразбиране интеграцията прави **ново копие на базата
> при всяко пускане** (Deployment action „branch“). За магазин това означава, че поръчките и промените от
> админа „изчезват“ след следващото пускане. В Storage → базата → свързания проект → настройките на връзката
> махни отметката за **Production**. За **Preview** може да остане: тогава тестовите адреси ползват
> отделно копие и не пипат истинските поръчки.
Ако при свързването си задал друг префикс и имената са различни, добави ръчно
`DATABASE_URL` и `DATABASE_AUTH_TOKEN` със същите стойности.

## 3. Свържи хранилище за снимки (Vercel Blob)

1. Отново в **Storage** → **Create Database** → **Blob** → **Continue**.
2. Дай име (например `snimki`) и го свържи с проекта.

## 4. Пусни отново

1. Отвори раздела **Deployments**.
2. При последното пускане натисни **⋯ → Redeploy**.

По време на пускането сайтът сам:
- създава таблиците в базата;
- зарежда примерния каталог (93 продукта), **само ако базата е празна**;
- създава админ акаунта от `ADMIN_EMAIL` и `ADMIN_PASSWORD`.

Когато свърши, натисни **Visit**. Админ панелът е на `/admin`.

## 5. След пускането

- **Снимките от компютъра не се качват автоматично.** Ако си качвал снимки локално, качи ги отново
  от админ панела (Продукти → редакция → Снимка на продукта).
- **Смяна на админ паролата:** промени `ADMIN_PASSWORD` в Settings → Environment Variables и направи Redeploy.
- **Собствен домейн:** Settings → Domains → Add.
- **Тестови линкове:** всеки pull request получава отделен адрес за преглед. Дали ползва истинската база
  или отделно копие, зависи от настройката „branch“ за Preview (виж стъпка 2).

## Вход с Google и Apple

Бутоните „Продължи с Google“ и „Продължи с Apple“ се появяват сами на „Вход“ и „Регистрация“, щом
ключовете на съответния доставчик са добавени във Vercel (Settings → Environment Variables → Redeploy).
Двата са независими: може да е пуснат само Google.

**Google** (безплатно) — <https://console.cloud.google.com> → APIs & Services → Credentials →
Create credentials → OAuth client ID → Web application.

- Authorized redirect URI: `https://malkiigolemi.com/api/auth/google/callback`
- В OAuth consent screen приложението трябва да е **In production** (иначе влизат само тестови профили).
- Във Vercel: `GOOGLE_CLIENT_ID` и `GOOGLE_CLIENT_SECRET`.

**Apple** (иска платен Apple Developer профил, 99 $ на година) — <https://developer.apple.com/account> →
Certificates, Identifiers & Profiles.

1. Identifiers → App ID с включено „Sign in with Apple“.
2. Identifiers → **Services ID** (например `com.malkiigolemi.web`) → Sign in with Apple → Configure:
   домейн `malkiigolemi.com`, Return URL `https://malkiigolemi.com/api/auth/apple/callback`.
3. Keys → нов ключ с „Sign in with Apple“ → изтегли файла `.p8` (дава се само веднъж).
4. Във Vercel: `APPLE_CLIENT_ID` (Services ID-то), `APPLE_TEAM_ID` (горе вдясно в профила),
   `APPLE_KEY_ID` (номерът на ключа) и `APPLE_PRIVATE_KEY` (целият текст на файла `.p8`).

Адресът за връщане трябва да е точно на домейна, на който хората отварят сайта. Ако някой вече има профил
със същия имейл, входът с Google или Apple го вкарва в същия профил, не прави втори.

## Какво да знаеш

- Безплатният план на Vercel (Hobby) е за **некомерсиални** сайтове. За показване на клиента е достатъчен.
  Когато магазинът започне да продава реално, премини на **Pro** (около 20 $ на месец).
- Снимките на продуктите са до **3 MB** (ограничение на Vercel за размер на заявката).
- GitHub Pages в настройките на репото не е нужен за този сайт. Можеш да го изключиш от
  GitHub → Settings → Pages → Source: **None**.
