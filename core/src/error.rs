use serde::Serialize;

// the ui has the words for these, detail is only for bug reports. docs/ui-contract.md lists the codes
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Code {
    Network,
    RateLimit,
    BadDownload,
    GameOpen,
    LauncherOpen,
    NoMinecraft,
    NoBuild,
    File,
    Unknown,
}

#[derive(Clone, Debug, Serialize)]
pub struct Error {
    pub code: Code,
    pub detail: String,
}

pub type Result<T> = std::result::Result<T, Error>;

impl Error {
    pub fn new(code: Code, detail: impl Into<String>) -> Self {
        Self { code, detail: detail.into() }
    }

    pub fn file(what: &std::path::Path, e: std::io::Error) -> Self {
        Self::new(Code::File, format!("{}: {e}", what.display()))
    }
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{:?}: {}", self.code, self.detail)
    }
}

impl std::error::Error for Error {}
