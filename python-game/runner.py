"""
VIBE RUNNER — настольная версия на Python + pygame (2.5D-проекция).
====================================================================
Как объяснять этот файл по блокам:
1. НАСТРОЙКИ — константы скорости, гравитации, размеров и цветов.
2. ПРОЕКЦИЯ 3D -> 2D — как объекты мира превращаются в координаты экрана.
3. МИР — дорога, снег, дома, ёлки и арки, которые пересоздаются за игроком.
4. ПРЕПЯТСТВИЯ — барьер (прыгнуть), серверная стойка и стена (сменить полосу).
5. МАКБУКИ И УСИЛЕНИЯ — серые макбуки (+очки) и 4 цветных буста:
   разгон (+35% скорости 6с), щит (1 удар), магнит (10с), призрак (5с).
6. ИГРОК — плавная смена полосы (A/D) и прыжок (SPACE).
7. ЦИКЛ ИГРЫ — обработка клавиш, физика, генерация чанков, столкновения, отрисовка.
8. СОХРАНЕНИЕ — рекорд хранится в файле save.json рядом со скриптом.

Запуск:  python3 runner.py
"""

import json          # чтение/запись рекорда в JSON-файл
import math          # синусы для покачивания макбуков и арок
import os            # путь к файлу сохранения рядом со скриптом
import random        # случайные полосы и препятствия
import sys           # sys.exit при закрытии окна

import pygame        # графика, события, таймер, звук

# ===================== 1. НАСТРОЙКИ И КОНСТАНТЫ =====================

WIDTH, HEIGHT = 1280, 720          # размер окна в пикселях
FPS = 60                           # целевая частота кадров
HORIZON = HEIGHT * 0.38            # линия горизонта (выше — небо, ниже — земля)
FOCAL = 520.0                      # фокусное расстояние виртуальной камеры

LANES = (-2.2, 0.0, 2.2)           # X-координаты трёх полос (левая, центр, правая)
SPEED_START = 8.0                  # стартовая скорость бега (м/с)
SPEED_MAX = 24.0                   # максимальная скорость
SPEED_RAMP = 0.22                  # прирост скорости каждую секунду
JUMP_VELOCITY = 9.8                # начальная скорость прыжка вверх
GRAVITY = 30.0                     # сила тяжести (тянет вниз)
LANE_DAMP = 12.0                   # скорость плавного съезда в соседнюю полосу
CHUNK_MIN, CHUNK_MAX = 15.0, 21.0  # расстояние между «пачками» генерации
MACBOOK_SCORE = 150                # очки за один обычный макбук

# Усиления: ключ -> (название, цвет, описание, длительность)
POWERS = {
    "speed":  ("разгон", (255, 176, 32),  "+35% скорости · 6 сек", 6.0),
    "shield": ("щит",    (53, 200, 255),  "поглотит один удар",    0.0),
    "magnet": ("магнит", (180, 107, 255), "притягивает макбуки · 10 сек", 10.0),
    "ghost":  ("призрак",(81, 255, 158),  "неуязвимость · 5 сек",  5.0),
}

# Базовые цвета интерфейса и сцены (RGB)
COL_SKY = (28, 42, 99)
COL_FOG = (44, 63, 125)
COL_SNOW = (242, 247, 255)
COL_ROAD = (38, 39, 46)
COL_WALK = (154, 163, 184)
COL_LINE = (77, 240, 255)
COL_TEXT = (230, 238, 255)
COL_MUTED = (100, 118, 150)

SAVE_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "save.json")


# ===================== 2. ПСЕВДО-3D ПРОЕКЦИЯ =====================

def project(x: float, y: float, z: float, cam_x: float, cam_z: float) -> tuple[float, float, float]:
    """Переводит мировую точку (x, y, z) в экранные координаты (sx, sy) и масштаб.

    Камера стоит позади игрока на z + 7.2 и смотрит вдоль оси -Z.
    Чем ближе объект к камере (больше depth), тем крупнее масштаб scale.
    """
    depth = cam_z - z                      # расстояние от камеры до объекта вдоль оси Z
    if depth < 0.4:                        # объект за спиной камеры — не рисуем
        return 0.0, 0.0, -1.0
    scale = FOCAL / depth                  # угловой масштаб: ближе = больше
    sx = WIDTH / 2 + (x - cam_x) * scale   # экранный X с поправкой на смещение камеры
    sy = HORIZON + (3.2 - y) * scale       # экранный Y: высота камеры 3.2 над землёй
    return sx, sy, scale


