import UIKit
import WebKit
import UserNotifications

/// המסך הראשי: מציג את האפליקציה מהשרת ומחבר אותה להתראות של האייפון.
final class WebViewController: UIViewController, WKNavigationDelegate, WKScriptMessageHandler, WKUIDelegate {
    private var webView: WKWebView?
    private var pendingHash: String?
    private var loaded = false
    private let teal = UIColor(red: 15 / 255, green: 118 / 255, blue: 110 / 255, alpha: 1)

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = teal
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if webView == nil {
            if Feed.server != nil { loadApp() } else { askServer(error: nil) }
        }
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    // ---------- כתובת השרת ----------
    private func askServer(error: String?) {
        let alert = UIAlertController(
            title: "העובדים בקשר",
            message: (error.map { $0 + "\n\n" } ?? "") + "הקלידו את כתובת השרת של האפליקציה. את הכתובת מקבלים ממנהל האפליקציה בבית החולים.",
            preferredStyle: .alert)
        alert.addTextField { field in
            field.placeholder = "https://staff.hospital.org"
            field.keyboardType = .URL
            field.autocapitalizationType = .none
            field.autocorrectionType = .no
            field.textAlignment = .left
        }
        alert.addAction(UIAlertAction(title: "המשך", style: .default) { [weak self] _ in
            guard let self = self else { return }
            guard let url = Feed.normalize(alert.textFields?.first?.text) else {
                self.askServer(error: "הכתובת לא תקינה")
                return
            }
            Feed.server = url
            self.loadApp()
        })
        present(alert, animated: true)
    }

    // ---------- האפליקציה ----------
    private func loadApp() {
        guard let server = Feed.server, let url = URL(string: server + "/") else { return askServer(error: nil) }
        webView?.removeFromSuperview()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        let controller = WKUserContentController()
        controller.add(WeakHandler(self), name: "hbNative")
        // מעבירים לאתר את הטוקן הקודם, כדי שהשרת יחליף אותו ולא יצבור מכשירים כפולים
        let token = (Feed.token ?? "").replacingOccurrences(of: "\"", with: "")
        controller.addUserScript(WKUserScript(source: "window.__hbFeedToken = \"\(token)\";",
                                              injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController = controller
        config.applicationNameForUserAgent = "HaOvdimApp/iOS"

        let web = WKWebView(frame: view.bounds, configuration: config)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.isOpaque = false
        web.backgroundColor = .systemGroupedBackground
        view.addSubview(web)
        webView = web
        loaded = false
        web.load(URLRequest(url: url))
    }

    func navigate(hash: String) {
        guard loaded, let web = webView else { pendingHash = hash; return }
        let quoted = (try? String(data: JSONSerialization.data(withJSONObject: [hash]), encoding: .utf8)) ?? "[\"\"]"
        web.evaluateJavaScript("window.hbNavigate && hbNavigate(\(quoted)[0])")
    }

    // רק דפים מהשרת נפתחים בתוך האפליקציה; קישורים אחרים נפתחים בספארי
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.cancel) }
        let serverURL = Feed.server.flatMap { URL(string: $0) }
        if url.scheme == "about" || (url.host?.lowercased() == serverURL?.host?.lowercased() && url.port == serverURL?.port) {
            decisionHandler(.allow)
        } else {
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loaded = true
        if let hash = pendingHash { pendingHash = nil; navigate(hash: hash) }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showOffline()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { showOffline() }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    private func showOffline() {
        let alert = UIAlertController(title: "אין חיבור לשרת",
                                      message: "בדקו את החיבור לאינטרנט ונסו שוב.\n\(Feed.server ?? "")",
                                      preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "נסו שוב", style: .default) { [weak self] _ in self?.loadApp() })
        alert.addAction(UIAlertAction(title: "שינוי כתובת השרת", style: .default) { [weak self] _ in
            Feed.clearServer()
            self?.askServer(error: nil)
        })
        if presentedViewController == nil { present(alert, animated: true) }
    }

    // ---------- הודעות מהאתר: window.webkit.messageHandlers.hbNative ----------
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        switch type {
        case "feed":
            guard let token = body["token"] as? String else { return }
            Feed.set(token: token, lastId: (body["lastId"] as? NSNumber)?.intValue ?? 0)
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in }
        case "clearFeed":
            Feed.clear()
        case "requestNotifications":
            UNUserNotificationCenter.current().getNotificationSettings { settings in
                DispatchQueue.main.async {
                    if settings.authorizationStatus == .notDetermined {
                        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in }
                    } else {
                        self.openSettings()
                    }
                }
            }
        case "openSettings":
            openSettings()
        case "changeServer":
            let alert = UIAlertController(title: "שינוי כתובת השרת", message: "תצטרכו להתחבר שוב אחרי שינוי הכתובת.", preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "שינוי", style: .destructive) { [weak self] _ in
                Feed.clearServer()
                self?.webView?.removeFromSuperview()
                self?.webView = nil
                self?.askServer(error: nil)
            })
            alert.addAction(UIAlertAction(title: "ביטול", style: .cancel))
            present(alert, animated: true)
        default:
            break
        }
    }

    private func openSettings() {
        if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
    }

    // תמיכה ב-alert/confirm של JavaScript, אם יופיעו
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "אישור", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "אישור", style: .default) { _ in completionHandler(true) })
        alert.addAction(UIAlertAction(title: "ביטול", style: .cancel) { _ in completionHandler(false) })
        present(alert, animated: true)
    }
}

/// מונע מעגל זיכרון בין WKUserContentController למסך
private final class WeakHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(c, didReceive: message)
    }
}
