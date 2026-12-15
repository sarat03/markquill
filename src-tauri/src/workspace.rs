use super::*;
use std::io::{self, BufRead};

static BOOKMARKS: Mutex<()> = Mutex::new(());

fn invalid() -> io::Error {
    io::Error::other("Choose a Markdown document or folder inside the workspace.")
}

fn document(path: &Path) -> bool {
    path.extension().is_some_and(|ext| {
        ["md", "markdown", "mdown", "txt"]
            .iter()
            .any(|suffix| ext.eq_ignore_ascii_case(suffix))
    })
}

fn checked(root: &Path, relative: &str) -> io::Result<PathBuf> {
    if relative.is_empty() || relative.split('/').any(|part| !valid_name(part)) {
        return Err(invalid());
    }
    let mut path = root.to_owned();
    for part in relative.split('/') {
        path.push(part);
        if fs::symlink_metadata(&path).is_ok_and(|meta| meta.is_symlink()) {
            return Err(invalid());
        }
    }
    if !canon(path.parent().ok_or_else(invalid)?).starts_with(root)
        || (path.exists() && !canon(&path).starts_with(root))
    {
        return Err(invalid());
    }
    Ok(path)
}

fn scan(root: &Path, respect: bool, query: &str) -> Value {
    let mut rows = Vec::new();
    let mut skipped = 0;
    let needle = query.to_lowercase();
    let walker = ignore::WalkBuilder::new(root)
        .standard_filters(false)
        .hidden(true)
        .git_ignore(respect)
        .require_git(false)
        .filter_entry(|e| {
            !matches!(
                e.file_name().to_str(),
                Some("node_modules" | "target" | ".git")
            )
        })
        .build();
    for entry in walker {
        let Ok(entry) = entry else {
            skipped += 1;
            continue;
        };
        if entry.depth() == 0 {
            continue;
        }
        let Some(kind) = entry.file_type() else {
            continue;
        };
        let path = entry.path();
        let Ok(rel) = path.strip_prefix(root) else {
            continue;
        };
        let Some(rel) = rel.to_str() else {
            skipped += 1;
            continue;
        };
        let name = rel.replace(std::path::MAIN_SEPARATOR, "/");
        if kind.is_dir() {
            if needle.is_empty() {
                rows.push(json!({"name":name,"dir":true}));
            }
            continue;
        }
        if !kind.is_file() || !document(path) {
            continue;
        }
        if needle.is_empty() {
            rows.push(json!({"name":name,"path":path}));
        } else {
            let Ok(file) = fs::File::open(path) else {
                skipped += 1;
                continue;
            };
            for (i, line) in io::BufReader::new(file).lines().enumerate() {
                let Ok(line) = line else {
                    skipped += 1;
                    break;
                };
                if line.to_lowercase().contains(&needle) {
                    rows.push(json!({"name":name,"path":path,"line":i+1,"text":line.trim().chars().take(180).collect::<String>()}));
                    if rows.len() == 200 {
                        return json!({"rows":rows,"limited":true,"skipped":skipped});
                    }
                }
            }
        }
    }
    json!({"rows":rows,"skipped":skipped})
}

fn persist(file: &Path, data: &Value) -> io::Result<()> {
    let temp = file.with_extension("tmp");
    fs::write(&temp, data.to_string())?;
    fs::rename(temp, file)
}

fn update_paths(data: &mut Value, src: &Path, dst: Option<&Path>) {
    for key in ["recent", "pins"] {
        if let Some(paths) = data[key].as_array_mut() {
            paths.retain_mut(|value| {
                let Some(path) = value.as_str() else {
                    return false;
                };
                let Ok(relative) = Path::new(path).strip_prefix(src) else {
                    return true;
                };
                let Some(dst) = dst else { return false };
                *value = if relative.as_os_str().is_empty() {
                    json!(dst)
                } else {
                    json!(dst.join(relative))
                };
                true
            });
        }
    }
}