def shade(color: tuple[int, int, int], z: float, player_z: float) -> tuple[int, int, int]:
    """Затемняет объект к синему цвету тумана по мере удаления (дымка на горизонте)."""
    t = max(0.0, min(1.0, (player_z - 35 - z) / 110.0))  # доля тумана от 0 до 1
    return tuple(int(color[i] * (1 - t) + COL_FOG[i] * t) for i in range(3))


# ===================== 3. СОХРАНЕНИЕ РЕКОРДА =====================

def load_best() -> int:
    """Читает рекорд из save.json; если файла нет или он повреждён — возвращает 0."""
    try:
        with open(SAVE_PATH, "r", encoding="utf-8") as f:
            return int(json.load(f).get("best", 0))
    except (OSError, ValueError, TypeError):
        return 0


def save_best(best: int) -> None:
    """Записывает новый рекорд на диск (ошибки записи не роняют игру)."""
    try:
        with open(SAVE_PATH, "w", encoding="utf-8") as f:
            json.dump({"best": best}, f)
    except OSError:
        pass


# ===================== 4. ДАННЫЕ МИРА, ПРЕПЯТСТВИЙ И МАКБУКОВ =====================

class Game:
    """Состояние одной игровой сессии: игрок, мир, препятствия, макбуки и усиления."""

    def __init__(self) -> None:
        self.best = load_best()            # загружаем рекорд с диска при старте
        self.state = "title"               # экран: title / playing / paused / gameover
        self.reset_world()
        self.run_start_time = 0.0          # когда началась текущая попытка
        self.intro_deadline = 0.0          # до какого времени показывать подсказку
        self.pressed = set()               # какие клавиши управления уже нажимали
        self.banner_text = ""              # текст верхнего баннера усиления
        self.banner_color = COL_TEXT
        self.banner_until = 0.0            # когда скрыть верхний баннер

    def reset_world(self) -> None:
        """Создаёт декорации мира (дома и ёлки) — они живут и на титульном экране."""
        # Дома: (x, z, высота, ширина, глубина, цвет)
        self.buildings = []
        palette = [(201, 214, 232), (232, 217, 201), (217, 201, 232),
                   (201, 232, 211), (232, 201, 207), (16, 26, 48)]
        for side in (-1, 1):
            for i in range(24):
                far = (i % 2 == 1)
                x = side * random.uniform(18, 30) if far else side * random.uniform(8.5, 12.5)
                h = random.uniform(8, 20) if far else random.uniform(3.5, 6.5)
                w = random.uniform(5, 10) if far else random.uniform(4.5, 6.5)
                d = random.uniform(5, 10) if far else random.uniform(4, 6)
                z = -i * 16.0 - random.uniform(0, 5)
                color = palette[5] if far else random.choice(palette[:5])
                self.buildings.append([x, z, h, w, d, color, far])
        # Ёлки: (x, z, масштаб)
        self.trees = [[(-1 if i % 2 == 0 else 1) * random.uniform(5.6, 8.4),
                       -i * 8.0 + random.uniform(-2, 2), random.uniform(0.7, 1.5)]
                      for i in range(70)]
        self.arches_z = [-i * 26.0 for i in range(10)]  # Z-координаты арок с гирляндами
        self.crosswalks_z = [-i * 55.0 - 25.0 for i in range(6)]  # пешеходные переходы
        # Пустые коллекции, чтобы отрисовка на титульном экране работала до start_run()
        self.obstacles = []
        self.macs_list = []
        self.player_x = 0.0
        self.player_y = 0.0
        self.player_z = 0.0
        self.pow_speed = 0.0
        self.pow_magnet = 0.0
        self.pow_ghost = 0.0
        self.has_shield = False

    def start_run(self, now: float) -> None:
        """Сбрасывает параметры забега и переводит игру в состояние playing."""
        self.state = "playing"
        self.lane_idx = 1                  # начинаем на средней полосе
        self.player_x = 0.0                # текущая X (плавно движется к полосе)
        self.player_y = 0.0                # высота ног над землёй
        self.vy = 0.0                      # вертикальная скорость при прыжке
        self.grounded = True               # True = на земле, False = в воздухе
        self.speed = SPEED_START
        self.distance = 0.0
        self.macs = 0
        self.score = 0
        self.player_z = 0.0                # игрок бежит в сторону отрицательного Z
        self.obstacles = []                # активные препятствия: dict(kind, lane, z)
        self.macs_list = []                # активные макбуки: dict(lane, z, power, phase)
        self.next_chunk_z = -30.0          # где появится следующая пачка
        self.pattern_count = 0             # номер пачки (первые 2 — учебные)
        self.pow_speed = 0.0               # остаток времени разгона
        self.pow_magnet = 0.0              # остаток времени магнита
        self.pow_ghost = 0.0               # остаток времени призрака
        self.has_shield = False            # есть ли заряд щита
        self.run_start_time = now
        self.intro_deadline = now + 9.0    # подсказка висит 9 секунд или до нажатий
        self.pressed.clear()
        self.banner_until = 0.0

    # --------------------- ГЕНЕРАЦИЯ УРОВНЯ ---------------------

    def place_mac_line(self, lane: int, z: float, count: int, gap: float) -> None:
        """Ставит цепочку серых макбуков вдоль указанной полосы."""
        for i in range(count):
            self.macs_list.append({"lane": lane, "z": z - i * gap,
                                   "power": None, "phase": random.uniform(0, 6.28)})

    def place_power_mac(self, lane: int, z: float) -> None:
        """Ставит один цветной макбук со случайным усилением."""
        kind = random.choice(list(POWERS.keys()))
        self.macs_list.append({"lane": lane, "z": z, "power": kind,
                               "phase": random.uniform(0, 6.28)})

    def generate_chunks(self) -> None:
        """Генерирует пачки впереди игрока; безопасная полоса всегда остаётся свободной."""
        while self.next_chunk_z > self.player_z - 110.0:
            z = self.next_chunk_z
            safe = random.randrange(3)                 # какая полоса останется безопасной
            others = [l for l in range(3) if l != safe]
            self.pattern_count += 1
            roll = random.random()
            if self.pattern_count <= 2:
                # Первые две пачки — просто линии макбуков без препятствий
                self.place_mac_line(safe, z, 6, 2.2)
            elif roll < 0.28:
                # Ряд низких барьеров на всех полосах — учимся прыгать
                for l in range(3):
                    self.obstacles.append({"kind": "bug", "lane": l, "z": z})
                self.place_mac_line(safe, z - 2.5, 4, 2.2)
            elif roll < 0.5:
                # Стена закрывает две соседние полосы — бежим в открытую
                wall_lane = 1 if safe == 0 else 0
                self.obstacles.append({"kind": "wall", "lane": wall_lane, "z": z})
                self.place_mac_line(safe, z, 5, 2.4)
            elif roll < 0.72:
                # Высокие серверные стойки на чужих полосах
                for l in others:
                    if random.random() < 0.8:
                        self.obstacles.append({"kind": "rack", "lane": l, "z": z})
                self.place_mac_line(safe, z, 5, 2.4)
            else:
                # Смешанный вариант: низкий барьер на безопасной полосе + стойка рядом
                self.obstacles.append({"kind": "bug", "lane": safe, "z": z})
                self.obstacles.append({"kind": "rack", "lane": random.choice(others),
                                       "z": z - random.uniform(0, 3)})
                self.place_mac_line(safe, z - 3, 4, 2.2)

            # Редкое усиление на безопасной полосе после учебных пачек
            if self.pattern_count > 3 and random.random() < 0.18:
                self.place_power_mac(safe, z - random.uniform(4, 9))

            # Сдвигаем курсор генерации вперёд
            difficulty = min(1.0, self.distance / 900.0)
            self.next_chunk_z -= random.uniform(CHUNK_MIN, CHUNK_MAX) * (1 - difficulty * 0.25)

    def recycle_decor(self) -> None:
        """Переносит дома, ёлки и арки, оставшиеся позади, далеко вперёд."""
        for b in self.buildings:
            span = 24 * 22 if b[6] else 24 * 16
            while b[1] > self.player_z + 24:
                b[1] -= span
            while b[1] < self.player_z - span + 24:
                b[1] += span
        for t in self.trees:
            while t[1] > self.player_z + 12:
                t[1] -= len(self.trees) * 8
            while t[1] < self.player_z - len(self.trees) * 8 + 12:
                t[1] += len(self.trees) * 8
        for i in range(len(self.arches_z)):
            while self.arches_z[i] > self.player_z + 8:
                self.arches_z[i] -= len(self.arches_z) * 26
            while self.arches_z[i] < self.player_z - len(self.arches_z) * 26 + 8:
                self.arches_z[i] += len(self.arches_z) * 26
        for i in range(len(self.crosswalks_z)):
            while self.crosswalks_z[i] > self.player_z + 30:
                self.crosswalks_z[i] -= len(self.crosswalks_z) * 55
            while self.crosswalks_z[i] < self.player_z - len(self.crosswalks_z) * 55 + 30:
                self.crosswalks_z[i] += len(self.crosswalks_z) * 55

    # --------------------- ИГРОВАЯ ЛОГИКА ---------------------

    def move_lane(self, direction: int) -> None:
        """Смещает индекс полосы на -1 (влево) или +1 (вправо), не выходя за 0..2."""
        self.lane_idx = max(0, min(2, self.lane_idx + direction))
        self.pressed.add("KeyA" if direction < 0 else "KeyD")

    def jump(self) -> None:
        """Начинает прыжок, если игрок стоит на земле."""
        if self.grounded:
            self.grounded = False
            self.vy = JUMP_VELOCITY
            self.pressed.add("Space")

    def activate_power(self, kind: str, now: float) -> None:
        """Включает подобранное усиление и показывает верхний баннер на 3 секунды."""
        label, color, desc, duration = POWERS[kind]
        if kind == "speed":
            self.pow_speed = duration
        elif kind == "magnet":
            self.pow_magnet = duration
        elif kind == "ghost":
            self.pow_ghost = duration
        else:
            self.has_shield = True
        self.banner_text = f"powerup.activate('{label}')\n{desc}"
        self.banner_color = color
        self.banner_until = now + 3.0

    def update_playing(self, dt: float, now: float) -> None:
        """Один шаг игры: физика, генерация, сбор макбуков, столкновения."""
        # 1. Ускорение бега и обратный отсчёт таймеров усилений
        self.speed = min(SPEED_MAX, self.speed + SPEED_RAMP * dt)
        self.pow_speed = max(0.0, self.pow_speed - dt)
        self.pow_magnet = max(0.0, self.pow_magnet - dt)
        self.pow_ghost = max(0.0, self.pow_ghost - dt)
        effective_speed = self.speed * (1.35 if self.pow_speed > 0 else 1.0)

        # 2. Движение вперёд по Z и плавный съезд к центру выбранной полосы
        self.player_z -= effective_speed * dt
        self.distance += effective_speed * dt
        target_x = LANES[self.lane_idx]
        blend = 1.0 - math.exp(-LANE_DAMP * dt)    # экспоненциальное сглаживание (damp)
        self.player_x += (target_x - self.player_x) * blend

        # 3. Гравитация прыжка: высота меняется скоростью, скорость падает из-за тяжести
        if not self.grounded:
            self.vy -= GRAVITY * dt
            self.player_y += self.vy * dt
            if self.player_y <= 0.0:
                self.player_y = 0.0
                self.vy = 0.0
                self.grounded = True

        # 4. Генерация мира впереди
        self.generate_chunks()
        self.recycle_decor()

        # 5. Макбуки: магнит тянет их к игроку, проверяем подбор
        for mac in self.macs_list:
            mac["phase"] += dt * 2.2
            mac["x"] = LANES[mac["lane"]]
            if self.pow_magnet > 0 and -9 < self.player_z - mac["z"] < 0:
                # Подтягиваем макбук по X к положению игрока (только визуально + широкий радиус)
                mac["x"] += (self.player_x - mac["x"]) * min(1.0, dt * 8.0)
            x_tol = 1.6 if self.pow_magnet > 0 else 0.95
            if (abs(mac["z"] - self.player_z) < 1.0
                    and abs(mac["x"] - self.player_x) < x_tol
                    and self.player_y < 1.7):
                if mac["power"] is None:
                    self.macs += 1
                    self.score += MACBOOK_SCORE
                else:
                    self.activate_power(mac["power"], now)
                mac["alive"] = False
            else:
                mac["alive"] = True
        # Удаляем подобранные и проеханные макбуки
        self.macs_list = [m for m in self.macs_list
                          if m["alive"] and m["z"] < self.player_z + 10]

        # 6. Препятствия: проверяем пересечение хитбоксов
        alive_obstacles = []
        for ob in self.obstacles:
            if ob["z"] > self.player_z + 12:
                continue                           # уже позади — забываем
            ox = -1.1 if (ob["kind"] == "wall" and ob["lane"] == 0) else (
                1.1 if ob["kind"] == "wall" else LANES[ob["lane"]])
            ow = 3.2 if ob["kind"] == "wall" else (0.9 if ob["kind"] == "bug" else 1.7)
            oh = 0.85 if ob["kind"] == "bug" else (2.6 if ob["kind"] == "wall" else 3.1)
            od = 0.4 if ob["kind"] == "bug" else 0.5
            hit = (abs(ob["z"] - self.player_z) < (od + 0.7) / 2
                   and abs(ox - self.player_x) < (ow + 0.68) / 2
                   and self.player_y <= oh - 0.08)
            if hit:
                if self.pow_ghost > 0:
                    continue                       # призрак проходит сквозь объект
                if self.has_shield:
                    self.has_shield = False        # щит срабатывает один раз
                    self.banner_text = "shield.absorb()\nудар поглощён"
                    self.banner_color = POWERS["shield"][1]
                    self.banner_until = now + 2.0
                    continue                       # уничтожаем объект и бежим дальше
                self.end_run()
                return
            alive_obstacles.append(ob)
        self.obstacles = alive_obstacles

        # 7. Счёт от пройденной дистанции
        self.score = max(self.score, int(self.distance) + self.macs * MACBOOK_SCORE)
        if len(self.pressed) >= 3:
            self.intro_deadline = 0.0

    def end_run(self) -> None:
        """Заканчивает забег: обновляет рекорд и открывает экран game over."""
        self.state = "gameover"
        if self.score > self.best:
            self.best = self.score
            save_best(self.best)

    # ===================== 5. ОТРИСОВКА =====================

    def draw_quad(self, surf, pts_world, cam_x, cam_z, color):
        """Проецирует 4 угла многоугольника мира и рисует его заливкой."""
        pts = [project(x, y, z, cam_x, cam_z) for x, y, z in pts_world]
        if any(p[2] < 0 for p in pts):
            return
        pygame.draw.polygon(surf, color, [(int(p[0]), int(p[1])) for p in pts])

    def draw_box(self, surf, x, y, z, w, h, d, color, cam_x, cam_z):
        """Рисует коробку (препятствие/макбук) в псевдо-3D: переднюю и боковую грани."""
        cx, cy, scale = project(x, y + h / 2, z, cam_x, cam_z)
        if scale < 0:
            return
        hw = w / 2 * scale
        hh = h / 2 * scale
        if hw < 0.5 or hh < 0.5:
            return
        rect = pygame.Rect(int(cx - hw), int(cy - hh), max(1, int(2 * hw)), max(1, int(2 * hh)))
        pygame.draw.rect(surf, color, rect)
        # Тонкая светлая кромка делает коробку объёмнее
        edge = min(255, int(color[0] * 1.25)), min(255, int(color[1] * 1.25)), min(255, int(color[2] * 1.25))
        pygame.draw.rect(surf, edge, rect, max(1, int(scale * 0.02)))

    def render(self, surf: pygame.Surface, now: float) -> None:
        """Полностью перерисовывает кадр: небо, дорогу, мир, объекты, HUD."""
        cam_x = self.player_x * 0.55 if self.state != "title" else 0.0
        cam_z = self.player_z + 7.2 if self.state != "title" else 7.2
        pz = self.player_z if self.state != "title" else 0.0

        # --- небо и снег ---
        surf.fill(COL_SKY)
        pygame.draw.rect(surf, COL_SNOW, (0, HORIZON, WIDTH, HEIGHT - HORIZON))
        # Луна и простая арка горизонта
        pygame.draw.circle(surf, (244, 241, 222), (WIDTH - 220, 110), 22)

        # --- дорога и тротуары (ближняя грань cam_z - 0.6, чтобы квадрат не попадал за камеру) ---
        near_z = cam_z - 0.6
        self.draw_quad(surf, [(-5.2, 0, cam_z - 150), (5.2, 0, cam_z - 150),
                              (5.2, 0, near_z), (-5.2, 0, near_z)], cam_x, cam_z, shade(COL_WALK, cam_z - 100, pz))
        self.draw_quad(surf, [(-3.8, 0.01, cam_z - 150), (3.8, 0.01, cam_z - 150),
                              (3.8, 0.01, near_z), (-3.8, 0.01, near_z)], cam_x, cam_z, COL_ROAD)
        # Разделители полос
        for lx in (-1.1, 1.1):
            self.draw_quad(surf, [(lx - 0.035, 0.02, cam_z - 150), (lx + 0.035, 0.02, cam_z - 150),
                                  (lx + 0.035, 0.02, near_z), (lx - 0.035, 0.02, near_z)],
                           cam_x, cam_z, COL_LINE)

        # --- пешеходные переходы ---
        for cz in self.crosswalks_z:
            self.draw_quad(surf, [(-3.3, 0.03, cz - 2.5), (3.3, 0.03, cz - 2.5),
                                  (3.3, 0.03, cz + 2.5), (-3.3, 0.03, cz + 2.5)],
                           cam_x, cam_z, shade((235, 240, 248), cz, pz))

        # --- дома (от дальних к ближним, чтобы ближние перекрывали дальние) ---
        for b in sorted(self.buildings, key=lambda item: item[1]):
            x, z, h, w, d, color, far = b
            self.draw_box(surf, x, 0, z, w, h, d, shade(color, z, pz), cam_x, cam_z)

        # --- ёлки (конус треугольником + белая верхушка) ---
        for x, z, s in self.trees:
            cx, cy, scale = project(x, 0, z, cam_x, cam_z)
            if scale < 0:
                continue
            th = 2.6 * s * scale
            tw = 1.1 * s * scale
            if th < 2:
                continue
            pygame.draw.polygon(surf, shade((47, 138, 82), z, pz),
                                [(int(cx), int(cy - th)), (int(cx - tw), int(cy)), (int(cx + tw), int(cy))])
            pygame.draw.polygon(surf, COL_SNOW,
                                [(int(cx), int(cy - th)), (int(cx - tw * 0.45), int(cy - th * 0.55)),
                                 (int(cx + tw * 0.45), int(cy - th * 0.55))])

        # --- препятствия ---
        for ob in self.obstacles:
            z = ob["z"]
            ox = -1.1 if (ob["kind"] == "wall" and ob["lane"] == 0) else (
                1.1 if ob["kind"] == "wall" else LANES[ob["lane"]])
            if ob["kind"] == "bug":
                self.draw_box(surf, ox, 0, z, 1.9, 0.85, 0.4, shade((235, 91, 91), z, pz), cam_x, cam_z)
            elif ob["kind"] == "rack":
                self.draw_box(surf, ox, 0, z, 1.7, 3.1, 0.9, shade((42, 53, 80), z, pz), cam_x, cam_z)
            else:
                self.draw_box(surf, ox, 0, z, 3.2, 2.6, 0.5, shade((142, 47, 63), z, pz), cam_x, cam_z)

        # --- макбуки (куб с экраном, покачивается на синусоиде) ---
        for mac in self.macs_list:
            z = mac["z"]
            y = (1.0 if mac["power"] else 0.85) + math.sin(mac["phase"]) * 0.12
            col = POWERS[mac["power"]][1] if mac["power"] else (154, 160, 166)
            self.draw_box(surf, mac["x"], y, z, 0.62, 0.45, 0.44, shade(col, z, pz), cam_x, cam_z)

        # --- арки с гирляндами (дуга из цветных кругов) ---
        bulb_colors = [(255, 91, 91), (255, 215, 107), (91, 255, 157), (103, 200, 249)]
        for i, az in enumerate(self.arches_z):
            for b in range(9):
                ang = (b / 8) * math.pi
                bx = math.cos(ang) * 4.4
                by = math.sin(ang) * 4.4
                sx, sy, scale = project(bx, by, az, cam_x, cam_z)
                if scale > 0:
                    pygame.draw.circle(surf, bulb_colors[b % 4], (int(sx), int(sy)),
                                       max(1, int(0.11 * scale)))

        # --- игрок (простой вайб-кодер из блоков) ---
        if self.state != "title":
            px = self.player_x
            py = self.player_y
            self.draw_box(surf, px - 0.14, py, 0 + pz, 0.2, 0.6, 0.22, (27, 36, 56), cam_x, cam_z)
            self.draw_box(surf, px + 0.14, py, 0 + pz, 0.2, 0.6, 0.22, (27, 36, 56), cam_x, cam_z)
            self.draw_box(surf, px, py + 0.6, 0 + pz, 0.62, 0.66, 0.36, (53, 84, 196), cam_x, cam_z)
            self.draw_box(surf, px, py + 1.26, 0 + pz, 0.42, 0.42, 0.4, (242, 207, 174), cam_x, cam_z)
            self.draw_box(surf, px, py + 1.68, 0 + pz, 0.46, 0.18, 0.44, (255, 77, 94), cam_x, cam_z)

        # --- интерфейс поверх сцены ---
        self.draw_hud(surf, now)

    def draw_hud(self, surf: pygame.Surface, now: float) -> None:
        """Рисует счёт, таймеры усилений, верхний баннер и экраны состояний."""
        font = pygame.font.SysFont("Menlo,Monaco,monospace", 18)
        small = pygame.font.SysFont("Menlo,Monaco,monospace", 14)
        title_font = pygame.font.SysFont("Menlo,Monaco,monospace", 42, bold=True)

        # Счёт в левом верхнем углу
        lines = [f"score = {self.score}", f"macbooks = {self.macs}", f"// best: {self.best}"]
        box = pygame.Rect(14, 14, 240, 88)
        pygame.draw.rect(surf, (8, 13, 28), box)
        pygame.draw.rect(surf, (35, 48, 82), box, 1)
        for i, text in enumerate(lines):
            color = (255, 215, 107) if i == 1 else COL_TEXT
            surf.blit(font.render(text, True, color), (24, 20 + i * 26))

        # Чипы активных усилений с таймерами под счётом
        chips = []
        if self.pow_speed > 0:
            chips.append(("разгон", self.pow_speed, POWERS["speed"][1]))
        if self.pow_magnet > 0:
            chips.append(("магнит", self.pow_magnet, POWERS["magnet"][1]))
        if self.pow_ghost > 0:
            chips.append(("призрак", self.pow_ghost, POWERS["ghost"][1]))
        if self.has_shield:
            chips.append(("щит", None, POWERS["shield"][1]))
        for i, (name, left, col) in enumerate(chips):
            label = f"{name} {left:.1f}с" if left is not None else name
            chip = small.render(label, True, col)
            rect = pygame.Rect(14, 110 + i * 28, chip.get_width() + 18, 24)
            pygame.draw.rect(surf, (8, 13, 28), rect)
            pygame.draw.rect(surf, col, rect, 1)
            surf.blit(chip, (23, 113 + i * 28))

        # Верхний центральный баннер при подборе усиления
        if now < self.banner_until:
            parts = self.banner_text.split("\n")
            w = max(font.size(parts[0])[0], small.size(parts[-1])[0]) + 44
            banner = pygame.Rect(0, 0, w, 64)
            banner.center = (WIDTH // 2, 52)
            pygame.draw.rect(surf, (7, 11, 24), banner)
            pygame.draw.rect(surf, self.banner_color, banner, 2)
            line1 = font.render(parts[0], True, self.banner_color)
            line2 = small.render(parts[-1], True, COL_TEXT)
            surf.blit(line1, (banner.centerx - line1.get_width() // 2, banner.y + 8))
            surf.blit(line2, (banner.centerx - line2.get_width() // 2, banner.y + 34))

        # Экраны состояний
        if self.state == "title":
            self.draw_center_panel(surf, title_font, font, small,
                                   "VIBE RUNNER (Python)",
                                   ["SPACE — начать забег",
                                    "A / D — смена полосы, SPACE — прыжок",
                                    "Цветные макбуки: разгон, щит, магнит, призрак"])
        elif self.state == "paused":
            self.draw_center_panel(surf, title_font, font, small,
                                   "ПАУЗА", ["ESC — продолжить", "R — начать заново"])
        elif self.state == "gameover":
            self.draw_center_panel(surf, title_font, font, small,
                                   f"GAME OVER — score {self.score}",
                                   [f"macbooks = {self.macs} · distance = {int(self.distance)}м",
                                    "SPACE / ENTER — заново · T — в меню"])
        elif self.state == "playing":
            # Подсказка управления внизу экрана
            hint = "A — влево   D — вправо   SPACE — прыжок   ESC — пауза"
            if now < self.intro_deadline:
                hint = "// " + hint
            img = small.render(hint, True, COL_MUTED)
            panel = pygame.Rect(0, 0, img.get_width() + 24, 34)
            panel.center = (WIDTH // 2, HEIGHT - 32)
            pygame.draw.rect(surf, (7, 11, 24), panel)
            pygame.draw.rect(surf, (44, 61, 99), panel, 1)
            surf.blit(img, (panel.centerx - img.get_width() // 2, panel.y + 9))

    def draw_center_panel(self, surf, title_font, font, small, title, rows):
        """Полупрозрачная тёмная панель по центру с заголовком и строками."""
        width = 560
        height = 110 + len(rows) * 32
        panel = pygame.Rect(0, 0, width, height)
        panel.center = (WIDTH // 2, HEIGHT // 2)
        overlay = pygame.Surface((WIDTH, HEIGHT), pygame.SRCALPHA)
        overlay.fill((5, 8, 18, 140))
        surf.blit(overlay, (0, 0))
        pygame.draw.rect(surf, (7, 11, 24), panel)
        pygame.draw.rect(surf, (44, 61, 99), panel, 2, border_radius=12)
        t = title_font.render(title, True, (103, 232, 249))
        surf.blit(t, (panel.centerx - t.get_width() // 2, panel.y + 24))
        for i, row in enumerate(rows):
            img = font.render(row, True, COL_TEXT)
            surf.blit(img, (panel.centerx - img.get_width() // 2, panel.y + 88 + i * 32))


# ===================== 6. ГЛАВНЫЙ ЦИКЛ =====================

def main() -> None:
    """Инициализирует pygame и крутит цикл: события -> шаг логики -> отрисовка."""
    pygame.init()
    screen = pygame.display.set_mode((WIDTH, HEIGHT))
    pygame.display.set_caption("Vibe Runner — Python")
    clock = pygame.time.Clock()
    game = Game()
    last_time = 0.0

    running = True
    while running:
        now = pygame.time.get_ticks() / 1000.0   # секунды с запуска pygame
        dt = min(0.05, now - last_time) if last_time else 1 / FPS
        last_time = now

        # --- обработка событий клавиатуры и закрытия окна ---
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                running = False
            elif event.type == pygame.KEYDOWN and not event.repeat:
                if event.key == pygame.K_ESCAPE:
                    if game.state == "playing":
                        game.state = "paused"
                    elif game.state == "paused":
                        game.state = "playing"
                elif event.key == pygame.K_r and game.state in ("paused", "gameover"):
                    game.start_run(now)
                elif event.key == pygame.K_t and game.state == "gameover":
                    game.state = "title"
                elif event.key in (pygame.K_SPACE, pygame.K_RETURN):
                    if game.state in ("title", "gameover"):
                        game.start_run(now)
                    elif game.state == "playing":
                        game.jump()
                elif game.state == "playing":
                    if event.key in (pygame.K_a, pygame.K_LEFT):
                        game.move_lane(-1)
                    elif event.key in (pygame.K_d, pygame.K_RIGHT):
                        game.move_lane(1)

        # --- логика (только когда игра не на паузе) ---
        if game.state == "playing":
            game.update_playing(dt, now)

        # --- кадр ---
        game.render(screen, now)
        pygame.display.flip()
        clock.tick(FPS)

    pygame.quit()
    sys.exit(0)


if __name__ == "__main__":
    main()
