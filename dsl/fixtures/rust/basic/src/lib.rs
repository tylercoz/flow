//! Basic crate: one item of each kind.
pub mod foo;

mod inline {
    /// Helper inside an inline module.
    pub fn helper() -> u32 {
        1
    }
}

/// A point on a plane.
pub struct Point {
    pub x: i32,
    y: i32,
}

/// Shapes we can draw.
pub enum Shape {
    Dot,
    Line(i32),
}

/// Something that can be drawn.
pub trait Draw {
    fn draw(&self);
}

impl Point {
    /// Makes a point.
    pub fn new() -> Self {
        Point { x: 0, y: 0 }
    }

    fn secret(&self) -> i32 {
        self.y
    }
}

impl Draw for Point {
    fn draw(&self) {}
}

/// Public function.
pub fn make() -> Point {
    Point::new()
}

fn private_fn() {}

/// Largest value.
pub const MAX: u32 = 10;
static NAME: &str = "basic";
pub type Id = u32;