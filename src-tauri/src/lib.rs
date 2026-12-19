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

fn header_text(request: &tauri::ipc::Request<'_>, name: &str) -> Result<String, String> {
    request
        .headers()
        .get(name)
        .and_then(|value| value.to_str().ok())
        .map(percent_decode)
        .ok_or_else(|| format!("missing {name}"))
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[index + 1..index + 3]).unwrap_or("");
            if let Ok(value) = u8::from_str_radix(hex, 16) {
                out.push(value);
                index += 3;
                continue;
            }
        }
        out.push(bytes[index]);
        index += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// The body is raw bytes. A JSON array of numbers made a large zip crawl.
#[tauri::command]
fn write_export(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let name = header_text(&request, "x-imbalanced-name")?;
    let append = header_text(&request, "x-imbalanced-append")? == "1";
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected the file bytes".into());
    };
    let file = documents_root()?.join(safe_name(&name));
    let mut options = OpenOptions::new();
    if append {
        options.append(true).create(true);
    } else {
        options.write(true).create(true).truncate(true);
    }
    let mut handle = options.open(&file).map_err(|err| err.to_string())?;
    handle.write_all(bytes).map_err(|err| err.to_string())?;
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
