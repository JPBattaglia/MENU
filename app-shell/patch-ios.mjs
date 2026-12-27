// Adds to the iOS project that `npx cap add ios` generates on every build:
//  - the two AppDelegate callbacks Capacitor's push plugin listens for (Capacitor docs, Push Notifications, iOS setup);
//  - MMAppIcon (Dec 26, 2026, owner: "It should not require any user to force update"): a small plugin the screens use
//    to switch to an alternate app icon built into the app (AppIcon-<holiday>, see the workflow) by date. It lives in
//    AppDelegate.swift so no file has to be added to the Xcode project, and Main.storyboard's view controller becomes
//    MMBridgeViewController, which registers it.
// Safe to run twice. Usage (from app-shell/): node patch-ios.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";


const CALLBACKS = `
    // Native push (added by app-shell/patch-ios.mjs): hand Apple's device token to Capacitor's push plugin.
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }
`;

const APP_ICON = `
// App icon switch (added by app-shell/patch-ios.mjs). get: the icon showing and the alternates built in;
// set { name }: an alternate's name (AppIcon-<holiday>), or no name for the main icon. iOS only allows it while the
// app is on screen and shows its own short note after each change.
@objc(MMAppIconPlugin)
public class MMAppIconPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MMAppIconPlugin"
    public let jsName = "MMAppIcon"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)
    ]

    private func alternates() -> [String] {
        let icons = Bundle.main.object(forInfoDictionaryKey: "CFBundleIcons") as? [String: Any]
        let alternate = icons?["CFBundleAlternateIcons"] as? [String: Any]
        return Array((alternate ?? [:]).keys).sorted()
    }

    @objc func get(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve([
                "supported": UIApplication.shared.supportsAlternateIcons,
                "name": UIApplication.shared.alternateIconName ?? "",
                "available": self.alternates()
            ])
        }
    }

    @objc func set(_ call: CAPPluginCall) {
        let wanted = call.getString("name") ?? ""
        let name: String? = wanted.isEmpty ? nil : wanted
        DispatchQueue.main.async {
            guard UIApplication.shared.supportsAlternateIcons else { call.resolve(["changed": false]); return }
            if let name = name, !self.alternates().contains(name) { call.reject("No such icon"); return }
            if UIApplication.shared.alternateIconName == name { call.resolve(["changed": false]); return }
            UIApplication.shared.setAlternateIconName(name) { error in
                if let error = error { call.reject(error.localizedDescription) } else { call.resolve(["changed": true]) }
            }
        }
    }
}

class MMBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(MMAppIconPlugin())
    }
}
`;

function patch(text) {
  let out = text;
  if (!out.includes("capacitorDidRegisterForRemoteNotifications")) {
    const classAt = out.search(/class\s+AppDelegate\b/);
    if (classAt < 0) throw new Error("AppDelegate class not found");
    const end = out.lastIndexOf("}");
    if (end < classAt) throw new Error("AppDelegate closing brace not found");
    out = `${out.slice(0, end).replace(/\s*$/, "\n")}${CALLBACKS}}\n`;
  }
  if (!out.includes("MMAppIconPlugin")) {
    if (!/^import Capacitor$/m.test(out)) throw new Error("AppDelegate does not import Capacitor");
    out = `${out.replace(/\s*$/, "\n")}${APP_ICON}`;
  }
  return out;
}

// Main.storyboard: the app's one view controller becomes MMBridgeViewController (from this app's own module).
function patchStoryboard(text) {
  if (text.includes('customClass="MMBridgeViewController"')) return text;
  const from = 'customClass="CAPBridgeViewController" customModule="Capacitor"';
  if (!text.includes(from)) throw new Error("Main.storyboard: Capacitor's view controller not found");
  return text.replace(from, 'customClass="MMBridgeViewController" customModule="App" customModuleProvider="target"');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "ios", "App", "App", "AppDelegate.swift");
  const source = readFileSync(file, "utf8");
  const out = patch(source);
  if (out !== source) writeFileSync(file, out);
  console.log(out === source ? "AppDelegate already patched" : "AppDelegate: push callbacks and app icon switch added");
  const board = join(dirname(file), "Base.lproj", "Main.storyboard");
  const before = readFileSync(board, "utf8");
  const after = patchStoryboard(before);
  if (after !== before) writeFileSync(board, after);
  console.log("Main.storyboard: MMBridgeViewController");
}

export { patch, patchStoryboard };
