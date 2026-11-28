# Bedrock Серверы

Открытая настольная панель для управления несколькими Minecraft Bedrock
Dedicated Server на Windows. Интерфейс работает локально и не требует облачной
учётной записи.

## Установка на Windows 10/11 (x64)

Скачай файл `Bedrock-Servers-*-Setup.exe` из
[GitHub Releases](https://github.com/korsun009/tool-bedrock-server-manager/releases/latest)
и запусти установщик. Контрольная сумма SHA-256 приложена к выпуску.
В приложении нажми «Добавить папку BDS» и выбери каталог с установленным
Minecraft Bedrock Dedicated Server.

## Возможности

- запуск, безопасная остановка и перезапуск BDS;
- отдельная консоль и отправка команд без shell-интерпретации;
- несколько серверов с независимыми мирами, портами и адресами;
- подключение существующей папки BDS;
- импорт Minecraft-пакетов и управление наборами выбранного мира;
- автоматическое подключение парных зависимостей аддонов и ресурс-паков;
- импорт `.mcpack`, `.mcaddon` и вложенных ZIP с защитой от traversal и zip-bomb;
- отдельные представления ресурсов, аддонов и свёрнутых технических семейств;
- изменение приоритета активных пакетов в том же порядке, который использует мир;
- белый список, права игроков и резервные копии;
- безопасное удаление серверов через Корзину Windows;
- редактирование разрешённого набора параметров `server.properties`.

Проект не включает и не распространяет `bedrock_server.exe`, Marketplace
content или пользовательские миры. Установите BDS из официального источника
Microsoft и укажите его папку в приложении.

## Данные и размещение серверов

Маленький версионируемый реестр приложения хранится в Electron `userData`.
Стандартное размещение новых серверов:

```text
%LOCALAPPDATA%\BedrockServerManager\servers
```

Стандартное размещение резервных копий:

```text
%LOCALAPPDATA%\BedrockServerManager\backups
```

Папку существующего BDS или другое размещение можно выбрать вручную. Программа
ищет локальные хранилища Minecraft GDK, UWP и Preview в стандартных каталогах,
не сканируя весь диск.

Публичная доступность UDP-порта не определяется одним локальным запросом из-за
NAT и hairpin routing. Пока внешний probe не выполнен, адрес должен считаться
непроверенным. DNS и port forwarding остаются настройками пользователя.

## Безопасность и приватность

- renderer изолирован от Node.js и Electron primitives;
- IPC доступен только встроенному renderer и проверяет доверенного sender;
- production не загружает URL из `ELECTRON_RENDERER_URL`;
- Electron Fuses применяются после packaging;
- `app.asar` проверяется по встроенному SHA-256, а загрузка распакованного кода запрещена;
- runtime secrets приложению не требуются;
- OAuth/Xbox tokens, если такая интеграция появится, нельзя хранить в Git,
  renderer, ASAR или обычном JSON.

Не запускайте приложение от имени администратора. О найденных уязвимостях
сообщайте приватно по инструкции в [SECURITY.md](SECURITY.md).

## Разработка

Требуются Windows 10/11, Node.js 22.12+ и pnpm 11.19.

```powershell
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm check:public
pnpm audit --prod
```

Сборка установщика:

```powershell
pnpm dist:win
pnpm check:fuses -- release\win-unpacked\BedrockServers.exe
```

Для NSIS может потребоваться физическая ASCII-only копия проекта. Packaged и
установленное приложение поддерживают пути с пробелами и кириллицей.

## Лицензия

[MIT](LICENSE). Minecraft и Minecraft Bedrock Dedicated Server принадлежат их
правообладателям; проект не является официальным продуктом Mojang или Microsoft.
