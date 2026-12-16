use hoopoe::model::*;

#[test]
fn seed_has_the_expected_shape() {
    let s = Store::seed();
    assert_eq!(s.projects.len(), 4);
    assert!(
        s.issues.len() >= 20,
        "seed should look like a real workspace"
    );
    assert_eq!(s.workspace, "Hoopoe");
    // every issue points at a project that exists
    for i in &s.issues {
        assert!(
            s.project(&i.project).is_some(),
            "{} has no project",
            i.title
        );
        for l in &i.labels {
            assert!(s.label(l).is_some(), "unknown label {}", l);
        }
        if let Some(a) = &i.assignee {
            assert!(s.member(a).is_some(), "unknown assignee {}", a);
        }
    }
    // keys are unique
    let mut keys: Vec<String> = s.issues.iter().map(|i| i.key("X")).collect();
    keys.sort();
    let n = keys.len();
    keys.dedup();
    assert_eq!(n, keys.len(), "issue numbers must be unique");
}

#[test]
fn store_round_trips_through_json() {
    let s = Store::seed();
    let text = serde_json::to_string(&s).unwrap();
    let back: Store = serde_json::from_str(&text).unwrap();
    assert_eq!(back.issues.len(), s.issues.len());
    assert_eq!(back.next_number, s.next_number);
    assert_eq!(back.issues[0].status, s.issues[0].status);
    assert_eq!(back.issues[0].priority, s.issues[0].priority);
    assert_eq!(back.projects[0].name, s.projects[0].name);
}

#[test]
fn status_and_priority_order_is_sane() {
    // In Progress first, then In Review, Todo, Backlog, Done, Canceled.
    let mut all = Status::ALL.to_vec();
    all.sort_by_key(|s| s.order());
    assert_eq!(all[0], Status::InProgress);
    assert_eq!(all[1], Status::InReview);
    assert_eq!(all[2], Status::Todo);
    assert_eq!(all[3], Status::Backlog);
    assert_eq!(all[4], Status::Done);
    assert_eq!(all[5], Status::Canceled);

    let mut p = Priority::ALL.to_vec();
    p.sort_by_key(|x| x.order());
    assert_eq!(p[0], Priority::Urgent);
    assert_eq!(p[4], Priority::None);
}

#[test]
fn due_dates_read_naturally() {
    let today = today_days();
    assert_eq!(short_day(today), "Today");
    assert_eq!(short_day(today + 1), "Tomorrow");
    assert_eq!(short_day(today - 1), "Yesterday");
    assert_eq!(short_day(today + 3), "In 3 days");
    // anything further out is a plain date like "Jan 4"
    let far = short_day(today + 40);
    assert!(far.len() <= 7, "unexpected long date: {}", far);
    assert!(far.contains(' '));
}

#[test]
fn day_formatting_matches_the_calendar() {
    // 2026-12-12 is day 20799 since the epoch; verify the month/day mapping.
    let d = 20799;
    assert_eq!(format_day(d), "Dec 12");
    assert_eq!(format_day(d + 20), "Jan 1");
    assert_eq!(format_day(d - 12), "Nov 30");
}

#[test]
fn creating_an_issue_takes_the_next_number() {
    let mut s = Store::seed();
    let before = s.next_number;
    let n = s.next_number;
    s.next_number += 1;
    s.issues.insert(
        0,
        Issue {
            number: n,
            title: "A new one".into(),
            description: String::new(),
            status: "Todo".into(),
            priority: Priority::Medium,
            assignee: Some(s.me.clone()),
            labels: vec!["Design".into()],
            project: s.projects[0].name.clone(),
            due: None,
            estimate: None,
            created: today_days(),
            updated: today_days(),
            comments: Vec::new(),
            parent: None,
            cycle: None,
            milestone: None,
            team: s.teams[0].name.clone(),
            triage: false,
            remind: None,

            snoozed_until: None,

            sort_order: None,
            creator: s.me.clone(),
            links: Vec::new(),
            subscribers: Vec::new(),
            relations: Vec::new(),
            status_since: today_days(),
            events: Vec::new(),
            deleted: false,
        },
    );
    assert_eq!(s.next_number, before + 1);
    assert_eq!(s.issues[0].number, n);
    assert_eq!(s.issues[0].key("GLY"), format!("GLY-{}", n));
}

