use super::util::double;
use serde::Serialize;

#[derive(Clone, Serialize)]
pub struct Item {
    pub id: i32,
}

pub struct AppError;

impl Item {
    pub fn touch(&self) -> i32 {
        double(self.id)
    }
}