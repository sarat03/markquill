use super::*;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{menu::MenuBuilder, tray::TrayIconBuilder};
use windows::{
    core::Interface,
    Win32::{
        Foundation::HWND,
        System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_APARTMENTTHREADED},
        UI::{
            Accessibility::{CUIAutomation, IUIAutomation, UIA_ListItemControlTypeId},
            Input::KeyboardAndMouse::{RegisterHotKey, UnregisterHotKey, MOD_NOREPEAT, VK_SPACE},
            Shell::{IShellFolderViewDual, IShellWindows, IWebBrowser2, ShellWindows},
            WindowsAndMessaging::*,
        },
    },
};

pub const LABEL: &str = "preview";
static ENABLED: AtomicBool = AtomicBool::new(true);
static TRAY: AtomicBool = AtomicBool::new(false);

pub fn keep_running() -> bool {
    TRAY.load(Ordering::Relaxed)
}

pub fn open_editor(app: &AppHandle) {
    let label = st(app).wins.keys().next_back().cloned();
    let window = label.and_then(|l| app.get_webview_window(&l)).unwrap_or_else(|| new_window(app, true));
    let _ = window.unminimize();
    let _ = window.set_focus();
}

pub fn settings(app: &AppHandle, msg: &Value) -> Value {
    let enabled = msg["preview"].as_bool().unwrap_or_else(|| ENABLED.load(Ordering::Relaxed));
    let tray = msg["tray"].as_bool().unwrap_or_else(keep_running);
    if let Some(icon) = app.tray_by_id("main") {
        if let Err(e) = icon.set_visible(tray) { return err(e.to_string()); }
    }
    TRAY.store(tray, Ordering::Relaxed);
    ENABLED.store(enabled, Ordering::Relaxed);
    let value = json!({"preview":enabled,"tray":tray});
    if msg["cmd"] == "previewSettings" && (msg["preview"].is_boolean() || msg["tray"].is_boolean()) {
        if let Ok(dir) = app.path().app_config_dir() {
            if let Err(e) = fs::create_dir_all(&dir).and_then(|_| fs::write(dir.join("preview.json"), value.to_string())) {
                return err(e.to_string());
            }
        }
    }
    value
}

pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    let menu = MenuBuilder::new(app).text("show-editor","Open MarkQuill").text("quit-editor","Quit MarkQuill").build()?;
    TrayIconBuilder::with_id("main")
        .icon(app.default_window_icon().unwrap().clone())
        .tooltip("MarkQuill")
        .menu(&menu)
        .on_menu_event(|app,event| match event.id.as_ref() {
            "show-editor" => open_editor(app),
            "quit-editor" => app.exit(0),
            _ => {}
        }).build(app)?;
    let prefs = app.path().app_config_dir().ok()
        .and_then(|dir| fs::read(dir.join("preview.json")).ok())
        .and_then(|bytes| serde_json::from_slice(&bytes).ok()).unwrap_or(Value::Null);
    settings(app, &prefs);
    let handle = app.clone();
    std::thread::spawn(move || unsafe { watch_explorer(handle) });
    Ok(())
}

// Only a focused file item qualifies. Search fields and inline rename must accept spaces.
unsafe fn selected(ui: &IUIAutomation, foreground: HWND) -> Option<PathBuf> {
    let mut class = [0u16; 64];
    let len = GetClassNameW(foreground, &mut class);
    if String::from_utf16_lossy(&class[..len as usize]) != "CabinetWClass" { return None; }
    let focus = ui.GetFocusedElement().ok()?;
    if focus.CurrentControlType().ok()? != UIA_ListItemControlTypeId { return None; }
    let name = focus.CurrentName().ok()?.to_string();
    let windows: IShellWindows = CoCreateInstance(&ShellWindows, None, CLSCTX_ALL).ok()?;
    let mut result = None;
    for index in 0..windows.Count().ok()? {
        let Ok(browser) = windows.Item(&index.into()).and_then(|item| item.cast::<IWebBrowser2>()) else { continue };
        if browser.HWND().ok()?.0 != foreground.0 as isize { continue; }
        let folder: IShellFolderViewDual = browser.Document().ok()?.cast().ok()?;
        let items = folder.SelectedItems().ok()?;
        if items.Count().ok()? != 1 { continue; }
        let item = items.Item(&0i32.into()).ok()?;
        let path = PathBuf::from(item.Path().ok()?.to_string());
        if name != item.Name().ok()?.to_string() && path.file_name()?.to_str()? != name { continue; }
        if !matches!(path.extension()?.to_str()?.to_ascii_lowercase().as_str(), "md"|"markdown"|"mdown"|"mkd"|"mkdn") { continue; }
        if result.as_ref().is_some_and(|other| other != &path) { return None; }
        result = Some(path);
    }
    result
}

// WM_HOTKEY gives this process the activation opportunity for the user's keypress.
// The COM objects and the hotkey both belong to this dedicated message thread.
unsafe fn watch_explorer(app: AppHandle) {
    if CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_err() { return; }
    let Ok(ui) = CoCreateInstance::<_, IUIAutomation>(&CUIAutomation, None, CLSCTX_ALL) else { return };
    let mut registered = false;
    let mut msg = MSG::default();
    SetTimer(None, 1, 100, None);
    while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
        if msg.message == WM_TIMER || msg.message == WM_HOTKEY {
            let foreground = GetForegroundWindow();
            let file = ENABLED.load(Ordering::Relaxed).then(|| selected(&ui, foreground)).flatten();
            if registered && (file.is_none() || msg.message == WM_HOTKEY) {
                let _ = UnregisterHotKey(None, 1);
                registered = false;
            }
            if let Some(path) = file {
                if msg.message == WM_HOTKEY {
                    if GetForegroundWindow() == foreground { show(&app, path); }
                } else if !registered {
                    registered = RegisterHotKey(None, 1, MOD_NOREPEAT, VK_SPACE.0 as u32).is_ok();
                }
            }
        } else {
            let _ = DispatchMessageW(&msg);
        }
    }
}

fn show(app: &AppHandle, path: PathBuf) {
    use std::io::Read;
    let Ok(file) = fs::File::open(&path) else { return };
    let mut text = String::new();
    if file.take(8_388_609).read_to_string(&mut text).is_err() || text.len() > 8_388_608 { return; }
    let args = json!([path.file_name().unwrap_or_default().to_string_lossy(),decode(&text).0,asset_url(path.parent().unwrap())]);
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.unminimize();
        let _ = w.set_focus();
        return;
    }
    let script = format!("window.QL_MODE=true;window.previewArgs={args};");
    let Ok(w) = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html".into()))
        .title(format!("{} — MarkQuill", args[0].as_str().unwrap_or_default()))
        .inner_size(920.,720.).center().focused(true).always_on_top(true)
        .initialization_script(script)
        .on_navigation(|url| matches!(url.host_str(),Some("tauri.localhost"|"localhost")))
        .build() else { return };
    let _ = w.set_focus();
    if let Ok(hwnd) = w.hwnd() {
        unsafe { let _ = SetForegroundWindow(HWND(hwnd.0)); }
    }
}
