pub trait Sink {
    const NAME: &'static str;
    type Out;
    fn go(&self);
}

pub struct S;

impl Sink for S {
    const NAME: &'static str = "s";
    type Out = u8;
    fn go(&self) {}
}

impl S {
    pub const K: u32 = 1;
}

extern "C" {
    pub fn c_ext(x: i32) -> i32;
    pub static ERRNO: i32;
}

pub trait Error {}

impl Error for Box<dyn std::error::Error> {}
impl Error for &mut dyn Error {}
impl Error for *const u8 {}
impl Error for Box<dyn for<'a> Fn(&'a u8)> {}
impl Error for fn(&mut u8) {}
unsafe impl Send for S {}

#[cfg(unix)]
impl S {
    pub fn a() {}
}

#[cfg(not(unix))]
impl S {
    pub fn a() {}
}
