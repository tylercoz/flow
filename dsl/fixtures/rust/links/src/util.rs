use crate::model::AppError;

pub fn double(x: i32) -> i32 {
    x * 2
}

pub fn helper(x: i32) -> i32 {
    x
}

pub fn parse(id: u32) -> Result<i32, AppError> {
    Ok(id as i32)
}