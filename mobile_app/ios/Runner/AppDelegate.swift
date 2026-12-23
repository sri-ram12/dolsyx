import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)

    if let registrar = engineBridge.pluginRegistry.registrar(forPlugin: "AppIconPlugin") {
      let channel = FlutterMethodChannel(name: "com.dolsyx/app_icon", binaryMessenger: registrar.messenger())
      let iconMap: [String: String?] = [
        "original": nil,
        "neon": "AppIconNeon",
        "midnight": "AppIconMidnight",
        "minimal": "AppIconMinimal",
        "gradient": "AppIconGradient",
        "premium": "AppIconPremium",
        "glass": "AppIconGlass",
        "amoled": "AppIconAmoled"
      ]

      channel.setMethodCallHandler { call, result in
        switch call.method {
        case "isSupported":
          if #available(iOS 10.3, *) {
            result(UIApplication.shared.supportsAlternateIcons)
          } else {
            result(false)
          }
        case "getCurrentIcon":
          if #available(iOS 10.3, *) {
            let currentName = UIApplication.shared.alternateIconName
            let matched = iconMap.first { $0.value == currentName }?.key ?? "original"
            result(matched)
          } else {
            result("original")
          }
        case "setAppIcon":
          guard #available(iOS 10.3, *), UIApplication.shared.supportsAlternateIcons else {
            result(["success": false, "message": "Alternate icons are not supported on this iOS device."])
            return
          }
          let args = call.arguments as? [String: Any]
          let iconId = args?["iconId"] as? String ?? "original"
          let targetName = iconMap[iconId] ?? nil
          DispatchQueue.main.async {
            UIApplication.shared.setAlternateIconName(targetName) { error in
              if let error = error {
                result(["success": false, "message": error.localizedDescription])
              } else {
                result(["success": true, "iconId": iconId])
              }
            }
          }
        default:
          result(FlutterMethodNotImplemented)
        }
      }
    }
  }
}
