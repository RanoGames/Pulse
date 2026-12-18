# Пульс для Android

[Скачать APK](https://pulse-track.ru/download/Pulse-Android.apk) · [SHA-256 файла](https://pulse-track.ru/download/Pulse-Android.apk.sha256)

Клиент 0.1.0 для Android 8.0 и новее использует системный WebView. Нужны актуальный Android System WebView и интернет. Войди с тем же логином, что на сайте. Приложение хранит сеанс отдельно от обычного браузера. Прогресс привязан к аккаунту на сервере.

Файлы выбираются и сохраняются через системные окна Android. Экспорт из WebView ограничен 24 МБ на файл. Микрофон требует явного согласия при голосовом вводе. При сетевой ошибке можно повторить загрузку. Клиент использует системное соединение.

## Сборка

Запускай из корня проекта в PowerShell 7.2 или новее. Используются JDK 17 или 21, Android SDK Platform 36.1 и Build Tools 36.1.0. Сборка не требует Gradle. Для других путей передай параметры `-Sdk` и `-Jdk`. Папка вывода должна быть новой или пустой.

```powershell
pwsh -File android/Build.ps1 -OutDir D:\PulseBuild\android-check -Unsigned
```

Для установки нужна подпись. Передай пароль через переменную среды `PULSE_STORE_PASS` только на время сборки. Хранилище PKCS12 должно содержать ключ с псевдонимом `pulse`. В репозитории и пакетах нет закрытого ключа или пароля. Обновления должны подписываться тем же ключом и иметь больший versionCode.

```powershell
pwsh -File android/Build.ps1 -OutDir D:\PulseBuild\release -Keystore $pathToKeystore
```

Отпечаток SHA-256 сертификата сборки 0.1.0 — `138347f60e760517d3c6be8cb6708b68c53fc2b6e9c3a9ce5a7faf2da01aa32b`. Сборка выполняет проверку apksigner и zipalign.

## Проверка

```powershell
javac -encoding UTF-8 -d D:\PulseBuild\classes android/src/ru/pulsetrack/app/Links.java android/tests/LinksTest.java
java -cp D:\PulseBuild\classes ru.pulsetrack.app.LinksTest
```

На устройстве проверь регистрацию и вход, поворот экрана, экранную клавиатуру, системную кнопку возврата, скачивание карты в PDF, добавление файла, игру и открытие ссылок. Для проверки микрофона нужно согласие владельца устройства.
