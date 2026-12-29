import UIKit
import UserNotifications
import Capacitor

// The app's one window. iOS makes it from Main.storyboard, which Info.plist's
// UIApplicationSceneManifest names, and puts it in `window` before
// `willConnectTo` is called. Apps built with the iOS 27 SDK do not launch
// without a scene.
//
// Links are not forwarded to Capacitor: the app declares no URL scheme and no
// associated domain, and has no plugin that listens for one. If it gains one,
// pass `connectionOptions.urlContexts` and `scene(_:openURLContexts:)` to
// `ApplicationDelegateProxy.shared`; iOS no longer calls the app delegate's.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        // A reminder tapped while the app was closed arrives here. Capacitor
        // starts listening for taps when its view loads, which with a scene is
        // after launch, so the notification centre may never tell it. Load the
        // view, then hand the tap to the same router a later tap goes through;
        // it is kept until the JavaScript is listening. If iOS delivers it both
        // ways, the same receipt is opened twice, which changes nothing.
        guard let response = connectionOptions.notificationResponse,
              let root = window?.rootViewController as? CAPBridgeViewController else { return }
        root.loadViewIfNeeded()
        root.bridge?.notificationRouter.userNotificationCenter(.current(), didReceive: response, withCompletionHandler: {})
    }
}
