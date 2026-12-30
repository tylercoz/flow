pub trait Source {
    fn pull(&self);
    fn weigh(&self) -> usize;
}

pub trait Lift {
    fn lift(&self);
}

impl Lift for A {
    fn lift(&self) {}
}

impl C3 {
    pub fn lift(&self) {}
}

impl C2 {
    pub fn lift(&self) {}
}

impl C1 {
    pub fn lift(&self) {}
}

pub trait Lone {
    fn solo_only(&self);
}

pub struct A;
pub struct B;
pub struct Solo;
pub struct Wrap {
    pub src: A,
}

impl Source for A {
    fn pull(&self) {}
    fn weigh(&self) -> usize {
        1
    }
}

impl Source for B {
    fn pull(&self) {}
    fn weigh(&self) -> usize {
        2
    }
}

impl From<u8> for Wrap {
    fn from(_: u8) -> Self {
        Wrap { src: A }
    }
}

impl From<u16> for Wrap {
    fn from(_: u16) -> Self {
        Wrap { src: A }
    }
}

impl Solo {
    pub fn make() -> Self {
        Solo
    }
    pub async fn open() -> Self {
        Solo
    }
    pub fn go(&self) {}
    pub fn stop(&self) {}
    pub fn halt(&self) {}
    pub fn tick(&self) {}
    pub fn tock(&self) {}
    pub fn fallible(&self) -> Result<Solo, ()> {
        Ok(Solo)
    }
}

pub fn generic<T: Source>(t: &T) {
    t.pull();
}

pub fn dynamic(d: &dyn Source) {
    d.pull();
}

pub fn opaque(i: impl Source) {
    i.weigh();
}

pub fn outside<T>(t: T) {
    t.nothing_here();
}

pub fn overloaded() {
    let _ = Wrap::from(1u8);
}

pub fn trait_static(a: &A) {
    Source::pull(a);
}

pub fn unknown(x: Mystery) {
    x.pull();
}

pub fn known() {
    let w = Wrap { src: A };
    w.src.pull();
    let s = Solo::make();
    s.go();
}

impl Lone for A {
    fn solo_only(&self) {}
}

pub fn lone(x: Mystery) {
    x.solo_only();
}

pub async fn later() {
    let mut m = Solo::make();
    m.stop();
    let h = Solo::open().await;
    h.halt();
}

pub fn wrapped() {
    let s = Arc::new(Solo::make());
    s.tock();
}

pub fn chained() {
    let s = Solo::make().fallible().unwrap();
    s.tick();
}

pub struct C1;
pub struct C2;
pub struct C3;

impl C1 {
    pub fn pair(&self) {}
    pub fn spread(&self) {}
}

impl C2 {
    pub fn pair(&self) {}
    pub fn spread(&self) {}
}

impl C3 {
    pub fn spread(&self) {}
}

pub fn guess(x: Mystery) {
    x.pair();
    x.spread();
}

pub struct Holder<S> {
    sink: S,
}

impl<S: Lift> Holder<S> {
    pub fn run(&self) {
        self.sink.lift();
    }
}

pub fn typed(b: B) {
    b.weigh();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn in_a_test() {
        let w = Wrap { src: A };
        let s: Solo = Solo::make();
        s.go();
        w.src.weigh();
    }
}
