// Автотесты Vibe Runner запускаются из папки игры командой node tests/run-tests.mjs. Нужны Playwright, Chromium и @babel/parser.
import { parse } from "@babel/parser"; // Разбираем код игры через Babel, чтобы отличать комментарии от текста в строках.
import { chromium } from "playwright"; // Используем Chromium через Playwright для проверки настоящей страницы.
import http from "http"; // Подключаем локальную выдачу файлов по HTTP с тем же происхождением для моделей и игры.
import fs from "fs"; // Читаем исходники и передаём файлы браузеру через потоки Node.js.
import path from "path"; // Собираем пути к файлам с учётом правил операционной системы.
const root = path.resolve(process.cwd()); // Берём каталог запуска тестов за корень проекта игры.
const MIME = { ".woff2":"font/woff2", ".json": "application/json", ".html": "text/html", ".js": "text/javascript", ".glb": "model/gltf-binary" }; // Сопоставляем расширения шрифтов, скриптов, моделей и страниц с типами содержимого HTTP.
const server = http.createServer((req, res) => { // Обрабатываем запрос браузера req и передаём ответ через res. Сервер нужен на время одного прогона.
  const url = new URL(req.url, "http://localhost"); // Разбираем путь запроса отдельно от параметров адреса.
  const p = path.join(root, url.pathname === "/" ? "index.html" : url.pathname); // Для корня сайта выбираем index.html, для остальных путей ищем файл в проекте.
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; } // Прерываем запрос с кодом 404, если путь отсутствует или указывает на каталог.
  res.writeHead(200, { "Content-Type": MIME[path.extname(p)] ?? "application/octet-stream" }); // Возвращаем тип ресурса по расширению или указываем двоичные данные по умолчанию.
  fs.createReadStream(p).pipe(res); // Передаём ресурс частями, чтобы не загружать целую модель в дополнительный буфер.
}); // Завершаем определение обработчика локального сервера.
await new Promise((r) => server.listen(0, "127.0.0.1", r)); // Ждём открытия свободного порта на петлевом адресе, чтобы тест не конфликтовал с запущенной игрой.
const base = `http://127.0.0.1:${server.address().port}/`; // Собираем адрес из фактически назначенного порта для перехода в Chromium.
const results = []; // Сохраняем строки итогового отчёта в порядке выполнения проверок.
const errors = []; // Накапливаем имена проваленных проверок, исключения страницы и сообщения консоли.
function check(name, ok, extra = "") { // Принимаем название name, результат ok и необязательные подробности extra. Записываем итог и продолжаем прогон даже при отрицательном результате.
  results.push(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`); // Формируем строку с отметкой PASS или FAIL и добавляем подробности при их наличии.
  if (!ok) errors.push(name); // Сохраняем имя неудачной проверки для диагностики.
} // Завершаем регистрацию проверки без остановки остальных сценариев.
// Парсер отличает настоящие комментарии от строк интерфейса и кода GLSL.
const html=fs.readFileSync(path.join(root,"index.html"),"utf8"); // Читаем исходный HTML как UTF-8 до запуска браузера для статических проверок.
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1]; // Извлекаем содержимое встроенного скрипта игры, пропуская подключения внешних библиотек.
const lines=script.split("\n"); // Сохраняем разбиение на строки, чтобы сообщить точные позиции пропусков.
const comments=parse(script).comments.filter(c=>c.type==="CommentLine" && /[а-яё]/i.test(c.value)); // Отбираем из синтаксического дерева однострочные комментарии с русскими буквами.
const covered=new Set(comments.map(c=>c.loc.start.line)); // Собираем номера строк с пояснениями для быстрого поиска.
const missing=lines.flatMap((line,i)=>line.trim() && !covered.has(i+1)?[i+1]:[]); // Находим непустые строки без комментариев и переводим индексы массива в номера строк редактора.
check("Russian comments on every JS line",!missing.length,missing.length?missing.join(", "):covered.size+" lines"); // Фиксируем пропуски или сообщаем число подписанных строк игры.
check("HTML blocks annotated, no inline event handlers",html.split("<body>")[1].split("<script>")[0] // Выделяем видимую разметку страницы между открытием body и началом игрового скрипта.
  .split("\n").every(l=>!l.trim() || /<!--.*[а-яё].*-->/i.test(l)) && !/\son\w+=["']/i.test(html)); // Требуем русские HTML-комментарии у строк разметки и проверяем отсутствие обработчиков в атрибутах.
const browser = await chromium.launch(); // Запускаем отдельный экземпляр Chromium, чтобы не менять вкладки пользователя.
const page = await browser.newPage({viewport:{width:960,height:640}}); // Создаём страницу с исходным размером 960 × 640 для тестирования меню.
const musicRequests=[]; // Собираем обращения к каталогу музыкальных файлов для проверки автономного синтеза.
page.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/music/")) musicRequests.push(r.url());}); // Учитываем только запросы, путь которых начинается с каталога музыки.
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); }); // Добавляем ошибки консоли браузера к результатам прогона.
page.on("pageerror", (e) => errors.push("pageerror: " + e.message)); // Сохраняем необработанные исключения JavaScript отдельно от сообщений консоли.
await page.addInitScript(()=>{ // Подготавливаем повреждённые записи до исполнения скрипта игры в тестовом браузере.
  localStorage.setItem("vr_skin","-2"); // Подставляем отрицательный индекс модели, чтобы проверить защиту выбора героя.
  localStorage.setItem("vr_rank","1.5"); // Задаём дробный ранг, который нельзя использовать как индекс списка.
  localStorage.setItem("vr_biomes","{"); // Оставляем незавершённый JSON для проверки восстановления доступных районов.
  localStorage.setItem("vr_best","NaN"); // Подменяем рекорд строкой, которую нельзя преобразовать в допустимое число.
}); // Заканчиваем подготовку хранилища до первого перехода на сайт.
// 1. загрузка и титульный экран
await page.goto(base, { waitUntil: "commit", timeout: 60000 }); // Открываем игру и ждём начала загрузки документа с ограничением времени в одну минуту.
await page.waitForSelector("body > canvas"); // Ожидаем холст, который создаёт рендерер Three.js.
check("page loads", await page.evaluate(() => state === "title")); // Проверяем, что игра запустилась в состоянии главного меню.
await page.waitForFunction(() => players.every(p => p.ready), null, {timeout: 60000}); // Дожидаемся загрузки героев перед проверкой их размеров и анимаций.
check("all models loaded", await page.evaluate(() => players.length === 6 && players.every(p => p.ready))); // Требуем шесть готовых моделей, чтобы проверка не прошла на пустом массиве.
check("title links real commands",await page.evaluate(()=> // Сопоставляем подписи главного экрана с командами в JavaScript.
  $("startKey").textContent==="if (key === 'Space') game.start()" && // Сверяем предложение запуска с условием обработки пробела.
  $("panel").textContent.includes("runner.collect('macbooks')") && // Проверяем, что меню показывает команду подбора обычного ноутбука.
  [...document.querySelectorAll("[data-command]")].every(el=>typeof uiCommands[el.dataset.command]==="function"))); // Для каждой кнопки ищем функцию в реестре разрешённых действий.
check("only regular run on title, music silent", await page.evaluate(() => // Проверяем исходное состояние меню и аудиосистемы до первого нажатия.
  !document.querySelector("#concertButton,#showmenu,#showHUD") && !runMusic && !actx)); // Исключаем элементы удалённого режима и запуск музыки или аудиоконтекста на титуле.
check("bad saved indices and record fall back safely", await page.evaluate(()=> // Проверяем начальные значения после чтения повреждённых записей.
  skinIdx===0 && rankIdx===0 && best===0 && unlockedBiomes().join()==="0")); // Ждём первого героя, первого ранга, нулевого рекорда и стартового района.
check("invalid and duplicate biome ids are skipped",await page.evaluate(()=>{ // Изолированно проверяем очистку списка локаций перед переключением.
  localStorage.setItem("vr_biomes","[1,1,-1,999,null,1.5]"); // Смешиваем повторяющийся допустимый район с дробным, отсутствующим и неверными индексами.
  const ok=unlockedBiomes().join()==="0,1"; // Проверяем, что остались только стартовый и первый открытый районы.
  localStorage.removeItem("vr_biomes"); // Удаляем искусственную запись, чтобы она не влияла на последующие открытия.
  return ok; // Возвращаем вычисленный результат с тестовой страницы в Node.js.
})); // Регистрируем проверку восстановления списка районов.
await page.keyboard.press("KeyD"); // Пробуем перестроение до запуска игры.
check("title ignores lane controls",await page.evaluate(()=>laneIdx===1)); // Проверяем, что центральная полоса осталась выбранной в меню.
await page.keyboard.press("Enter"); // Запускаем первый забег с клавиатуры для проверки музыки.
const heard=[]; // Собираем имена треков, на выходе которых амплитуда сигнала превысила контрольный порог.
for(let i=0;i<3;i++){ // Последовательно проверяем три попытки с разными композициями.
  if(i) await page.keyboard.press("KeyR"); // Для второй и третьей попыток перезапускаем игру с клавиатуры.
  heard.push(await page.evaluate(async ()=>{ // Измеряем аудиосигнал прямо в браузере и добавляем результат попытки в массив.
    if(!runMusic) return null; // Отмечаем отсутствие сигнала, если дорожка не запустилась.
    nextZ=-10000; // Отодвигаем генерацию новых групп объектов, чтобы они не мешали измерению.
    const {master,ctx}=runMusic; // Берём выход музыки отдельно от эффектов и используемый им контекст.
    const meter=ctx.createAnalyser(); // Создаём анализатор, способный считать отсчёты звуковой волны.
    master.connect(meter); // Подключаем к анализатору только выход фоновой музыки.
    const data=new Float32Array(meter.fftSize); // Выделяем массив под одно окно измерения формы сигнала.
    for(let n=0;n<20;n++){ // Делаем до двадцати попыток, чтобы учесть задержку старта и паузы между нотами.
      await new Promise(resolve=>setTimeout(resolve,50)); // Даём аудиосистеме 50 миллисекунд на заполнение следующего окна.
      meter.getFloatTimeDomainData(data); // Копируем текущую форму волны в массив чисел с плавающей точкой.
      if(data.some(sample=>Math.abs(sample)>.001)){ // Ищем отсчёт по модулю выше порога, исключая тишину и малые погрешности.
        master.disconnect(meter); // После удачного измерения отсоединяем только контрольную ветку анализатора.
        return runTracks[trackIndex].name; // Возвращаем имя трека, у которого обнаружен реальный сигнал.
      } // Если сигнал пока слишком мал, продолжаем измерение.
    } // После последней попытки считаем проверку трека завершённой.
    return null; // Отмечаем отсутствие сигнала за всё время ожидания.
  })); // Добавляем полученное имя или null в список измерений.
} // Завершаем перебор трёх дорожек.
check("three music tracks produce real samples across restarts",heard.every(Boolean) && new Set(heard).size===3,heard.join(", ")); // Требуем три разных названия и наличие сигнала у каждой дорожки.
check("mute button visible and independent from pause",await page.evaluate(()=>{ // Проверяем видимость и взаимное расположение кнопок звука и паузы.
  const a=$("mutebtn").getBoundingClientRect(),b=document.querySelector("#hud .pause").getBoundingClientRect(); // Считываем размеры и координаты обеих кнопок из фактической раскладки.
  return a.width>0 && a.top>=b.bottom; // Выключатель должен иметь ширину и начинаться ниже нижнего края паузы.
})); // Передаём результат измерения интерфейса в отчёт.
await page.click("#mutebtn"); // Отключаем звук реальным кликом по кнопке.
check("mute stops music and persists",await page.evaluate(()=>!runMusic && muted && readSave("vr_mute")==="1")); // Проверяем остановку трека, изменение флага и запись настройки в хранилище.
await page.keyboard.press("KeyR"); // Перезапускаем попытку в режиме без звука.
check("restart respects mute",await page.evaluate(()=>state==="playing" && !runMusic)); // Проверяем, что персонаж бежит, а музыка осталась отключённой.
await page.click("#mutebtn"); // Вторым кликом возвращаем звук в течение забега.
check("unmute starts a single music channel",await page.evaluate(()=>{ // Проверяем защиту от повторного запуска музыкального планировщика.
  const current=runMusic; // Сохраняем ссылку на уже работающую дорожку.
  playMusic(); // Имитируем дополнительный запрос на запуск звука.
  return current && runMusic===current && !muted && readSave("vr_mute")==="0"; // Проверяем идентичность дорожки и соответствие сохранённому значению настройки.
})); // Завершаем проверку единственного музыкального канала.
await page.waitForFunction(()=>runMusic && runMusic.ctx.currentTime-runMusic.start>.1); // Ждём продвижения аудиочасов, чтобы продолжение с начала отличалось от продолжения с паузы.
await page.keyboard.down("Space"); // Удерживаем пробел, имитируя непрерывные прыжки.
await page.evaluate(()=>window.dispatchEvent(new Event("blur"))); // Отправляем событие потери фокуса во время удержания.
await page.keyboard.up("Space"); // Отпускаем пробел после переключения окна.
check("lost focus pauses, clears jump and stops music",await page.evaluate(()=>state==="paused" && !spaceHeld && !runMusic)); // Проверяем совместную остановку музыки, забега и удержания клавиши.
await page.keyboard.press("Escape"); // Продолжаем забег по Escape после автоматической паузы.
check("music resumes on same clock position",await page.evaluate(()=>runMusic && musicPosition>0 && runMusic.ctx.currentTime-runMusic.start>=musicPosition-.05)); // Сравниваем позицию аудиочасов с сохранённой точкой с допуском на задержку запуска.
await page.evaluate(()=>{endRun();}); // Завершаем попытку напрямую, чтобы не ждать случайного столкновения.
check("game over stops music",await page.evaluate(()=>!runMusic)); // Проверяем освобождение музыкального канала после поражения.
await page.keyboard.press("KeyT"); // Возвращаемся на титульный экран для следующей группы тестов.
check("no external tracks",!musicRequests.length); // Требуем отсутствия запросов за аудиофайлами во время всех проверенных попыток.
// 2. старт игры и управление
await page.keyboard.press("Space"); // Проверяем альтернативную команду старта пробелом.
await page.waitForTimeout(400); // Даём браузеру отрисовать первые кадры попытки.
check("start on Space", await page.evaluate(() => state === "playing")); // Проверяем переход к физике активного забега.
await page.keyboard.press("KeyD"); // Передаём физическую клавишу D для ухода на правую полосу.
await page.waitForFunction(() => px > 0.5); // Ждём изменения координаты героя, поскольку перестроение плавное.
check("D moves right", await page.evaluate(() => px > 0.5)); // Подтверждаем смещение героя вправо от центра.
await page.keyboard.press("KeyA"); // Возвращаем героя влево клавишей A.
await page.waitForFunction(() => px < 0.5); // Ждём обратного пересечения контрольной точки по оси X.
check("A moves left", await page.evaluate(() => px < 0.5)); // Проверяем смещение к центральной полосе.
await page.keyboard.press("Space"); // Нажимаем пробел в активном забеге для прыжка.
await page.waitForFunction(() => py > 0.1); // Ждём, пока герой поднимется над землёй более чем на десять сантиметров.
check("Space jumps", await page.evaluate(() => py > 0.1)); // Подтверждаем изменение физической высоты героя.
check("live controls, collection, combo, tickets and shield",await page.evaluate(()=>{ // В одном кадре сверяем команды, награды, индикаторы и расход щита.
  const before=macbooks; // Запоминаем количество ноутбуков до тестового подбора.
  for(let i=0;i<3;i++) runner.collect("macbooks"); // Собираем три предмета подряд для перехода к повышенному множителю.
  powerup.activate("shield"); // Выдаём один заряд щита через игровой обработчик усилений.
  renderRunHUD(); // Обновляем показатели после изменения состояния игры.
  const ok=macbooks===before+3 && Number($("gold").textContent)===macbooks && // Сверяем количество подобранных предметов с числом на панели.
    Number($("score").textContent)===score && Number($("best").textContent)===best && // Сравниваем показанные очки и рекорд с переменными игры.
    $("chips").textContent.includes("powerup.active('shield')") && $("chips").textContent.includes("combo = x"+combo) && // Проверяем наличие команды активного щита и текущего множителя серии.
    $("tickets").textContent.includes("// rank: "+RANKS[rankIdx]) && // Сопоставляем ранг в списке заданий с записью в таблице рангов.
    $("bindings").textContent.includes("if (key === 'a') player.moveLeft(); // влево"); // Проверяем, что управляющая строка совпадает с исполняемым условием и короткой подписью.
  shield.absorb(); // Расходуем щит через тот же метод, который вызывает столкновение.
  renderRunHUD(); // Обновляем панель после потери защиты.
  return ok && !$("chips").textContent.includes("shield") && $("bannerTitle").textContent==="shield.absorb()"; // Убеждаемся, что значок щита исчез, а баннер подтвердил поглощение удара.
})); // Сохраняем общий результат проверки живых значений интерфейса.
// 3. пауза
await page.keyboard.press("Escape"); // Приостанавливаем активный забег клавишей Escape.
await page.waitForTimeout(200); // Оставляем время для появления карточки паузы.
const pausedDist = await page.evaluate(() => dist); // Фиксируем дистанцию в момент остановки.
await page.keyboard.press("Space"); // Проверяем, не вызовет ли пробел прыжок во время паузы.
await page.keyboard.press("Enter"); // Пробуем запустить попытку по Enter с открытой паузой.
check("pause keeps progress", await page.evaluate(d => state === "paused" && !runMusic && dist === d && !spaceHeld, pausedDist)); // Сверяем дистанцию, остановку звука и отсутствие удерживаемого прыжка.
check("Escape pauses", await page.evaluate(() => state === "paused" && $("panel").textContent.includes("state = 'paused'"))); // Проверяем, что подпись на панели отражает состояние paused.
await page.keyboard.press("Escape"); // Вторым нажатием Escape продолжаем попытку.
await page.waitForTimeout(200); // Даём аудиоканалу и физике возобновиться.
check("Escape resumes", await page.evaluate(() => state === "playing" && !!runMusic)); // Проверяем одновременное возвращение звука и игрового состояния.
// 4. дорога всегда под игроком (худшие точки сегмента)
let roadOk = true; // Начинаем с предположения о цельности дороги во всех проверяемых точках.
for (const z of [-160, -300, -360, -550, -790]) { // Выбираем несколько позиций на разных расстояниях от начала мира.
  await page.evaluate((v) => { pz = v; dist = Math.abs(v); powGhost = 99999; }, z); // Переносим героя вместе со счётчиком дистанции и даём защиту от случайных столкновений.
  await page.waitForTimeout(300); // Ждём заполнения окружения после переноса.
  const ok = await page.evaluate(() => { // Проверяем покрытие дороги по реальным объектам сцены.
    const road = envObjects.filter(o => o.kind === "track"); // Оставляем только сегменты трассы, исключая постройки и декорации.
    return road.some(o => o.z >= pz && o.z - o.length <= pz) && // Требуем, чтобы хотя бы один отрезок накрывал текущую координату героя.
      road.every((o,i) => o.mesh.position.z === o.z && (!i || Math.abs(road[i-1].z - road[i-1].length - o.z) < .001)); // Сверяем координаты моделей с записями и проверяем стыки соседних отрезков с точностью до миллиметра.
  }); // Возвращаем совместный результат проверки покрытия и стыков.
  if (!ok) { roadOk = false; break; } // Прерываем перебор после первого обнаруженного разрыва.
} // Заканчиваем проверку контрольных точек трассы.
check("road covers player at worst offsets", roadOk); // Регистрируем результат проверки дорожного покрытия.
// 5. Проверяем перенос начала координат для сохранения точности на длинной дистанции.
await page.evaluate(() => { pz = -799; dist = 799; powGhost = 99999; }); // Ставим героя в метре от порога переноса координат и защищаем от столкновений.
await page.waitForFunction(() => pz > -50); // Ждём появления героя вблизи нового начала мира.
check("floating origin resets pz", await page.evaluate(() => pz > -50)); // Проверяем, что после переноса продольная координата снова близка к нулю.
// 6. биомы: случайные, без повтора, дистанция 500–800
const seq = []; // Запоминаем историю районов для сравнения соседних переходов.
for (let i = 0; i < 8; i++) { // Форсируем восемь смен биома подряд.
  await page.evaluate(() => { dist = nextBiomeDist + 1; powGhost = 99999; }); // Переносим счётчик дистанции за запланированную границу и исключаем поражение.
  await page.waitForFunction(() => nextBiomeDist > dist); // Ждём назначения новой границы впереди текущей позиции.
  seq.push(await page.evaluate(() => weatherIdx)); // Добавляем в историю индекс уже применённого района.
} // Завершаем серию переходов между районами.
check("biomes advance without repeat", !seq.some((v, i) => i > 0 && v === seq[i - 1]), seq.join(",")); // Проверяем отсутствие немедленных повторов и выводим получившуюся последовательность.
check("biomes unlocked to localStorage", await page.evaluate(() => JSON.parse(localStorage.getItem("vr_biomes") || "[]").length >= 2)); // Проверяем наличие как минимум двух районов в сохранённом списке открытий.
// 7. game over и возврат в меню
await page.evaluate(() => endRun()); // Вызываем игровую обработку поражения после серии переходов.
await page.waitForTimeout(200); // Даём интерфейсу отобразить последнюю дистанцию и очки.
check("game over state", await page.evaluate(() => state === "gameover" && $("panel").textContent.includes("// SPACE — заново • T — в меню") && Number(document.querySelector("#panel .num").textContent)===score)); // Сверяем экран итога с состоянием игры, финальным счётом и подсказками повтора.
await page.keyboard.press("KeyT"); // Передаём клавишу T для возврата после поражения.
await page.waitForTimeout(200); // Ждём обновления главной панели.
check("T returns to menu", await page.evaluate(() => state === "title")); // Убеждаемся в переходе на титульный экран.
// 8. карусель: выбор сохраняется, модель уменьшена и видна
await page.click('[data-command="openCharSelect"]'); // Открываем экран выбора героя реальной кнопкой главного меню.
await page.waitForTimeout(300); // Ждём появления превью и пересчёта положения карточки.
check("carousel opens", await page.evaluate(() => state === "charselect" && $("perkTitle").textContent===heroThemes[SKINS[skinIdx]][5] && $("heroNumber").textContent.endsWith("skinIdx = "+skinIdx))); // Проверяем состояние карусели, название перка и соответствие индекса показанному номеру.
await page.evaluate(() => document.fonts.ready); // Дожидаемся загрузки шрифтов до измерения текста в пикселях.
for (const [width, height] of [[1280,720], [390,760], [844,390], [320,568]]) { // Перебираем настольный, вертикальный, горизонтальный и самый узкий размеры окна.
  await page.setViewportSize({width,height}); // Меняем размер видимой области страницы перед измерениями.
  check("carousel layout and six themes " + width, await page.evaluate(() => { // Проверяем расположение элементов всех шести карточек при данной ширине.
    const accents = ["#ffb64a","#ff6265","#e8b16f","#7ce5f5","#60d9ce","#c5d97d"]; // Задаём ожидаемые акцентные цвета в порядке персонажей.
    for (let i=0; i<players.length; i++) { // Просматриваем всех персонажей, чтобы проверить и длинные имена, и разные пропорции фигур.
      carStep(1); // Переходим к следующему герою тем же способом, что и при нажатии стрелки.
      const box = new THREE.Box3().setFromObject(pivot); // Измеряем границы 3D-модели с учётом поворота и масштаба превью.
      const panel=$("heroPanel").getBoundingClientRect(); // Находим границы карточки с описанием и кнопками.
      const area=$("heroSpace").getBoundingClientRect(); // Измеряем пространство между стрелками, отведённое для портрета.
      const bottom=$("heroPanel").querySelector(".heroBack").getBoundingClientRect().bottom; // Определяем нижний край последней кнопки для проверки доступности возврата.
      if(box.isEmpty() || box.max.y>1 || box.min.y< -1 || box.max.x>1 || box.min.x< -1 || // Считаем ошибкой отсутствие модели или выход её габаритов за контрольные пределы.
          previewSize<80 || previewX<area.left-1 || previewX+previewSize>area.right+1 || // Проверяем минимальный размер портрета и обе горизонтальные границы области вывода.
          innerHeight-previewY-previewSize<area.top-1 || innerHeight-previewY>area.bottom+1 || // Переводим координаты WebGL в отсчёт сверху и проверяем вертикальные границы.
          bottom>panel.bottom || $("heroPanel").scrollWidth>$("heroPanel").clientWidth || // Выявляем обрезанную кнопку возврата и горизонтальную прокрутку карточки.
          $("carname2").getBoundingClientRect().right>panel.right || // Проверяем, что имя персонажа помещается по ширине панели.
          !$("heroSteps").children[skinIdx].classList.contains("active") || // Сверяем выбранный индекс с подсвеченным делением под моделью.
          $("charui").style.getPropertyValue("--hero-accent")!==accents[skinIdx]) return false; // Сравниваем цвет темы с ожидаемым и при любом несоответствии возвращаем ошибку.
      if(innerWidth===1280 && (panel.left!==820 || $("perk2").getBoundingClientRect().top!==153)) return false; // На ширине исходного макета дополнительно сверяем точные позиции панели и карточки способности.
    } // Заканчиваем проверку одного героя перед переходом к следующему.
    return true; // Возвращаем успех, если все персонажи поместились в макете.
  })); // Записываем общий результат для выбранной ширины.
} // Завершаем перебор размеров экрана.
await page.emulateMedia({reducedMotion:"reduce"}); // Эмулируем системную настройку уменьшенной анимации.
check("carousel respects reduced motion", await page.evaluate(() => // Проверяем применение доступного режима к панели выбора.
  getComputedStyle($("heroPanel")).transitionDuration === "0s")); // Требуем нулевую длительность переходов в вычисленных стилях карточки.
await page.emulateMedia({reducedMotion:"no-preference"}); // Возвращаем настройки движения браузера по умолчанию.
await page.setViewportSize({width:960,height:640}); // Восстанавливаем исходное окно перед проверкой перетаскивания.
const point = await page.locator("#heroSpace").boundingBox(); // Получаем экранные координаты области, в которой можно вращать героя.
const yaw = await page.evaluate(() => pivot.rotation.y); // Запоминаем угол вокруг вертикальной оси до движения указателя.
await page.mouse.move(point.x+20,point.y+40); // Перемещаем мышь внутрь области просмотра, избегая кнопок.
await page.mouse.down(); // Начинаем перетаскивание основной кнопкой мыши.
await page.mouse.move(point.x+90,point.y+40); // Передвигаем указатель вправо на 70 пикселей с зажатой кнопкой.
await page.mouse.up(); // Отпускаем кнопку, завершая вращение.
check("drag rotates preview",await page.evaluate(angle=>pivot.rotation.y!==angle,yaw)); // Сравниваем угол модели с исходным после жеста.
await page.getByRole("button",{name:"Следующий персонаж"}).click(); // Переключаем персонажа по доступному имени кнопки.
await page.getByRole("button",{name:"Следующая локация"}).click(); // Меняем локацию, чтобы отмена должна была восстановить оба значения.
await page.keyboard.press("Escape"); // Закрываем карусель без подтверждения изменений.
check("cancel restores hero and location",await page.evaluate(() => state === 'title' && skinIdx === 0 && // Проверяем возврат в главное меню с прежним героем.
  startBiomeSel === -1 && players[0].group.visible && players.every(p => p.group.scale.x === 1 && p.group.parent === scene))); // Сверяем начальный район, видимость персонажа, единичный масштаб и родительскую сцену всех моделей.
await page.evaluate(() => openCharSelect()); // Открываем карусель для альтернативного сценария с подтверждением.
await page.evaluate(() => carStep(1)); // Меняем текущий индекс на следующего героя.
const picked = await page.evaluate(() => skinIdx); // Сохраняем выбранный номер для независимого сравнения после старта.
await page.evaluate(() => pickAndPlay()); // Подтверждаем выбор и начинаем попытку.
await page.waitForTimeout(300); // Даём игре завершить переход из превью на дорогу.
check("pickAndPlay starts run", await page.evaluate(() => state === "playing")); // Проверяем, что подтверждение сразу запускает игровой режим.
check("skin persisted", await page.evaluate((v) => localStorage.getItem("vr_skin") === String(v), picked)); // Ищем тот же номер героя в текстовом значении хранилища браузера.
// 9. селектор локации: цикл по открытым биомам и старт с выбранного
await page.evaluate(() => endRun()); // Заканчиваем забег с подтверждённым персонажем.
await page.keyboard.press("KeyT"); // Переходим в меню, где доступен выбор начальной локации.
await page.waitForTimeout(200); // Ждём отрисовки кнопок на титульном экране.
await page.evaluate(() => locStep(1)); // Переключаем локацию на следующую в списке доступных районов.
const sel = await page.evaluate(() => startBiomeSel); // Запоминаем выбор до того, как старт применит погоду.
check("location selector picks unlocked", await page.evaluate(() => startBiomeSel !== -1)); // Проверяем выход из режима случайного цикла с индексом −1.
await page.keyboard.press("Space"); // Запускаем забег с явно выбранным районом.
await page.waitForTimeout(400); // Ждём первых кадров после применения оформления района.
check("run starts with selected biome", await page.evaluate((v) => weatherIdx === v, sel)); // Сравниваем текущий индекс погоды с выбором из меню.
// Внутри одного вызова evaluate кадры браузера не меняют состояние между шагами.
const cases = await page.evaluate(() => { // Выполняем серию синхронных экспериментов на странице, чтобы между шагами не вмешивалась отрисовка браузера.
  const tests = {}; // Сохраняем результаты по именам для одного обратного вызова в Node.js.
  muted = true; // Выключаем звук на время частых искусственных перезапусков.
  function reset(hero = 3) { // Готовим чистую попытку для героя hero. По умолчанию берём четвёртого и отключаем случайную генерацию, чтобы расставить объекты вручную.
    skinIdx = hero; // Подставляем индекс героя, чью механику проверяет текущий сценарий.
    startBiomeSel = 0; // Фиксируем начальный район для воспроизводимости.
    startRun(); // Сбрасываем накопленное состояние через обычный игровой старт.
    nextZ = -10000; // Переносим точку генерации за пределы тестового участка.
  } // После сброса дорога готова для заданной расстановки предметов.
  for (const hero of [3, 4]) { // Проверяем врождённое и временное притяжение на двух героях.
    reset(hero); // Начинаем отдельный забег для каждого варианта притяжения.
    speed = SPEED_MAX; powSpeed = 5; powMagnet = hero === 3 ? 0 : 5; // Разгоняемся до 32,4 м/с и выдаём магнит только герою без врождённого притяжения.
    makeMac(2, -10, null); // Ставим ноутбук на соседнюю полосу в десяти метрах впереди.
    for(let i=0;i<8;i++) simulate(.05); // Продвигаем физику на 0,4 секунды восемью кадрами по 50 миллисекунд.
    tests["magnet at 32.4 m/s, hero " + hero] = macbooks === 1; // Проверяем, что даже при высокой скорости ноутбук собран ровно один раз.
  } // Заканчиваем сравнение двух способов притяжения.
  reset(); // Обнуляем награды перед проверкой комбо.
  for(let i=0;i<3;i++) makeMac(1,0,null); // Кладём три одинаковых ноутбука на центральную полосу в точку старта.
  simulate(0); // Проверяем пересечения без продвижения времени и дистанции.
  const baseScore = score; // Запоминаем сумму только за предметы, включая повышенный множитель третьего.
  dist += 100; simulate(0); // Добавляем ровно сто метров и пересчитываем результат без движения героя.
  tests["combo and metres stack"] = baseScore === 600 && score === 700; // Сверяем 600 очков за предметы и итог 700 с учётом дистанции.
  reset(); // Подготавливаем чистый сценарий столкновения на максимальной скорости.
  speed = SPEED_MAX; powSpeed = 5; // Включаем ускорение поверх максимальной базовой скорости.
  makeObstacle("bug",1,-.81); // Размещаем низкую преграду в пределах одного длинного кадра бега.
  makeMac(1,-.81,null); // Ставим награду в той же точке, чтобы проверить приоритет поражения.
  const target = best + 1000; // Назначаем достижимый тестовый результат выше прежнего рекорда.
  dist = target; // Используем дистанцию как единственный источник итоговых очков.
  simulate(.05); // Продвигаем физику на 50 миллисекунд с проверками промежуточных шагов.
  tests["fast collision stops collection and saves final score"] = // Проверяем, что контакт с преградой прервал обработку предметов.
    state === "gameover" && macbooks === 0 && score === target && best === target && // Требуем поражение без подбора и точное совпадение счёта с новым рекордом.
    localStorage.getItem('vr_best') === String(target) && document.querySelector('#panel .num').textContent === String(target); // Сравниваем рекорд в памяти браузера и итоговое число на экране.
  reset(); // Сбрасываем сцену перед проверкой перехода между районами.
  nextBiome = 3; nextBiomeDist = 90; // Планируем вход в туннель в девяноста метрах впереди.
  spawnEnvAhead(); // Строим окружение по обе стороны от запланированной границы.
  const walls = envObjects.filter(o => o.kind === "twall"); // Выбираем объекты с типом туннельной стены.
  tests["tunnel planned before transition"] = walls.length > 0 && walls.every(o => o.z <= -90) && walls[0].z === -90; // Проверяем наличие стен, точку входа и отсутствие стен до перехода.
  pz = -91; dist = 91; simulate(0); // Переносим героя на метр за вход и вызываем обработку смены района.
  tests["weather matches tunnel"] = weatherIdx === 3 && nextBiome !== 3; // Сверяем текущую погоду с туннелем и исключаем повтор этого же района.
  const track = envObjects.filter(o => o.kind === "track"); // Выделяем дорожные сегменты для сравнения их материалов.
  tests["material changes at boundary"] = track.some(o => o.z === -90 && // Ищем сегмент с началом точно на отметке входа.
    o.mesh.children[0].material === trackMaterials.tunnel.road) && // Сверяем его материал с общей картой дороги туннеля.
    track.some(o => o.z-o.length === -90 && o.mesh.children[0].material === trackMaterials.tokyo.road); // Проверяем, что дорога старого квартала заканчивается на той же координате.
  for (const layer of ['road', 'walk', 'ground']) { // Сравниваем отдельно три слоя оформления поверхности.
    const maps = WEATHERS.map(w => trackMaterials[w.style][layer].map); // Получаем используемую текстуру выбранного слоя для каждого района.
    tests["distinct cached biome textures: "+layer] = new Set(maps).size === 6 && // Требуем шесть различных карт по числу биомов.
      maps.every(map => map.image.width >= 256 && surfaceTextures.get(map.name) === map); // Проверяем минимальное разрешение и идентичность объекта записи в кэше.
  } // Завершаем сравнение карт дорожных покрытий.
  reset(); // Подготавливаем отдельную попытку для проверки широкого препятствия.
  const random = Math.random; // Запоминаем исходный генератор случайных чисел браузера.
  try { // Ограничиваем замену генератора одним детерминированным сценарием.
    Math.random = () => .4; // Центральная линия наград и широкий шкаф.
    chunkN = 3; nextZ = -100; // Пропускаем обучение и задаём первую точку расстановки в пределах генерации.
    generate(); // Создаём препятствие и ряд наград при фиксированных случайных значениях.
    const o = obstacles[0]; // Получаем параметры первой созданной преграды.
    tests["wide server leaves reward lane clear"] = o.kind === "server" && macs.length > 0 && // Проверяем, что выбрана широкая стойка и вдоль пути есть награды.
      macs.every(m => Math.abs(m.x - o.x) > (o.w + .68) / 2); // Сопоставляем координаты ноутбуков с шириной стойки и запасом под ширину героя.
  } finally { Math.random = random; } // Возвращаем штатную случайность даже при исключении в тесте генератора.
  // При смене позы должны двигаться суставы, при паузе текущий кадр сохраняется.
  for(const id of [0,2]) { // Перебираем двух персонажей с процедурным управлением суставами.
    const hero=players[id]; // Берём загруженную модель по индексу в едином списке героев.
    const joints=['bip_knee_L','bip_upperArm_R','bip_lowerArm_L'].map(n=>hero.group.getObjectByName(n)); // Находим колено, плечо и предплечье для сравнения поз.
    const before=joints.map(j=>j.quaternion.clone()); // Копируем исходные повороты, чтобы последующие изменения костей их не перезаписали.
    for(let i=0;i<15;i++) hero.pose(1/60,'run',13,0,0); // Проигрываем четверть секунды бега при 60 обновлениях в секунду.
    const running=joints.map(j=>j.quaternion.clone()); // Сохраняем повороты бегущего героя перед переходом к прыжку.
    tests['articulated stride '+id]=joints.every((j,i)=>before[i].angleTo(j.quaternion)>.03); // Проверяем, что каждый выбранный сустав повернулся больше чем на 0,03 радиана.
    for(let i=0;i<12;i++) hero.pose(1/60,'jump',13,0,4); // Переводим героя в прыжок с положительной вертикальной скоростью на двенадцать кадров.
    tests['jump pose '+id]=joints.some((j,i)=>running[i].angleTo(j.quaternion)>.22); // Требуем заметное отличие хотя бы одного сустава от сохранённой беговой позы.
    const frame=joints.map(j=>j.quaternion.clone()); // Фиксируем позу перед проверкой паузы.
    hero.pose(.05,'paused',13,0,4); // Передаём время кадра с явным состоянием паузы.
    tests['frozen pose '+id]=joints.every((j,i)=>j.quaternion.equals(frame[i])); // Сверяем каждый поворот с сохранённой копией без допуска движения.
  } // Заканчиваем проверку смены и остановки позы.
  for(const id of [0,1,2,3,4,5]) { // Создаём условия для срабатывания способности каждого из шести героев.
    reset(id); // Начинаем с чистых счётчиков выбранного героя.
    if(id===0||id===2) makeObstacle('rack',1,-.4); // Подводим стойку к Трейсер или Сахуру, чтобы активировать защиту при столкновении.
    if(id===1) { macbooks=9; makeMac(1,-.5,null); makeObstacle('rack',2,-12); } // Для Невермора готовим десятый предмет и преграду впереди для разрушения волной.
    if(id===3) makeMac(0,-6,null); // Помещаем предмет рядом с Верити, чтобы появился след притяжения.
    if(id===4) laneIdx=2; // Направляем акулу на правую полосу для эффекта рывка.
    if(id===5) {grounded=false;py=1.2;vy=-2;} // Задаём крокодилу снижение в воздухе для эффекта планирования.
    simulate(1/60); // Выполняем физику одного кадра, включая столкновения и подбор.
    advanceSkills(.06); // Даём эффектам время развернуться из начального состояния.
    drawSkills(pz); // Заполняем буфер световых лент рядом с героем.
    const count=ribbons.drawRange.count; // Читаем фактическое количество индексов для отрисовки.
    tests['ability effect '+id]=trails.visible && count>0 && count<=ribbons.index.count && // Проверяем видимость лент и допустимые границы заполнения буфера.
      trailPoints.array.every(Number.isFinite) && // Исключаем бесконечные и неопределённые координаты вершин.
      (id>=3 || skill.kind===['chrono','souls','bat'][id]); // Сверяем тип одноразового эффекта у первых трёх героев с ожидаемым.
    if(id===0) { // Отдельно проверяем защиту Трейсер от повторного столкновения при перемотке.
      const current=pz; // Запоминаем позицию после начала отката.
      simulate(.05); // Пытаемся продвинуть забег во время защищённой части анимации.
      tests['recall suspends collisions']=pz===current && state==='playing'; // Проверяем сохранение позиции и активного состояния попытки.
    } // Завершаем дополнительный сценарий перемотки.
    if(id===1) tests['soul wave removes target']=obstacles.length===0 && rewardScore===200; // У Невермора требуем удаление цели и 200 очков за предмет и разрушение.
    if(id===2) tests['bat breaks obstacle']=obstacles.length===0 && !sahurShield; // У Сахура проверяем исчезновение стойки и расход единственного заряда.
  } // Завершаем обработку способностей всех героев.
  shakeT=.5; camRoll=.04; // Оставляем камеру с ненулевой тряской и наклоном, как после удара на повороте.
  spawnDust(px,pz); // Создаём пыль от приземления перед немедленным перезапуском.
  const oldDust=dusts.map(d=>d.m); // Сохраняем ссылки на старые частицы для проверки их удаления из сцены.
  reset(0); // Начинаем новую попытку с первым героем.
  tests['restart clears camera shake, tilt and dust']=!shakeT && !camRoll && !dusts.length && oldDust.every(m=>!m.parent); // Проверяем сброс камеры, очистку списка частиц и отсутствие их моделей у прежнего родителя.
  drawSkills(pz); // Пересчитываем эффекты на первом кадре новой попытки.
  tests['restart clears trails']=!trails.visible && !skill.kind; // Требуем отсутствие старых следов и названия прежней способности.
  for(const power of [null,...Object.keys(POWERS)]) makeMac(1,-20,power); // Создаём обычный ноутбук и отдельный экземпляр каждого бонусного варианта.
  tests['all laptop screens are dark']=macs.every(m=>{ // Обходим все созданные предметы и проверяем дисплеи клонов.
    const screen=m.mesh.getObjectByName('sleep-screen'); // Ищем дочернюю модель дисплея по имени, заданному при сборке ноутбука.
    return screen && screen.material.map===glassMap && !screen.material.emissive; // Требуем тёмную карту стекла и отсутствие самосветящегося материала.
  }); // Завершаем проверку экранов у всех типов ноутбуков.
  const audio=window.AudioContext, safariAudio=window.webkitAudioContext, previous=actx; // Сохраняем оба браузерных конструктора и общий контекст перед имитацией отсутствия звука.
  try { // Ограничиваем изменение аудиоинтерфейсов текущим испытанием.
    actx=null; window.AudioContext=window.webkitAudioContext=undefined; // Убираем активный контекст и оба способа создания нового звукового контекста.
    muted=false; reset(); player.jump(); simulate(.02); // При включённой настройке звука запускаем забег и моделируем начало прыжка.
    tests["playable without Web Audio"]=state==="playing" && !runMusic && py>0; // Проверяем, что без музыки игра всё ещё выполняет физику прыжка.
  } finally { // Переходим к восстановлению состояния браузера независимо от исхода проверки.
    window.AudioContext=audio; window.webkitAudioContext=safariAudio; actx=previous; // Возвращаем оба конструктора и контекст на их прежние места.
  } // Завершаем временную подмену звуковых интерфейсов.
  return tests; // Передаём именованные результаты всех синхронных сценариев тестовому процессу.
}); // Заканчиваем исполнение группы проверок в браузере.
for (const [name,passed] of Object.entries(cases)) check(name,passed); // Преобразуем каждую пару имени и результата в отдельную строку общего отчёта.
// итоги
const consoleErrors = errors.filter((e) => e.startsWith("console:") || e.startsWith("pageerror:")); // Выбираем ошибки консоли и необработанные исключения страницы из общего списка.
check("no console errors", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | ")); // Проверяем отсутствие ошибок браузера и в случае сбоя показываем первые три сообщения.
console.log(results.join("\n")); // Печатаем строки отчёта в том порядке, в котором запускались проверки.
await browser.close(); // Освобождаем браузер и все его тестовые страницы.
server.close(); // Останавливаем временную выдачу файлов на локальном порту.
const failed = results.filter((r) => r.startsWith("FAIL")).length; // Подсчитываем неудачные проверки по итоговым строкам отчёта.
console.log(failed ? `\n${failed} FAIL` : "\nALL TESTS PASS"); // Выводим общий успех или количество проваленных сценариев.
process.exit(failed ? 1 : 0); // Возвращаем код 1 при ошибках и 0 при успешной проверке для запуска из командной строки.
