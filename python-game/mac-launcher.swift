// macOS-лаунчер для VibeRunner.app:
// находит Python с установленным pygame и запускает упакованный runner.py.
import AppKit
import Foundation

func runProcess(_ path: String, _ args: [String], wait: Bool = false) -> Int32 {
    let task = Process()
    task.executableURL = URL(fileURLWithPath: path)
    task.arguments = args
    if wait {
        try? task.run()
        task.waitUntilExit()
        return task.terminationStatus
    } else {
        try? task.run()
        return 0
    }
}

func hasPygame(_ python: String) -> Bool {
    let task = Process()
    task.executableURL = URL(fileURLWithPath: python)
    task.arguments = ["-c", "import pygame"]
    task.standardOutput = Pipe()
    task.standardError = Pipe()
    try? task.run()
    task.waitUntilExit()
    return task.terminationStatus == 0
}

let candidates = [
    "/Library/Developer/CommandLineTools/usr/bin/python3",
    "/opt/homebrew/bin/python3",
    "/usr/local/bin/python3",
    "/usr/bin/python3",
].filter { FileManager.default.isExecutableFile(atPath: $0) }

var python = candidates.first(where: hasPygame)
if python == nil, let first = candidates.first {
    // Пытаемся поставить pygame в пользовательскую папку при первом запуске
    _ = runProcess(first, ["-m", "pip", "install", "--user", "pygame"], wait: true)
    python = hasPygame(first) ? first : nil
}

guard let py = python, let script = Bundle.main.url(forResource: "runner", withExtension: "py") else {
    let alert = NSAlert()
    alert.messageText = "Vibe Runner: не найден Python с pygame"
    alert.informativeText = "Установите Python 3 и выполните: pip3 install pygame"
    alert.runModal()
    exit(1)
}

NSApp.setActivationPolicy(.regular)
NSApp.activate(ignoringOtherApps: true)

let task = Process()
task.executableURL = URL(fileURLWithPath: py)
task.arguments = ["-u", script.path]
task.environment = ProcessInfo.processInfo.environment
task.terminationHandler = { proc in
    DispatchQueue.main.async {
        if proc.terminationStatus != 0 {
            let alert = NSAlert()
            alert.messageText = "Vibe Runner завершился с ошибкой"
            alert.informativeText = "Код выхода: \(proc.terminationStatus). Проверьте Python и pygame."
            alert.runModal()
        }
        NSApp.terminate(nil)
    }
}
try? task.run()
NSApp.run()
