# Пульс для Ubuntu и Linux Mint

[Скачать DEB](https://pulse-track.ru/download/pulse-track_0.1.0_all.deb) · [SHA-256 файла](https://pulse-track.ru/download/pulse-track_0.1.0_all.deb.sha256)

Открой скачанный файл в менеджере приложений. Можно также перейти в каталог загрузок и выполнить

```sh
sudo apt install ./pulse-track_0.1.0_all.deb
```

Найди «Пульс» в меню приложений или запусти `pulse-track`. Нужны интернет, Python 3, GTK 3 и WebKitGTK с поддержкой GObject Introspection. APT подбирает зависимости из системных репозиториев. Для совместимости с разными выпусками клиент поддерживает WebKit2 GI 4.1 и 4.0 версии 2.40 и выше. Файлы пакета независимы от архитектуры, наличие подходящих библиотек зависит от дистрибутива.

Пульс открывается в отдельном окне. Сеанс хранится отдельно от браузера. Прогресс загружается по твоему логину. Если системная политика блокирует запуск песочницы WebKitGTK, приложение предложит открыть Пульс в обычном браузере.

## Сборка и проверка

Запусти из корня проекта с Python 3.9 или новее в новый каталог.

```sh
python3 -B linux/test_client.py
python3 -B linux/build_deb.py tmp/linux-release
dpkg-deb --info tmp/linux-release/pulse-track_0.1.0_all.deb
dpkg-deb --contents tmp/linux-release/pulse-track_0.1.0_all.deb
desktop-file-validate linux/pulse-track.desktop
```

Пакет содержит запускатель, Python-клиент, ярлык и две иконки. Скриптов для изменения настроек системы нет. На установленном клиенте проверь вход, работу планет и игры, возврат Alt+←, обновление F5, экспорт и загрузку файлов.
