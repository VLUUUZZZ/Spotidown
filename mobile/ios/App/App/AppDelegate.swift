import UIKit
import Capacitor
import WebKit
import AVFoundation

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // La música sigue con la pantalla apagada o en otra app (con UIBackgroundModes → audio en Info.plist)
        // y suena aunque el iPhone esté en silencio, como cualquier reproductor
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
        try? AVAudioSession.sharedInstance().setActive(true)
        // Abierta desde un acceso del ícono (dejarlo presionado): se maneja como enlace
        if let item = launchOptions?[.shortcutItem] as? UIApplicationShortcutItem {
            openShortcut(item, application)
            return false
        }
        return true
    }

    /// Accesos del ícono (DJ Nat, manos libres…) → spotidownapp://<acción>, igual que desde Atajos o Siri
    func application(_ application: UIApplication, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        completionHandler(openShortcut(shortcutItem, application))
    }
    @discardableResult
    private func openShortcut(_ item: UIApplicationShortcutItem, _ app: UIApplication) -> Bool {
        guard let url = URL(string: "spotidownapp://" + item.type) else { return false }
        return ApplicationDelegateProxy.shared.application(app, open: url, options: [:])
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }
}

/// La vista de Capacitor de la app, con el plugin de BotGuard (Main.storyboard la usa)
class SpotidownViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(BotGuardPlugin())
        bridge?.registerPluginInstance(NativeLogPlugin())
    }

    override open func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let config = super.webViewConfiguration(for: instanceConfiguration)
        config.setURLSchemeHandler(NetProxy(), forURLScheme: "spotidown")
        // la música empieza sola al tocar una canción (sin esperar otro toque)
        config.mediaTypesRequiringUserActionForPlayback = []
        enableWebFeature("MediaSessionEnabled", in: config.preferences)
        return config
    }

    /// Prende una función de WebKit que viene apagada en las apps. MediaSession: con ella la pantalla
    /// de bloqueo pone anterior/siguiente canción (sin ella sólo salen los botones de ±10 segundos)
    private func enableWebFeature(_ key: String, in prefs: WKPreferences) {
        let list = NSSelectorFromString("_features"), set = NSSelectorFromString("_setEnabled:forFeature:")
        guard let cls = WKPreferences.self as AnyObject as? NSObject, cls.responds(to: list),
              prefs.responds(to: set),
              let feats = cls.perform(list)?.takeUnretainedValue() as? [NSObject],
              let feat = feats.first(where: { ($0.value(forKey: "key") as? String) == key }),
              let m = class_getInstanceMethod(WKPreferences.self, set) else { return }
        typealias SetFn = @convention(c) (AnyObject, Selector, Bool, AnyObject) -> Void
        unsafeBitCast(method_getImplementation(m), to: SetFn.self)(prefs, set, true, feat)
    }
}

/// Las canciones de internet pasan por aquí: spotidown://net?u=<dirección de googlevideo>.
/// Si el reproductor fuera directo a googlevideo (otro dominio), el motor de audio de la app (mezclas,
/// voz de Nat encima, espectro) la recibiría en silencio por seguridad del navegador. Así llega como
/// de la app (con permiso CORS), igual que en la compu (spotidown:) y en Android (/_net_).
/// Pasa tal cual los pedazos (Range) que pide el reproductor, para adelantar sin bajar todo.
final class NetProxy: NSObject, WKURLSchemeHandler, URLSessionDataDelegate {
    private static let userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    private lazy var session = URLSession(configuration: .default, delegate: self, delegateQueue: nil)
    // Sólo se tocan en el hilo principal (ahí llegan start y stop de WebKit)
    private var byTask: [Int: WKURLSchemeTask] = [:]
    private var byScheme: [ObjectIdentifier: URLSessionDataTask] = [:]

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url,
              let target = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "u" })?.value,
              let remote = URL(string: target) else {
            urlSchemeTask.didFailWithError(URLError(.badURL))
            return
        }
        if urlSchemeTask.request.httpMethod == "OPTIONS" {
            let ok = HTTPURLResponse(url: url, statusCode: 204, httpVersion: "HTTP/1.1", headerFields: [
                "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Range", "Access-Control-Allow-Methods": "GET, HEAD"])!
            urlSchemeTask.didReceive(ok)
            urlSchemeTask.didFinish()
            return
        }
        var req = URLRequest(url: remote)
        req.httpMethod = urlSchemeTask.request.httpMethod ?? "GET"
        if let range = urlSchemeTask.request.value(forHTTPHeaderField: "Range") {
            req.setValue(range, forHTTPHeaderField: "Range")
        }
        req.setValue(NetProxy.userAgent, forHTTPHeaderField: "User-Agent")
        let task = session.dataTask(with: req)
        byTask[task.taskIdentifier] = urlSchemeTask
        byScheme[ObjectIdentifier(urlSchemeTask)] = task
        task.resume()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        if let task = byScheme.removeValue(forKey: ObjectIdentifier(urlSchemeTask)) {
            byTask.removeValue(forKey: task.taskIdentifier)
            task.cancel()
        }
    }

    // Lo de URLSession llega en otro hilo: se pasa al principal y sólo si WebKit no la canceló
    private func onMain(_ task: URLSessionTask, _ work: @escaping (WKURLSchemeTask) -> Void) {
        DispatchQueue.main.async {
            if let schemeTask = self.byTask[task.taskIdentifier] { work(schemeTask) }
        }
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        guard let http = response as? HTTPURLResponse else { completionHandler(.cancel); return }
        var headers = ["Access-Control-Allow-Origin": "*", "Accept-Ranges": "bytes", "Cache-Control": "no-cache"]
        for key in ["Content-Type", "Content-Length", "Content-Range"] {
            if let value = http.value(forHTTPHeaderField: key) { headers[key] = value }
        }
        let status = http.statusCode
        onMain(dataTask) { schemeTask in
            if let url = schemeTask.request.url,
               let out = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers) {
                schemeTask.didReceive(out)
            }
        }
        completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        onMain(dataTask) { $0.didReceive(data) }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        onMain(task) { schemeTask in
            self.byTask.removeValue(forKey: task.taskIdentifier)
            self.byScheme.removeValue(forKey: ObjectIdentifier(schemeTask))
            if let error = error { schemeTask.didFailWithError(error) } else { schemeTask.didFinish() }
        }
    }
}

