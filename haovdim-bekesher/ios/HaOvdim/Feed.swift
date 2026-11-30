import Foundation
import BackgroundTasks
import UserNotifications

/// משיכת התראות מהשרת ברקע והצגתן כהתראות בטלפון.
/// iOS מחליט בעצמו מתי להריץ בדיקת רקע (בדרך כלל כל 15 דקות ומעלה, לפי השימוש באפליקציה).
enum Feed {
    static let taskId = "com.haovdim.bekesher.refresh"
    private static let defaults = UserDefaults.standard

    static var server: String? {
        get {
            if let s = defaults.string(forKey: "server"), !s.isEmpty { return s }
            if defaults.bool(forKey: "ignoreDefault") { return nil }
            return normalize(Bundle.main.object(forInfoDictionaryKey: "HBDefaultServer") as? String)
        }
        set { defaults.set(newValue, forKey: "server") }
    }
    static var token: String? {
        get { defaults.string(forKey: "token") }
        set { defaults.set(newValue, forKey: "token") }
    }
    static var lastId: Int {
        get { defaults.integer(forKey: "lastId") }
        set { defaults.set(newValue, forKey: "lastId") }
    }

    static func set(token: String, lastId: Int) {
        self.token = token
        self.lastId = lastId
        scheduleBackgroundTask()
    }

    static func clear() {
        defaults.removeObject(forKey: "token")
        defaults.removeObject(forKey: "lastId")
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: taskId)
    }

    static func clearServer() {
        defaults.removeObject(forKey: "server")
        defaults.set(true, forKey: "ignoreDefault")
        clear()
    }

    /// "hospital.org" -> "https://hospital.org", בלי "/" בסוף
    static func normalize(_ raw: String?) -> String? {
        guard var s = raw?.trimmingCharacters(in: .whitespacesAndNewlines), !s.isEmpty else { return nil }
        if !s.lowercased().hasPrefix("http://") && !s.lowercased().hasPrefix("https://") { s = "https://" + s }
        while s.hasSuffix("/") { s.removeLast() }
        guard let url = URL(string: s), let host = url.host, !host.isEmpty else { return nil }
        return s
    }

    static func registerBackgroundTask() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: taskId, using: nil) { task in
            scheduleBackgroundTask()
            let work = Task {
                await poll()
                task.setTaskCompleted(success: true)
            }
            task.expirationHandler = { work.cancel() }
        }
    }

    static func scheduleBackgroundTask() {
        guard token != nil else { return }
        let request = BGAppRefreshTaskRequest(identifier: taskId)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        try? BGTaskScheduler.shared.submit(request)
    }

    static func poll() async {
        guard let server = server, let token = token,
              var comps = URLComponents(string: server + "/api/native/feed") else { return }
        comps.queryItems = [URLQueryItem(name: "after", value: String(lastId))]
        guard let url = comps.url else { return }
        var request = URLRequest(url: url, timeoutInterval: 20)
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        guard let result = try? await URLSession.shared.data(for: request),
              let http = result.1 as? HTTPURLResponse else { return }
        let data = result.0
        if http.statusCode == 401 { clear(); return }
        guard http.statusCode == 200,
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
        let items = json["items"] as? [[String: Any]] ?? []
        for item in items { show(item) }
        if let last = json["lastId"] as? Int { lastId = last }
    }

    private static func show(_ item: [String: Any]) {
        let content = UNMutableNotificationContent()
        content.title = item["title"] as? String ?? "העובדים בקשר"
        content.body = item["body"] as? String ?? ""
        content.sound = .default
        let url = item["url"] as? String ?? "/"
        let hash = url.components(separatedBy: "#").dropFirst().first ?? ""
        content.userInfo = ["hash": hash]
        let id = item["tag"] as? String ?? UUID().uuidString
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: nil))
    }
}
