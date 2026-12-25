# Youtubers Awards 2026

Текущая версия сайта премии: девять номинаций, 62 номинанта, просмотр восьми тусовочных роликов, ролика Кирилла и видео «Детройт сайфер» со звуком и перемоткой, семь обложек мероприятий, церемония и голосование (Cloudflare Workers + D1).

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

Через «Мои голоса» → «Панель организатора» выдай по одному приглашению участникам. Там же видны лидеры, количество голосов и CSV до публикации. Участники видят только свой выбор до объявления результатов.
## Вход на moggawards.duckdns.org

В BotFather → Web Login укажи https://moggawards.duckdns.org и https://moggawards.duckdns.org/api/callback/telegram. В Google Auth Platform создай OAuth-клиент типа Web application и добавь https://moggawards.duckdns.org/api/callback/google в Authorized redirect URIs. Если приложение в режиме Testing, добавь участников в Test users.

В приватном .env на сервере задай SITE_ORIGIN=https://moggawards.duckdns.org, ADMIN_TELEGRAM_ID и пары TELEGRAM_ID/TELEGRAM_SECRET и GOOGLE_ID/GOOGLE_SECRET. Для Telegram бери данные Web Login. Удали ALLOW_MISSING_TELEGRAM=1 после настройки. Перезапусти API через node --env-file=.env server.mjs. После запуска проверь /api/me. В поле ready должны быть telegram и google. Вход через Google не даёт прав организатора.

В public/audio лежат 24-секундные фрагменты. Для полных треков распакуй переданный организатором архив в public/ с заменой файлов audio/*.mp3. Сохрани их при следующих обновлениях.
