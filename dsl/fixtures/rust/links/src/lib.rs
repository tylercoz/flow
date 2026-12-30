mod model;
mod util;

use std::collections::HashMap;
use crate::model::{AppError, Item};
use self::util::*;

pub struct Store {
    items: HashMap<u32, Item>,
}

impl Store {
    pub fn new() -> Self {
        Store { items: HashMap::new() }
    }

    pub fn get(&self, id: u32) -> Option<&Item> {
        self.items.get(&id)
    }

    pub fn load(&self, id: u32) -> Result<Item, AppError> {
        let n = util::parse(id)?;
        let item = self.get(n as u32).unwrap();
        Ok(item.clone())
    }

    pub fn run(&self, other: &Item) {
        let d = util::double(2);
        let _ = Self::new();
        other.touch();
        let f = |x| helper(x);
        f(d);
    }
}