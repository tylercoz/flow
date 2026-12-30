use std::fmt;

pub struct Engine {
    pub parts: Vec<Part>,
    pub core: Core,
}

#[derive(Default)]
pub struct Core;
pub struct Part;
pub struct Other;

impl Core {
    pub fn new() -> Self {
        Core
    }
    pub fn spin(&self) {}
    pub fn len(&self) -> usize {
        0
    }
}

impl Part {
    pub fn len(&self) -> usize {
        1
    }
    pub fn fit(&self) -> &Part {
        self
    }
}

pub trait Turn {
    fn turn(&self);
}

impl Turn for Core {
    fn turn(&self) {}
}

impl Other {
    pub fn turn(&self) {}
    pub fn spin(&self) {}
    pub fn lonely(&self) {}
}

impl fmt::Display for Part {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        Ok(())
    }
}

impl fmt::Debug for Other {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        Ok(())
    }
}

impl Engine {
    pub fn run(&self, p: &Part, o: &Other, unknown: &impl Sized) {
        let n = self.parts.len();
        self.core.spin();
        let c = Core::new();
        c.spin();
        let k: Core = Core::new();
        k.len();
        p.len();
        o.spin();
        unknown.lonely();
        let w = make();
        w.lonely();
        unknown.len();
        p.fit()
            .len();
        let v = vec![1];
        v.len();
        let f = |x: &Core| x.spin();
        f(&c);
        let _ = (n, self.core.len());
    }

    pub fn show(&self, f: &mut fmt::Formatter) {
        let _ = self.core.len();
        let _ = fmt::Display::fmt(&1, f);
    }

    pub fn chain(&self, p: &Part) {
        p.fit()
            .len();
    }

    pub fn make(&self) {
        let d = Core::default();
        d.spin();
    }

    pub fn generic<T: Turn>(&self, t: &T, d: &dyn Turn) {
        t.turn();
        t.lonely();
        d.turn();
    }
}