/// Los mensajes de la app (console.log/error) al registro del iPhone, para leerlos desde la compu con
/// idevicesyslog (los de Capacitor no llegan ahí)
@objc(NativeLogPlugin)
public class NativeLogPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeLogPlugin"
    public let jsName = "NativeLog"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "log", returnType: CAPPluginReturnPromise),
    ]

    @objc func log(_ call: CAPPluginCall) {
        NSLog("[Spotidown] %@", call.getString("text") ?? "")
        call.resolve()
    }
}

/// PO token de YouTube (mobile/src/ios/potoken-web.js): BotGuard sólo da un token válido si cree que
/// está en youtube.com, y la app vive en capacitor://localhost. Aquí hay una vista web escondida con
/// una página vacía cuya dirección base es https://www.youtube.com; ahí se carga bg-driver.js y la app
/// le manda código con run({ code }) → { value }. Las peticiones a YouTube las hace la app, no esta vista.
@objc(BotGuardPlugin)
public class BotGuardPlugin: CAPPlugin, CAPBridgedPlugin, WKNavigationDelegate {
    public let identifier = "BotGuardPlugin"
    public let jsName = "BotGuard"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "run", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reset", returnType: CAPPluginReturnPromise),
    ]

    private var web: WKWebView?
    private var loaded = false
    private var waiting: [(WKWebView?) -> Void] = []

    // La vista lista (cargada); se crea la primera vez
    private func ready(_ done: @escaping (WKWebView?) -> Void) {
        DispatchQueue.main.async {
            if let w = self.web, self.loaded { done(w); return }
            self.waiting.append(done)
            if self.web != nil { return }
            guard let url = Bundle.main.url(forResource: "bg-driver", withExtension: "js", subdirectory: "public"),
                  let driver = try? String(contentsOf: url, encoding: .utf8) else { self.finish(nil); return }
            let w = WKWebView(frame: CGRect(x: 0, y: 0, width: 1, height: 1), configuration: WKWebViewConfiguration())
            w.isHidden = true
            w.navigationDelegate = self
            // dentro de la pantalla (escondida): fuera de ella iOS frena sus relojes
            self.bridge?.viewController?.view.addSubview(w)
            self.web = w
            self.loaded = false
            w.loadHTMLString("<!doctype html><html><head><meta charset=\"utf-8\"></head><body><script>\(driver)</script></body></html>",
                             baseURL: URL(string: "https://www.youtube.com/"))
        }
    }

    private func finish(_ w: WKWebView?) {
        let list = waiting
        waiting = []
        list.forEach { $0(w) }
    }

    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loaded = true
        finish(webView)
    }

    public func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        web?.removeFromSuperview()
        web = nil
        finish(nil)
    }

    @objc func run(_ call: CAPPluginCall) {
        let code = call.getString("code") ?? ""
        ready { web in
            guard let web = web else { call.reject("BotGuard: no cargó la vista"); return }
            guard #available(iOS 14.0, *) else { call.reject("BotGuard: necesita iOS 14 o más nuevo"); return }
            web.callAsyncJavaScript(code, arguments: [:], in: nil, in: .page) { result in
                switch result {
                case .success(let value): call.resolve(["value": value])
                case .failure(let error): call.reject("BotGuard: " + error.localizedDescription)
                }
            }
        }
    }

    // Vista nueva (BotGuard deja cosas en su "window")
    @objc func reset(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.web?.removeFromSuperview()
            self.web = nil
            self.loaded = false
            call.resolve()
        }
    }
}
