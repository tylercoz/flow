#[derive(Debug, Clone)]
pub struct Counter {
    pub n: u32,
}

#[deprecated]
pub fn old() {}

pub fn add(a: u32, b: u32) -> u32 {
    a + b
}

#[test]
fn stray_test() {}

#[cfg(test)]
mod tests {
    use super::*;

    struct Fixture;

    impl Fixture {
        fn new() -> Self {
            Fixture
        }
    }

    fn helper() -> u32 {
        1
    }

    #[test]
    fn adds() {
        let _ = Fixture::new();
        assert_eq!(add(1, helper()), 2);
    }
}