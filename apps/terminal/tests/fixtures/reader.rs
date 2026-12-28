pub fn twice(x: usize) -> usize {
    x * 2
}

struct Counter(usize);

impl Counter {
    pub fn café(&self) -> usize {
        let a = self.0;
        let b = twice(a);
        let hidden = b + 1;
        hidden
    }
}
