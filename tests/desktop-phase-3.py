import json
import os
from pathlib import Path
import subprocess
import tempfile


source = Path("src-tauri/src/main.rs")
config = Path("src-tauri/tauri.conf.json")
original_source = source.read_bytes()
original_config = config.read_bytes()
app_source = original_source.decode("utf-8")
queue = 'for args in queued { let _ = w.eval(&format!("load(...{args})")); }'
commands = 'match s("cmd").as_str() {'
assert app_source.count(queue) == app_source.count(commands) == 1
instrumented = app_source.replace(queue, queue + '''
            w.eval(include_str!("../../tests/desktop-phase-3.js")).unwrap();
''').replace(commands, commands + '''
        "desktopTest" => {
            println!("{}", s("step"));
            #[cfg(windows)]
            if s("step") == "open-preview" {
                preview::show(app, PathBuf::from(s("path")));
            }
            #[cfg(windows)]
            if s("step") == "check-preview" {
                if let Some(window) = app.get_webview_window("preview") {
                    window.eval("if(document.querySelector('#doc h1') && window.QL_MODE && getComputedStyle(document.querySelector('#bar')).display==='none') document.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true}));").unwrap();
                    return json!(true);
                }
                return json!(false);
            }
            if let Some(code) = msg["code"].as_i64() { std::process::exit(code as i32); }
        }
''')
try:
    settings = json.loads(original_config)
    settings["identifier"] += ".phase3test"
    config.write_text(json.dumps(settings), encoding="utf-8")
    source.write_text(instrumented, encoding="utf-8")
    preview = Path("src-tauri/src/preview.rs")
    original_preview = preview.read_bytes()
    preview.write_bytes(original_preview.replace(b"fn show(app:", b"pub fn show(app:"))
    subprocess.run(["cargo", "build", "--locked", "--manifest-path", "src-tauri/Cargo.toml"], check=True)
finally:
    source.write_bytes(original_source)
    preview.write_bytes(original_preview)
    config.write_bytes(original_config)

binary = Path("src-tauri/target/debug/markquill" + (".exe" if os.name == "nt" else "")).resolve()
with tempfile.TemporaryDirectory() as folder:
    document = Path(folder) / "Phase 3.md"
    document.write_text("# Phase 3\n\nchoose this\n\n- [ ] Task\n", encoding="utf-8")
    subprocess.run([str(binary), str(document)], timeout=120, check=True)
    saved = document.read_text(encoding="utf-8")
    assert "## Native preview heading" in saved and "![cover](" in saved, saved
    assert list((Path(folder) / "assets").glob("cover*.svg")), "Image was not copied to disk"
    print("PASS Native save and attachment verified on disk", flush=True)
