#[cfg(target_os = "android")]
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};
#[cfg(target_os = "android")]
use tauri::Manager;

const LIMIT: u64 = 10_000_000;
const TOO_LARGE: &str = "Ảnh vượt quá 10 MB.";
const INVALID: &str = "Không đọc được ảnh. Hãy chọn lại trong trình soạn đề.";

fn check_size(size: u64) -> Result<(), String> {
    if size > LIMIT {
        Err(TOO_LARGE.into())
    } else {
        Ok(())
    }
}

fn store(dir: &Path, bytes: &[u8]) -> Result<PathBuf, String> {
    check_size(bytes.len() as u64)?;
    let extension = if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        "jpg"
    } else if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        "png"
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        "webp"
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        "gif"
    } else {
        return Err("Hãy chọn ảnh JPG, PNG, WebP hoặc GIF.".into());
    };
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("{}.{extension}", uuid::Uuid::now_v7()));
    let mut file = fs::File::create_new(&path).map_err(|e| e.to_string())?;
    if let Err(e) = file.write_all(bytes) {
        let _ = fs::remove_file(&path);
        return Err(e.to_string());
    }
    Ok(path)
}

// Imported questions are untrusted. Only accept direct, regular files we own.
fn verify(dir: &Path, path: &Path) -> Result<(), String> {
    if path.parent() != Some(dir) || !path.is_absolute() {
        return Err(INVALID.into());
    }
    let meta = fs::symlink_metadata(path).map_err(|_| INVALID)?;
    if !meta.is_file() {
        return Err(INVALID.into());
    }
    check_size(meta.len())
}

#[cfg(target_os = "android")]
fn directory(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("question-images"))
}

#[cfg(target_os = "android")]
#[tauri::command]
pub async fn save_image(app: tauri::AppHandle, encoded: String) -> Result<PathBuf, String> {
    // Android WebView uses JSON IPC. Avoid allocating millions of JSON numbers.
    if encoded.len() as u64 > LIMIT.div_ceil(3) * 4 {
        return Err(TOO_LARGE.into());
    }
    let bytes = STANDARD.decode(encoded).map_err(|_| INVALID)?;
    store(&directory(&app)?, &bytes)
}

#[cfg(target_os = "android")]
#[tauri::command]
pub async fn read_image(
    app: tauri::AppHandle,
    path: PathBuf,
    check_only: bool,
) -> Result<String, String> {
    verify(&directory(&app)?, &path)?;
    let bytes = if check_only {
        Vec::new()
    } else {
        fs::read(path).map_err(|_| INVALID)?
    };
    Ok(STANDARD.encode(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn storage_boundaries() {
        let dir = std::env::temp_dir().join(uuid::Uuid::now_v7().to_string());
        let mut data = vec![0; LIMIT as usize];
        assert!(store(&dir, &data).is_err());
        data[..3].copy_from_slice(&[0xff, 0xd8, 0xff]);
        let path = store(&dir, &data).unwrap();
        verify(&dir, &path).unwrap();
        assert_eq!(fs::read(&path).unwrap(), data);
        assert!(verify(&dir, &dir.join("../ansask.db")).is_err());
        assert!(verify(&dir, Path::new("/etc/hosts")).is_err());
        #[cfg(unix)]
        {
            let link = dir.join("link");
            std::os::unix::fs::symlink(&path, &link).unwrap();
            assert!(verify(&dir, &link).is_err());
        }
        data.push(1);
        assert!(store(&dir, &data).is_err());
        fs::write(&path, &data).unwrap();
        assert!(verify(&dir, &path).is_err());
        fs::remove_dir_all(dir).unwrap();
    }
}
