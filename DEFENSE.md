# Vibe Runner · Памятка для защиты

**Открывайте ветку [main](https://github.com/08ILVV/vibe-runner/tree/main).** В ней находится сдаваемая версия. Папка проекта — та, в которой рядом лежат `index.html`, `models` и `vendor`.

[Код игры](index.html) · [Все модели](models/) · [Строка подключения шести моделей](https://github.com/08ILVV/vibe-runner/blob/main/index.html#L1741) · [Автотесты](tests/run-tests.mjs) · [Инструкция и правила](README.md) · [История разработки](#history)

## Показ за одну минуту

1. **Откройте игру.** На главном экране выберите «Персонажи». Полистайте модели через A и D, поверните одну мышью, подтвердите выбор. В забеге нажмите пробел для прыжка, затем Esc для паузы.
2. **Покажите файлы.** В VS Code раскройте `models/`, затем откройте `index.html`. Нажмите `⌃G`, введите **1741** и нажмите Enter. Здесь переменная `players` связывает шесть моделей с логикой игры.
3. **Покажите загрузку.** На строке **1612** функция `createGlbPlayer` принимает путь к модели. Загрузчик GLTFLoader читает GLB, Box3 измеряет габариты, а масштаб приводит героев к нужной высоте. Для встроенных клипов используется AnimationMixer. Для двух героев шаг рассчитывается по движениям костей прямо в коде.
4. **Покажите механику.** На строке **2756** браузер передаёт время кадра в `loop`. Функция `simulate` на строке **2681** разбивает кадр на короткие шаги. В `stepRun` на строке **2688** игра проверяет препятствия и предметы. Затем `renderRunHUD` на строке **2178** выводит показатели.
5. **Покажите музыку.** На строке **2503** записаны ноты и темп. На строке **2541** функция `startSynth` превращает их в звук средствами браузера. Каждая новая попытка выбирает следующий из трёх треков.

## Запуск на компьютере

В VS Code выберите **Файл → Открыть папку** и укажите папку с `index.html`. Откройте **Терминал → Создать терминал**. На Mac с установленным Python 3 выполните команду из этой папки.

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

В Windows с установленным Python можно использовать `py -m http.server 8000 --bind 127.0.0.1`. В браузере откройте [http://127.0.0.1:8000/](http://127.0.0.1:8000/). Оставьте терминал открытым до конца показа. Для остановки сервера нажмите Ctrl+C.

Если порт занят, замените 8000 на 8001 одновременно в команде и адресе. Если виден список файлов, проверьте, где запущен сервер. Двойной щелчок по файлу открывает адрес `file://`, при котором браузер может блокировать загрузку моделей. Через локальный сервер модели, шрифты и скрипты загружаются с одного адреса. Для самой игры нужен WebGL. Музыка запускается после действия игрока.

### Проверка перед защитой

| Браузер | Что проверено на macOS |
|---|---|
| Google Chrome 159.0.8154.113 | WebGL 2, загрузка шести моделей, выбор героя, запуск, смена полосы, прыжок, музыка, пауза и продолжение |
| Safari 26.4 | WebGL, загрузка шести файлов GLB, все карточки героев, запуск, рост счёта, пауза и продолжение. Проверка выполнялась с отключённым звуком |
| Chromium через Playwright | Пройдены 75 автоматических проверок, включая измерение сигнала трёх треков |

## Как найти слово и подсветить совпадения

| Действие | VS Code на Mac | VS Code на Windows |
|---|---|---|
| Открыть файл по имени | ⌘P | Ctrl+P |
| Найти и подсветить текст в файле | ⌘F | Ctrl+F |
| Найти по всем файлам проекта | ⌘⇧F | Ctrl+Shift+F |
| Перейти по номеру строки | ⌃G, затем номер | Ctrl+G, затем номер |
| Перейти к функции по имени | ⌘⇧O | Ctrl+Shift+O |
| Показать длинные строки с переносом без правок кода | ⌥Z | Alt+Z |

Для примера откройте `index.html`, нажмите **⌘F** и введите `tracer.glb`. Редактор выделит совпадение цветом. Enter переводит к следующему, Shift+Enter к предыдущему, Esc закрывает поиск. Если ищете со скобками, отключите режим регулярных выражений `.*`. В браузере поиск по странице находит видимый текст. Для поиска по коду откройте сам файл в редакторе.

## Дерево проекта

```text
vibe-runner/                      корень проекта, локальная папка может называться game
├── index.html                    разметка, стили и вся игровая логика
├── README.md                     правила, возможности, запуск и проверка
├── DEFENSE.md                    эта памятка
├── .gitignore                    исключения для Git
├── models/                       двоичные 3D-модели
│   ├── tracer.glb
│   ├── shadow_fiend.glb
│   ├── tung_tung_tung_sahur.glb
│   ├── veritytm__veritytm.glb
│   ├── tralalero_tralala.glb
│   └── bombardino_crocodilo.glb
├── tests/
│   └── run-tests.mjs             проверки игры в Chromium через Playwright
└── vendor/                       локальные библиотеки и шрифты
    ├── LICENSE                   лицензия Three.js
    ├── build/
    │   └── three.min.js          готовый движок Three.js
    ├── examples/js/loaders/
    │   └── GLTFLoader.js         читает модели GLB и glTF
    └── fonts/
        ├── fira-code/            моноширинный шрифт, 4 файла WOFF2 и LICENSE
        ├── manrope/              поясняющий текст, 2 файла WOFF2 и LICENSE
        └── montserrat/           заголовки и кнопки, 4 файла WOFF2 и LICENSE
```

В каждой папке шрифта лежат отдельные начертания для кириллицы и латиницы. Скрытая папка `.git/` содержит локальную историю клона. В архиве GitHub её нет. Папка `node_modules/` появляется после установки зависимостей тестов. Обе папки для показа игры через Python не требуются.

### Где лежит конкретный герой

| Индекс | Герой | Файл внутри models | Что показать в игре |
|---|---|---|---|
| 0 | Трейсер | [tracer.glb](models/tracer.glb) | Отмотка при столкновении с перезарядкой |
| 1 | Невермор | [shadow_fiend.glb](models/shadow_fiend.glb) | Волна на каждом десятом ноутбуке |
| 2 | Тунг Тунг Сахур | [tung_tung_tung_sahur.glb](models/tung_tung_tung_sahur.glb) | Удар битой один раз за попытку |
| 3 | Верити | [veritytm__veritytm.glb](models/veritytm__veritytm.glb) | Притягивание ноутбуков |
| 4 | Тралалело Тралала | [tralalero_tralala.glb](models/tralalero_tralala.glb) | Быстрое перестроение и двойная награда на пляже |
| 5 | Бомбардиро Крокодило | [bombardino_crocodilo.glb](models/bombardino_crocodilo.glb) | Замедленное падение в прыжке |

GLB — двоичный контейнер 3D-модели. Проще всего показать модель в карусели. Для самостоятельного просмотра в Blender выберите **File → Import → glTF 2.0** и укажите нужный файл. Программные анимации и эффекты добавляет игра, поэтому в исходном GLB они могут отсутствовать.

## Карта index.html

Номера относятся к версии [808fdba](https://github.com/08ILVV/vibe-runner/commit/808fdba5d08904ce4f48ccc7dc353d98bc15543e). По ссылкам открывается конкретная строка этой версии. После будущих правок ищите текст из средней колонки.

| Строка | Что ввести в поиск | Что объяснить |
|---|---|---|
| [8](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L8) | `<style>` | Цвета, размеры, адаптация под экран |
| [262](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L262) | `id="hud"` | Счёт и индикаторы поверх 3D-сцены |
| [275](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L275) | `id="charui"` | Разметка карусели |
| [308](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L308) | `three.min.js` | Подключение Three.js и загрузчика моделей |
| [313](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L313) | `const LANES` | Полосы, скорость, гравитация и очки |
| [317](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L317) | `const POWERS` | Разгон, щит, магнит и призрак |
| [328](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L328) | `const WEATHERS` | Параметры шести районов, света и частиц |
| [343](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L343) | `const scene =` | Сцена, камера и рендерер |
| [382](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L382) | `function paint` | Рисование и кэширование текстур через Canvas |
| [462](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L462) | `function roadMap` | Покрытие дороги в разных районах |
| [1304](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L1304) | `function spawnEnvAhead` | Достраивание окружения по мере движения |
| [1412](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L1412) | `function rigSahur` | Кости и веса вершин модели Сахура |
| [1503](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L1503) | `function createStride` | Движения суставов в беге и прыжке |
| [1612](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L1612) | `function createGlbPlayer` | Загрузка и масштабирование GLB |
| [1709](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L1709) | `const HEROES` | Порядок имён шести героев |
| [1711](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L1711) | `const heroThemes` | Цвета и описания перков в меню |
| [1741](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L1741) | `const players =` | Шесть путей к файлам GLB |
| [1808](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L1808) | `function drawSkills` | Визуальные эффекты способностей |
| [1930](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L1930) | `function makeObstacle` | Создание препятствий и размеры для столкновений |
| [2026](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2026) | `function makeMac` | Размещение ноутбуков и усилений |
| [2042](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2042) | `let state =` | Состояние экрана и начальные показатели |
| [2048](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2048) | `const TICKETS` | Цели для повышения ранга |
| [2070](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2070) | `function applyWeather` | Смена погоды и освещения |
| [2102](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2102) | `const runner=` | Начисление очков и множитель серии |
| [2120](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2120) | `const player=` | Перестроение и прыжок |
| [2164](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2164) | `function runKey` | Условия управления, которые видит игрок |
| [2178](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2178) | `function renderRunHUD` | Отображение очков, серии и заданий |
| [2211](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2211) | `function showMenu` | Титул, пауза и итог попытки |
| [2289](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2289) | `function showHero` | Показ героя в карусели |
| [2380](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2380) | `function startRun` | Начало и сброс попытки |
| [2411](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2411) | `function endRun` | Итоговый счёт и сохранение рекорда |
| [2478](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2478) | `function generate` | Расстановка препятствий и наград |
| [2503](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2503) | `const runTracks` | Ноты трёх композиций |
| [2541](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2541) | `function startSynth` | Синтезатор и планировщик Web Audio |
| [2634](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2634) | `addEventListener('keydown'` | Обработчик нажатий |
| [2681](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2681) | `function simulate` | Разбиение кадра на короткие шаги |
| [2688](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2688) | `function stepRun` | Физика, столкновения и подбор предметов |
| [2756](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2756) | `function loop` | Главный цикл обновления и отрисовки |
| [2852](https://github.com/08ILVV/vibe-runner/blob/808fdba5d08904ce4f48ccc7dc353d98bc15543e/index.html#L2852) | `const uiCommands` | Связь кнопок с командами игры |

**Что хранится в браузере.** Функции `readSave` и `writeSave` работают с localStorage. Ключи `vr_best`, `vr_skin`, `vr_rank`, `vr_biomes` и `vr_mute` хранят рекорд, героя, ранг, районы и настройку звука. У разных браузеров и портов своё хранилище, поэтому на компьютере преподавателя рекорд может быть нулевым.

**Проверка проекта.** [Порядок установки Playwright и запуска тестов](README.md#проверка). Сценарии проверяют загрузку моделей, кнопки, прыжки, препятствия, музыку и сохранения. Для демонстрации автотестов при установленных зависимостях выполните `node tests/run-tests.mjs`.

<a id="history"></a>
## Подписи к коммитам

Первый коммит с этой памяткой называется **«Защита проекта — карта файлов, моделей, функций и история изменений»**. Он добавляет навигацию в README и DEFENSE.md. [Открыть список коммитов ветки main](https://github.com/08ILVV/vibe-runner/commits/main/).

Ниже — более ранние изменения от новых к старым. Щелчок по хешу показывает разницу с предыдущей версией. Для показа игры оставайтесь в ветке main. Режим выступлений встречается только в истории.

| Коммит | Раздел | Что изменилось |
|---|---|---|
| [808fdba](https://github.com/08ILVV/vibe-runner/commit/808fdba5d08904ce4f48ccc7dc353d98bc15543e) | Комментарии ко всей игре и тестам | Параметры, порядок действий и результат функций. Здесь удобно читать код на защите. |
| [1cb1474](https://github.com/08ILVV/vibe-runner/commit/1cb14745a3bf6fc888a8f68e84f980222b7389a8) | Фоновая музыка и исправления забега | Убран «Концерт». Добавлены три трека, автопауза, защита сохранений и чистый рестарт. |
| [a9dd000](https://github.com/08ILVV/vibe-runner/commit/a9dd000a7126371b5dcf41c16dc318ab5884645b) | Интерфейс из действующих команд | Подсказки читаются из кода, показатели берутся из состояния игры. |
| [2de8422](https://github.com/08ILVV/vibe-runner/commit/2de84220c35836c2d501d256d48342a0a2652621) | Оформление Street Arcade и синтез звука | Внедрён макет интерфейса. Первоначальная версия музыки использовалась в удалённом режиме. |
| [7ffc4c9](https://github.com/08ILVV/vibe-runner/commit/7ffc4c99589e49e1c2499c4497bb88d7b2f621c8) | Карусель по макету Figma | Шесть цветовых тем и карточек персонажей. |
| [d9ea299](https://github.com/08ILVV/vibe-runner/commit/d9ea299a23e8689d1e3e8f9806f23469fc80eae2) | Архив выступлений — управление стрелками | Изменены ритм и свет дорожки в старом режиме. |
| [552a4b0](https://github.com/08ILVV/vibe-runner/commit/552a4b0e56e3ba5836c4e2dfc9264b18075df1ec) | Архив выступлений — отдельные модели | Персонажи выступлений отделены от шести бегунов. |
| [a696d5a](https://github.com/08ILVV/vibe-runner/commit/a696d5ae092a83f450eef87552e167e2bb54a6fd) | Архив выступлений — три площадки | Созданы разные площадки и экспериментальная сложность. |
| [f02a5ef](https://github.com/08ILVV/vibe-runner/commit/f02a5ef84738001b9745cd544a1495213ca43ede) | Архив выступлений — препятствия | Сцена, синхронизация препятствий и индикатор ритма. |
| [5a095b6](https://github.com/08ILVV/vibe-runner/commit/5a095b623d71ec5e755cd8c5c402c510a95a4291) | Архив выступлений — первый прототип | Добавлены ритмические трюки и тесты отдельного режима. |
| [34245ca](https://github.com/08ILVV/vibe-runner/commit/34245cadfa187300a2dc2f4dd0a833f5aa7fa18f) | Анимации персонажей и способности | Скелет Сахура, движения при беге, шесть эффектов и тёмные дисплеи ноутбуков. |
| [8d26e37](https://github.com/08ILVV/vibe-runner/commit/8d26e376ecc4778494dfd9f13cd005795a9cdd59) | Текстуры шести районов | Процедурные материалы и непрерывные стыки дорожных участков. |
| [3df40ea](https://github.com/08ILVV/vibe-runner/commit/3df40ea20fff27d466a23431d039952ea26b6f8e) | Исправления физики и подключение ресурсов | Столкновения, очки, генерация, выбор героя, локальные зависимости и автотесты. |
| [ab259dc](https://github.com/08ILVV/vibe-runner/commit/ab259dc6dae99a920e3d576f6188b919d9c83ec1) | Магазины на улицах | Вывески, маркизы, двери, урны и исправление внезапного появления объектов. |
| [86205b8](https://github.com/08ILVV/vibe-runner/commit/86205b82d2e3ff3b57b621cde1f49d6e57ce5782) | Неоновое оформление фасадов | Бетон, японские вывески, балконы и линии электропередачи. |
| [e19339f](https://github.com/08ILVV/vibe-runner/commit/e19339fd1f74936c12abe2f4c7ffe38953111f18) | Разнообразие окружения | Добавлены типы домов, башен, деревьев и кустов. |
| [70f8bd3](https://github.com/08ILVV/vibe-runner/commit/70f8bd314f1fda7244079f05ccd3521565aa9cc2) | Переход к движению героя по миру | Декорации получают оформление своего района при создании. |
| [2ce2242](https://github.com/08ILVV/vibe-runner/commit/2ce2242d1bcb5d21030babd781b4dd0d1cc50302) | Настройка частоты смены погоды | Ранний вариант переходов по времени. В текущей игре переход зависит от метров. |
| [0891755](https://github.com/08ILVV/vibe-runner/commit/0891755b2a70576d7a8d03bfafec46c923e288e3) | Окружение и погода | Цвета мира, фонарные столбы и горы. |
| [7e18048](https://github.com/08ILVV/vibe-runner/commit/7e1804823e33055e0080b3167246f9e68ef0f3e2) | Освещение сцены | Тональное преобразование ACES, тени и подсветка контуров. |
| [45f69df](https://github.com/08ILVV/vibe-runner/commit/45f69dfa9b058d95c75084b7bd63e3e292fd5b8e) | Виды осадков | Подготовлены разные рисунки и движение частиц. |
| [6d08772](https://github.com/08ILVV/vibe-runner/commit/6d08772b9f929e80ee21245c6b1b1754497a2428) | Первые варианты погоды и серверы | Четыре ранние палитры и препятствия в виде шкафов. |
| [135b450](https://github.com/08ILVV/vibe-runner/commit/135b450ccb95264932252ec4460a68494b0b5c5e) | Удержание пробела | Повторный прыжок после приземления. |
| [4c608ec](https://github.com/08ILVV/vibe-runner/commit/4c608ecbfda1a055513cf99c2c319fcef6b48e75) | Первое описание логики | В README объяснены основные части игры. |
| [b3ede81](https://github.com/08ILVV/vibe-runner/commit/b3ede81a6ec5cb5301f119642528fea0f278438f) | Пояснения алгоритмов | Ранние комментарии к коду. |
| [9964e2d](https://github.com/08ILVV/vibe-runner/commit/9964e2d81210b7ef4df6e8cece279e971a5755ba) | Единая версия на HTML и JavaScript | В корне оставлена браузерная версия. |
| [d12ef25](https://github.com/08ILVV/vibe-runner/commit/d12ef2501e398d323f65ee86a05e0bf3d2b91dc3) | Начало проекта | Первые реализации на TypeScript, HTML с JavaScript и Python. |
