use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;

fn documents_root() -> Result<PathBuf, String> {
    let documents = dirs::document_dir().ok_or("this system has no Documents folder")?;
    let root = documents.join("Imbalanced");
    fs::create_dir_all(&root).map_err(|err| err.to_string())?;
    Ok(root)
}

fn safe_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|ch| if ch == '/' || ch == '\\' || ch == '\0' { '_' } else { ch })
        .collect();
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        "imbalanced.bin".to_string()
    } else {
        trimmed.to_string()
    }
}

#[tauri::command]
fn write_export(name: String, bytes: Vec<u8>, append: bool) -> Result<String, String> {
    let file = documents_root()?.join(safe_name(&name));
    let mut options = OpenOptions::new();
    if append {
        options.append(true).create(true);
    } else {
        options.write(true).create(true).truncate(true);
    }
    let mut handle = options.open(&file).map_err(|err| err.to_string())?;
    handle.write_all(&bytes).map_err(|err| err.to_string())?;
    Ok(file.display().to_string())
}

#[tauri::command]
fn notify_done(title: String, body: String) -> Result<(), String> {
    notify_rust::Notification::new()
        .summary(&title)
        .body(&body)
        .show()
        .map_err(|err| err.to_string())?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![write_export, notify_done])
        .run(tauri::generate_context!())
        .expect("error while running Imbalanced");
}
