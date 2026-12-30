mod broken;
mod missing;

pub struct Foo;

impl Foo {
    pub fn a(&self) {}
}

impl Foo {
    pub fn b(&self) {}
}

macro_rules! say {
    () => {
        println!("hi")
    };
}

pub fn outer() {
    fn inner() {}
    mod hidden {
        pub fn x() {}
    }
    inner();
    say!();
}