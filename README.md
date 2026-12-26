# Youtubers Awards 2026

Текущая версия сайта премии: десять номинаций, 68 вариантов для голосования, просмотр восьми тусовочных роликов, ролика Кирилла и видео «Детройт сайфер» со звуком и перемоткой, семь обложек мероприятий, церемония и голосование (Cloudflare Workers + D1).

## Запуск
Node.js 24: `npm ci`, `npm run db`, `npm run dev`. Локальный адрес указан Wrangler. Для локальной демонстрации можно создать `.dev.vars` со строкой `DEMO=1`. Не включать DEMO в production. `node verify.mjs` проверяет серверную логику в памяти, `npm run build` проверяет сборку без выкладки.

## Конфигурация
`public/awards.json` хранит стабильные ID, подписанные обложки/видео в `public/album` и `public/party-videos`. Не менять ID после начала голосования. Чтобы подключить реальные аккаунты, настройте D1 ID в `wrangler.jsonc`, OAuth секреты `TELEGRAM_ID`, `TELEGRAM_SECRET`, `GOOGLE_ID`, `GOOGLE_SECRET`, и `ADMIN_TELEGRAM_ID` в окружении Worker. Только подписанный Telegram ID организатора получает права; без настройки никакой пользователь не получает admin. Не коммитить секреты и данные голосования. Никаких реальных деплоев и сбросов D1 без подтверждения владельца.

## Границы открытой версии
Включены утвержденные материалы номинаций и переданные владельцем обложки/видео. Исходный экспорт переписки, частные архивные галереи, исходники и полные аудиотреки остаются локальными. Для треков предусмотрена загрузка собственного файла; материал можно добавить только с разрешением на публикацию. Репозиторий не является развернутым сайтом. Не публиковать личные архивы или ключи.

## Следующие задачи агента
Не менять согласованный визуал, имена и структуру без указания владельца. Исправлять по фактическим дефектам, проверять 1440/390 и 320px, перемотку (MP4 H.264/AAC), OAuth, роли, блокировку и публикацию результатов. Не запускать множество агентов по мелким задачам.## Telegram на сервере NY Mogg Awards

Для https://moggawards.duckdns.org сначала настрой DuckDNS и HTTPS. В BotFather открой Web Login у бота. Добавь адрес сайта и https://moggawards.duckdns.org/api/callback/telegram. Если адрес изменится, обнови оба URL и SITE_ORIGIN.

Пока Telegram Web Login не настроен, `ALLOW_MISSING_TELEGRAM=1` разрешает запустить сайт с HTTPS для просмотра номинаций. Для входа через Telegram нужны обе настройки `TELEGRAM_ID` и `TELEGRAM_SECRET`.

В закрытом файле .env на сервере задай SITE_ORIGIN (HTTPS без завершающего слеша), TELEGRAM_ID и TELEGRAM_SECRET из Web Login, ADMIN_TELEGRAM_ID (числовой ID организатора). Запусти npm ci --omit=dev и node --env-file=.env server.mjs. Сохраняй каталог data между обновлениями. SQLite создаётся автоматически. Прокси должен передавать Host и самостоятельно задавать X-Real-IP. Пример Caddy с заменой пути на свой.

    moggawards.duckdns.org {
        header {
            X-Frame-Options DENY
            X-Content-Type-Options nosniff
            Referrer-Policy no-referrer
            Content-Security-Policy "default-src 'self'; media-src 'self' blob:; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"
        }
        handle /api/* {
            reverse_proxy 127.0.0.1:8788 {
                header_up X-Real-IP {remote_host}
            }
        }
        handle {
            root * /srv/awards/public
            rewrite /show /show.html
            file_server
        }
    }

Голосовать может любой участник, который вошёл через Telegram, пока голосование открыто. Через «Мои голоса» → «Панель организатора» можно посмотреть лидеров, количество голосов и скачать CSV до публикации. Участники видят только свой выбор до объявления результатов.
## Вход на moggawards.duckdns.org

Для входа через бота задай в закрытом `/etc/moggawards/production.env` три значения. `TELEGRAM_BOT_TOKEN` берётся в BotFather, `TELEGRAM_BOT_USERNAME` задаётся без `@`, `TELEGRAM_WEBHOOK_SECRET` — отдельно сгенерированная случайная строка из 32–256 символов `A–Z`, `a–z`, `0–9`, `_`, `-`. `ADMIN_TELEGRAM_ID` остаётся числовым ID аккаунта организатора.

`TELEGRAM_RESULTS_IDS` содержит через запятую числовые ID аккаунтов с доступом к полным результатам. После входа через Telegram в разделе «Мои голоса» они могут открыть результаты, посмотреть голоса и скачать CSV. Управление голосованием и публикация доступны аккаунту из `ADMIN_TELEGRAM_ID`.

После запуска API зарегистрируй через Bot API `setWebhook` с URL `https://moggawards.duckdns.org/api/telegram/webhook`, своим `secret_token` и `allowed_updates: ["message"]`. `/api/me` показывает `telegramBot: true`, когда параметры доступны серверу. Кнопка «Подтвердить вход» в боте разрешает вход в исходной вкладке, даже если Telegram открыл ссылку в другом браузере. Можно также ввести код из сообщения. Ссылка входа действует 10 минут.

Для прежнего Telegram Web Login используются `TELEGRAM_ID`, `TELEGRAM_SECRET` и callback `https://moggawards.duckdns.org/api/callback/telegram`. Для Google создай OAuth-клиент типа Web application, добавь `https://moggawards.duckdns.org/api/callback/google` и задай `GOOGLE_ID` и `GOOGLE_SECRET`. Если приложение Google в режиме Testing, добавь участников в Test users.

В public/audio лежат 24-секундные фрагменты. Для полных треков распакуй переданный организатором архив в public/ с заменой файлов audio/*.mp3. Сохрани их при следующих обновлениях.