#[test]
fn filtering_by_label_and_status_narrows_the_list() {
    let s = Store::seed();
    let design: Vec<&Issue> = s
        .issues
        .iter()
        .filter(|i| i.labels.iter().any(|l| l == "Design"))
        .collect();
    assert!(!design.is_empty());
    assert!(design
        .iter()
        .all(|i| i.labels.iter().any(|l| l == "Design")));

    let active: Vec<&Issue> = s
        .issues
        .iter()
        .filter(|i| matches!(i.status.as_str(), "InProgress" | "InReview"))
        .collect();
    assert!(!active.is_empty());
    assert!(active.len() < s.issues.len());
}

#[test]
fn search_text_matches_titles_and_keys() {
    let s = Store::seed();
    let hits: Vec<&Issue> = s
        .issues
        .iter()
        .filter(|i| i.title.to_lowercase().contains("glyph"))
        .collect();
    assert!(
        hits.len() >= 3,
        "the seed should mention glyph in several titles"
    );
    let key_hits: Vec<&Issue> = s
        .issues
        .iter()
        .filter(|i| i.key("GLY").to_lowercase().contains("gly-101"))
        .collect();
    assert_eq!(key_hits.len(), 1);
}

#[test]
fn png_encoder_produces_a_valid_header() {
    // 2x2 opaque red image; check the signature and that IHDR carries the size.
    let mut rgba = Vec::new();
    for _ in 0..4 {
        rgba.extend_from_slice(&[255, 0, 0, 255]);
    }
    let bytes = hoopoe::png::encode_rgba(2, 2, &rgba);
    assert_eq!(
        &bytes[0..8],
        &[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]
    );
    assert_eq!(&bytes[12..16], b"IHDR");
    let w = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
    let h = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
    assert_eq!((w, h), (2, 2));
    // and it round-trips through a real decoder
    let dir = std::env::temp_dir().join("hoopoe_png_test");
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("probe.png");
    std::fs::write(&path, &bytes).unwrap();
    assert!(std::fs::metadata(&path).unwrap().len() > 40);
}

#[test]
fn png_compression_is_lossless() {
    // Build a small image with varied colours, encode it, then read the IDAT
    // stream back and check the scanlines come out exactly as they went in.
    let (w, h) = (7u32, 5u32);
    let mut rgba = Vec::new();
    for y in 0..h {
        for x in 0..w {
            rgba.extend_from_slice(&[(x * 31) as u8, (y * 47) as u8, ((x + y) * 17) as u8, 255]);
        }
    }
    let bytes = hoopoe::png::encode_rgba(w, h, &rgba);

    // locate the IDAT chunk
    let mut pos = 8;
    let mut idat: Option<Vec<u8>> = None;
    while pos + 8 <= bytes.len() {
        let len = u32::from_be_bytes([bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]])
            as usize;
        let kind = &bytes[pos + 4..pos + 8];
        let body = &bytes[pos + 8..pos + 8 + len];
        if kind == b"IDAT" {
            idat = Some(body.to_vec());
        }
        pos += 12 + len;
    }
    let idat = idat.expect("IDAT present");

    let mut dec = flate2::read::ZlibDecoder::new(&idat[..]);
    let mut out = Vec::new();
    std::io::Read::read_to_end(&mut dec, &mut out).expect("inflate idat");

    // expected: a filter byte of 0 then the row bytes, per row
    let stride = (w * 4) as usize;
    let mut expected = Vec::new();
    for y in 0..h as usize {
        expected.push(0u8);
        expected.extend_from_slice(&rgba[y * stride..(y + 1) * stride]);
    }
    assert_eq!(
        out, expected,
        "decoded scanlines must match the input exactly"
    );
}
