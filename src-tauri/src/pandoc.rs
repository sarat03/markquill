use std::{
    io::{Read, Write},
    path::PathBuf,
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

fn executable() -> Option<PathBuf> {
    let search = std::env::var_os("PATH")?;
    std::env::split_paths(&search)
        .chain([PathBuf::from("/opt/homebrew/bin"), PathBuf::from("/usr/local/bin")])
        .filter(|path| path.is_absolute())
        .map(|path| path.join(if cfg!(windows) { "pandoc.exe" } else { "pandoc" }))
        .find(|path| path.is_file())
}

pub fn docx(markdown: String) -> Result<Vec<u8>, String> {
    if markdown.len() > 8 * 1024 * 1024 {
        return Err("DOCX export supports up to 8 MiB of Markdown.".into());
    }
    let path = executable().ok_or("Install Pandoc and restart MarkQuill so it can find Pandoc on PATH.")?;
    let mut command = Command::new(path);
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut command, 0x08000000);
    let mut child = command
        .args(["--sandbox", "--from=commonmark_x", "--to=docx", "--output=-"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("Could not start Pandoc. {error}"))?;
    let mut input = child.stdin.take().unwrap();
    let output = child.stdout.take().unwrap();
    let mut diagnostic = child.stderr.take().unwrap();
    let writer = thread::spawn(move || input.write_all(markdown.as_bytes()));
    let reader = thread::spawn(move || {
        let mut bytes = Vec::new();
        output.take(32 * 1024 * 1024 + 1).read_to_end(&mut bytes)?;
        Ok::<_, std::io::Error>(bytes)
    });
    let errors = thread::spawn(move || {
        let mut bytes = Vec::new();
        diagnostic.by_ref().take(4096).read_to_end(&mut bytes)?;
        // Keep draining warnings so a full pipe cannot interrupt conversion.
        std::io::copy(&mut diagnostic, &mut std::io::sink())?;
        Ok::<_, std::io::Error>(bytes)
    });
    let deadline = Instant::now() + Duration::from_secs(45);
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if Instant::now() < deadline => thread::sleep(Duration::from_millis(50)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("Pandoc did not finish converting the document.".into());
            }
        }
    };
    let diagnostics = errors.join().ok().and_then(Result::ok).unwrap_or_default();
    if !status.success() {
        return Err(format!("Pandoc could not convert the document. {}", String::from_utf8_lossy(&diagnostics).trim()));
    }
    writer.join().map_err(|_| "Could not send Markdown to Pandoc.")?.map_err(|error| error.to_string())?;
    let bytes = reader.join().map_err(|_| "Could not read the converted document.")?.map_err(|error| error.to_string())?;
    if bytes.len() > 32 * 1024 * 1024 || !bytes.starts_with(b"PK\x03\x04") {
        return Err("Pandoc returned an invalid or oversized DOCX file.".into());
    }
    Ok(bytes)
}
