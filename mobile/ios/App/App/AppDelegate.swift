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
        return true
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
