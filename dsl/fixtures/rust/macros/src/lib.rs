// `~` is a valid Rust token that the tree-sitter grammar does not know (anyhow's ensure.rs uses it).
macro_rules! parse {
    (0 $stack:tt (~$($fuel:tt)*) $($rest:tt)*) => {
        $crate::parse!(1 $stack ($($fuel)*) $($rest)*)
    };
}

pub fn after_macro() -> u32 {
    1
}