pub fn command(w: &WebviewWindow, msg: &Value) -> io::Result<Value> {
    let app = w.app_handle();
    let field = |key: &str| msg[key].as_str().unwrap_or_default();
    let action = field("action");
    let picked = if action == "pick" {
        let Some(dir) = w.dialog().file().set_parent(w).blocking_pick_folder() else {
            return Ok(Value::Null);
        };
        Some(canon(&dir.into_path().map_err(io::Error::other)?))
    } else {
        None
    };
    let lock = BOOKMARKS.lock().unwrap();
    let dir = app.path().app_config_dir().map_err(io::Error::other)?;
    let file = dir.join("bookmarks.json");
    let mut data: Value = match fs::read(&file) {
        Ok(bytes) => serde_json::from_slice(&bytes)?,
        Err(e) if e.kind() == io::ErrorKind::NotFound => json!({"recent":[],"pins":[]}),
        Err(e) => return Err(e),
    };
    let root = picked.unwrap_or_else(|| PathBuf::from(field("root")));
    let path = field("path");
    let key = match action {
        "list" => return Ok(data),
        "pin" if known(app, path) => "pins",
        "unpin" => "pins",
        "pinned"
            if data["pins"]
                .as_array()
                .is_some_and(|v| v.contains(&json!(path))) =>
        {
            drop(lock);
            open_file(w, Path::new(path));
            return Ok(Value::Null);
        }
        "pick" => "recent",
        _ => {
            if !data["recent"]
                .as_array()
                .is_some_and(|v| v.contains(&json!(root)))
                || !root.is_dir()
                || canon(&root) != root
            {
                return Err(io::Error::other(
                    "Folder unavailable. Open the folder again.",
                ));
            }
            "recent"
        }
    };
    if matches!(action, "pick" | "recent" | "pin" | "unpin") {
        let list = data[key].as_array_mut().ok_or_else(invalid)?;
        let item = if key == "pins" {
            json!(path)
        } else {
            json!(root)
        };
        list.retain(|v| v != &item);
        if action != "unpin" {
            list.insert(0, item);
        }
        if key == "recent" {
            list.truncate(12);
        }
        fs::create_dir_all(dir)?;
        persist(&file, &data)?;
        return Ok(data);
    }
    if action == "scan" {
        drop(lock);
        return Ok(scan(
            &root,
            msg["respect"].as_bool().unwrap_or(true),
            field("query"),
        ));
    }
    let src = checked(&root, field("name"))?;
    if !(src.is_dir() || document(&src) || action == "mkdir") {
        return Err(invalid());
    }
    match action {
        "open" if src.is_file() => {
            drop(lock);
            open_file(w, &src);
        }
        "create" => {
            drop(lock);
            fs::File::create_new(&src)?;
            open_file(w, &src);
        }
        "mkdir" => fs::create_dir(&src)?,
        "move" | "trash" => {
            if st(app)
                .wins
                .values()
                .any(|win| win.paths.iter().any(|p| Path::new(p).starts_with(&src)))
            {
                return Err(io::Error::other(
                    "Close open documents in this location first.",
                ));
            }
            if action == "trash" {
                trash::delete(&src).map_err(io::Error::other)?;
                update_paths(&mut data, &src, None);
            } else {
                let dst = checked(&root, field("to"))?;
                if dst.try_exists()? {
                    return Err(io::Error::other("That destination already exists."));
                }
                if src.is_file() && !document(&dst) {
                    return Err(invalid());
                }
                fs::rename(&src, &dst)?;
                update_paths(&mut data, &src, Some(&dst));
            }
            persist(&file, &data)?;
            return Ok(data);
        }
        _ => return Err(invalid()),
    }
    Ok(Value::Null)
}

#[test]
fn moved_folders_keep_pins_and_trash_removes_only_descendants() {
    let mut data = json!({"recent":["docs"],"pins":["docs/a.md","docs2/b.md"]});
    update_paths(&mut data, Path::new("docs"), Some(Path::new("new")));
    assert_eq!(data["pins"][0], json!(Path::new("new").join("a.md")));
    update_paths(&mut data, Path::new("new"), None);
    assert_eq!(data, json!({"recent":[],"pins":["docs2/b.md"]}));
}

#[test]
fn workspace_scope_and_search() {
    let root = std::env::temp_dir().join(format!("markquill-folder-{}", std::process::id()));
    fs::create_dir_all(root.join("notes")).unwrap();
    let root = canon(&root);
    for name in [
        "../escape.md",
        "/abs.md",
        "C:/notes.md",
        "a\\b.md",
        "x/../a.md",
    ] {
        assert!(checked(&root, name).is_err());
    }
    fs::write(checked(&root, "notes/α.md").unwrap(), "one\nNeedle").unwrap();
    fs::write(root.join(".gitignore"), "skip.md\n").unwrap();
    fs::write(root.join("skip.md"), "needle").unwrap();
    fs::write(root.join("other.png"), "needle").unwrap();
    let hits = scan(&root, true, "NEEDLE");
    assert_eq!(hits["rows"].as_array().unwrap().len(), 1);
    assert_eq!(hits["rows"][0]["line"], 2);
    assert_eq!(
        scan(&root, false, "needle")["rows"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
    fs::remove_dir_all(root).unwrap();
}
