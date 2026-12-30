#[path = "other/real.rs"]
pub mod renamed;

mod plain;

pub mod outer {
    #[path = "inner_file.rs"]
    pub mod inner;
}

#[path = "../shared/common.rs"]
mod common;
