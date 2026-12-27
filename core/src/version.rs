// "1.3.0", "1.3.0-nightly.17", "1.3.0-nightly.17-anyversion". same rules as ModVersion in the mod.
// anything else (local builds like 1.3.0-cadence.2) is None, and None never gets auto updated over
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ModVersion {
    pub core: [u32; 3],
    pub nightly: Option<u32>,
    pub any_version: bool,
}

impl ModVersion {
    pub fn parse(raw: &str) -> Option<Self> {
        let (rest, any_version) = match raw.strip_suffix("-anyversion") {
            Some(r) => (r, true),
            None => (raw, false),
        };
        let (core, nightly) = match rest.split_once("-nightly.") {
            Some((c, n)) => (c, Some(number(n)?)),
            None => (rest, None),
        };
        let mut parts = core.split('.');
        let core = [number(parts.next()?)?, number(parts.next()?)?, number(parts.next()?)?];
        if parts.next().is_some() {
            return None;
        }
        Some(Self { core, nightly, any_version })
    }

    // 1.3.0 comes after every 1.3.0-nightly.N
    fn key(&self) -> ([u32; 3], u32) {
        (self.core, self.nightly.unwrap_or(u32::MAX))
    }

    pub fn newer_than(&self, other: &Self) -> bool {
        self.key() > other.key()
    }
}

// parse::<u32> takes "+5", tags don't
fn number(s: &str) -> Option<u32> {
    if s.is_empty() || !s.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    s.parse().ok()
}

// a minecraft release as numbers. snapshots and other odd names are None
pub fn minecraft(s: &str) -> Option<Vec<u32>> {
    let v: Option<Vec<u32>> = s.split('.').map(number).collect();
    v.filter(|v| v.len() >= 2)
}

fn part(v: &[u32], i: usize) -> u32 {
    v.get(i).copied().unwrap_or(0)
}

pub fn compare(a: &[u32], b: &[u32]) -> std::cmp::Ordering {
    (0..a.len().max(b.len()))
        .map(|i| part(a, i).cmp(&part(b, i)))
        .find(|o| o.is_ne())
        .unwrap_or(std::cmp::Ordering::Equal)
}

// one entry of fabric.mod.json's depends.minecraft, like "~26.4" or ">=1.21 <1.21.5". None when we can't read it,
// and the caller treats that as fine. crying wolf about a mod that works is worse than missing one that doesn't
pub fn accepts(predicate: &str, minecraft_version: &[u32]) -> Option<bool> {
    let mut all = true;
    for term in predicate.split_whitespace() {
        if term == "*" {
            continue;
        }
        let (op, rest) = ["<=", ">=", "<", ">", "=", "~", "^"]
            .iter()
            .find_map(|op| term.strip_prefix(op).map(|r| (*op, r)))
            .unwrap_or(("=", term));
        // ">=1.21-" and "1.21.4-beta.3" are about prereleases, close enough to the release for a warning
        let rest = rest.split(['-', '+']).next().unwrap_or(rest);
        let pieces: Vec<&str> = rest.split('.').collect();
        let wild = pieces.iter().position(|p| matches!(*p, "x" | "X" | "*"));
        let numbers: Option<Vec<u32>> = pieces[..wild.unwrap_or(pieces.len())].iter().map(|p| number(p)).collect();
        let want = numbers.filter(|n| !n.is_empty())?;
        let order = compare(minecraft_version, &want);
        let same = |n: usize| (0..n).all(|i| part(minecraft_version, i) == part(&want, i));
        all &= match op {
            "<" => order.is_lt(),
            "<=" => order.is_le(),
            ">" => order.is_gt(),
            ">=" => order.is_ge(),
            "~" => order.is_ge() && same(2.min(want.len())),
            "^" => order.is_ge() && same(1),
            _ if wild.is_some() => same(want.len()),
            _ => order.is_eq(),
        };
    }
    Some(all)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn v(s: &str) -> ModVersion {
        ModVersion::parse(s).unwrap()
    }

    #[test]
    fn orders_versions() {
        assert!(v("1.3.0-nightly.17").newer_than(&v("1.3.0-nightly.9")));
        assert!(v("1.3.0").newer_than(&v("1.3.0-nightly.17")));
        assert!(v("1.1.8-nightly.1").newer_than(&v("1.1.7")));
        assert!(!v("1.3.0").newer_than(&v("1.3.0")));
        assert!(v("1.3.0-nightly.17-anyversion").any_version);
    }

    #[test]
    fn refuses_local_builds() {
        for s in ["1.3.0-cadence.2-flow.25", "1.3", "1.3.0.1", "1.3.0-nightly.", "v1.3.0", "", "1.3.+0"] {
            assert_eq!(ModVersion::parse(s), None, "{s}");
        }
    }

    #[test]
    fn reads_minecraft_ranges() {
        let ok = |p: &str, mc: &str| accepts(p, &minecraft(mc).unwrap());
        assert_eq!(ok("~26.4", "26.4"), Some(true));
        assert_eq!(ok("~26.4", "26.4.1"), Some(true));
        assert_eq!(ok("~26.3", "26.4"), Some(false));
        assert_eq!(ok("26.4", "26.4.1"), Some(false));
        assert_eq!(ok(">=1.21 <1.21.5", "1.21.4"), Some(true));
        assert_eq!(ok(">=1.21 <1.21.5", "1.21.11"), Some(false));
        assert_eq!(ok("1.21.x", "1.21.11"), Some(true));
        assert_eq!(ok("1.21.x", "26.4"), Some(false));
        assert_eq!(ok(">=26.4-", "26.4"), Some(true));
        assert_eq!(ok("*", "26.4"), Some(true));
        assert_eq!(ok("25w31a", "26.4"), None);
    }
}
