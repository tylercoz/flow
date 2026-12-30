// A macro_rules! body is never read: nothing here may become a node.
macro_rules! never_real {
    () => {
        pub mod invented;
        pub fn invented_fn() {}
    };
}

cfg_fs! {
    pub mod fs;
    pub fn open() {}
}

cfg_feature! {
    #![feature = "client"]
    pub mod client;
}

cfg_a! { pub fn pick() {} }
cfg_b! { pub fn pick() {} }

cfg_outer! { cfg_inner! { pub struct Deep; } }

thread_local! { static COUNT: u32 = 1; }

// Not Rust items: left alone, and reported as skipped.
bitflags! { pub struct Flags: u32 { const A = 1; } }

pub fn tail() {}
