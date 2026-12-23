# Дизайн: /env в OpenCode Desktop (GUI slash-команда)

Дата: 2026-12-23. Статус: одобрен заказчиком (после ревью трёх экспертов).

## Зачем

Slash-команда `/env` существует только в терминальном TUI (`src/tui.ts`, хост TUI).
В OpenCode Desktop её нет, хотя GUI-часть плагина (`gui/init.ts`) уже показывает
весь статус в панели «Env Loader». Заказчик хочет `/env` в десктопе.

## Подход (один разумный)

Переиспользовать существующую панель: slash-команда в десктопе переключает её.
Модальный диалог (копия TUI) не строим — панель богаче диалога, дублировать хуже.

Рассмотрённая альтернатива: модальный диалог в десктопе — отклонена (дублирует
панель худшей версией).

## Проверено ревью (3 эксперта)

- `slash: { name: "env" }` в `ctx.AddCommand` валиден: contract 1.22 поддерживает
  `CommandSlash` (name/arguments/after) — `node_modules/@opencode/plugin/gui-experimental/opencode.d.ts:9581-9588`,
  официальный api.md, docs. Slash попадает в композер десктопа.
- **`aliases` в GUI-контракте НЕ существует** (это TUI-only). Первый вариант
  дизайна с `aliases` исправлен: алиас не добавляется.
- Коллизий имён нет: серверная часть команд не регистрирует; TUI и GUI — разные
  хосты.
- `gui/` есть в опубликованном npm tarball 1.1.0 и в локальном кэше — поставляется.
- HTTP 400 на `/api/rpc/env-loader/status` (2 случая) — гонка при обновлении
  поколения плагина (запрос в окне между dispose старой и register новой RPC).
  Не баг контракта; GUI уже покрывает: error state + Retry (`gui/init.ts:36-57`).
- `EnvStatusView.user?: string` рассинхронизирован с контрактом (сервер всегда
  присылает `user`, `src/rpc.ts:27,66,69`) — `?` и fallback `?? "missing"` —
  мёртвый код.

## Изменения

1. **gui/init.ts**:
   - `ctx.AddCommand` (id "toggle", bind "mod+alt+e") → добавить
     `slash: { name: "env" }`.
   - Алиас `envstatus` в GUI не добавляется (контракт не поддерживает).
   - Ужесточить `EnvStatusView.user` до `user: string` (убрать `?`), убрать
     fallback `?? "missing"` (gui/init.ts:15, 68).
2. **gui/plugin.toml**: version 1.0.0 → 1.1.0.
3. **release-please config** (системный фикс скью версий): добавить
   `release-please-config.json` с `extra-files: [{"type": "toml", "path":
   "gui/plugin.toml", "jsonpath": "$.version"}]` + `.release-please-manifest.json`,
   перевести `.github/workflows/release-please.yml` на `config-file`. Без этого
   plugin.toml будет отставать от package.json на каждом релизе (уже отстал:
   1.0.0 vs 1.1.0).
4. **README.md**: раздел про десктоп (сейчас README.md:311-312): `/env`
   открывает панель Env Loader в десктопе, `mod+alt+e` — хоткей; в TUI `/env`
   открывает диалог — различие задокументировать явно.
5. **CHANGELOG.md**: пункт в [Unreleased] (Added) про `/env` в десктопе.

## Коммит и релиз

- Коммит `feat: /env in the desktop composer opens the Env Loader panel`
  (Conventional Commits, ≤72 символов, body со списком; Co-authored-by trailer).
- Валидация: `bun test` (85 pass), `bun run typecheck`, `bun run typecheck:gui`.
- Через PR в main (защита: подписи, статус-чеки). Merge → release-please → 1.2.0.
- После установки пользователю: один раз Enable/Approve плагина в десктопе
  (SHA-256 изменится) + Reload в Settings › Extensions › Plugins.

## Не-цели

- Алиасы slash в десктопе (контракт не поддерживает).
- Автоповтор RPC при начальной загрузке (Retry достаточен).
- GUI-модальный диалог статуса.
