pub mod product_commands;
pub mod sale_commands;
pub mod dashboard_commands;
pub mod catalog_commands;
pub mod auth_commands;

#[derive(Debug, serde::Serialize)]
pub struct CommandError {
    pub message: String,
}

impl<E: std::fmt::Display> From<E> for CommandError {
    fn from(err: E) -> Self {
        Self {
            message: err.to_string(),
        }
    }
}
